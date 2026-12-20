import { existsSync } from "node:fs";
import { join } from "node:path";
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

  it("references images that exist in public/", () => {
    for (const q of QUESTIONS)
      for (const o of q.options)
        if (o.image) expect(existsSync(join(process.cwd(), "public", o.image)), o.image).toBe(true);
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
