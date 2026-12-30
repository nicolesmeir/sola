"use client";

import { useActionState, useRef, useState, useTransition } from "react";
import { Icon } from "@/components/ui/Icon";
import { analyzeStyle, chooseForAnalysis, completeInspiration, removeInspiration, uploadInspiration } from "@/app/onboarding/inspiration/actions";
import { AnalysisChip } from "@/components/inspiration/AnalysisChip";
import { skipAnalysis } from "@/app/onboarding/wardrobe/actions";
import { shrinkPhoto } from "@/lib/inspiration/shrink";
import { takeFiles } from "@/lib/inspiration/resize";
import { chooseStatus, galleryStatus, toggleLook } from "@/lib/inspiration/selection";
import type { InspirationView, StyleSummary } from "@/lib/types";

const ANTHROPIC_PRIVACY = "https://www.anthropic.com/legal/privacy";

/** Onboarding step 2 — Stitch `fashion_inspiration_upload_simplified`, without the filler. */
export function InspirationUpload({ initial }: { initial: InspirationView }) {
  const { min, max } = initial.limits;
  const [photos, setPhotos] = useState(initial.photos);
  // Every look is analyzed. Only a student with more than 8 from before the 3–8 limit chooses.
  const [analyzed, setAnalyzed] = useState(initial.analyzed);
  const [mustChoose, setMustChoose] = useState(initial.mustChoose);
  const [choosing, setChoosing] = useState(false); // one choice save at a time
  const [summary, setSummary] = useState<StyleSummary | null>(initial.summary);
  const [left, setLeft] = useState(initial.analysesLeft);
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [analyzing, startAnalyze] = useTransition();
  const [continued, continueAction, continuing] = useActionState(completeInspiration, null);
  const [skipped, skipAction, skipping] = useActionState(skipAnalysis, null);
  const available = initial.analysisAvailable;
  const [dragging, setDragging] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  const busy = uploading || analyzing || continuing || skipping;
  const full = photos.length >= max;

  async function addFiles(list: FileList | File[]) {
    setError(null);
    const { take, skipped } = takeFiles([...list], photos.length, max);
    if (!take.length) return setError(`You can add up to ${max} looks. Remove one to add another.`);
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
        setSummary(null); // a new look needs a new analysis
      }
    }
    setUploading(false);
    setStatus(null);
    if (failed) setError(failed);
    else if (skipped) setError(`Only ${max} looks fit, so ${skipped} ${skipped === 1 ? "photo was" : "photos were"} left out.`);
  }

  async function remove(key: string) {
    setError(null);
    const res = await removeInspiration(key);
    if ("error" in res) return setError(res.error);
    setPhotos((p) => p.filter((x) => x.key !== key));
    if (!res.upToDate) setSummary(null);
    setAnalyzed(res.analyzed);
    setMustChoose(res.mustChoose);
  }

  async function toggle(key: string) {
    setError(null);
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
    if (!res.upToDate) setSummary(null);
  }

  function analyze() {
    setError(null);
    startAnalyze(async () => {
      const res = await analyzeStyle();
      if (res.analysesLeft !== undefined) setLeft(res.analysesLeft);
      if ("error" in res) setError(res.error);
      else setSummary(res.summary);
    });
  }

  return (
    <div className="mx-auto max-w-[880px] pt-space-lg">
      <header className="mx-auto max-w-2xl text-center">
        <p className="label-caps flex items-center justify-center gap-3 text-secondary">
          <span aria-hidden="true" className="h-px w-6 bg-secondary/50" />
          Visual calibration
          <span aria-hidden="true" className="h-px w-6 bg-secondary/50" />
        </p>
        <h1 className="mt-4 font-serif text-headline-lg-mobile md:text-headline-lg">Show SOLA Your Style</h1>
        <p className="mt-3 text-body-md font-light text-on-surface-variant">
          Upload {min} to {max} moodboard images or street-style looks that inspire you. SOLA analyzes all of them.
        </p>
      </header>

      {/* Dropzone */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          if (!busy && !full) void addFiles(e.dataTransfer.files);
        }}
        className={`mt-space-lg flex flex-col items-center rounded-2xl border border-dashed px-6 py-space-lg text-center transition-colors ${
          dragging ? "border-blush-deep bg-blush-wash" : "border-outline-variant bg-surface-container-lowest"
        }`}
      >
        <span aria-hidden="true" className="flex h-12 w-12 items-center justify-center rounded-full bg-surface-container text-on-surface-variant">
          <Icon name="add_photo_alternate" size={22} />
        </span>
        <p className="mt-4 text-body-md text-on-surface">
          <span className="hidden md:inline">Drop your inspiration images here, or browse files</span>
          <span className="md:hidden">Choose looks from your photos</span>
        </p>
        <p className="mt-1 text-body-sm text-on-surface-variant">JPG, PNG or WebP · up to 8 MB each</p>
        <input
          ref={input}
          id="inspiration-files"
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
          htmlFor="inspiration-files"
          className={`label-caps mt-6 inline-flex h-12 cursor-pointer items-center gap-2 rounded-full border border-blush bg-surface-bright px-7 text-on-surface transition-colors hover:bg-blush-wash ${
            busy || full ? "pointer-events-none opacity-50" : ""
          }`}
        >
          <Icon name="upload" size={16} /> Upload inspiration images
        </label>
      </div>

      <p className="mt-4 text-center text-body-sm text-on-surface-variant">
        <Icon name="lock" size={14} className="mr-1 align-[-2px]" />
        Your photos stay private to your account and are never shown to other students.
      </p>

      {/* Uploaded looks */}
      {photos.length > 0 && (
        <section aria-labelledby="looks-title" className="mt-space-lg">
          <div className="flex items-center justify-between">
            <div>
              <h2 id="looks-title" className="label-caps text-on-surface">
                Uploaded inspiration ({photos.length} {photos.length === 1 ? "look" : "looks"})
              </h2>
              <p className="mt-1 text-body-sm text-on-surface-variant">
                {mustChoose ? chooseStatus(analyzed.length, photos.length, { min, max }) : galleryStatus(photos.length, { min, max })}
              </p>
            </div>
            {summary && (
              <p className="label-caps flex items-center gap-1.5 text-blush-ink">
                <Icon name="check_circle" size={14} /> Analysis complete
              </p>
            )}
          </div>
          <ul className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4 md:gap-5">
            {photos.map((p, i) => (
              <li key={p.key} className="group relative aspect-[3/4] overflow-hidden rounded-xl bg-surface-container-low shadow-sm">
                {/* Private photo from SOLA's own /photos route (session and owner checked); next/image would add another proxy. */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={p.url}
                  alt={`Inspiration look ${i + 1}`}
                  className={`h-full w-full object-cover transition-opacity ${mustChoose && !analyzed.includes(p.key) ? "opacity-55" : ""}`}
                />
                <span className="label-caps absolute top-2 left-2 rounded-md bg-surface-bright/90 px-2 py-1 text-on-surface">
                  {String(i + 1).padStart(2, "0")}
                </span>
                {mustChoose && (
                  <AnalysisChip
                    n={i + 1}
                    chosen={analyzed.includes(p.key)}
                    full={analyzed.length >= max}
                    busy={busy || choosing}
                    onToggle={() => void toggle(p.key)}
                  />
                )}
                <button
                  type="button"
                  onClick={() => void remove(p.key)}
                  disabled={busy}
                  aria-label={`Remove look ${i + 1}`}
                  className="absolute top-2 right-2 flex h-9 w-9 items-center justify-center rounded-full bg-surface-bright/90 text-on-surface shadow-sm transition-colors hover:bg-blush-wash disabled:opacity-50"
                >
                  <Icon name="close" size={18} />
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div aria-live="polite" className="mt-6 min-h-6 text-center text-body-sm text-on-surface-variant">
        {status ?? (analyzing ? "SOLA is studying your looks…" : null)}
      </div>
      {(error ?? continued?.error) && (
        <p role="alert" className="text-center text-body-sm text-error">
          {error ?? continued?.error}
        </p>
      )}

      {summary ? (
        <SummaryCard summary={summary} />
      ) : (
        <div className="mt-space-md flex flex-col items-center gap-3 text-center">
          <button
            type="button"
            onClick={analyze}
            disabled={busy || choosing || analyzed.length < min || !available}
            className="label-caps inline-flex h-12 items-center gap-2 rounded-full bg-primary-container px-7 text-white transition-colors hover:bg-[#363432] disabled:opacity-50"
          >
            <Icon name="auto_awesome" size={16} />
            {analyzing ? "Analyzing…" : "Analyze my style"}
          </button>
          <p className="text-body-sm text-on-surface-variant">
            {!available
              ? "Style analysis isn't switched on yet."
              : photos.length < min
                ? `Add at least ${min} looks to analyze your style.`
                : analyzed.length < min
                  ? `Choose at least ${min} looks for the analysis.`
                  : `${left} ${left === 1 ? "analysis" : "analyses"} left today`}
          </p>
          <p className="max-w-xl text-body-sm text-on-surface-variant">
            To create your style summary, SOLA sends your inspiration looks and your style answers to
            Anthropic, our AI provider (Claude).{" "}
            <a href={ANTHROPIC_PRIVACY} target="_blank" rel="noopener noreferrer" className="underline underline-offset-4 hover:text-blush-ink">
              Anthropic&apos;s privacy policy
            </a>
          </p>
          <form action={skipAction} className="mt-space-md flex flex-col items-center gap-2 border-t border-surface-variant pt-space-md">
            <p className="max-w-xl text-body-sm text-on-surface-variant">
              {available
                ? "Prefer to do this later? Continue now and come back to analyze your style any time. Until then, SOLA styles you from your questionnaire answers."
                : "You can continue now and come back to analyze your style once it's available. Until then, SOLA styles you from your questionnaire answers."}
            </p>
            {skipped?.error && (
              <p role="alert" className="text-body-sm text-error">
                {skipped.error}
              </p>
            )}
            <button
              type="submit"
              disabled={busy || skipping}
              className="label-caps inline-flex h-12 items-center gap-2 rounded-full border border-blush px-7 text-on-surface transition-colors hover:bg-blush-wash disabled:opacity-50"
            >
              {skipping ? "Saving…" : "Continue without analysis for now"}
              {!skipping && <Icon name="arrow_forward" size={16} />}
            </button>
          </form>
        </div>
      )}

      {summary && (
        <form action={continueAction} className="mt-space-lg flex justify-end">
          <button
            type="submit"
            disabled={busy}
            className="label-caps inline-flex h-12 items-center gap-2 rounded-full bg-primary-container px-7 text-white transition-colors hover:bg-[#363432] disabled:opacity-60"
          >
            {continuing ? "Saving…" : "Continue to wardrobe setup"}
            {!continuing && <Icon name="arrow_forward" size={16} />}
          </button>
        </form>
      )}
    </div>
  );
}

function SummaryCard({ summary }: { summary: StyleSummary }) {
  return (
    <section aria-labelledby="summary-title" className="mt-space-md rounded-2xl border border-surface-variant bg-surface-container-low p-6 md:p-8">
      <h2 id="summary-title" className="label-caps flex items-center gap-2 border-b border-surface-variant pb-4 text-on-surface">
        <Icon name="auto_awesome" size={18} className="text-blush-deep" /> SOLA AI style summary
      </h2>
      <div className="mt-6 grid gap-6 md:grid-cols-3">
        <div>
          <h3 className="label-caps text-on-surface-variant">Identified aesthetic</h3>
          <p className="mt-2 font-serif text-title-editorial italic">{summary.aesthetic}</p>
        </div>
        <div>
          <h3 className="label-caps text-on-surface-variant">Signature palette</h3>
          <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-2">
            {summary.palette.map((c) => (
              <li key={c.hex + c.name} className="flex items-center gap-2 text-body-sm">
                <span aria-hidden="true" className="h-5 w-5 rounded-full border border-outline-variant" style={{ background: c.hex }} />
                {c.name}
              </li>
            ))}
          </ul>
        </div>
        <div>
          <h3 className="label-caps text-on-surface-variant">Key formula</h3>
          {summary.key_formulas.map((f) => (
            <p key={f} className="mt-2 text-body-md">
              “{f}”
            </p>
          ))}
        </div>
      </div>
      <p className="mt-6 border-t border-surface-variant pt-4 text-body-md font-light text-on-surface-variant">{summary.summary}</p>
    </section>
  );
}
