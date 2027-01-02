/** Keeps every change of the Constitution and Bylaws; the text of any day is the 2026-27 edition with the changes up to that day. */
import fs from "fs";
import path from "path";
import { BOOKS, CLAUSE_PICTURES, EARLIER_EDITIONS, EDITION, END, KIND_DONE, levelsOf, PROPOSERS, readClause, readRow, suspensionsOn, TABLES, textOn, type Change, type Clause, type TextLine } from "@shared/bylaws";
import { showPartialDate } from "@shared/councilProfile";
import { BYLAWS_2026 } from "../data/bylaws2026";
import { MSAP_ASSETS_DIR } from "./documentService";
import { BOTTOM, TOP, closeLetterhead, GREEN, INK, NAVY, openLetterhead, reportWriter, RULE, SOFT, WIDTH, X } from "./letterhead";
import { bookPages, termOfDay } from "./publicationService";
import { registerSnapshotStore } from "./snapshotStore";

type State = { nextId: number; changes: Change[] };
const initial = (): State => ({ nextId: 1, changes: [] });
let state = initial();
const save = registerSnapshotStore("bylaws", () => state, (saved: Partial<State>) => { state = { ...initial(), ...saved }; });
export function resetBylawsForTests(): void { state = initial(); }

const SEED: Clause[] = BYLAWS_2026.map(([book, no, text]) => ({ id: book + no, book, no, text }));
export const listChanges = (): Change[] => state.changes;
export const bylawsOn = (day: string): Clause[] => textOn(SEED, state.changes, day);
/** With every passed change, also those that start later: what a new proposal builds on. */
export const latestBylaws = (): Clause[] => bylawsOn(END);

export function addChange(c: Omit<Change, "id">): Change {
  const row = { ...c, id: state.nextId };
  state = { nextId: state.nextId + 1, changes: [...state.changes, row] };
  save();
  return row;
}
export function updateChange(id: number, change: Partial<Change>, by: string, what: string): Change {
  state = { ...state, changes: state.changes.map((c) => (c.id === id ? { ...c, ...change, log: [...c.log, { at: new Date().toISOString(), by, what }] } : c)) };
  save();
  return state.changes.find((c) => c.id === id)!;
}

export const whoProposed = (c: Change) => (c.from === "vpm" ? "Vice-President for Members" : c.from === "councils" ? c.councils.join(" and ") : PROPOSERS[c.from]);

const bylawsPages = (day: string) => bookPages("bylaws", { title: "Constitution and Bylaws", subtitle: EDITION, term: termOfDay(day), on: day, preparedBy: "Vice-President for Members (Secretary General)" });

let made: { key: string; pdf: Promise<Buffer> } | null = null;
/** Anyone may ask for the PDF, so the last one is kept until something changes. */
export function bylawsPdf(day: string): Promise<Buffer> {
  const key = `${day}|${JSON.stringify(bylawsPages(day))}|${JSON.stringify(state.changes.map((c) => [c.id, c.state, c.startsOn, c.until, c.adopted]))}`;
  if (made?.key !== key) { const next = { key, pdf: renderBylaws(day) }; next.pdf.catch(() => { if (made === next) made = null; }); made = next; }
  return made.pdf;
}

