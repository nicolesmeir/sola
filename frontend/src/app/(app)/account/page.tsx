import { Suspense } from "react";
import { AccountSettings } from "@/components/account/AccountSettings";
import { backendFetch } from "@/lib/api/backend";
import { requireProfile } from "@/lib/onboarding/guard";

export const metadata = { title: "Account — SOLA" };

type Summary = { pieces: number; inspiration: number; outfits: number };

/** Name, password and account deletion. Open to every signed-in student, set up or not. */
async function Account() {
  const { user, displayName } = await requireProfile();
  const res = await backendFetch("/api/account/summary");
  if (!res.ok) throw new Error(`SOLA backend /api/account/summary failed with ${res.status}`);
  const summary = (await res.json()) as Summary;
  return <AccountSettings name={displayName ?? user.name} email={user.email} summary={summary} />;
}

export default function AccountPage() {
  return (
    <div className="px-margin-mobile py-space-lg lg:px-margin">
      <div className="mx-auto max-w-[640px]">
        <p className="label-caps text-secondary">My account</p>
        <h1 className="mt-2 font-serif text-headline-lg-mobile md:text-headline-md">Account</h1>
        <Suspense fallback={null}>
          <Account />
        </Suspense>
      </div>
    </div>
  );
}
