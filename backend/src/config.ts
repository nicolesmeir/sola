import { z } from "zod";

const schema = z.object({
  PORT: z.coerce.number().int().positive().default(4000),
  DATABASE_URL: z.string().min(1, "DATABASE_URL is required (pooled sola_app connection)"),
  BETTER_AUTH_SECRET: z.string().min(32, "BETTER_AUTH_SECRET must be at least 32 characters"),
  /** The frontend's public URL, e.g. http://localhost:3000. Auth cookies and origin checks use it. */
  BETTER_AUTH_URL: z.url("BETTER_AUTH_URL must be the frontend's public URL"),
});

export type Config = z.infer<typeof schema>;

/** Reads and validates the environment. Fails fast at startup, without echoing values. */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const parsed = schema.safeParse(env);
  if (!parsed.success) {
    const problems = parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
    throw new Error(`Invalid backend configuration (see backend/.env.example): ${problems}`);
  }
  return parsed.data;
}
