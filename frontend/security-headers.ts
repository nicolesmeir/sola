/**
 * Security headers sent with every frontend response (see next.config.ts).
 *
 * The CSP is deliberately limited to directives that can't break the app: framing, base
 * URL, form targets and plugins. A script-src policy would need per-request nonces with
 * Next.js. Revisit it once the app shell is built.
 */
export const securityHeaders = [
  // Clickjacking: nobody may frame SOLA. Both the legacy header and the CSP directive.
  { key: "X-Frame-Options", value: "DENY" },
  {
    key: "Content-Security-Policy",
    value: "frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'",
  },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  // Railway always serves HTTPS. Browsers ignore this header on plain-HTTP responses.
  { key: "Strict-Transport-Security", value: "max-age=63072000" },
  // Turn off powerful browser features SOLA doesn't use. Photo uploads use a file input,
  // which needs none of these. Revisit if a feature ever needs live camera access.
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()",
  },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
];
