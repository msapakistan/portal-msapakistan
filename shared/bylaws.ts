/** The Constitution and Bylaws by paragraph, and how motions change them (bylaws 17). */
import { z } from "zod";
import { twoThirds } from "./departures";

export const BOOKS = { C: "Constitution", B: "Bylaws", A: "Annexes" } as const;
export type Book = keyof typeof BOOKS;
export type Clause = { id: string; book: Book; no: string; text: string };
export const EDITION = "2026-27 edition, amended at the 3rd NGA on 25 October 2026";
/** The list of amendments printed at the end of the 2026-27 edition. */
export const EARLIER_EDITIONS = [["2023-05-01", "Adoption of the first Constitution and Bylaws"], ["2024-09-22", "Amended at the 1st NGA, Rashid Latif Medical College, Lahore"], ["2025-09-06", "Amended at the 2nd NGA, Shifa College of Medicine, Islamabad"], ["2026-10-25", "Amended at the 3rd NGA, Federal Medical College, Islamabad"]] as const;

/** Pictures printed under a paragraph, by paragraph. */
export const CLAUSE_PICTURES: Record<string, { file: string; alt: string }> = {
  A4: { file: "motion-and-debate-maze.png", alt: "Flow chart of a motion in the plenary: the chair reads the motion and asks for a seconder, then for amendments, then for direct negatives and alternative motions, until it passes, fails or is voted on. A motion without a seconder fails; one without a direct negative passes without a vote." },
};

export const KINDS = { amend: "Change a paragraph", add: "Add a paragraph", remove: "Remove a paragraph", suspend: "Suspend a paragraph", wording: "Correct wording or numbering" } as const;
export type Kind = keyof typeof KINDS;
export const KIND_DONE: Record<Kind, string> = { amend: "Changed", add: "Added", remove: "Removed", suspend: "Suspended", wording: "Wording corrected" };
export const PROPOSERS = { supco: "Supervising Council", ebto: "Executive Board and Team of Officials", councils: "Two Local Councils" } as const;
/** A proposal of two councils waits ("asked") until the second one accepts; only then it is before the officials. */
export type ProposalState = "asked" | "declined" | "proposed" | "passed" | "failed" | "withdrawn";
export type Change = {
  id: number; kind: Kind;
  /** The paragraph it is about; for a new one, the paragraph it comes after. */
  clause: string;
  book: Book; no: string; text: string; before: { no: string; text: string } | null;
  /** Paragraphs that come with a new article, or go with a removed one. */
  also?: Array<{ no: string; text: string }>;
  reason: string; from: keyof typeof PROPOSERS | "vpm"; councils: string[]; meeting: string; meetingOn: string;
  state: ProposalState; votes: { for: number; against: number; abstain: number } | null; decidedOn: string | null;
  /** First day it applies; a suspension also has a last day. */
  startsOn: string | null; until: string | null;
  /** Wording corrections: sent to SupCo, EBTO, LCs and CIs, and what the NGA said of them (17.2.9). */
  sentOn: string | null; adopted: boolean | null; adoptedOn: string | null;
  /** The councils that stand behind it so far, and the day it came before the officials. */
  accepted?: string[]; submittedOn?: string | null;
  log: Array<{ at: string; by: string; what: string }>;
};
/** Constitution, Bylaw or Bylaws Suspension Proposal, with its number. */
export const proposalName = (c: Pick<Change, "id" | "kind" | "book">) => (c.kind === "wording" ? `Correction ${c.id}` : `${c.kind === "suspend" ? "BSP" : c.book === "C" ? "CCP" : "BCP"} ${c.id}`);

const day = z.string().regex(/^(19|20)\d{2}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/, "Choose a date");
const clause = z.string().trim().min(1).max(60), no = z.string().trim().regex(/^\d+(\.\d+){0,5}$/, "Write the number like 7.2.1"), text = z.string().trim().max(12_000);
export const proposalInput = z.object({
  kind: z.enum(["amend", "add", "remove", "suspend"]), clause, no, text,
  /** The paragraphs of a new article, in order. */
  paragraphs: z.array(z.string().trim().min(2).max(12_000)).max(80).default([]),
  reason: z.string().trim().min(10, "Write why, in at least a sentence").max(4_000),
  from: z.enum(["supco", "ebto", "councils"]), councils: z.array(z.string().trim().min(1).max(255)).max(2),
  meeting: z.string().trim().min(2, "Name the meeting").max(200), meetingOn: day,
}).superRefine((p, ctx) => {
  const say = (path: string, message: string) => ctx.addIssue({ code: "custom", path: [path], message });
  if (["amend", "add"].includes(p.kind) && p.text.length < 2) say("text", "Write the new text");
  if (p.paragraphs.length && (p.kind !== "add" || p.no.includes("."))) say("paragraphs", "Only a new article brings its own paragraphs");
  if (p.kind === "suspend" && p.from !== "councils") say("from", "A suspension is proposed by two Local Councils (17.3.1)");
  if (p.from === "councils" && new Set(p.councils).size !== 2) say("councils", "Choose two different councils");
});
export type ProposalInput = z.infer<typeof proposalInput>;
export const wordingInput = z.object({ clause, no, text: text.min(2, "Write the text"), reason: z.string().trim().min(3, "Say what was corrected").max(1_000) });
export const answerInput = z.object({ id: z.number().int().positive(), council: z.string().trim().min(1).max(255), yes: z.boolean(), note: z.string().trim().max(2_000).default("") })
  .refine((a) => a.yes || a.note.length >= 5, { path: ["note"], message: "Write why your council does not accept" });
