import Link from "next/link";
import { PRIVACY_NOTICE } from "@/lib/privacy/notice";

const ANTHROPIC_PRIVACY = "https://www.anthropic.com/legal/privacy";

export const metadata = { title: "Privacy — SOLA" };

const h2 = "font-serif text-headline-sm";
const list = "mt-3 list-disc space-y-2 pl-5";

/** Plain-language privacy notice for the pilot: what SOLA keeps, who processes it, and how to delete it. */
export default function PrivacyPage() {
  const { lastUpdated, contactEmail, responseDays, analysisLooks } = PRIVACY_NOTICE;
  const updated = new Date(lastUpdated).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
  const mail = (
    <a href={`mailto:${contactEmail}`} className="underline underline-offset-[3px]">
      {contactEmail}
    </a>
  );

  return (
    <div className="mx-auto flex w-full max-w-[1480px] flex-1 flex-col px-[22px] py-7 md:px-[42px] md:py-[42px] lg:px-[68px] lg:py-12">
      <header>
        <Link href="/" aria-label="SOLA home" className="inline-flex items-baseline gap-2">
          <span className="font-serif text-2xl leading-none tracking-[0.02em] md:text-[28px]">SOLA</span>
          <span className="text-[8px] font-medium tracking-[0.2em] text-secondary">ATELIER</span>
        </Link>
      </header>

      <main id="main" tabIndex={-1} className="mx-auto w-full max-w-[680px] py-12 outline-none">
        <h1 className="font-serif text-headline-lg-mobile md:text-headline-md">Privacy</h1>
        <p className="mt-2 text-body-sm text-on-surface-variant">Last updated: {updated}</p>

        <div className="mt-8 space-y-8 text-body-md text-on-surface">
          <section aria-labelledby="short">
            <h2 id="short" className={h2}>In short</h2>
            <p className="mt-3">
              SOLA is a student project in an early pilot. We keep only what the stylist needs to dress you
              from your own wardrobe. Your photos are private to your account: no other student sees them,
              and they are never used for anyone else&rsquo;s outfits. We don&rsquo;t sell your data or show ads.
            </p>
          </section>

          <section aria-labelledby="what">
            <h2 id="what" className={h2}>What we keep</h2>
            <ul className={list}>
              <li>Your account: first name, email and password (stored only as a secure hash).</li>
              <li>
                Your sign-in session: a session record with the IP address and browser type it was opened from.
                We also count sign-in attempts per IP address to stop password guessing.
              </li>
              <li>Your style questionnaire answers and the style analysis made from them.</li>
              <li>Your inspiration photos and clothing photos, with each piece&rsquo;s type, colours and name.</li>
              <li>What you ask the stylist and the outfits it suggests, including the ones you select.</li>
              <li>The city you choose for the weather, if you choose one. We never use your phone&rsquo;s location.</li>
              <li>
                Simple usage events to measure the pilot, such as &ldquo;a piece was uploaded&rdquo; or &ldquo;an outfit
                was selected&rdquo;. These hold no photos and none of your messages.
              </li>
              <li>Daily counters of how many AI requests your account made, so the daily limits work. They hold only your account&rsquo;s internal ID, the day and a number.</li>
            </ul>
          </section>

          <section aria-labelledby="photos">
            <h2 id="photos" className={h2}>Your photos</h2>
            <p className="mt-3">
              When you upload a photo, SOLA saves a new copy of it without the hidden details a camera adds,
              such as where and when it was taken. Photos are kept in private storage that your browser never
              contacts directly.
            </p>
            <p className="mt-3">
              Your photos are shown only through SOLA&rsquo;s own address, and only while you are signed in: each
              time, SOLA checks your sign-in and that the photo is yours. Your browser may keep a copy to load pages
              faster, but it asks SOLA again before reusing it, so once you log out, that address no longer shows
              it. No other student can see your photos.
            </p>
            <p className="mt-3">
              You can delete a clothing piece or an inspiration photo at any time, and it is removed from
              SOLA&rsquo;s photo storage.
            </p>
            <p className="mt-3">
              Deleting an inspiration photo doesn&rsquo;t undo a style analysis that was already made with it. That
              analysis is kept and marked out of date: the stylist still sees it, but is told to follow your current
              answers. To replace it with an analysis of your current looks only, choose{" "}
              <span className="font-medium">Reanalyze my style</span> in My Style.
            </p>
          </section>

          <section aria-labelledby="who">
            <h2 id="who" className={h2}>Services that process your data</h2>
            <ul className={list}>
              <li>
                <span className="font-medium">Anthropic (Claude)</span> is our AI provider. For a style analysis, which
                runs only when you ask for one, it receives the inspiration looks in your analysis (
                {analysisLooks.min} to {analysisLooks.max}) and your questionnaire answers. To suggest a piece&rsquo;s
                type, colours and name, it receives that clothing photo. To write your outfits, it receives your
                message, your pieces&rsquo; names, types and colours, your style answers and summary, and your city
                and its weather, but not your photos. Anthropic handles this data under{" "}
                <a href={ANTHROPIC_PRIVACY} target="_blank" rel="noopener noreferrer" className="underline underline-offset-[3px]">
                  its own privacy policy
                  <span className="sr-only"> (opens in a new tab)</span>
                </a>
                .
              </li>
              <li>
                <span className="font-medium">Neon</span> hosts the database, in the United States.{" "}
                <span className="font-medium">Railway</span> runs the app and keeps the photo storage.
              </li>
              <li>
                <span className="font-medium">Open-Meteo</span> receives the city name you type, to find it, and then
                only that city&rsquo;s location, to get the forecast.
              </li>
              <li>
                <span className="font-medium">Google Fonts</span> serves the icon font, so your browser contacts Google
                when a page loads.
              </li>
              <li>
                <span className="font-medium">Google Forms</span> runs our optional feedback survey (&ldquo;Give
                feedback&rdquo;). It opens on Google&rsquo;s site, doesn&rsquo;t ask for your name or email and
                doesn&rsquo;t need a Google sign-in. Your answers are processed by Google and kept in the SOLA
                team&rsquo;s Google account, separate from your SOLA account, so we can&rsquo;t link them to you. Please
                don&rsquo;t write personal details in the free-text answer.
              </li>
            </ul>
          </section>

          <section aria-labelledby="cookies">
            <h2 id="cookies" className={h2}>Cookies</h2>
            <p className="mt-3">
              SOLA uses one cookie, to keep you signed in. It is sent only to SOLA, can&rsquo;t be read by scripts on
              the page, and ends at most 7 days after your last visit, or when you log out. There are no advertising or
              tracking cookies.
            </p>
          </section>

          <section aria-labelledby="delete">
            <h2 id="delete" className={h2}>Getting a copy or deleting your data</h2>
            <p className="mt-3">
              Write to us at {mail} from the email you signed up with, and say whether you want a copy of your data
              or your account deleted. The whole SOLA team reads this inbox. We reply and finish your request within{" "}
              {responseDays} days. If you write from another address, we first ask you to confirm from your account
              email, so no one else can ask for your data.
            </p>
            <p className="mt-3">
              When we delete your account, we remove your photos from SOLA&rsquo;s photo storage, and your account,
              answers, outfits, messages and usage events from SOLA&rsquo;s database. The daily AI counters (an
              internal ID, a day and a number, no content) are kept. Copies held by the services above, for example
              in their backups or logs, are handled under their own policies, which SOLA doesn&rsquo;t control.
            </p>
          </section>
        </div>
      </main>
    </div>
  );
}
