/** Main app navigation, as in the Stitch screens (AI Stylist / My Wardrobe / My Style). */
export type NavItem = {
  label: string;
  icon: string;
  /** Pages that aren't built yet have no href and are shown as "Soon". */
  href?: string;
};

export const NAV_ITEMS: NavItem[] = [
  { label: "AI Stylist", icon: "auto_awesome", href: "/stylist" },
  { label: "My Wardrobe", icon: "checkroom", href: "/wardrobe" },
  { label: "My Style", icon: "palette" },
];

/** True when `pathname` is the item's page or one of its sub-pages. */
export function isActive(pathname: string, href?: string) {
  if (!href) return false;
  return pathname === href || pathname.startsWith(`${href}/`);
}

/** First letter of the student's name for the avatar, or null to show an icon instead. */
export function initialOf(name: string | null | undefined): string | null {
  const first = name?.trim().match(/\p{L}/u)?.[0];
  return first ? first.toLocaleUpperCase() : null;
}
