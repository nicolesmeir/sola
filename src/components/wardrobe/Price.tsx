import { formatPrice } from "@/lib/price";

type Props = {
  /** Price in USD; nothing is rendered when null/undefined. */
  price: number | null | undefined;
  className?: string;
};

/** Optional clothing-item price, formatted with a "$" sign (e.g. "$24.50"). */
export function Price({ price, className = "" }: Props) {
  const formatted = formatPrice(price);
  if (!formatted) return null;
  return (
    <span className={`text-sm tabular-nums text-on-surface-variant ${className}`}>
      {formatted}
    </span>
  );
}
