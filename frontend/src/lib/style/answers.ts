import { z } from "zod";
import { QUESTIONS } from "./questions";

/**
 * Every question needs at least one answer, and only that question's own option ids are allowed.
 * Single-choice questions (`multiple: false`) take exactly one answer.
 */
export const answersSchema = z.object(
  Object.fromEntries(
    QUESTIONS.map((q) => [
      q.id,
      z
        .array(z.enum(q.options.map((o) => o.id) as [string, ...string[]]))
        .min(1)
        .max(q.multiple ? q.options.length : 1),
    ]),
  ),
);
