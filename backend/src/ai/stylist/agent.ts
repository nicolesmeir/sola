/**
 * SOLA's stylist: one focused Claude Opus agent (user decision 2026-12-21, no multi-agent
 * setup). It reads the student's wardrobe, style profile and weather through read-only
 * tools, understands the occasion from her message, and answers with structured outfits.
 * The route then validates every outfit against her wardrobe (domain/outfits.ts).
 *
 * Tests and local E2E use createFakeStylist(); deployed backends refuse the fake, and
 * without an API key the stylist is off (the page says so).
 */
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";
import { requestedCount, type ProposedOutfit } from "../../domain/outfits.js";
import { CATEGORIES, type Category } from "../../domain/wardrobe.js";
import { safeErrorSummary } from "../../log.js";
import { AiBudgetExhausted, guarded, type SpendGuard } from "../spend-guard.js";
import { STYLIST_PROMPT_VERSION, STYLIST_SYSTEM, stylistUserText } from "../prompts/stylist.js";
import { createToolExecutor, STYLIST_TOOLS, type StylistContext } from "./tools.js";

/**
 * The stylist runs on Haiku 5.5 (user decision 2026-12-27, after the 2026-12-26 test:
 * $0.001 vs $0.036 per request, 6.7 s vs 10.4 s). Opus 5.5 stays available via
 * AI_STYLIST_MODEL; style analysis keeps Opus and clothing tagging keeps Haiku.
 */
export const STYLIST_MODEL = "claude-haiku-5-5";
/**
 * Models the stylist may run on (AI_STYLIST_MODEL). Verified 2026-12-26 in Anthropic's docs:
 * Haiku 5.5 supports strict tools, structured outputs with tools and the effort parameter,
 * so the same request works on both.
 */
export const STYLIST_MODELS = ["claude-opus-5-5", "claude-haiku-5-5"] as const;
export type StylistModel = (typeof STYLIST_MODELS)[number];
const MAX_TURNS = 4;
const MAX_OUTPUT_TOKENS = 3000;

const answerSchema = z.object({
  message: z.string(),
  outfits: z.array(z.object({ title: z.string(), item_ids: z.array(z.string()), explanation: z.string() })),
  missing: z.array(z.enum(CATEGORIES)),
});

export type StylistAnswer = {
  message: string;
  outfits: ProposedOutfit[];
  missing: Category[];
};
export type StylistResult =
  | { kind: "answer"; answer: StylistAnswer; weather: ReturnType<typeof createToolExecutor>["state"]["weather"] }
  | { kind: "refused" }
  | { kind: "unusable"; reason: string };

/** No answer came back at all (nothing billed for the failing call): refundable. */
export class StylistUnavailable extends Error {}

export interface Stylist {
  style(request: string, ctx: StylistContext): Promise<StylistResult>;
}

export function createClaudeStylist(
  apiKey: string,
  {
    log = console.error,
    fetch,
    model = STYLIST_MODEL,
    spend,
  }: { log?: (msg: string) => void; fetch?: typeof globalThis.fetch; model?: StylistModel; spend?: SpendGuard } = {},
): Stylist {
  const client = new Anthropic({ apiKey, timeout: 90_000, maxRetries: 1, ...(fetch ? { fetch } : {}) });
  return {
    async style(request, ctx) {
      const tools = createToolExecutor(ctx);
      const messages: Anthropic.MessageParam[] = [
        { role: "user", content: stylistUserText(request, ctx.today, ctx.location?.city ?? null) },
      ];
      let inTokens = 0;
      let outTokens = 0;
      for (let turn = 0; turn < MAX_TURNS; turn++) {
        let res: Anthropic.Message;
        try {
          const params = {
            model,
            max_tokens: MAX_OUTPUT_TOKENS,
            system: STYLIST_SYSTEM,
            tools: STYLIST_TOOLS,
            output_config: { effort: "medium" as const, format: zodOutputFormat(answerSchema) },
            messages,
          };
          res = await guarded(spend, params, () => client.messages.create(params));
        } catch (err) {
          // Budget used up before the first call: nothing billed, say so honestly.
          if (err instanceof AiBudgetExhausted && turn === 0) throw err;
          log(`[ai] stylist call failed (turn ${turn + 1}): ${safeErrorSummary(err)}`);
          // The first call failing means nothing was billed; later turns were.
          if (turn === 0) throw new StylistUnavailable("request failed");
          return { kind: "unusable", reason: "a later turn failed" };
        }
        inTokens += res.usage.input_tokens;
        outTokens += res.usage.output_tokens;

        if (res.stop_reason === "tool_use") {
          messages.push({ role: "assistant", content: res.content });
          const results: Anthropic.ToolResultBlockParam[] = [];
          for (const block of res.content) {
            if (block.type === "tool_use") {
              results.push({ type: "tool_result", tool_use_id: block.id, content: await tools.run(block.name, block.input) });
            }
          }
          messages.push({ role: "user", content: results });
          continue;
        }

        log(`[ai] stylist done (${STYLIST_PROMPT_VERSION}, ${model}): turns=${turn + 1} stop=${res.stop_reason} in=${inTokens} out=${outTokens}`);
        if (res.stop_reason === "refusal") return { kind: "refused" };
        if (res.stop_reason !== "end_turn") return { kind: "unusable", reason: `stopped: ${res.stop_reason}` };
        const text = res.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("");
        let json: unknown;
        try {
          json = JSON.parse(text);
        } catch {
          return { kind: "unusable", reason: "answer was not JSON" };
        }
        const parsed = answerSchema.safeParse(json);
        if (!parsed.success) return { kind: "unusable", reason: "answer did not fit the format" };
        return { kind: "answer", answer: parsed.data, weather: tools.state.weather };
      }
      log(`[ai] stylist gave up after ${MAX_TURNS} turns: in=${inTokens} out=${outTokens}`);
      return { kind: "unusable", reason: "too many tool turns" };
    },
  };
}