const count = z.number().int().min(0).max(1_000);
export const voteInput = z.object({ id: z.number().int().positive(), for: count, against: count, abstain: count, quorum: z.literal(true, "A vote counts only with a quorum (17.1.2)"), decidedOn: day, startsOn: day, until: day.nullable() });

export const carried = (v: { for: number; against: number }) => twoThirds(v);
/** Paragraphs that rule on suspension can't themselves be suspended (17.3.3 d). */
export const maySuspend = (c: Clause) => !(c.book === "B" && (c.no === "17.3" || c.no.startsWith("17.3.")));
export const under = (c: Pick<Clause, "book" | "no">, parent: Pick<Clause, "book" | "no">) => c.book === parent.book && c.no.startsWith(`${parent.no}.`);

/** Where a new paragraph goes: the next free number under an article or paragraph, or the next article when there is no parent. */
export function nextPlace(list: Clause[], book: Book, parent: string | null): { after: Clause; no: string } | null {
  const ours = list.filter((c) => c.book === book), inside = parent === null ? ours : ours.filter((c) => c.no === parent || c.no.startsWith(`${parent}.`));
  if (!inside.length) return null;
  const depth = parent === null ? 1 : parent.split(".").length + 1;
  const last = Math.max(0, ...inside.map((c) => c.no.split(".")).filter((n) => n.length === depth).map((n) => Number(n[depth - 1])));
  return { after: inside[inside.length - 1], no: `${parent === null ? "" : `${parent}.`}${last + 1}` };
}

/** What a paragraph is, for its size and weight: an article, a heading over its own paragraphs, or a rule. */
export type Level = "article" | "section" | "subsection" | "text";
export function levelsOf(list: Array<Pick<Clause, "id" | "book" | "no" | "text">>): Map<string, Level> {
  const parents = new Set(list.flatMap((c) => (c.no.includes(".") ? [`${c.book}${c.no.slice(0, c.no.lastIndexOf("."))}`] : [])));
  return new Map(list.map((c) => {
    const depth = c.no.split(".").length, title = parents.has(`${c.book}${c.no}`) && c.text.length <= 130 && !/\n|\.\s*$/.test(c.text);
    return [c.id, depth === 1 ? "article" : !title ? "text" : depth === 2 ? "section" : "subsection"];
  }));
}
/** One line of a paragraph: its title, a list item with its letter or number, or plain text. */
export type TextLine = { kind: "lead" | "item" | "term" | "plain"; label: string; text: string; depth: 0 | 1 };
const LABEL = /^(\(?(?:[a-z]|[ivxl]+|\d{1,2})[.)])\s+(?=\S)/, SENTENCE = /\b(will|shall|must|applying|in addition)\b/i, TERM = /^([A-Z][\w-]{1,9})\s*:\s+/;
export function readClause(text: string): TextLine[] {
  const lines = text.split("\n").filter((l) => l.trim()), glossary = lines.length > 5 && lines.every((l) => TERM.test(l.trim().replace(LABEL, "")));
  // The first list of a paragraph is the outer one; a list of the other kind inside it stands further in.
  let outer: "letter" | "roman" | "number" | null = null, count = 0, inner = false;
  const mark = (kind: NonNullable<typeof outer>, n: number) => (kind === "letter" ? String.fromCharCode(96 + n) : kind === "number" ? String(n) : roman(n));
  return lines.map((raw, i) => {
    const line = raw.trim(), found = line.match(LABEL);
    if (glossary) { const own = line.replace(LABEL, ""), m = own.match(TERM)!; return { kind: "term", label: m[1], text: own.slice(m[0].length), depth: 0 }; }
    if (!found) return { kind: i === 0 && lines.length > 1 && line.length <= 110 && !/[.:;,]$/.test(line) && !SENTENCE.test(line) ? "lead" : "plain", label: "", text: line, depth: 0 };
    const own = found[1].replace(/[().]/g, "");
    outer ??= /^\d/.test(own) ? "number" : own === "i" ? "roman" : "letter";
    if (own === mark(outer, count + 1)) { count++; inner = false; }
    else if (own === (outer === "roman" ? "a" : "i")) inner = true;
    return { kind: "item", label: found[1], text: line.slice(found[0].length), depth: inner ? 1 : 0 };
  });
}
/** Annexes printed as tables: the first column, then the labels that stand before each value. */
export const TABLES: Record<string, { first: string; columns: string[]; every: boolean }> = {
  A1: { first: "Document or report", columns: ["Submission", "Shared"], every: true },
  A2: { first: "Status", columns: ["Plenary", "Elections"], every: false },
};
/** A paragraph as a table row. `cells` is null when its text has none of the columns and runs across them. */
export type TableRow = { table: string; title: string; cells: string[] | null; rest: string[] };
export function readRow(c: Pick<Clause, "book" | "no" | "text">): TableRow | null {
  const [article, ...deeper] = c.no.split("."), table = `${c.book}${article}`, t = TABLES[table];
  if (!t || deeper.length !== 1) return null;
  const [title, ...lines] = c.text.split("\n").map((l) => l.trim()).filter(Boolean), left = [...lines];
  const cells = t.columns.map((name) => { const i = left.findIndex((l) => l.startsWith(`${name}:`)); return i < 0 ? "" : left.splice(i, 1)[0].slice(name.length + 1).trim().replace(/^[a-z]/, (l) => l.toUpperCase()); });
  const found = cells.some(Boolean);
  if (!found && !t.every) return null;
  return { table, title: (title ?? "").replace(/\s*:$/, ""), cells: found ? cells : null, rest: left };
}
const roman = (n: number): string => { let out = ""; for (const [v, r] of [[40, "xl"], [10, "x"], [9, "ix"], [5, "v"], [4, "iv"], [1, "i"]] as const) while (n >= v) { out += r; n -= v; } return out; };

