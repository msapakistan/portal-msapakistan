/** Leaving office before the end of the term: resignation, removal and vote of no confidence, by the bylaws 2026-27. */
import { z } from "zod";
import type { CouncilPost } from "./councilPosts";

/** A post of a council's board or team; the head of a council; a national official. Each has its own way out. */
export type SeatScope = "council" | "head" | "national";
export type Seat = { key: string; scope: SeatScope; institute: string | null; council: string; post: CouncilPost | null; officialId: number | null; group: string | null; title: string; name: string; /** The accounts this person signs in with. */ userIds: number[]; term: string };

export const DEPARTURE_KINDS = { resignation: "Resignation", removal: "Removal", vonc: "Vote of no confidence" } as const;
export type DepartureKind = keyof typeof DEPARTURE_KINDS;
export const REASONS = {
  inactive: "Inactive in the position for a month without valid justification",
  fraud: "Fraud",
  offence: "Committing a criminal offence",
  duties: "Not completing official duties for 3 months without a valid reason",
  absent: "Unable to fulfil duties for more than 2 months without prior notice",
  rules: "Breaking the constitution and bylaws",
  against: "Deliberately working against decisions of the EBTO",
  silent: "Failing to communicate with the organizational bodies",
  refuses: "Refusing to report",
} as const;
export type Reason = keyof typeof REASONS;
const REASON_IDS = Object.keys(REASONS) as [Reason, ...Reason[]];
export const reasonsFor = (scope: SeatScope): Reason[] => REASON_IDS.filter((r) => scope === "council" || r !== "inactive");
export const RULE: Record<SeatScope, string> = { council: "Bylaws 7.6.12 to 7.6.14", head: "Bylaws 7.7.5", national: "Bylaws 11.10 and 11.11" };

export const STEPS = {
  backing: "Waiting for three LC Presidents",
  vpi: "Waiting for the National VPI",
  president: "Waiting for the National President",
  supco: "Waiting for the Supervising Council",
  vote: "Vote is open",
} as const;
export type Step = keyof typeof STEPS;
export const DEPARTURE_END = { approved: "Approved", ended: "Left office", refused: "Not accepted", withdrawn: "Withdrawn" } as const;
export type DepartureState = Step | keyof typeof DEPARTURE_END;
export const isOpen = (s: DepartureState): s is Step => s in STEPS;
export const showState = (s: DepartureState): string => (isOpen(s) ? STEPS[s] : DEPARTURE_END[s]);

/** Who has to agree, in order. Nobody decides about themselves. */
export function stepsOf(kind: DepartureKind, scope: SeatScope, holds: "vpi" | "president" | null): Step[] {
  if (kind === "vonc") return ["backing", "supco", "vote"];
  const office = scope === "national" ? holds : null;
  if (kind === "resignation") return office === "vpi" ? ["president"] : office === "president" ? ["vpi", "supco"] : ["vpi", "president"];
  if (scope === "council") return ["vpi", "president"];
  return [office === "vpi" ? "president" : "vpi", "supco", ...(scope === "national" ? (["vote"] as const) : [])];
}

export const NOTICE_DAYS = 14;
export const WARNING_DAYS = 7;
export const addDays = (day: string, n: number): string => new Date(Date.parse(day) + n * 86_400_000).toISOString().slice(0, 10);
export type Choice = "for" | "against" | "abstain";
export const CHOICES: Record<Choice, string> = { for: "In favour", against: "Against", abstain: "Abstain" };
export type Tally = Record<Choice, number>;
/** Bylaws 8.4.5 d: at least twice as many in favour as against. Abstentions do not count. */
export const twoThirds = (t: Pick<Tally, "for" | "against">): boolean => t.for > 0 && t.for >= 2 * t.against;

const day = z.string().regex(/^20\d{2}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/, "Choose the date");
const text = (max: number, min = 0, message?: string) => z.string().trim().min(min, message).max(max);
const key = text(300, 1);
export const resignInput = z.object({ key, lastDay: day, text: text(5000, 20, "Write your letter of resignation"), handover: text(3000) });
export const removalInput = z.object({ key, reasons: z.array(z.enum(REASON_IDS)).min(1, "Choose at least one reason").max(REASON_IDS.length), text: text(5000, 20, "Explain what happened"), reopen: z.boolean() });
export const voncInput = z.object({ key, text: text(5000, 20, "Explain why") });
export const decisionInput = z.object({ id: z.number().int().positive(), ok: z.boolean(), note: text(8000), voteUntil: day.nullable().default(null) })
  .refine((d) => d.ok || d.note.length >= 5, { message: "Say why it is not accepted", path: ["note"] });
const count = z.number().int().min(0).max(500);
export const sessionInput = z.object({ id: z.number().int().positive(), on: day, for: count, against: count, abstain: count });

export type Departure = {
  id: number; kind: DepartureKind; seat: Seat; reasons: Reason[]; text: string; handover: string;
  files: Array<{ key: string; name: string }>;
  by: { id: number; name: string; position: string }; at: string;
  /** Resignation: the last day the person offers. Afterwards: the last day in office. */
  lastDay: string | null; reopen: boolean;
  /** Vote of no confidence: the councils behind it. */
  backers: Array<{ institute: string; council: string; name: string }>;
  answer: { text: string; files: Array<{ key: string; name: string }>; at: string } | null;
  decisions: Array<{ step: Step; ok: boolean; by: string; note: string; at: string; tally?: Tally; of?: number }>;
  votes: Array<{ key: string; choice: Choice }>; voteUntil: string | null;
  state: DepartureState; endedAt: string | null;
  /** The Presidents' Session that hears the report after a national official was removed. */
  session: (Tally & { on: string }) | null;
};
