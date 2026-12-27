import { ButtonLink } from "@/components/ui/Button";
import { Logo } from "@/components/brand/Logo";

export const metadata = { title: "Account deleted — SOLA" };

/** Where a student lands after deleting her account (she is signed out by then). */
export default function AccountDeletedPage() {
  return (
    <div className="mx-auto flex w-full max-w-[1480px] flex-1 flex-col px-[22px] py-7 md:px-[42px] md:py-[42px] lg:px-[68px] lg:py-12">
      <header>
        <Logo />
      </header>
      <main id="main" tabIndex={-1} className="mx-auto w-full max-w-[520px] py-16 text-center outline-none">
        <h1 className="font-serif text-headline-lg-mobile md:text-headline-md">Your account has been deleted</h1>
        <p className="mt-4 text-body-md text-on-surface-variant">
          Your photos, wardrobe, style answers and outfits are gone from SOLA. Thank you for trying it.
        </p>
        <ButtonLink href="/" variant="outline" className="mt-8">
          Back to SOLA
        </ButtonLink>
      </main>
    </div>
  );
}
