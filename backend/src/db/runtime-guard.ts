/**
 * Keeps the database owner's credentials out of the running backend.
 *
 * On Railway, the pre-deploy step (migrations) and the running service share one set of
 * variables, so DATABASE_URL_MIGRATIONS (owner) is visible at runtime too. The backend
 * therefore:
 *   1. removes it from process.env at startup, before any other module can read it, and
 *   2. refuses to start unless DATABASE_URL is a restricted role: not a superuser, not
 *      Neon's admin role, unable to create objects in the schema, and owning no tables.
 * Migrations (src/db/migrate-cli.ts) are the only code that uses the owner credentials.
 */
import type { Db } from "./pool.js";

/** Removes the migration (owner) connection string from the environment. Returns its user name, if any. */
export function scrubMigrationCredentials(env: NodeJS.ProcessEnv = process.env): string | null {
  const url = env.DATABASE_URL_MIGRATIONS;
  delete env.DATABASE_URL_MIGRATIONS;
  if (!url) return null;
  try {
    return decodeURIComponent(new URL(url).username) || null;
  } catch {
    return null;
  }
}

/** Throws unless the runtime connection is a different user from the migration owner. */
export function assertDifferentUsers(runtimeUrl: string, migrationUser: string | null) {
  if (!migrationUser) return;
  let runtimeUser = "";
  try {
    runtimeUser = decodeURIComponent(new URL(runtimeUrl).username);
  } catch {
    throw new Error("DATABASE_URL is not a valid connection string");
  }
  if (runtimeUser === migrationUser) {
    throw new Error(
      "DATABASE_URL uses the same database user as DATABASE_URL_MIGRATIONS. The backend must run as the restricted sola_app role.",
    );
  }
}

type Privileges = {
  user: string;
  superuser: boolean;
  neon_admin: boolean;
  can_create: boolean;
  owns_tables: boolean;
};

/** Throws unless the connected role is restricted. Messages name the role, never credentials. */
export async function assertRestrictedRole(db: Db): Promise<void> {
  const { rows } = await db.query<Privileges>(`
    select current_user as user,
           r.rolsuper or r.rolcreaterole or r.rolcreatedb or r.rolbypassrls or r.rolreplication as superuser,
           exists (select 1 from pg_roles a where a.rolname = 'neon_superuser'
                   and pg_has_role(current_user, a.oid, 'member')) as neon_admin,
           has_schema_privilege(current_user, current_schema(), 'CREATE') as can_create,
           -- Owning a table, or being able to SET ROLE to its owner (even with NOINHERIT).
           exists (select 1 from pg_tables t where t.schemaname = current_schema()
                   and pg_has_role(current_user, t.tableowner, 'member')) as owns_tables
      from pg_roles r where r.rolname = current_user`);
  const p = rows[0];
  const problems = [
    p.superuser && "has superuser/createrole/createdb/bypassrls/replication rights",
    p.neon_admin && "is a member of neon_superuser",
    p.can_create && "can create objects in the schema",
    p.owns_tables && "owns tables or can switch to a table owner role",
  ].filter(Boolean);
  if (problems.length) {
    throw new Error(
      `Refusing to start: database role "${p.user}" ${problems.join(", ")}. ` +
        "DATABASE_URL must be the restricted sola_app role (npm run db:create-app-role -w backend).",
    );
  }
}
