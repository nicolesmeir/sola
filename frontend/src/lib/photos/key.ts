/** Photo keys the /photos route accepts: `{wardrobe|inspiration}/{uuid}/{uuid}.jpg` only. */
const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const PHOTO_KEY = new RegExp(`^(wardrobe|inspiration)/${UUID}/${UUID}\\.jpg$`);

export function photoKeyFrom(segments: readonly string[] | undefined): string | null {
  if (!segments || segments.length !== 3) return null;
  const key = segments.join("/");
  return PHOTO_KEY.test(key) ? key : null;
}