type Doc = ReturnType<typeof openLetterhead>["doc"];
/** Font, size, colour and the space before, by level. Each level is smaller and lighter than the one above. */
const STYLE = {
  article: { font: "head", size: 14, colour: NAVY, before: 16, after: 9, wide: 34, keep: 84 },
  section: { font: "bold", size: 11.2, colour: NAVY, before: 9, after: 4, wide: 48, keep: 58 },
  subsection: { font: "semi", size: 9.9, colour: NAVY, before: 5, after: 3, wide: 48, keep: 44 },
  text: { font: "text", size: 9.3, colour: INK, before: 0, after: 5, wide: 48, keep: 0 },
} as const;
type Cell = [text: string, font: string, colour: string];
const PAD = 5;
const cellHeight = (doc: Doc, width: number, cell: Cell[]) => cell.reduce((sum, [text, font]) => sum + doc.font(font).fontSize(8.9).heightOfString(text || " ", { width: width - 2 * PAD, lineGap: 1.5 }), 0);
const heightOfRow = (doc: Doc, widths: number[], cells: Cell[][]) => Math.max(...cells.map((c, i) => cellHeight(doc, widths[i], c))) + 7;
/** One row of an annex table, with a line under it; a colour behind it makes it the head. */
function tableRow(doc: Doc, widths: number[], cells: Array<Cell | Cell[]>, fill?: string): void {
  const all = cells.map((c) => (Array.isArray(c[0]) || !c.length ? c : [c]) as Cell[]), y = doc.y, high = heightOfRow(doc, widths, all);
  if (fill) doc.rect(X, y, WIDTH, high).fill(fill);
  let x = X;
  all.forEach((cell, i) => {
    let at = y + 4;
    for (const [text, font, colour] of cell) { doc.font(font).fontSize(8.9).fillColor(colour).text(text, x + PAD, at, { width: widths[i] - 2 * PAD, lineGap: 1.5 }); at = doc.y; }
    x += widths[i];
  });
  doc.moveTo(X, y + high).lineTo(X + WIDTH, y + high).lineWidth(0.6).strokeColor(RULE).stroke();
  doc.x = X;
  doc.y = y + high;
}
type Printed = Pick<Clause, "id" | "book" | "no" | "text">;
/** Prints the paragraphs, each by its level; `onTitle` hears of every part and article, with the page already turned. */
export function writeClauses(doc: Doc, room: (height: number) => void, list: Printed[], o: { after?: (c: Printed) => string; pictures?: Record<string, string>; onTitle?: (c: Printed, part: boolean) => void } = {}): void {
  const levels = levelsOf(list), pictures = o.pictures ?? Object.fromEntries(Object.entries(CLAUSE_PICTURES).map(([id, p]) => [id, path.join(MSAP_ASSETS_DIR, p.file)]));
  let book = "", table = "";
  for (const c of list) {
    if (c.book !== book) {
      book = c.book;
      doc.addPage();
      doc.y = TOP + 6;
      o.onTitle?.(c, true);
      doc.font("head").fontSize(26).fillColor(GREEN).text(BOOKS[c.book], X, doc.y, { width: WIDTH });
      doc.rect(X, doc.y + 4, 46, 3.5).fill(NAVY);
      doc.y += 12;
    }
    const row = readRow(c);
    if (row) {
      const t = TABLES[row.table], widths = [40, WIDTH - 40 - 2 * 122, 122, 122], note = o.after?.(c);
      const rest = [...row.rest, ...(note ? [note] : [])], cells = row.cells;
      const head = () => tableRow(doc, widths, [["No.", "semi", NAVY], [t.first, "semi", NAVY], ...t.columns.map((name): Cell => [name, "semi", NAVY])], "#E6F3EF");
      const own: Cell[][] = [[[c.no, "semi", GREEN]], [[row.title, cells || rest.length ? "medium" : "text", INK], ...(cells ? rest.map((r): Cell => [r, "text", SOFT]) : [])], ...(cells ? cells.map((v): Cell[] => [[v, "text", INK]]) : [rest.map((r): Cell => [r, "text", INK])])];
      const spans = cells ? widths : rest.length ? [40, widths[1], 244] : [40, WIDTH - 40];
      if (!cells && !rest.length) own.pop();
      const high = heightOfRow(doc, spans, own);
      if (table !== row.table) { room(high + 24); head(); table = row.table; } else if (doc.y + high > BOTTOM) { doc.addPage(); doc.y = TOP; head(); }
      tableRow(doc, spans, own);
      continue;
    }
    if (table) { doc.y += 8; table = ""; }
    const level = levels.get(c.id)!, s = STYLE[level], left = X + s.wide, width = WIDTH - s.wide, picture = pictures[c.id];
    const own = c.text.replace(/⅔/g, "2/3"); // The font has no sign for two thirds.
    const body = level === "article" ? own.toUpperCase() : level === "text" ? own : own.replace(/\s*:\s*$/, "");
    const lines: TextLine[] = level === "text" ? readClause(body) : [{ kind: "plain", label: "", text: body, depth: 0 }], note = o.after?.(c);
    if (note) lines.push({ kind: "plain", label: "", text: note, depth: 0 });
    if (doc.y > TOP + 1) doc.y += s.before;
    const gap = Math.max(20, ...lines.filter((l) => l.kind === "item").map((l) => doc.font("medium").fontSize(s.size).widthOfString(l.label) + 6));
    const print = (l: TextLine, first: boolean) => {
      const inset = l.kind === "term" ? 62 : l.kind === "item" ? gap : 0, x = left + l.depth * 20, wide = width - l.depth * 20 - inset;
      const set = () => doc.font(l.kind === "lead" ? "semi" : s.font).fontSize(s.size).fillColor(l.kind === "lead" ? NAVY : s.colour);
      const height = set().heightOfString(l.text, { width: wide, lineGap: 2 });
      room(picture && level === "article" ? BOTTOM - TOP : first ? Math.max(s.keep, Math.min(height, 30) + (lines.length > 1 ? 16 : 0)) : Math.min(height, 30));
      const y = doc.y;
      if (first) doc.font(level === "text" ? "semi" : s.font).fontSize(level === "text" ? 8.8 : s.size).fillColor(level === "article" ? NAVY : GREEN).text(c.no.replace(/^\d+\.0$/, ""), X, y + (level === "text" ? 0.4 : 0), { width: s.wide - 4, lineBreak: false });
      if (first && level === "article") o.onTitle?.(c, false);
      if (l.label) doc.font(l.kind === "term" ? "semi" : "medium").fontSize(s.size).fillColor(l.kind === "term" ? NAVY : GREEN).text(l.label, x, y, { width: inset, lineBreak: false });
      // Text fills the page and goes on at the top of the next one.
      doc.page.margins.bottom = doc.page.height - BOTTOM;
      set().text(l.text, x + inset, y, { width: wide, lineGap: 2 });
      doc.page.margins.bottom = 0;
      if (l.kind === "term") { doc.moveTo(x, doc.y + 1).lineTo(X + WIDTH, doc.y + 1).lineWidth(0.5).strokeColor(RULE).stroke(); doc.y += 4; }
      doc.y += l.kind === "item" ? 1.2 : 0;
    };
    lines.forEach((l, i) => print(l, i === 0));
    if (level === "article") doc.moveTo(X, doc.y + 2).lineTo(X + WIDTH, doc.y + 2).lineWidth(0.8).strokeColor(RULE).stroke();
    doc.x = X;
    doc.y += s.after;
    if (picture && fs.existsSync(picture)) {
      const { width: pw, height: ph } = (doc as unknown as { openImage(f: string): { width: number; height: number } }).openImage(picture), h = (WIDTH * ph) / pw;
      if (doc.y + h > BOTTOM) { doc.addPage(); doc.y = TOP; }
      doc.image(picture, X, doc.y + 4, { width: WIDTH });
      doc.x = X;
      doc.y += h + 14;
    }
  }
}

