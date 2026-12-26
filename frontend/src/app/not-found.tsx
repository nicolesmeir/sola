import Link from "next/link";
import { Logo } from "@/components/brand/Logo";
import { Icon } from "@/components/ui/Icon";

export const metadata = { title: "Page not found — SOLA" };

/** Shown for any URL that doesn't exist (HTTP 404), in place of Next's default page. */
export default function NotFound() {
  return (
    <div className="mx-auto flex w-full max-w-[1480px] flex-1 flex-col px-[22px] py-7 md:px-[42px] md:py-[42px] lg:px-[68px] lg:py-12">
      <header>
        <Logo />
      </header>

      <main
        id="main"
        tabIndex={-1}
        className="mx-auto flex w-full max-w-md flex-1 flex-col items-center justify-center py-space-2xl text-center outline-none"
      >
        <p className="label-caps tracking-widest text-blush-deep">Error 404</p>
        <h1 className="mt-4 font-serif text-headline-lg-mobile md:text-headline-md">
          This piece isn&apos;t in the wardrobe
        </h1>
        <p className="mt-4 text-body-md font-light text-on-surface-variant">
          The page you&apos;re looking for doesn&apos;t exist or has moved. Let&apos;s get you back to styling.
        </p>
        <Link
          href="/"
          className="label-caps mt-space-lg inline-flex h-12 items-center gap-2 rounded-full bg-primary-container px-7 text-white transition-colors hover:bg-[#363432]"
        >
          Back to SOLA <Icon name="arrow_forward" size={16} />
        </Link>
      </main>
    </div>
  );
}
