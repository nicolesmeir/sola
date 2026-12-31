import { describe, expect, it } from "vitest";
import { answersSchema } from "./answers";
import { describeAnswers, QUESTIONS } from "./questions";

const fullAnswers = {
  aesthetic: ["quiet-luxury"],
  palette: ["warm-neutrals", "noir-navy"],
  silhouette: ["tailored"],
  occasions: ["lectures", "presentations"],
};

describe("QUESTIONS", () => {
  it("has the 4 questions in order", () => {
    expect(QUESTIONS.map((q) => q.id)).toEqual(["aesthetic", "palette", "silhouette", "occasions"]);
  });

  it("has unique option ids within each question", () => {
    for (const q of QUESTIONS) {
      const ids = q.options.map((o) => o.id);
      expect(new Set(ids).size).toBe(ids.length);
    }
  });

  it("draws every aesthetic as a custom line illustration (no stock photos)", () => {
    const aesthetic = QUESTIONS.find((q) => q.id === "aesthetic")!;
    expect(aesthetic.kind).toBe("illustration");
    expect(aesthetic.options.map((o) => [o.id, o.illustration])).toEqual([
      ["quiet-luxury", "quiet-luxury"],
      ["french-classic", "french-classic"],
      ["academic-tailored", "academic-tailored"],
      ["elevated-casual", "elevated-casual"],
    ]);
    // Answers, labels and descriptions are unchanged.
    expect(aesthetic.options.map((o) => o.label)).toEqual(["Quiet Luxury Minimalist", "Downtown French Classic", "Academic Tailored", "Elevated Casual"]);
  });
});

describe("answersSchema", () => {
  it("accepts a complete set of answers", () => {
    expect(answersSchema.safeParse(fullAnswers).success).toBe(true);
  });

  it("rejects a missing or empty answer", () => {
    expect(answersSchema.safeParse({ ...fullAnswers, occasions: [] }).success).toBe(false);
    expect(answersSchema.safeParse({ ...fullAnswers, palette: undefined }).success).toBe(false);
  });

  it("rejects option ids that belong to another question or don't exist", () => {
    expect(answersSchema.safeParse({ ...fullAnswers, aesthetic: ["warm-neutrals"] }).success).toBe(false);
    expect(answersSchema.safeParse({ ...fullAnswers, silhouette: ["<script>"] }).success).toBe(false);
  });

  it("accepts only one answer for single-choice questions", () => {
    expect(answersSchema.safeParse({ ...fullAnswers, silhouette: ["relaxed", "tailored"] }).success).toBe(false);
    expect(answersSchema.safeParse({ ...fullAnswers, aesthetic: ["quiet-luxury", "french-classic"] }).success).toBe(true);
  });

  it("strips unknown keys", () => {
    const r = answersSchema.safeParse({ ...fullAnswers, user_id: "someone-else" });
    expect(r.success && "user_id" in r.data).toBe(false);
  });
});

describe("describeAnswers", () => {
  it("turns ids into labels for the AI prompt", () => {
    const text = describeAnswers(fullAnswers);
    expect(text).toContain("Quiet Luxury Minimalist");
    expect(text).toContain("Tailored & Structured");
    expect(text.split("\n")).toHaveLength(4);
  });

  it("marks unanswered questions", () => {
    expect(describeAnswers({})).toContain("no answer");
  });
});