/** The parts and articles with their pages; the pages are filled in once they are known. */
export function writeContents(doc: Doc, room: (height: number) => void, list: Printed[], last: string): { found: () => void; finish: () => void } {
  const page = () => { const r = doc.bufferedPageRange(); return r.start + r.count; };
  const rows: Array<{ at: number; y: number; to: number }> = [], articles = list.filter((c) => !c.no.includes(".")), parts = new Set(articles.map((c) => c.book)).size + 1;
  doc.font("bold").fontSize(14).fillColor(NAVY).text("Contents", X, doc.y, { width: WIDTH });
  // The rows move closer together when that keeps the contents on one page.
  const fits = (BOTTOM - doc.y - parts * 21 - 2) / articles.length, step = fits >= 11 ? Math.min(fits, 13) : 12.4;
  const row = (no: string, label: string, part: boolean) => {
    room(part ? (label === last ? 21 : 21 + step) : step);
    if (part) doc.y += 6;
    const y = doc.y;
    doc.font(part ? "bold" : "text").fontSize(part ? 11 : 8.9).fillColor(part ? NAVY : INK);
    if (no) doc.text(no, X, y, { width: 20, lineBreak: false });
    doc.text(label, X + (part ? 0 : 22), y, { width: WIDTH - 60, lineBreak: false });
    rows.push({ at: page() - 1, y, to: 0 });
    doc.x = X;
    doc.y = y + (part ? 15 : step);
  };
  let book = "";
  for (const c of articles) { if (c.book !== book) { book = c.book; row("", BOOKS[c.book], true); } row(c.no, c.text.toUpperCase(), false); }
  row("", last, true);
  let next = 0;
  return {
    found: () => { rows[next++].to = page(); },
    finish: () => {
      const end = page() - 1;
      for (const r of rows) { doc.switchToPage(r.at); doc.page.margins.bottom = 0; doc.font("semi").fontSize(9).fillColor(GREEN).text(String(r.to), X, r.y, { width: WIDTH, align: "right", lineBreak: false }); }
      doc.switchToPage(end);
    },
  };
}

