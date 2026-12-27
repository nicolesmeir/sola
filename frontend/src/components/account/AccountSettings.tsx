"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { changePassword, deleteAccount, renameAccount, type AccountFormState } from "@/app/(app)/account/actions";
import { Icon } from "@/components/ui/Icon";
import { deletionSummary } from "@/lib/account/forms";

type Props = { name: string; email: string; summary: { pieces: number; inspiration: number; outfits: number } };

const card = "mt-6 rounded-2xl border border-surface-variant bg-surface-container-lowest p-6";
const submit =
  "inline-flex h-12 items-center justify-center gap-2 rounded-full px-7 label-caps transition-colors disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-blush-deep";

/** Account page (Stitch Quiet Atelier style): first name, password, delete account. */
export function AccountSettings({ name, email, summary }: Props) {
  return (
    <>
      <DetailsCard name={name} email={email} />
      <PasswordCard />
      <DeleteCard summary={summary} />
    </>
  );
}

function DetailsCard({ name, email }: { name: string; email: string }) {
  const [state, action, pending] = useActionState(renameAccount, undefined);
  return (
    <section aria-labelledby="details-title" className={card}>
      <h2 id="details-title" className="font-serif text-title-editorial">Your details</h2>
      <form action={action} className="mt-5 space-y-5">
        <Field label="First name" name="name" autoComplete="given-name" defaultValue={name} maxLength={40} />
        <div>
          <span className="label-caps text-on-surface-variant" id="email-label">Email</span>
          <p aria-labelledby="email-label" className="mt-2 flex h-12 items-center rounded-lg bg-surface-container px-4 text-body-md text-on-surface-variant">
            {email}
          </p>
          <p className="mt-2 text-body-sm text-on-surface-variant">Your email is how you log in, so it stays the same.</p>
        </div>
        <Feedback state={state} saved="Saved. SOLA will call you by this name." />
        <button type="submit" disabled={pending} className={`${submit} bg-primary-container text-surface-bright hover:bg-[#363432]`}>
          {pending ? "Saving…" : "Save name"}
        </button>
      </form>
    </section>
  );
}

function PasswordCard() {
  const [state, action, pending] = useActionState(changePassword, undefined);
  const formRef = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state?.saved) formRef.current?.reset(); // never keep passwords in the fields
  }, [state]);
  return (
    <section aria-labelledby="password-title" className={card}>
      <h2 id="password-title" className="font-serif text-title-editorial">Password</h2>
      <form ref={formRef} action={action} className="mt-5 space-y-5">
        <Field label="Current password" name="currentPassword" type="password" autoComplete="current-password" />
        <Field label="New password" name="newPassword" type="password" autoComplete="new-password" placeholder="At least 8 characters" />
        <Field label="Repeat new password" name="repeatPassword" type="password" autoComplete="new-password" />
        <Feedback state={state} saved="Password changed. You were signed out on your other devices." />
        <button type="submit" disabled={pending} className={`${submit} border border-primary-container text-primary-container hover:bg-blush-wash`}>
          {pending ? "Changing…" : "Change password"}
        </button>
      </form>
    </section>
  );
}

function DeleteCard({ summary }: Pick<Props, "summary">) {
  const [open, setOpen] = useState(false);
  const what = deletionSummary(summary);
  return (
    <section aria-labelledby="delete-title" className="mt-6 rounded-2xl border border-blush bg-blush-wash p-6">
      <h2 id="delete-title" className="font-serif text-title-editorial text-blush-ink">Delete account</h2>
      <p className="mt-2 text-body-md text-on-surface-variant">
        Removes your photos, wardrobe, style answers and outfits from SOLA for good.
      </p>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={`${submit} mt-5 border border-blush-ink text-blush-ink hover:bg-surface-container-lowest`}
      >
        <Icon name="delete" size={16} /> Delete my account
      </button>
      {open && <DeleteDialog what={what} onClose={() => setOpen(false)} />}
    </section>
  );
}

function DeleteDialog({ what, onClose }: { what: string; onClose: () => void }) {
  const [state, action, pending] = useActionState(deleteAccount, undefined);
  // Native modal dialog: focus trap, Esc to close, backdrop.
  const show = (el: HTMLDialogElement | null) => {
    if (el && !el.open) el.showModal();
  };
  return (
    <dialog
      ref={show}
      onClose={onClose}
      aria-labelledby="confirm-title"
      aria-describedby="confirm-text"
      className="m-auto w-[min(460px,calc(100vw-2rem))] rounded-2xl bg-surface-bright p-0 text-on-surface shadow-xl backdrop:bg-on-surface/40"
    >
      <form action={action} className="space-y-5 p-6">
        <h2 id="confirm-title" className="font-serif text-headline-sm">Delete your account?</h2>
        <p id="confirm-text" className="text-body-md text-on-surface-variant">
          {what ? <>This deletes {what}, </> : <>This deletes </>}
          your style answers and your account. It can&apos;t be undone.
        </p>
        <Field label="Type your password to confirm" name="password" type="password" autoComplete="current-password" />
        <Feedback state={state} />
        <div className="flex flex-col gap-3">
          <button type="submit" disabled={pending} className={`${submit} bg-error text-white hover:bg-on-error-container`}>
            {pending ? "Deleting…" : "Delete everything"}
          </button>
          <button type="button" onClick={onClose} className={`${submit} border border-outline-variant text-on-surface hover:bg-surface-container-low`}>
            Keep my account
          </button>
        </div>
      </form>
    </dialog>
  );
}

function Feedback({ state, saved }: { state: AccountFormState; saved?: string }) {
  if (state?.error)
    return (
      <p role="alert" className="rounded-lg bg-error-container/60 px-4 py-3 text-body-sm text-on-error-container">
        {state.error}
      </p>
    );
  if (state?.saved && saved)
    return (
      <p role="status" className="rounded-lg bg-surface-container-low px-4 py-3 text-body-sm text-on-surface">
        {saved}
      </p>
    );
  return null;
}

function Field({ label, ...input }: { label: string } & React.ComponentProps<"input">) {
  return (
    <label className="block">
      <span className="label-caps text-on-surface-variant">{label}</span>
      <input
        required
        className="mt-2 h-12 w-full rounded-lg border border-transparent bg-surface-container-low px-4 text-body-md outline-none placeholder:text-outline placeholder:italic focus:border-blush-deep focus:ring-1 focus:ring-blush-deep"
        {...input}
      />
    </label>
  );
}
