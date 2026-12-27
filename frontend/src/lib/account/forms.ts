import { z } from "zod";

/**
 * Account page forms. The same rules (and copy) are enforced again by the backend
 * (backend/src/auth.ts), so no client can skip them.
 */
export const renameSchema = z.object({
  name: z.string().trim().min(1, "Please tell us your first name.").max(40, "Please use a shorter first name."),
});

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, "Please type your current password."),
    newPassword: z.string().min(8, "Your password needs at least 8 characters.").max(128, "Please use a shorter password."),
    repeatPassword: z.string(),
  })
  .refine((v) => v.newPassword === v.repeatPassword, { message: "The two new passwords don't match.", path: ["repeatPassword"] })
  .refine((v) => v.newPassword !== v.currentPassword, { message: "Please choose a password you haven't used here.", path: ["newPassword"] });

export const deleteAccountSchema = z.object({
  password: z.string().min(1, "Please type your password to confirm."),
});

/** Copy the backend may echo back for these forms. Anything else from it is never shown. */
const OWN_MESSAGES = new Set([
  "Please tell us your first name.",
  "Please use a shorter first name.",
  "Please type your current password.",
  "Please type your password to confirm.",
  "Your password needs at least 8 characters.",
  "Please use a shorter password.",
  "We couldn't delete your photos. Please try again.",
]);

/** Maps a backend error (Better Auth code or message, plus status) to safe, friendly copy. */
export function friendlyAccountError(code: string | undefined, message: string | undefined, status: number): string {
  if (status === 429) return "Too many attempts. Please wait a minute and try again.";
  if (code === "INVALID_PASSWORD" || /invalid password/i.test(message ?? "")) return "That password isn't right.";
  if (code === "PASSWORD_TOO_SHORT") return "Your password needs at least 8 characters.";
  if (code === "PASSWORD_TOO_LONG") return "Please use a shorter password.";
  if (message && OWN_MESSAGES.has(message)) return message;
  return "Something went wrong. Please try again.";
}

/** "2 clothing photos, 1 inspiration look and 3 outfits" (empty parts left out). */
export function deletionSummary({ pieces, inspiration, outfits }: { pieces: number; inspiration: number; outfits: number }): string {
  const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
  const parts = [
    pieces > 0 && plural(pieces, "clothing photo", "clothing photos"),
    inspiration > 0 && plural(inspiration, "inspiration look", "inspiration looks"),
    outfits > 0 && plural(outfits, "outfit", "outfits"),
  ].filter((p): p is string => typeof p === "string");
  if (parts.length === 0) return "";
  return parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`;
}