/** The whole text of a day, with the list of changes at the end. */
export async function renderBylaws(day: string): Promise<Buffer> {
  const { doc, finished, room } = openLetterhead("Constitution and Bylaws of MSA-Pakistan", "Constitution and Bylaws", bylawsPages(day));
  const list = bylawsOn(day), paused = new Map(suspensionsOn(state.changes, day).map((c) => [c.clause, c.until!]));
  const done = state.changes.filter((c) => c.state === "passed" && c.startsOn! <= day && c.adopted !== false);
  doc.font("head").fontSize(22).fillColor(NAVY).text("Constitution and Bylaws", X, 126, { width: WIDTH });
  doc.font("bold").fontSize(11).fillColor(GREEN).text(EDITION, { width: WIDTH });
  doc.font("text").fontSize(9.5).fillColor(SOFT).text(`Text in force on ${showPartialDate(day)}${done.length ? `, with ${done.length} recorded change${done.length === 1 ? "" : "s"}` : ""}.`, { width: WIDTH });
  doc.y += 8;
  const contents = writeContents(doc, room, list, "History");
  writeClauses(doc, room, list, { onTitle: contents.found, after: (c) => (paused.has(c.id) ? `[Suspended until ${showPartialDate(paused.get(c.id)!)}]` : "") });
  doc.addPage();
  doc.y = TOP + 6;
  contents.found();
  const { table } = reportWriter(doc, room);
  doc.font("head").fontSize(26).fillColor(GREEN).text("History", X, doc.y, { width: WIDTH });
  doc.y += 6;
  table({ title: "Editions", empty: "", columns: [{ label: "Date", width: 2 }, { label: "Edition", width: 7 }], rows: EARLIER_EDITIONS.map(([on, what]) => [showPartialDate(on), what]) });
  table({
    title: "Recorded changes", empty: "No change has been recorded since the 2026-27 edition.",
    columns: [{ label: "In force from", width: 2 }, { label: "Paragraph", width: 2.2 }, { label: "Change", width: 2.4 }, { label: "Proposed by", width: 3 }, { label: "Decision", width: 3.4 }],
    rows: done.map((c) => [showPartialDate(c.startsOn!), `${BOOKS[c.book]} ${c.no}`, KIND_DONE[c.kind], whoProposed(c), c.votes ? `${c.meeting}: ${c.votes.for} for, ${c.votes.against} against, ${c.votes.abstain} abstained` : c.adopted ? `Adopted on ${showPartialDate(c.adoptedOn!)}` : "To be presented at the next NGA"]),
  });
  contents.finish();
  closeLetterhead(doc, "Constitution and Bylaws of MSA-Pakistan", null);
  return finished;
}
