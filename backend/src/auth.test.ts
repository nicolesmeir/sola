import { describe, expect, it } from "vitest";
import { changePasswordSchema, deleteAccountSchema, renameSchema } from "./auth.js";

describe("Account page rules (backend)", () => {
  it("rename: trims, 1–40 characters, and nothing but the name", () => {
    expect(renameSchema.parse({ name: " Noa " })).toEqual({ name: "Noa" });
    expect(renameSchema.safeParse({ name: "" }).success).toBe(false);
    expect(renameSchema.safeParse({ name: "x".repeat(41) }).success).toBe(false);
    expect(renameSchema.safeParse({ name: "Noa", image: "https://example.com/a.png" }).success).toBe(false);
  });

  it("change password: sign-up rules for the new one, and the client can't choose to keep other sessions", () => {
    expect(changePasswordSchema.safeParse({ currentPassword: "old-password-1", newPassword: "new-password-22" }).success).toBe(true);
    expect(changePasswordSchema.safeParse({ currentPassword: "old-password-1", newPassword: "short" }).success).toBe(false);
    expect(
      changePasswordSchema.safeParse({ currentPassword: "old-password-1", newPassword: "new-password-22", revokeOtherSessions: false }).success,
    ).toBe(false);
  });

  it("delete account: the password is required, and nothing else is accepted", () => {
    expect(deleteAccountSchema.safeParse({}).success).toBe(false);
    expect(deleteAccountSchema.safeParse({ password: "" }).success).toBe(false);
    expect(deleteAccountSchema.safeParse({ password: "secret-1", token: "x" }).success).toBe(false);
    expect(deleteAccountSchema.safeParse({ password: "secret-1" }).success).toBe(true);
  });
});
