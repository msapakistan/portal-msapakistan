/** What the National Office adds to a member's record by hand or by import. */
import { z } from "zod";
import { partialDate, showPartialDate, webLink } from "./councilProfile";

export const RECORD_KINDS = { certificate: "Certificate", achievement: "Achievement", position: "Position held" } as const;
export type RecordKind = keyof typeof RECORD_KINDS;

const text = (max: number) => z.string().trim().max(max);
export const recordInput = z.object({
  kind: z.enum(Object.keys(RECORD_KINDS) as [RecordKind, ...RecordKind[]]),
  title: text(255).min(1, "Enter a title"),
  /** Who gave it, or the body the position was in. */
  issuer: text(255),
  on: partialDate.nullable(),
  details: text(1000),
  link: webLink.nullable(),
});
export type RecordInput = z.infer<typeof recordInput>;
export type RecordEntry = RecordInput & { id: number; userId: number; file: { key: string; name: string } | null; addedBy: string; addedAt: string };

/** Where a position is kept: the national officials list, the council's own list, or this member's record. */
export const positionRef = z.object({ source: z.enum(["national", "council", "added"]), id: z.number().int().positive().nullable(), title: z.string().max(255), term: z.string().max(20) });
export type PositionRef = z.infer<typeof positionRef>;
export const positionInput = z.object({
  title: text(150).min(1, "Enter the position"),
  /** Executive Board and the like; a council's own list has only the council. */
  body: text(255),
  term: text(20).min(1, "Enter the term, like 2025-26").transform((t) => t.replace("/", "-")),
});
export type PositionInput = z.infer<typeof positionInput>;

/** The two years of a term such as 2025-26 or 2023; null for a date such as 2026-10. */
export function termYears(term: string): { from: string; to: string } | null {
  const m = /^((?:19|20)\d{2})(?:-(\d{2}))?$/.exec(term);
  if (!m) return null;
  if (!m[2]) return { from: m[1], to: "" };
  const next = String(Number(m[1]) + 1);
  return next.endsWith(m[2]) ? { from: m[1], to: next } : null;
}
export const showTerm = (term: string): string => (!termYears(term) && partialDate.safeParse(term).success ? showPartialDate(term) : term);
