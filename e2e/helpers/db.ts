/**
 * Test-only database fixture for E2E. It uses the backend's restricted `sola_app`
 * connection from backend/.env (locally the Neon `dev` branch; in CI the job's throwaway
 * Postgres). Never available when E2E runs against a deployed URL: those specs skip.
 * Only touches the throwaway `@example.test` accounts the test itself created.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import pg from "pg";

function databaseUrl(): string | null {
  if (process.env.E2E_BASE_URL) return null; // never against deployed environments
  try {
    // Playwright runs from the repo root.
    const env = readFileSync(join(process.cwd(), "backend", ".env"), "utf8");
    return env.match(/^DATABASE_URL=(.+)$/m)?.[1]?.trim() ?? null;
  } catch {
    return null;
  }
}

export const canUseTestDb = () => databaseUrl() !== null;

/** Marks a test account's onboarding as finished (stands in for the wardrobe steps not built yet). */
export async function markOnboardingDone(email: string) {
  if (!email.endsWith("@example.test")) throw new Error("Only throwaway test accounts may be changed");
  const client = new pg.Client({ connectionString: databaseUrl()! });
  await client.connect();
  try {
    const { rowCount } = await client.query(
      `update profiles set onboarding_step = 'done' where id = (select id from "user" where email = $1)`,
      [email],
    );
    if (rowCount !== 1) throw new Error("test account not found");
  } finally {
    await client.end();
  }
}

/** The display name exactly as stored for a test account (to check display-only formatting). */
export async function storedDisplayName(email: string): Promise<string | null> {
  if (!email.endsWith("@example.test")) throw new Error("Only throwaway test accounts may be read");
  const client = new pg.Client({ connectionString: databaseUrl()! });
  await client.connect();
  try {
    const { rows } = await client.query<{ display_name: string | null }>(
      `select display_name from profiles where id = (select id from "user" where email = $1)`,
      [email],
    );
    return rows[0]?.display_name ?? null;
  } finally {
    await client.end();
  }
}

/** Clears a test piece's type, as when AI tagging is off, so its card shows the "Choose type…" menu. */
export async function clearPieceType(email: string, pieceName: string) {
  if (!email.endsWith("@example.test")) throw new Error("Only throwaway test accounts may be changed");
  const client = new pg.Client({ connectionString: databaseUrl()! });
  await client.connect();
  try {
    const { rowCount } = await client.query(
      `update clothing_items set category = null where name = $2 and user_id = (select id from "user" where email = $1)`,
      [email, pieceName],
    );
    if (rowCount !== 1) throw new Error("test piece not found");
  } finally {
    await client.end();
  }
}

/** Makes a test piece look like an untagged upload (AI tagging off): no name, no type, no colors. */
export async function makePieceUntagged(email: string, pieceName: string) {
  if (!email.endsWith("@example.test")) throw new Error("Only throwaway test accounts may be changed");
  const client = new pg.Client({ connectionString: databaseUrl()! });
  await client.connect();
  try {
    const { rowCount } = await client.query(
      `update clothing_items set name = '', category = null, colors = '{}', ai_tagged = false
        where name = $2 and user_id = (select id from "user" where email = $1)`,
      [email, pieceName],
    );
    if (rowCount !== 1) throw new Error("test piece not found");
  } finally {
    await client.end();
  }
}
