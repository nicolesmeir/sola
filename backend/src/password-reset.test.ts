import { describe, expect, it } from "vitest";
import { normalizeEmail, temporaryPassword } from "./password-reset.js";

describe("temporaryPassword", () => {
  it("has the sola-xxxx-xxxx-xxxx shape, without look-alike characters", () => {
    for (let i = 0; i < 200; i++) {
      const pw = temporaryPassword();
      expect(pw).toMatch(/^sola-[a-z2-9]{4}-[a-z2-9]{4}-[a-z2-9]{4}$/);
      expect(pw.slice(5)).not.toMatch(/[01ilo]/);
    }
  });

  it("meets the sign-in password rules (8 to 128 characters)", () => {
    expect(temporaryPassword().length).toBe(19);
  });

  it("is different each time", () => {
    expect(new Set(Array.from({ length: 50 }, () => temporaryPassword())).size).toBe(50);
  });

  it("uses the random source it's given", () => {
    expect(temporaryPassword(() => 0)).toBe("sola-aaaa-aaaa-aaaa");
  });
});

describe("normalizeEmail", () => {
  it("trims and lowercases, like Better Auth stores emails", () => {
    expect(normalizeEmail("  Maya.Cohen@Example.com ")).toBe("maya.cohen@example.com");
  });

  it("rejects anything that isn't an email", () => {
    for (const bad of [undefined, "", "maya", "maya@", "--yes", "a b@example.com"]) {
      expect(normalizeEmail(bad)).toBeNull();
    }
  });
});
