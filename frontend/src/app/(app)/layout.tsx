import Link from "next/link";
import { Suspense } from "react";
import { AccountMenu } from "@/components/app/AccountMenu";
import { BottomNav, TopNav } from "@/components/app/AppNav";
import { Logo } from "@/components/brand/Logo";
import { Icon } from "@/components/ui/Icon";
import { initialOf } from "@/lib/app/nav";
import { requireProfile, STEP_PATH } from "@/lib/onboarding/guard";

/**
 * Main app shell (Stitch top navigation). Every signed-in user gets it, including students
 * who haven't finished onboarding: they see a Continue setup banner. Outfit generation is
 * gated on a finished onboarding separately. The session is checked server-side here.
 */
export default function AppLayout({ children }: LayoutProps<"/">) {
  return (
    <Suspense
      fallback={
        <ShellFrame>
          <WakingUp />
        </ShellFrame>
      }
    >
      <Shell>{children}</Shell>
    </Suspense>
  );
}

async function Shell({ children }: { children: React.ReactNode }) {
  const { displayName, step, user } = await requireProfile();
  return (
    <ShellFrame account={<AccountMenu initial={initialOf(displayName)} name={displayName} email={user.email} />}>
      {step !== "done" && (
        <div className="border-b border-blush/40 bg-blush-wash">
          <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-x-4 gap-y-1 px-margin-mobile py-3 lg:px-margin">
            <p className="text-body-sm text-on-surface">Finish your style setup to unlock outfits.</p>
            <Link
              href={STEP_PATH[step]}
              className="label-caps inline-flex items-center gap-1.5 text-blush-ink underline-offset-4 hover:underline"
            >
              Continue setup <Icon name="arrow_forward" size={14} />
            </Link>
          </div>
        </div>
      )}
      {children}
    </ShellFrame>
  );
}

function ShellFrame({ account, children }: { account?: React.ReactNode; children?: React.ReactNode }) {
  return (
    <div data-app-shell className="flex min-h-svh flex-col">
      <header className="sticky top-0 z-40 border-b border-surface-variant bg-background/90 backdrop-blur-md">
        <div className="mx-auto flex h-20 max-w-[1440px] items-center justify-between gap-6 px-margin-mobile lg:px-margin">
          <Logo />
          <TopNav />
          <div className="flex h-9 w-9 items-center justify-end">{account}</div>
        </div>
      </header>
      <main id="main" tabIndex={-1} className="flex-1 outline-none">
        {children}
      </main>
      <BottomNav />
    </div>
  );
}

/**
 * Shown while the page waits for the backend, e.g. when SOLA wakes from sleep (up to ~45 s).
 * Fades in only after 1.5 s, so ordinary fast loads don't flash it.
 */
function WakingUp() {
  return (
    <p role="status" className="sola-delayed-fade mx-auto max-w-md px-margin-mobile py-space-2xl text-center text-body-md font-light text-on-surface-variant">
      Getting your atelier ready…
    </p>
  );
}
