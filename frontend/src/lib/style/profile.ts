/** Pure helpers for the My Style page (kept here so unit tests can import them). */
import { QUESTIONS, type Question, type QuestionnaireAnswers, type QuestionOption } from "./questions";

/** "24 Dec 2026": fixed locale and UTC, so the server and the browser render the same text. */
export function formatAnalyzedOn(iso: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(d);
}

/** "Formula A", "Formula B", … */
export function formulaLabel(index: number): string {
  return `Formula ${String.fromCharCode(65 + index)}`;
}

/** Each question with the options the student picked (unknown ids are ignored). */
export function answeredQuestions(answers: QuestionnaireAnswers): { question: Question; picked: QuestionOption[] }[] {
  return QUESTIONS.map((question) => ({
    question,
    picked: (answers[question.id] ?? [])
      .map((id) => question.options.find((o) => o.id === id))
      .filter((o): o is QuestionOption => Boolean(o)),
  }));
}

/** True when the swatch is so light it needs an outline on the ivory background. */
export function isLightColor(hex: string): boolean {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  if (!m) return false;
  const [r, g, b] = m.slice(1).map((h) => parseInt(h, 16) / 255);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.85;
}
