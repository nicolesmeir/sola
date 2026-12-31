import { LogoutButton } from "@/components/auth/LogoutButton";
import { Logo } from "@/components/brand/Logo";

const STEPS = ["Style", "Inspiration", "Wardrobe", "Review"];

/** Onboarding chrome: header from the Stitch simplified screens, without app nav, plus Log out. */
export default function OnboardingLayout({ children }: LayoutProps<"/onboarding">) {
  return (
    <div className="flex min-h-svh flex-col">
      <header className="border-b border-surface-variant">
        <div className="mx-auto flex h-20 max-w-[1440px] items-center justify-between px-margin-mobile lg:px-margin">
          <Logo />
          <div className="flex items-center gap-6">
            <p className="label-caps hidden text-on-surface-variant sm:block">
              Style setup · {STEPS.join(" · ")}
            </p>
            <LogoutButton className="label-caps text-on-surface-variant underline-offset-4 hover:text-blush-deep hover:underline" />
          </div>
        </div>
      </header>
      <main id="main" tabIndex={-1} className="outline-none mx-auto w-full max-w-[1440px] flex-1 px-margin-mobile pb-space-xl lg:px-margin">
        {children}
      </main>
    </div>
  );
}
