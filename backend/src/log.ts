/**
 * Turns any thrown value into one short log line that is safe for Railway's logs.
 *
 * Never logs the error object itself: pg attaches clients (with connection details) to
 * some errors, and Postgres puts row values (e.g. a duplicate email) in `detail`/`where`.
 * Only the error's class, its code and a redacted, truncated message are kept.
 */
const REDACTIONS: [RegExp, string][] = [
  [/\b[a-z][a-z0-9+.-]*:\/\/[^\s/@]+@/gi, "<url-credentials>@"], // user:pass@ in any URL
  [/\b(password|passwd|pwd|secret|token|api[_-]?key)\s*[=:]\s*\S+/gi, "$1=<redacted>"],
  [/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, "<email>"],
  [/\b[A-Za-z0-9_-]{32,}\b/g, "<token>"], // long opaque strings: session tokens, keys
];

const MAX_MESSAGE = 400;

export function safeErrorSummary(err: unknown): string {
  const e = (err ?? {}) as { name?: unknown; code?: unknown; message?: unknown };
  const name = typeof e.name === "string" ? e.name : "Error";
  const code = typeof e.code === "string" || typeof e.code === "number" ? String(e.code) : "no-code";
  let message = typeof e.message === "string" ? e.message : typeof err === "string" ? err : "";
  for (const [pattern, replacement] of REDACTIONS) message = message.replace(pattern, replacement);
  message = message.replace(/\s+/g, " ").trim();
  if (message.length > MAX_MESSAGE) message = `${message.slice(0, MAX_MESSAGE)}…`;
  return `${name} [${code}] ${message}`.trim();
}
