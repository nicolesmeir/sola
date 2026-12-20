import { Hono } from "hono";
import { secureHeaders } from "hono/secure-headers";

/**
 * SOLA API. The frontend reaches it at /api/* (proxied over Railway's private
 * network in later steps), so it needs no public domain and no CORS.
 *
 * Step 1 of the migration only scaffolds it. Auth, the database (Neon),
 * photo storage and the AI stylist move here in later steps.
 */
export const app = new Hono();

app.use(secureHeaders());

/** Liveness check for Railway and the E2E suite. Never returns internals. */
app.get("/health", (c) => c.json({ status: "ok" }));

app.notFound((c) => c.json({ error: "Not found" }, 404));

app.onError((err, c) => {
  console.error(err);
  return c.json({ error: "Something went wrong" }, 500);
});
