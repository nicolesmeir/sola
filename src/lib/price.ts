const usd = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
});

/** Formats a price in USD with a dollar sign, e.g. 24.5 → "$24.50". Returns null when unset. */
export function formatPrice(price: number | null | undefined): string | null {
  if (price == null || !Number.isFinite(price) || price < 0) return null;
  return usd.format(price);
}
