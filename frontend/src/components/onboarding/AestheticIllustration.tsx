/**
 * Questionnaire aesthetics as delicate line illustrations (user decision 2026-12-26,
 * replacing stock photos): champagne-sepia outlines on ivory, under a soft blush arch,
 * in SOLA's Quiet Atelier style. Decorative only: the option's label names the aesthetic.
 */
import type { AestheticIllustrationId } from "@/lib/style/questions";

const LINE = "#a9846b"; // warm champagne-sepia outline
const FILL = "#fbf3ee"; // ivory object fill
const SHADE = "#f1ddd6"; // soft blush shading

export function AestheticIllustration({ id }: { id: AestheticIllustrationId }) {
  const gradient = `arch-${id}`;
  return (
    <svg viewBox="0 0 200 250" aria-hidden="true" focusable="false" className="h-full w-full" data-illustration={id}>
      <defs>
        <linearGradient id={gradient} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#f4dcd7" />
          <stop offset="100%" stopColor="#fcf6f3" />
        </linearGradient>
      </defs>
      <rect width="200" height="250" fill="#fdf9f6" />
      <path d="M26 224V114a74 74 0 0 1 148 0v110Z" fill={`url(#${gradient})`} />
      <path d="M26 223V114a74 74 0 0 1 148 0v109" fill="none" stroke="#ead5cd" strokeWidth="1" />
      <clipPath id={`chair-${id}`}>
        <path d="M132 196c-4-36 42-40 40 0Z" />
      </clipPath>
      <g fill="none" stroke={LINE} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
        <line x1="22" y1="223" x2="178" y2="223" strokeOpacity="0.45" />
        {SCENES[id]}
      </g>
    </svg>
  );
}

const SCENES: Record<AestheticIllustrationId, React.ReactNode> = {
  // Hanger with a silk scarf, a perfume bottle and a structured handbag.
  "quiet-luxury": (
    <>
      <path d="M78 60a6 6 0 1 1 6 6v6" />
      <path d="M84 72 36 96q-3 3 1 3h94q4 0 1-3Z" />
      <path d="M48 99c-4 20-2 40-7 62l12 7c4-22 3-46 7-69" fill={FILL} />
      <path d="M50 120c1 14 0 28-3 40" strokeOpacity="0.6" />
      <rect x="44" y="176" width="13" height="9" rx="1.5" fill={SHADE} />
      <path d="M47 185h7v4h-7z" />
      <rect x="38" y="189" width="25" height="33" rx="3" fill={FILL} />
      <rect x="44" y="198" width="13" height="10" rx="1" strokeOpacity="0.6" />
      <path d="M118 178c0-28 38-28 38 0" />
      <path d="M100 222l6-44h60l6 44Z" fill={FILL} />
      <path d="M106 178l3 22h54l3-22" fill={SHADE} />
      <rect x="131" y="196" width="10" height="7" rx="1.5" fill={FILL} />
    </>
  ),
  // The Eiffel Tower behind a café table with coffee and a croissant, and a bistro chair.
  "french-classic": (
    <>
      <path d="M100 36v14M97 50h6" />
      <path d="M97 50c-1 18-3 34-6 48-3 18-6 34-12 52M103 50c1 18 3 34 6 48 3 18 6 34 12 52" />
      <path d="M89 98h22M84 124h32M94.5 75h11" />
      <path d="M86 150q14-24 28 0" />
      <path d="M93 98l12 26M107 98 95 124M96 75l8 23M104 75l-8 23" strokeOpacity="0.55" />
      <ellipse cx="68" cy="188" rx="36" ry="6" fill={FILL} />
      <path d="M68 194v24M56 222q12-8 24 0" />
      <ellipse cx="62" cy="184" rx="14" ry="2.5" fill={FILL} />
      <path d="M52 172h20q0 11-10 11t-10-11Z" fill={FILL} />
      <path d="M72 174q6 0 6 4t-6 4" />
      <path d="M58 166q-4-5 0-9t0-9M65 166q-4-5 0-9t0-9" strokeOpacity="0.55" />
      <path d="M80 184c2-9 10-14 18-12 5 1 8 5 8 10-3-2-6-2-8 0-2-3-6-4-9-2-3-1-6 0-9 4Z" fill={SHADE} />
      <path d="M89 174l1 7M96 172.5l-.5 7.5M102 175l-3 6" strokeOpacity="0.6" />
      <path d="M132 196c-4-36 42-40 40 0" fill={FILL} />
      <g clipPath="url(#chair-french-classic)" strokeOpacity="0.4">
        <path d="M124 164l52 34M124 176l52 34M124 152l52 34M180 158l-52 40M180 170l-52 40M180 146l-52 40" />
      </g>
      <ellipse cx="152" cy="198" rx="22" ry="5" fill={SHADE} />
      <path d="M133 201l-4 22M171 201l4 22M141 203l-2 20M163 203l2 20" />
    </>
  ),
  // A reading lamp over a stack of books with round glasses.
  "academic-tailored": (
    <>
      <ellipse cx="158" cy="219" rx="16" ry="4" fill={FILL} />
      <path d="M158 215c2-62-8-118-38-128" />
      <path d="M92 116q0-30 28-32 28 2 28 32Z" fill={FILL} />
      <path d="M112 116a8 8 0 0 0 16 0" fill="#fdf0e6" />
      <rect x="32" y="199" width="104" height="23" rx="2" fill={FILL} />
      <path d="M40 205h88M40 211h88M40 216h88" strokeOpacity="0.4" />
      <rect x="38" y="179" width="94" height="20" rx="2" fill={SHADE} />
      <path d="M46 185h78M46 191h78" strokeOpacity="0.4" />
      <circle cx="68" cy="169" r="8.5" fill={FILL} fillOpacity="0.6" />
      <circle cx="98" cy="169" r="8.5" fill={FILL} fillOpacity="0.6" />
      <path d="M76.5 167q6.5-4 13 0M59.5 168l-7 10.5M106.5 168l7 10.5" />
    </>
  ),
  // An iced coffee, headphones and a soft cap.
  "elevated-casual": (
    <>
      <path d="M66 122 78 84" />
      <path d="M38 122h48l-2 6H40Z" fill={SHADE} />
      <path d="M41 128 49 221h26l8-93Z" fill={FILL} />
      <path d="M47 150l30 0M52 180l18-14M56 200l14-10" strokeOpacity="0.4" />
      <path d="M118 120c0-52 62-52 62 0" />
      <path d="M124 120c0-42 50-42 50 0" strokeOpacity="0.5" />
      <rect x="110" y="112" width="16" height="30" rx="7" fill={FILL} />
      <rect x="172" y="112" width="16" height="30" rx="7" fill={FILL} />
      <path d="M104 204c0-24 18-40 38-40s30 16 30 36Z" fill={FILL} />
      <path d="M104 204c22 12 64 12 86 2-6-6-12-7-18-6" fill={SHADE} />
      <path d="M142 165c-8 10-11 24-10 39M142 165c8 9 12 21 12 36" strokeOpacity="0.55" />
      <circle cx="142" cy="163" r="2.5" fill={FILL} />
    </>
  ),
};
