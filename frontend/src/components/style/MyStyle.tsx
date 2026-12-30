"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { analyzeStyle, chooseForAnalysis, removeInspiration, uploadInspiration } from "@/app/onboarding/inspiration/actions";
import { AnalysisChip } from "@/components/inspiration/AnalysisChip";
import { Icon } from "@/components/ui/Icon";
import { takeFiles } from "@/lib/inspiration/resize";
import { chooseStatus, galleryStatus, toggleLook } from "@/lib/inspiration/selection";
import { shrinkPhoto } from "@/lib/inspiration/shrink";
import { answeredQuestions, formatAnalyzedOn, formulaLabel, isLightColor } from "@/lib/style/profile";
import type { QuestionnaireAnswers } from "@/lib/style/questions";
import type { InspirationView, StyleSummary } from "@/lib/types";

const ANTHROPIC_PRIVACY = "https://www.anthropic.com/legal/privacy";

type Latest = InspirationView["latest"];

/**
 * My Style — Stitch `fashion_inspiration_ai_analysis` (moodboard left, analysis right),
 * without the filler (match scores, version labels, shopping-style "pieces needed").
 * Nothing here calls the AI on its own: only "Reanalyze my style" does.
 */
export function MyStyle({ initial, answers }: { initial: InspirationView; answers: QuestionnaireAnswers }) {
  const { min, max } = initial.limits;
  const available = initial.analysisAvailable;
  const [photos, setPhotos] = useState(initial.photos);
  // Every look is analyzed. Only a student with more than 8 from before the 3–8 limit chooses.
  const [analyzed, setAnalyzed] = useState(initial.analyzed);
  const [mustChoose, setMustChoose] = useState(initial.mustChoose);
  const [choosing, setChoosing] = useState(false); // one choice save at a time
  const [latest, setLatest] = useState<Latest>(initial.latest);
  const [left, setLeft] = useState(initial.analysesLeft);
  const justSaved = useSearchParams().get("saved") === "preferences";
  const [status, setStatus] = useState<string | null>(justSaved ? "Your style preferences are saved." : null);
  // Show "saved" once: drop ?saved= from the address so a refresh doesn't repeat it.
  useEffect(() => {
    if (justSaved) window.history.replaceState(null, "", "/style");
  }, [justSaved]);
  const [confirming, setConfirming] = useState<{ key: string; n: number; url: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [analyzing, startAnalyze] = useTransition();
  const input = useRef<HTMLInputElement>(null);

  const busy = uploading || analyzing;
  const full = photos.length >= max;
  // The server says whether the saved analysis still matches the chosen looks and answers.
  const markUpToDate = (upToDate: boolean) => setLatest((l) => (l ? { ...l, upToDate } : l));

  async function addFiles(list: FileList) {
    setError(null);
    setStatus(null);
    const { take, skipped } = takeFiles([...list], photos.length, max);
    if (!take.length) return setError(`You can keep up to ${max} looks. Remove one to add another.`);
    setUploading(true);
    let failed: string | null = null;
    for (const [i, file] of take.entries()) {
      setStatus(`Uploading ${i + 1} of ${take.length}…`);
      const form = new FormData();
      form.append("photo", await shrinkPhoto(file), "look.jpg");
      const res = await uploadInspiration(form);
      if ("error" in res) failed = res.error;
      else {
        setPhotos((p) => [...p, res.photo]);
        setAnalyzed((a) => [...a, res.photo.key]); // every look is analyzed
        markUpToDate(res.upToDate);
      }
    }
    setUploading(false);
    setStatus(failed ? null : "Look added to your analysis. Reanalyze your style to include it.");
    if (failed) setError(failed);
    else if (skipped) setError(`Only ${max} looks fit, so ${skipped} ${skipped === 1 ? "photo was" : "photos were"} left out.`);
  }

  async function remove(key: string, n: number) {
    setError(null);
    setStatus(null);
    const res = await removeInspiration(key);
    if ("error" in res) return setError(res.error);
    setPhotos((p) => p.filter((x) => x.key !== key));
    markUpToDate(res.upToDate);
    setAnalyzed(res.analyzed);
    setMustChoose(res.mustChoose);
    setStatus(`Look ${n} deleted.`);
  }

  async function toggle(key: string) {
    setError(null);
    setStatus(null);
    const next = toggleLook(analyzed, key, photos.map((p) => p.key), max);
    if (!next) return;
    const before = analyzed;
    setAnalyzed(next); // instant; put back if the backend says no
    setChoosing(true);
    const res = await chooseForAnalysis(next).finally(() => setChoosing(false));
    if ("error" in res) {
      setAnalyzed(before);
      return setError(res.error);
    }
    setAnalyzed(res.analyzed);
    setMustChoose(res.mustChoose);
    markUpToDate(res.upToDate);
  }

  function analyze() {
    setError(null);
    setStatus(null);
    startAnalyze(async () => {
      const res = await analyzeStyle();
      if (res.analysesLeft !== undefined) setLeft(res.analysesLeft);
      if ("error" in res) return setError(res.error);
      setLatest({ summary: res.summary, upToDate: true, analyzedAt: res.reused ? (latest?.analyzedAt ?? null) : new Date().toISOString() });
      setStatus(res.reused ? "Your style analysis is already up to date: nothing changed since the last one." : "Your style analysis is updated. Your next outfits will use it.");
    });
  }

  const canAnalyze = available && analyzed.length >= min && !busy && !choosing && left > 0;
  const hint = !available
    ? "Style analysis isn't switched on yet. Your looks and preferences are saved for when it is."
    : photos.length < min
      ? `Add at least ${min} looks to analyze your style (${photos.length} of ${min}).`
      : analyzed.length < min
        ? `Choose at least ${min} looks for the analysis (${analyzed.length} chosen).`
        : `${left} ${left === 1 ? "analysis" : "analyses"} left today`;

  return (
    <div className="mx-auto w-full max-w-[1280px] px-margin-mobile py-space-xl lg:px-margin">
      <header className="max-w-2xl">
        <p className="label-caps inline-flex items-center gap-2 rounded-full border border-blush bg-blush-wash px-3 py-1 tracking-[0.2em] text-on-surface-variant">
          <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-blush-deep" />
          My Style
        </p>
        <h1 className="mt-4 font-serif text-headline-lg-mobile tracking-tight md:text-headline-lg">Your style profile</h1>
        <p className="mt-3 text-body-md font-light text-on-surface-variant md:text-body-lg">
          Your aesthetic, colors and outfit formulas, built from your inspiration looks and style answers. SOLA&apos;s stylist
          uses them for every outfit.
        </p>
      </header>

      {/* Phones show the analysis first, so the gallery is far down: a shortcut to it. */}
      <a
        href="#inspiration-looks"
        onClick={(e) => {
          e.preventDefault();
          const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
          document.getElementById("inspiration-looks")?.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
          document.getElementById("looks-title")?.focus({ preventScroll: true });
        }}
        className="label-caps mt-space-md inline-flex h-10 items-center gap-2 rounded-full border border-blush bg-surface-bright px-4 text-on-surface transition-colors hover:bg-blush-wash lg:hidden"
      >
        <Icon name="photo_library" size={16} className="text-blush-deep" />
        Manage inspiration looks
        <span className="text-on-surface-variant normal-case tracking-normal">
          ({photos.length}/{max})
        </span>
      </a>

      <div aria-live="polite" className="mt-space-md min-h-6 text-body-sm text-on-surface-variant">
        {analyzing ? "SOLA is studying your looks…" : status}
      </div>
      {error && (
        <p role="alert" className="text-body-sm text-error">
          {error}
        </p>
      )}

      <div className="mt-space-md grid gap-space-lg lg:grid-cols-12 lg:gap-space-xl">
        {/* Analysis (first on phones: it's what students come here for) */}
        <section aria-labelledby="analysis-title" className="lg:order-2 lg:col-span-7">
          <div className="rounded-2xl border border-surface-variant bg-surface-container-low p-6 md:p-8">
            {latest ? <Analysis latest={latest} /> : <EmptyAnalysis photos={photos.length} min={min} />}

            <div className="mt-space-lg flex flex-col gap-3 border-t border-surface-variant pt-space-lg sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="text-body-sm text-on-surface-variant">{hint}</p>
                {latest?.upToDate && available && analyzed.length >= min && (
                  <p className="text-body-sm text-on-surface-variant">Up to date with your current looks and answers.</p>
                )}
              </div>
              <button
                type="button"
                onClick={analyze}
                disabled={!canAnalyze}
                className="label-caps inline-flex h-12 shrink-0 items-center justify-center gap-2 rounded-full bg-primary-container px-7 text-white transition-colors hover:bg-[#363432] disabled:opacity-50"
              >
                <Icon name="auto_awesome" size={16} />
                {analyzing ? "Analyzing…" : latest ? "Reanalyze my style" : "Analyze my style"}
              </button>
            </div>
            <p className="mt-3 text-body-sm text-on-surface-variant">
              When you choose to analyze, SOLA sends your inspiration looks and your style answers to Anthropic,
              our AI provider (Claude).{" "}
              <a href={ANTHROPIC_PRIVACY} target="_blank" rel="noopener noreferrer" className="underline underline-offset-4 hover:text-blush-ink">
                Anthropic&apos;s privacy policy
              </a>
            </p>
          </div>

          <Preferences answers={answers} />
        </section>

        {/* Inspiration gallery */}
        <section id="inspiration-looks" aria-labelledby="looks-title" className="scroll-mt-24 lg:order-1 lg:col-span-5">
          <div className="flex items-baseline justify-between">
            <h2 id="looks-title" tabIndex={-1} className="label-caps text-on-surface outline-none">
              Inspiration looks
            </h2>
            <p className="label-caps text-on-surface-variant">
              {photos.length} / {max}
            </p>
          </div>
          <p className="mt-1 text-body-sm text-on-surface-variant">
            {mustChoose ? chooseStatus(analyzed.length, photos.length, { min, max }) : galleryStatus(photos.length, { min, max })}
          </p>

          <div className="mt-4 flex flex-col items-center rounded-2xl border border-dashed border-outline-variant bg-surface-container-lowest px-6 py-space-lg text-center">
            <span aria-hidden="true" className="flex h-12 w-12 items-center justify-center rounded-full bg-surface-container text-on-surface-variant">
              <Icon name="add_photo_alternate" size={22} />
            </span>
            <p className="mt-3 text-body-md text-on-surface">
              {full ? `You have ${max} looks, the most SOLA uses. Delete one to add another.` : "Add moodboard images or street-style looks you love."}
            </p>
            <p className="mt-1 text-body-sm text-on-surface-variant">JPG, PNG or WebP · up to 8 MB each</p>
            <input
              ref={input}
              id="style-inspiration-files"
              type="file"
              accept="image/jpeg,image/png,image/webp"
              multiple
              className="sr-only"
              disabled={busy || full}
              onChange={(e) => {
                if (e.target.files?.length) void addFiles(e.target.files);
                e.target.value = "";
              }}
            />
            <label
              htmlFor="style-inspiration-files"
              className={`label-caps mt-5 inline-flex h-11 cursor-pointer items-center gap-2 rounded-full border border-blush bg-surface-bright px-6 text-on-surface transition-colors hover:bg-blush-wash ${
                busy || full ? "pointer-events-none opacity-50" : ""
              }`}
            >
              <Icon name="upload" size={16} /> Add inspiration
            </label>
          </div>

          {photos.length > 0 ? (
            <ul className="mt-4 grid grid-cols-2 gap-3 md:gap-4">
              {photos.map((p, i) => (
                <li key={p.key} className="relative aspect-[3/4] overflow-hidden rounded-xl bg-surface-container-low shadow-sm">
                  {/* Private photo from SOLA's own /photos route (session and owner checked); next/image would add another proxy. */}
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={p.url}
                    alt={`Inspiration look ${i + 1}`}
                    className={`h-full w-full object-cover transition-opacity ${mustChoose && !analyzed.includes(p.key) ? "opacity-55" : ""}`}
                  />
                  <span className="label-caps absolute top-2 left-2 rounded-full bg-surface-bright/90 px-2 py-0.5 text-on-surface">
                    Look {String(i + 1).padStart(2, "0")}
                  </span>
                  <button
                    type="button"
                    onClick={() => setConfirming({ key: p.key, n: i + 1, url: p.url })}
                    disabled={busy}
                    aria-label={`Delete look ${i + 1}`}
                    className="absolute top-2 right-2 flex h-9 w-9 items-center justify-center rounded-full bg-surface-bright/90 text-on-surface shadow-sm transition-colors hover:bg-blush-wash disabled:opacity-50"
                  >
                    <Icon name="delete" size={18} />
                  </button>
                  {mustChoose && (
                    <AnalysisChip
                      n={i + 1}
                      chosen={analyzed.includes(p.key)}
                      full={analyzed.length >= max}
                      busy={busy || choosing}
                      onToggle={() => void toggle(p.key)}
                    />
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-4 text-center text-body-sm text-on-surface-variant">No inspiration looks yet.</p>
          )}
          <p className="mt-4 text-body-sm text-on-surface-variant">
            <Icon name="lock" size={14} className="mr-1 align-[-2px]" />
            Your photos stay private to your account and are never shown to other students.
          </p>
        </section>
      </div>
      {confirming && (
        <ConfirmDelete
          look={confirming}
          hasAnalysis={latest !== null}
          onCancel={() => setConfirming(null)}
          onConfirm={() => {
            const { key, n } = confirming;
            setConfirming(null);
            void remove(key, n);
          }}
        />
      )}
    </div>
  );
}

/** "Delete this look?" A native modal dialog: focus stays inside, Esc cancels. */
function ConfirmDelete({
  look,
  hasAnalysis,
  onCancel,
  onConfirm,
}: {
  look: { n: number; url: string };
  hasAnalysis: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
    return () => dialog?.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-labelledby="delete-look-title"
      aria-describedby="delete-look-text"
      onCancel={(e) => {
        e.preventDefault();
        onCancel();
      }}
      className="m-auto w-[min(26rem,calc(100vw-2.5rem))] rounded-2xl border border-surface-variant bg-surface-bright p-6 text-on-surface shadow-[0_24px_48px_-12px_rgba(31,30,29,0.25)] backdrop:bg-primary/40 backdrop:backdrop-blur-[2px]"
    >
      <div className="flex items-start gap-4">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={look.url} alt="" className="h-20 w-15 shrink-0 rounded-lg object-cover" />
        <div>
          <h2 id="delete-look-title" className="font-serif text-headline-sm">
            Delete look {look.n}?
          </h2>
          <p id="delete-look-text" className="mt-2 text-body-sm text-on-surface-variant">
            The photo is removed from SOLA for good.
            {hasAnalysis ? " Your style analysis stays until you reanalyze." : ""}
          </p>
        </div>
      </div>
      <div className="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
        <button
          type="button"
          autoFocus
          onClick={onCancel}
          className="label-caps inline-flex h-11 items-center justify-center rounded-full border border-blush px-6 text-on-surface transition-colors hover:bg-blush-wash"
        >
          Keep it
        </button>
        <button
          type="button"
          onClick={onConfirm}
          className="label-caps inline-flex h-11 items-center justify-center gap-2 rounded-full bg-primary-container px-6 text-white transition-colors hover:bg-[#363432]"
        >
          <Icon name="delete" size={16} /> Delete look
        </button>
      </div>
    </dialog>
  );
}

function Analysis({ latest }: { latest: NonNullable<Latest> }) {
  const { summary } = latest;
  const on = formatAnalyzedOn(latest.analyzedAt);
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="label-caps flex items-center gap-2 text-on-surface-variant">
          <Icon name="auto_awesome" size={16} className="text-blush-deep" /> Your personal aesthetic
        </p>
        {latest.upToDate ? (
          on && <p className="text-body-sm text-on-surface-variant">Analyzed {on}</p>
        ) : (
          <p className="label-caps rounded-full bg-blush-wash px-2.5 py-1 text-blush-ink">Out of date</p>
        )}
      </div>
      <h2 id="analysis-title" className="mt-3 font-serif text-headline-sm md:text-headline-md">
        {summary.aesthetic}
      </h2>
      {!latest.upToDate && (
        <p className="mt-3 rounded-xl border border-blush/60 bg-blush-wash/60 px-4 py-3 text-body-sm text-on-surface">
          You&apos;ve changed your looks or preferences since this analysis{on ? ` (${on})` : ""}. Reanalyze to update it. Until
          then, SOLA follows your updated preferences first.
        </p>
      )}

      <div className="mt-space-md rounded-xl bg-surface-container-lowest p-5">
        <h3 className="label-caps flex items-center gap-2 text-on-surface">
          <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-blush-deep" /> Style summary
        </h3>
        <p className="mt-2 text-body-md leading-relaxed font-light text-on-surface md:text-body-lg">{summary.summary}</p>
      </div>

      <Palette palette={summary.palette} />
      <Formulas formulas={summary.key_formulas} />
    </>
  );
}

function Palette({ palette }: { palette: StyleSummary["palette"] }) {
  return (
    <div className="mt-space-lg">
      <div className="flex items-baseline justify-between">
        <h3 className="label-caps text-on-surface">Your color palette</h3>
        <p className="text-body-sm text-on-surface-variant">{palette.length} colors</p>
      </div>
      <div aria-hidden="true" className="mt-3 flex h-3 overflow-hidden rounded-full border border-surface-variant">
        {palette.map((c) => (
          <span key={c.hex + c.name} className="flex-1" style={{ background: c.hex }} />
        ))}
      </div>
      <ul className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
        {palette.map((c) => (
          <li key={c.hex + c.name} className="flex flex-col items-start gap-2 rounded-xl bg-surface-container-lowest p-3 sm:flex-row sm:items-center sm:gap-3">
            <span
              aria-hidden="true"
              className={`h-10 w-10 shrink-0 rounded-full shadow-inner ${isLightColor(c.hex) ? "border border-outline-variant" : ""}`}
              style={{ background: c.hex }}
            />
            <span className="min-w-0">
              <span lang="en" className="block text-body-md hyphens-auto text-on-surface">{c.name}</span>
              <span className="block text-body-sm text-on-surface-variant uppercase">{c.hex}</span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Formulas({ formulas }: { formulas: string[] }) {
  return (
    <div className="mt-space-lg">
      <h3 className="label-caps text-on-surface">Your outfit formulas</h3>
      <ul className="mt-3 space-y-3">
        {formulas.map((f, i) => (
          <li key={f} className="flex gap-3 rounded-xl bg-surface-container-lowest p-4">
            <Icon name="check_circle" size={18} className="mt-0.5 text-blush-deep" />
            <p className="text-body-md text-on-surface">
              <span className="font-semibold">{formulaLabel(i)}:</span> {f}
            </p>
          </li>
        ))}
      </ul>
    </div>
  );
}

function EmptyAnalysis({ photos, min }: { photos: number; min: number }) {
  return (
    <div className="py-space-md text-center">
      <span aria-hidden="true" className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-blush-wash text-blush-ink">
        <Icon name="palette" size={26} />
      </span>
      <h2 id="analysis-title" className="mt-4 font-serif text-headline-sm">
        Your style analysis is waiting
      </h2>
      <p className="mx-auto mt-3 max-w-md text-body-md font-light text-on-surface-variant">
        {photos < min
          ? `Add at least ${min} inspiration looks, then analyze them to discover your aesthetic, color palette and outfit formulas.`
          : "Analyze your looks to discover your aesthetic, color palette and outfit formulas."}{" "}
        Until then, SOLA styles you from your style preferences.
      </p>
    </div>
  );
}

function Preferences({ answers }: { answers: QuestionnaireAnswers }) {
  return (
    <section aria-labelledby="prefs-title" className="mt-space-lg rounded-2xl border border-surface-variant bg-surface-container-lowest p-6 md:p-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="prefs-title" className="font-serif text-headline-sm">
          Style preferences
        </h2>
        <Link
          href="/style/preferences"
          className="label-caps inline-flex h-10 items-center gap-2 rounded-full border border-blush px-5 text-on-surface transition-colors hover:bg-blush-wash"
        >
          <Icon name="edit" size={16} /> Edit preferences
        </Link>
      </div>
      <dl className="mt-space-md divide-y divide-surface-variant">
        {answeredQuestions(answers).map(({ question, picked }) => (
          <div key={question.id} className="grid gap-2 py-4 sm:grid-cols-3 sm:gap-4">
            <dt className="label-caps text-on-surface-variant">{question.eyebrow}</dt>
            <dd className="flex flex-wrap gap-2 sm:col-span-2">
              {picked.length ? (
                picked.map((o) => (
                  <span key={o.id} className="inline-flex items-center gap-2 rounded-full border border-blush/70 bg-blush-wash/50 px-3 py-1.5 text-body-sm text-on-surface">
                    {o.swatches && (
                      <span aria-hidden="true" className="flex overflow-hidden rounded-full border border-outline-variant">
                        {o.swatches.map((c) => (
                          <span key={c} className="h-3.5 w-2" style={{ background: c }} />
                        ))}
                      </span>
                    )}
                    {o.label}
                  </span>
                ))
              ) : (
                <span className="text-body-sm text-on-surface-variant">Not answered yet</span>
              )}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
