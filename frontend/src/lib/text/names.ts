/**
 * How a student's name is shown in SOLA (greetings, chat, account menu). Display only:
 * the name she typed is stored and sent unchanged.
 *
 * Capitalizes the first letter of each part of the name (after a space or hyphen) and
 * keeps every other character as typed, so "nicole" → "Nicole", "anna-lena" → "Anna-Lena",
 * "mcKenzie" → "McKenzie". Works for any script with upper/lower case ("élodie" → "Élodie",
 * "ölçek", Cyrillic, Greek) and leaves scripts without case (Hebrew, Arabic, CJK) as they are.
 * Extra whitespace is tidied; an empty name becomes null.
 */
export function formatDisplayName(name: string | null | undefined): string | null {
  const tidy = name?.normalize("NFC").trim().replace(/\s+/g, " ");
  if (!tidy) return null;
  return tidy.replace(/(^|[\s-])(\p{Ll})/gu, (_, sep: string, letter: string) => sep + letter.toLocaleUpperCase());
}
