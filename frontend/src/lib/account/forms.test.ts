import { describe, expect, it } from "vitest";
import { changePasswordSchema, deleteAccountSchema, deletionSummary, friendlyAccountError, renameSchema } from "./forms";

describe("renameSchema", () => {
  it("trims the name and needs 1–40 characters", () => {
    expect(renameSchema.parse({ name: "  Noa " }).name).toBe("Noa");
    expect(renameSchema.safeParse({ name: "   " }).success).toBe(false);
    expect(renameSchema.safeParse({ name: "x".repeat(41) }).success).toBe(false);
  });
});

describe("changePasswordSchema", () => {
  const ok = { currentPassword: "old-password-1", newPassword: "new-password-22", repeatPassword: "new-password-22" };

  it("accepts a new password of 8+ characters typed twice", () => {
    expect(changePasswordSchema.safeParse(ok).success).toBe(true);
  });

  it("refuses a short password, a mismatch, or the same password again", () => {
    const issue = (v: object) => changePasswordSchema.safeParse({ ...ok, ...v }).error?.issues[0].message;
    expect(issue({ newPassword: "short", repeatPassword: "short" })).toBe("Your password needs at least 8 characters.");
    expect(issue({ repeatPassword: "new-password-23" })).toBe("The two new passwords don't match.");
    expect(issue({ newPassword: "old-password-1", repeatPassword: "old-password-1" })).toBe("Please choose a password you haven't used here.");
    expect(issue({ currentPassword: "" })).toBe("Please type your current password.");
  });
});

describe("deleteAccountSchema", () => {
  it("needs the password", () => {
    expect(deleteAccountSchema.safeParse({ password: "" }).success).toBe(false);
    expect(deleteAccountSchema.safeParse({ password: "anything" }).success).toBe(true);
  });
});

describe("friendlyAccountError", () => {
  it("explains a wrong password and rate limits", () => {
    expect(friendlyAccountError("INVALID_PASSWORD", "Invalid password", 400)).toBe("That password isn't right.");
    expect(friendlyAccountError(undefined, undefined, 429)).toBe("Too many attempts. Please wait a minute and try again.");
  });

  it("shows the form's own copy but never other backend details", () => {
    expect(friendlyAccountError(undefined, "Please tell us your first name.", 400)).toBe("Please tell us your first name.");
    expect(friendlyAccountError(undefined, "relation \"user\" does not exist", 500)).toBe("Something went wrong. Please try again.");
  });
});

describe("deletionSummary", () => {
  it("lists what will be deleted, in plain words", () => {
    expect(deletionSummary({ pieces: 12, inspiration: 6, outfits: 3 })).toBe("12 clothing photos, 6 inspiration looks and 3 outfits");
    expect(deletionSummary({ pieces: 1, inspiration: 0, outfits: 1 })).toBe("1 clothing photo and 1 outfit");
    expect(deletionSummary({ pieces: 0, inspiration: 0, outfits: 0 })).toBe("");
  });
});
