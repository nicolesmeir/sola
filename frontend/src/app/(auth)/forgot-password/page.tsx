import Link from "next/link";
import { Icon } from "@/components/ui/Icon";
import { REPLY_DAYS, TEAM_EMAIL, resetRequestHref } from "@/lib/auth/forgot-password";

export const metadata = { title: "Forgot your password? — SOLA" };

/** Pilot password reset: a request to the team inbox (no automatic emails yet). */
export default function ForgotPasswordPage() {
  return (
    <section className="relative w-full max-w-[420px] overflow-hidden rounded-2xl bg-surface-container-lowest p-7 shadow-[0_24px_48px_-12px_rgba(31,30,29,0.08)] sm:p-9">
      <div
        aria-hidden
        className="pointer-events-none absolute -top-16 -right-16 h-44 w-44 rounded-full bg-blush/25 blur-3xl"
      />
      <div className="relative">
        <p className="label-caps text-on-surface-variant">Access your wardrobe</p>
        <h1 className="mt-2 font-serif text-headline-sm font-normal">Forgot your password?</h1>
        <p className="mt-4 text-body-md text-on-surface-variant">
          No problem. Your wardrobe and style profile stay safe. During the pilot, the SOLA team resets
          passwords by email.
        </p>

        <ol className="mt-6 space-y-4 text-body-md">
          <Step n={1}>
            Email <span className="font-medium break-all">{TEAM_EMAIL}</span>{" "}
            <span className="font-medium">from the email address you signed up with</span>. We only reply to
            that address, so nobody else can take over your account.
          </Step>
          <Step n={2}>
            We&rsquo;ll reply with a temporary password as soon as we can, within {REPLY_DAYS} days at the latest.
            You&rsquo;ll be signed out on every device.
          </Step>
          <Step n={3}>Log in with the temporary password. Don&rsquo;t share it with anyone.</Step>
        </ol>

        <a
          href={resetRequestHref()}
          className="mt-8 flex h-12 w-full items-center justify-center gap-2 rounded-full bg-primary-container text-label-md font-medium text-white transition-colors hover:bg-[#363432]"
        >
          <Icon name="mail" size={16} />
          Email the SOLA team
        </a>
        <p className="mt-3 text-center text-[11px] leading-relaxed text-on-surface-variant">
          We&rsquo;ll never ask for your old password.
        </p>

        <p className="mt-6 text-center text-body-sm">
          <Link href="/login" className="font-medium text-blush-ink underline underline-offset-[3px]">
            Back to log in
          </Link>
        </p>
      </div>
    </section>
  );
}

function Step({ n, children }: { n: number; children: React.ReactNode }) {
  return (
    <li className="flex gap-3">
      <span
        aria-hidden
        className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-blush-wash text-[11px] font-medium"
      >
        {n}
      </span>
      <span>{children}</span>
    </li>
  );
}
