import { describe, expect, it } from "vitest";
import { credentialsSchema, friendlyAuthError, signupSchema } from "./auth";

const firstError = (r: { success: boolean; error?: { issues: { message: string }[] } }) =>
  r.success ? null : r.error!.issues[0].message;

describe("credentialsSchema", () => {
  it("accepts a valid email and 8+ character password", () => {
    expect(credentialsSchema.safeParse({ email: "maya@uni.ac.il", password: "12345678" }).success).toBe(true);
  });

  it("rejects a bad email with friendly copy", () => {
    expect(firstError(credentialsSchema.safeParse({ email: "maya", password: "12345678" }))).toBe(
      "Please enter a valid email address.",
    );
  });

  it("rejects short passwords", () => {
    expect(firstError(credentialsSchema.safeParse({ email: "maya@uni.ac.il", password: "1234567" }))).toBe(
      "Your password needs at least 8 characters.",
    );
  });
});

describe("signupSchema", () => {
  const base = { email: "maya@uni.ac.il", password: "12345678" };

  it("requires a first name", () => {
    expect(firstError(signupSchema.safeParse({ ...base, name: "   " }))).toBe("Please tell us your first name.");
  });

  it("trims the name", () => {
    const r = signupSchema.safeParse({ ...base, name: "  Maya " });
    expect(r.success && r.data.name).toBe("Maya");
  });

  it("caps the name at 40 characters", () => {
    expect(signupSchema.safeParse({ ...base, name: "a".repeat(41) }).success).toBe(false);
  });
});

describe("friendlyAuthError", () => {
  it("maps known provider messages", () => {
    expect(friendlyAuthError("Invalid login credentials")).toBe("That email and password don't match.");
    expect(friendlyAuthError("User already registered")).toMatch(/already exists/);
    expect(friendlyAuthError("Email not confirmed")).toMatch(/confirm your email/);
  });

  it("maps Better Auth error codes", () => {
    expect(friendlyAuthError("INVALID_EMAIL_OR_PASSWORD", 401)).toBe("That email and password don't match.");
    expect(friendlyAuthError("USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL", 422)).toMatch(/already exists/);
  });

  it("explains rate limiting", () => {
    expect(friendlyAuthError("", 429)).toMatch(/Too many attempts/);
  });

  it("passes through only the form's own validation copy", () => {
    expect(friendlyAuthError("Please tell us your first name.", 400)).toBe("Please tell us your first name.");
    expect(friendlyAuthError("relation \"user\" does not exist", 500)).toBe("Something went wrong. Please try again.");
  });

  it("never leaks unknown provider messages to the user", () => {
    expect(friendlyAuthError("connect ECONNREFUSED 10.0.0.5:5432")).toBe("Something went wrong. Please try again.");
  });
});
