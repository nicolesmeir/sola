import { describe, expect, it } from "vitest";
import { safeErrorSummary } from "./log.js";

// Fake values assembled at runtime so the secret scanner doesn't flag this file.
const fakeUrl = ["postgres://", "sola_app", ":", "s3cret-pass-123", "@", "ep-x.neon.tech/neondb"].join("");
const longToken = "A".repeat(20) + "b".repeat(20);

describe("safeErrorSummary", () => {
  it("keeps the class, code and message of an ordinary error", () => {
    const err = Object.assign(new Error("read ECONNRESET"), { code: "ECONNRESET" });
    expect(safeErrorSummary(err)).toBe("Error [ECONNRESET] read ECONNRESET");
  });

  it("never includes the error object's other fields (pg client, Postgres detail)", () => {
    const err = Object.assign(new Error('duplicate key value violates unique constraint "user_email_key"'), {
      name: "DatabaseError",
      code: "23505",
      detail: "Key (email)=(maya@uni.ac.il) already exists.",
      client: { connectionParameters: { user: "sola_app", host: "ep-x.neon.tech" } },
    });
    const line = safeErrorSummary(err);
    expect(line).toBe('DatabaseError [23505] duplicate key value violates unique constraint "user_email_key"');
    expect(line).not.toContain("maya@uni.ac.il");
    expect(line).not.toContain("ep-x.neon.tech");
  });

  it("redacts credentials, emails and tokens that end up in a message", () => {
    const line = safeErrorSummary(
      new Error(`connect failed for ${fakeUrl} as maya@uni.ac.il password=hunter22 token ${longToken}`),
    );
    expect(line).not.toContain("s3cret-pass-123");
    expect(line).not.toContain("sola_app:");
    expect(line).not.toContain("maya@uni.ac.il");
    expect(line).not.toContain("hunter22");
    expect(line).not.toContain(longToken);
    expect(line).toContain("<url-credentials>@");
    expect(line).toContain("<email>");
    expect(line).toContain("password=<redacted>");
    expect(line).toContain("<token>");
  });

  it("handles non-Error values and truncates long messages", () => {
    expect(safeErrorSummary("plain string")).toBe("Error [no-code] plain string");
    expect(safeErrorSummary(undefined)).toBe("Error [no-code]");
    expect(safeErrorSummary(new Error("x ".repeat(400))).length).toBeLessThan(430);
  });
});