const applies = (c: Change, on: string) => c.state === "passed" && c.kind !== "suspend" && c.adopted !== false && c.startsOn !== null && c.startsOn <= on;
/** The text as it stands on a day. */
export function textOn(seed: Clause[], changes: Change[], on: string): Clause[] {
  let list = seed;
  for (const c of changes.filter((c) => applies(c, on)).sort((a, b) => a.startsOn!.localeCompare(b.startsOn!) || a.id - b.id)) {
    if (c.kind === "remove") { const gone = list.find((x) => x.id === c.clause); if (gone) list = list.filter((x) => x !== gone && !under(x, gone)); }
    else if (c.kind === "add") {
      const at = list.findIndex((x) => x.id === c.clause);
      list = [...list.slice(0, at + 1), { id: `n${c.id}`, book: c.book, no: c.no, text: c.text }, ...(c.also ?? []).map((p, i) => ({ id: `n${c.id}-${i + 1}`, book: c.book, ...p })), ...list.slice(at + 1)];
    } else list = list.map((x) => (x.id === c.clause ? { ...x, no: c.no, text: c.text } : x));
  }
  return list;
}
export const END = "9999-12-31";
export const suspensionsOn = (changes: Change[], on: string) => changes.filter((c) => c.kind === "suspend" && c.state === "passed" && c.startsOn! <= on && c.until! >= on);

/** Monday to Friday. */
export function addWorkingDays(from: string, n: number): string {
  const d = new Date(`${from}T00:00:00Z`);
  while (n > 0) { d.setUTCDate(d.getUTCDate() + 1); if (d.getUTCDay() % 6) n--; }
  return d.toISOString().slice(0, 10);
}
export const daysBefore = (day: string, n: number) => new Date(Date.parse(day) - n * 86_400_000).toISOString().slice(0, 10);
/** Proposals are due three weeks before the meeting (17.2.2, Annex 1.6); a suspension may come up during it. */
export const isLate = (c: { kind: Kind; meetingOn: string }, today: string) => c.kind !== "suspend" && Date.parse(c.meetingOn) - Date.parse(today) < 21 * 86_400_000;

export type Piece = { text: string; kind: "same" | "out" | "in" };
/** Word by word, what was taken out and what was put in. */
export function compare(before: string, after: string): Piece[] {
  const a = before.split(/(\s+)/).filter(Boolean), b = after.split(/(\s+)/).filter(Boolean);
  let head = 0, tail = 0;
  while (head < a.length && head < b.length && a[head] === b[head]) head++;
  while (tail < a.length - head && tail < b.length - head && a[a.length - 1 - tail] === b[b.length - 1 - tail]) tail++;
  const x = a.slice(head, a.length - tail), y = b.slice(head, b.length - tail), out: Piece[] = [];
  const put = (text: string, kind: Piece["kind"]) => { const last = out[out.length - 1]; if (last?.kind === kind) last.text += text; else if (text) out.push({ text, kind }); };
  put(a.slice(0, head).join(""), "same");
  if (x.length * y.length > 1_500_000) { put(x.join(""), "out"); put(y.join(""), "in"); }
  else {
    const best = Array.from({ length: x.length + 1 }, () => new Uint16Array(y.length + 1));
    for (let i = x.length - 1; i >= 0; i--) for (let j = y.length - 1; j >= 0; j--) best[i][j] = x[i] === y[j] ? best[i + 1][j + 1] + 1 : Math.max(best[i + 1][j], best[i][j + 1]);
    for (let i = 0, j = 0; i < x.length || j < y.length;) {
      if (i < x.length && j < y.length && x[i] === y[j]) { put(x[i], "same"); i++; j++; }
      else if (i < x.length && (j === y.length || best[i + 1][j] >= best[i][j + 1])) put(x[i++], "out");
      else put(y[j++], "in");
    }
  }
  put(a.slice(a.length - tail).join(""), "same");
  return out;
}
