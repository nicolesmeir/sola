/** A parsed `Set-Cookie` header, in the shape Next's `cookies().set()` accepts. */
export type ParsedCookie = {
  name: string;
  value: string;
  httpOnly?: boolean;
  secure?: boolean;
  sameSite?: "lax" | "strict" | "none";
  path?: string;
  maxAge?: number;
  expires?: Date;
};

/**
 * Parses one Set-Cookie header from the backend so the frontend can relay it to the
 * browser. Returns null for anything that isn't a well-formed cookie. `Domain` is
 * dropped on purpose: relayed cookies always belong to the frontend's own host.
 */
export function parseSetCookie(header: string): ParsedCookie | null {
  const [pair, ...attrs] = header.split(";");
  const eq = pair.indexOf("=");
  if (eq <= 0) return null;
  const name = pair.slice(0, eq).trim();
  if (!/^[\w.\-]+$/.test(name)) return null;

  let value: string;
  try {
    value = decodeURIComponent(pair.slice(eq + 1).trim());
  } catch {
    return null;
  }

  const cookie: ParsedCookie = { name, value };
  for (const attr of attrs) {
    const [rawKey, ...rest] = attr.split("=");
    const key = rawKey.trim().toLowerCase();
    const val = rest.join("=").trim();
    if (key === "httponly") cookie.httpOnly = true;
    else if (key === "secure") cookie.secure = true;
    else if (key === "path") cookie.path = val || "/";
    else if (key === "max-age" && /^-?\d+$/.test(val)) cookie.maxAge = Number(val);
    else if (key === "expires" && !Number.isNaN(Date.parse(val))) cookie.expires = new Date(val);
    else if (key === "samesite") {
      const s = val.toLowerCase();
      if (s === "lax" || s === "strict" || s === "none") cookie.sameSite = s;
    }
  }
  return cookie;
}
