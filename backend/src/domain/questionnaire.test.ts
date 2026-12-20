import { describe, expect, it } from "vitest";
import { answersSchema } from "./questionnaire.js";

const full = {
  aesthetic: ["quiet-luxury"],
  palette: ["warm-neutrals", "noir-navy"],
  silhouette: ["tailored"],
  occasions: ["lectures", "presentations"],
};

describe("answersSchema (backend)", () => {
  it("accepts a complete set of answers", () => {
    expect(answersSchema.safeParse(full).success).toBe(true);
  });

  it("rejects missing or empty answers", () => {
    expect(answersSchema.safeParse({ ...full, occasions: [] }).success).toBe(false);
    expect(answersSchema.safeParse({ ...full, palette: undefined }).success).toBe(false);
  });

  it("rejects another question's ids, unknown ids and duplicates", () => {
    expect(answersSchema.safeParse({ ...full, aesthetic: ["warm-neutrals"] }).success).toBe(false);
    expect(answersSchema.safeParse({ ...full, silhouette: ["<script>"] }).success).toBe(false);
    expect(answersSchema.safeParse({ ...full, aesthetic: ["quiet-luxury", "quiet-luxury"] }).success).toBe(false);
  });

  it("rejects extra keys instead of storing them", () => {
    expect(answersSchema.safeParse({ ...full, user_id: "someone-else" }).success).toBe(false);
  });
});
