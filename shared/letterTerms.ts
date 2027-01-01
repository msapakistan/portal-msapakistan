/**
 * National Office terms. A member's letter carries the design and officials of
 * the term in which they joined. Each term runs until the day before the next
 * one starts, so every joining date belongs to exactly one term.
 */
import { z } from "zod";

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Enter the start date").refine((d) => {
  const t = Date.parse(d);
  return !Number.isNaN(t) && new Date(t).toISOString().startsWith(d);
}, "Enter a real date");

export const letterTermSchema = z.object({
  id: z.number().int().positive(),
  name: z.string().trim().min(1, "Enter the term's name").max(20),
  /** First joining day of the term; null for the first term, which takes everyone before it too. */
  from: day.nullable(),
});
export type LetterTerm = z.infer<typeof letterTermSchema>;

export const letterTermsSchema = z
  .array(letterTermSchema)
  .min(1)
  .max(40)
  .superRefine((terms, ctx) => {
    const fail = (message: string) => ctx.addIssue({ code: "custom", message });
    if (terms.some((t, i) => (t.from === null) !== (i === 0))) fail("Every term after the first needs a start date.");
    else if (terms.some((t, i) => i > 1 && t.from! <= terms[i - 1].from!)) fail("Each term must start after the one before it.");
    if (new Set(terms.map((t) => t.name.toLowerCase())).size < terms.length) fail("Two terms have the same name.");
    if (new Set(terms.map((t) => t.id)).size < terms.length) fail("Two terms have the same number.");
  });

/** The term whose letters were a picture template before designs were editable. */
export const TEMPLATE_TERM_ID = 5;

export const DEFAULT_LETTER_TERMS: LetterTerm[] = [
  { id: 1, name: "2023", from: null },
  { id: 2, name: "2023-24", from: "2023-10-01" },
  { id: 3, name: "2024-25", from: "2024-10-01" },
  { id: 4, name: "2025-26", from: "2025-09-01" },
  { id: TEMPLATE_TERM_ID, name: "2026-27", from: "2026-10-31" },
];

/** The first National Office took charge on this day; no letter is dated earlier. */
const FIRST_TERM_START = new Date("2023-05-01T12:00:00Z");

/** The calendar day in Pakistan (UTC+5, no summer time). */
export const pakistanDay = (date: Date): string => new Date(date.getTime() + 5 * 3_600_000).toISOString().slice(0, 10);

export function termForDate(terms: LetterTerm[], joined: Date): LetterTerm {
  const d = pakistanDay(joined);
  return [...terms].reverse().find((t) => t.from === null || t.from <= d) ?? terms[0];
}

/** Last joining day of a term, or null while no later term exists. */
export function termUntil(terms: LetterTerm[], id: number): string | null {
  const next = terms[terms.findIndex((t) => t.id === id) + 1];
  return next?.from ? new Date(Date.parse(next.from) - 86_400_000).toISOString().slice(0, 10) : null;
}

export const letterDateFor = (joined: Date): Date => (joined < FIRST_TERM_START ? FIRST_TERM_START : joined);
