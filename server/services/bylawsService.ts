/** Keeps every change of the Constitution and Bylaws; the text of any day is the 2026-27 edition with the changes up to that day. */
import fs from "fs";
import path from "path";
import { BOOKS, CLAUSE_PICTURES, EARLIER_EDITIONS, EDITION, END, KIND_DONE, PROPOSERS, suspensionsOn, textOn, type Change, type Clause } from "@shared/bylaws";
import { showPartialDate } from "@shared/councilProfile";
import { BYLAWS_2026 } from "../data/bylaws2026";
import { MSAP_ASSETS_DIR } from "./documentService";
import { BOTTOM, TOP, closeLetterhead, GREEN, INK, NAVY, openLetterhead, reportWriter, SOFT, WIDTH, X } from "./letterhead";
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

/** The whole text of a day, with the list of changes at the end. */
export async function renderBylaws(day: string): Promise<Buffer> {
  const { doc, finished, room } = openLetterhead("Constitution and Bylaws of MSA-Pakistan", "Constitution and Bylaws", bylawsPages(day));
  const list = bylawsOn(day), paused = new Map(suspensionsOn(state.changes, day).map((c) => [c.clause, c.until!]));
  const done = state.changes.filter((c) => c.state === "passed" && c.startsOn! <= day && c.adopted !== false);
  doc.font("head").fontSize(22).fillColor(NAVY).text("Constitution and Bylaws", X, 150, { width: WIDTH });
  doc.font("bold").fontSize(11).fillColor(GREEN).text(EDITION, { width: WIDTH });
  doc.font("text").fontSize(9.5).fillColor(SOFT).text(`Text in force on ${showPartialDate(day)}${done.length ? `, with ${done.length} recorded change${done.length === 1 ? "" : "s"}` : ""}.`, { width: WIDTH });
  doc.y += 8;
  let book = "";
  for (const c of list) {
    if (c.book !== book) {
      book = c.book;
      room(130);
      doc.font("head").fontSize(17).fillColor(NAVY).text(BOOKS[c.book], X, doc.y + 4, { width: WIDTH });
      doc.y += 6;
    }
    const title = !c.no.includes("."), size = title ? 11.5 : 9.4, wide = title ? 30 : 48, left = X + wide, width = WIDTH - wide;
    const text = c.text + (paused.has(c.id) ? `\n[Suspended until ${showPartialDate(paused.get(c.id)!)}]` : "");
    const set = () => doc.font(title ? "head" : "text").fontSize(size).fillColor(title ? NAVY : INK);
    if (title) doc.y += 9;
    const lines = text.split("\n"), first = set().heightOfString(lines[0], { width, lineGap: 2 });
    room(CLAUSE_PICTURES[c.id] ? BOTTOM - TOP : title ? 60 : Math.min(first, 30));
    const y = doc.y;
    doc.font(title ? "head" : "bold").fontSize(title ? size : 8.8).fillColor(title ? NAVY : GREEN).text(c.no, X, y, { width: wide - 4, lineBreak: false });
    // Text fills the page and goes on at the top of the next one.
    let at = y;
    for (const line of lines) {
      doc.y = at;
      room(Math.min(set().heightOfString(line, { width, lineGap: 2 }), 30));
      doc.page.margins.bottom = doc.page.height - BOTTOM;
      set().text(line, left, doc.y, { width, lineGap: 2 });
      doc.page.margins.bottom = 0;
      at = doc.y;
    }
    doc.x = X;
    doc.y = at + 4;
    const picture = CLAUSE_PICTURES[c.id] && path.join(MSAP_ASSETS_DIR, CLAUSE_PICTURES[c.id].file);
    if (picture && fs.existsSync(picture)) {
      const { width: pw, height: ph } = (doc as unknown as { openImage(f: string): { width: number; height: number } }).openImage(picture), h = (WIDTH * ph) / pw;
      // The heading stays on the page of its picture.
      if (doc.y + h > BOTTOM) { doc.addPage(); doc.y = TOP; }
      doc.image(picture, X, doc.y + 4, { width: WIDTH });
      doc.x = X;
      doc.y += h + 14;
    }
  }
  room(260);
  doc.y += 14;
  const { table } = reportWriter(doc, room);
  doc.font("head").fontSize(17).fillColor(NAVY).text("History", X, doc.y, { width: WIDTH });
  doc.y += 6;
  table({ title: "Editions", empty: "", columns: [{ label: "Date", width: 2 }, { label: "Edition", width: 7 }], rows: EARLIER_EDITIONS.map(([on, what]) => [showPartialDate(on), what]) });
  table({
    title: "Recorded changes", empty: "No change has been recorded since the 2026-27 edition.",
    columns: [{ label: "In force from", width: 2 }, { label: "Paragraph", width: 2.2 }, { label: "Change", width: 2.4 }, { label: "Proposed by", width: 3 }, { label: "Decision", width: 3.4 }],
    rows: done.map((c) => [showPartialDate(c.startsOn!), `${BOOKS[c.book]} ${c.no}`, KIND_DONE[c.kind], whoProposed(c), c.votes ? `${c.meeting}: ${c.votes.for} for, ${c.votes.against} against, ${c.votes.abstain} abstained` : c.adopted ? `Adopted on ${showPartialDate(c.adoptedOn!)}` : "To be presented at the next NGA"]),
  });
  closeLetterhead(doc, "Constitution and Bylaws of MSA-Pakistan", null);
  return finished;
}
