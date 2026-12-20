import Link from "next/link";
import { SolaMark } from "./SolaMark";

/** SOLA header lockup: symbol + "SOLA" wordmark + "ATELIER" label, linking home. */
export function Logo() {
  return (
    <Link href="/" aria-label="SOLA home" className="inline-flex items-center gap-2.5">
      <SolaMark className="h-7 w-7 text-on-surface md:h-8 md:w-8" />
      <span className="inline-flex items-baseline gap-2">
        <span className="font-serif text-2xl leading-none tracking-[0.02em] md:text-[28px]">SOLA</span>
        <span className="text-[8px] font-medium tracking-[0.2em] text-secondary">ATELIER</span>
      </span>
    </Link>
  );
}