/**
 * Local/tests only, never a network call. Uses the same tools (wardrobe, weather) and
 * builds simple valid outfits: a top + bottom or a dress, shoes, and a warm layer (outerwear,
 * a trench coat or a jacket; a blazer alone isn't enough) when it's cold or rainy. Asks for what's missing when it can't.
 */
export function createFakeStylist(): Stylist & { calls: number } {
  const fake = {
    calls: 0,
    async style(request: string, ctx: StylistContext): Promise<StylistResult> {
      fake.calls += 1;
      const tools = createToolExecutor(ctx);
      const wantsTomorrow = /tomorrow/i.test(request);
      const date = wantsTomorrow ? new Date(Date.parse(ctx.today) + 86_400_000).toISOString().slice(0, 10) : ctx.today;
      await tools.run("get_weather", { date });
      const weather = tools.state.weather;
      const cold = weather !== null && (weather.maxC < 14 || (weather.rainChance ?? 0) >= 60);
      const by = (c: Category) => ctx.items.filter((i) => i.category === c);
      const [tops, bottoms, dresses, shoes] = [by("top"), by("bottom"), by("dress"), by("shoes")];
      const coats = [...by("outerwear"), ...by("trench_coat"), ...by("jacket")];
      const bases: string[][] = [];
      for (const t of tops) for (const b of bottoms) bases.push([t.id, b.id]);
      for (const d of dresses) bases.push([d.id]);
      const missing: Category[] = [];
      if (!bases.length) missing.push(...(tops.length ? [] : (["top"] as Category[])), ...(bottoms.length ? [] : (["bottom"] as Category[])));
      if (!shoes.length) missing.push("shoes");
      if (cold && !coats.length) missing.push("outerwear");
      if (!bases.length || !shoes.length) {
        return { kind: "answer", answer: { message: "Your wardrobe needs a few more pieces before I can style a complete look.", outfits: [], missing }, weather };
      }
      const n = requestedCount(request);
      const outfits = bases.slice(0, n).map((base, i) => {
        const ids = [...base, shoes[i % shoes.length].id, ...(cold && coats.length ? [coats[i % coats.length].id] : [])];
        const names = ids.map((id) => ctx.items.find((x) => x.id === id)!.name).join(", ");
        const short = `${names}${weather ? `, for ${weather.minC}–${weather.maxC}°C and ${weather.conditions}` : ""}.`;
        // "in detail": an over-long answer, as real models sometimes give (display regression tests).
        const long = `${short} ${"It balances comfort and polish so you feel put together from your first seminar to coffee afterwards, and every piece works with the others in your wardrobe ".repeat(3).trim()}`;
        return {
          title: ["Easy Campus Classic", "Relaxed Polish", "Soft Tailoring"][i],
          item_ids: ids,
          explanation: /in detail/i.test(request) ? long : short,
        };
      });
      return { kind: "answer", answer: { message: "Here are looks from your own wardrobe.", outfits, missing: cold && !coats.length ? ["outerwear"] : [] }, weather };
    },
  };
  return fake;
}
