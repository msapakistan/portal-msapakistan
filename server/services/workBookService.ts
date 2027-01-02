/** The work book of an LC President or Coordinator as a PDF that can be printed or filled in on a computer. */
import { KIND_FACTS, workBookTitle, type WorkFacts, type WorkType } from "@shared/councilWork";
import { termKey } from "@shared/councilPosts";
import { showPartialDate } from "@shared/councilProfile";
import { EDITION } from "@shared/bylaws";
import type { LocalCouncilEntry } from "@shared/localCouncils";
import { workBook, type Block, type Column } from "../data/workBook";
import { BYLAWS_2026 } from "../data/bylaws2026";
import { bylawsOn, listChanges } from "./bylawsService";
import { holdersOf } from "./councilVacancyService";
import { BOTTOM, closeLetterhead, GREEN, INK, NAVY, openLetterhead, RULE, SOFT, TOP, WIDTH, X } from "./letterhead";
import { councilName } from "./localCouncilService";
import { bookPages } from "./publicationService";

type Doc = ReturnType<typeof openLetterhead>["doc"];
const MINT = "#E7F4F0", LINE = "#9DB5AE", PAD = 5;
export type BookRequest = { type: WorkType; term: string; on: string; nga: string | null; council: { entry: LocalCouncilEntry; head: string; facts: WorkFacts } | null };

/** Boxes to tick and lines to type in. Both are drawn on the page too, so the book also works on paper. */
function fields(doc: Doc) {
  doc.font("Helvetica").fontSize(9);
  doc.initForm();
  // Viewers that draw the tick themselves need the sign and its font named.
  const signs = doc.ref({ Type: "Font", Subtype: "Type1", BaseFont: "ZapfDingbats" });
  signs.end(undefined as never);
  (doc as unknown as { _acroform: { fonts: Record<string, unknown> } })._acroform.fonts.ZaDb = signs;
  const S = 10;
  const look = (on: boolean) => {
    const r = doc.ref({ Type: "XObject", Subtype: "Form", BBox: [0, 0, S, S], Resources: {} });
    r.end(on ? `q 0.063 0.431 0.357 RG 1.6 w 1 J 1 j 2 5.2 m 4.2 2.6 l 8 7.8 l S Q` : "q Q");
    return r;
  };
  const yes = look(true), no = look(false);
  let n = 0;
  return {
    tick: (x: number, y: number) => {
      doc.roundedRect(x, y, S, S, 2).lineWidth(0.9).strokeColor(GREEN).stroke();
      doc.font("Helvetica").formCheckbox(`tick${++n}`, x, y, S, S, { AP: { N: { Yes: yes, Off: no } }, AS: "Off", DA: new String("/ZaDb 0 Tf 0.063 0.431 0.357 rg"), MK: { CA: "4" } } as never);
    },
    line: (x: number, y: number, w: number, h: number, label: string, tall = false, value = "") => void doc.font("Helvetica").formText(`text${++n}`, x, y, w, h, { fontSize: 9, multiline: tall, ...(value && { value }), TU: new String(label.slice(0, 120)) } as never),
  };
}

function writer(doc: Doc, room: (height: number) => void, clause: (id: string) => string) {
  const form = fields(doc);
  const next = () => { doc.addPage(); doc.x = X; doc.y = TOP; };
  const words = (t: string, o: { font?: string; size?: number; colour?: string; x?: number; width?: number; gap?: number } = {}) => {
    const x = o.x ?? X, width = o.width ?? WIDTH, set = () => doc.font(o.font ?? "text").fontSize(o.size ?? 10).fillColor(o.colour ?? INK);
    room(Math.min(set().heightOfString(t, { width, lineGap: 2.4 }), 60));
    doc.page.margins.bottom = doc.page.height - BOTTOM;
    set().text(t, x, doc.y, { width, lineGap: 2.4 });
    doc.page.margins.bottom = 0;
    doc.x = X;
    doc.y += o.gap ?? 5;
  };
  const widthsOf = (columns: Column[]) => { const all = columns.reduce((s, c) => s + c.width, 0); return columns.map((c) => (c.width / all) * WIDTH); };
  const cellHeight = (t: string, w: number, font: string, size: number) => doc.font(font).fontSize(size).heightOfString(t || " ", { width: w - 2 * PAD, lineGap: 1 });
  const headRow = (columns: Column[], widths: number[], mark?: number) => {
    const h = Math.max(...columns.map((c, i) => cellHeight(c.label, widths[i], "semi", 8.8))) + 9, y = doc.y;
    doc.rect(X, y, WIDTH, h).fill(MINT);
    let x = X;
    columns.forEach((c, i) => { if (i === mark) doc.rect(x, y, widths[i], h).fill(GREEN); doc.font("semi").fontSize(8.8).fillColor(i === mark ? "#FFFFFF" : NAVY).text(c.label, x + PAD, y + 4.5, { width: widths[i] - 2 * PAD, lineGap: 1 }); x += widths[i]; });
    doc.x = X; doc.y = y + h;
    return h;
  };
  const rowHigh = (r: string[], widths: number[]) => Math.max(...r.map((c, i) => cellHeight(c, widths[i], i === 0 ? "semi" : "text", 9))) + 9;
  /** A table of up to a third of a page stays whole, together with its heading. */
  const whole = (b?: Block) => {
    if (b?.kind !== "table" && !(b?.kind === "sheet" && b.first)) return 0;
    const widths = widthsOf(b.columns), h = 24 + (b.kind === "table" ? b.rows.reduce((n, r) => n + rowHigh(r, widths), 0) : b.first!.reduce((n, t) => n + Math.max(b.tall ?? 21, cellHeight(t, widths[0], "medium", 8.8) + 9), 0));
    return h < 250 ? h : 0;
  };
  const draw = (b: Block, after?: Block) => {
    switch (b.kind) {
      case "page": if (doc.y > TOP + 60) next(); return;
      case "text": return words(b.text);
      case "head": room(Math.max(92, whole(after) + 34)); if (doc.y > TOP + 1) doc.y += 9; return words(b.text, { font: "bold", size: 12.5, colour: GREEN, gap: 3 });
      case "note": {
        const h = doc.font("medium").fontSize(10).heightOfString(b.text, { width: WIDTH - 30, lineGap: 2.4 }) + 18;
        room(h + 8);
        const y = doc.y + 3;
        doc.roundedRect(X, y, WIDTH, h, 5).fill("#F1F8F5"); doc.rect(X, y, 4, h).fill(GREEN);
        doc.font("medium").fontSize(10).fillColor(NAVY).text(b.text, X + 16, y + 9, { width: WIDTH - 30, lineGap: 2.4 });
        doc.x = X; doc.y = y + h + 9;
        return;
      }
      case "letter":
      case "clause": {
        const t = b.kind === "clause" ? clause(b.id) : b.text;
        doc.y += 2;
        for (const p of t.split(b.kind === "letter" ? /\n\n/ : /\n/)) words(p, { x: X + 14, width: WIDTH - 28, size: 9.4, gap: b.kind === "letter" ? 7 : 3 });
        doc.y += 6;
        return;
      }
      case "list": case "check":
        for (const item of b.items) {
          const size = 10, left = b.kind === "check" ? 19 : 14, h = doc.font("text").fontSize(size).heightOfString(item, { width: WIDTH - left, lineGap: 2.2 });
          room(h + 4);
          const y = doc.y;
          if (b.kind === "check") form.tick(X + 1, y + 0.8); else doc.circle(X + 4, y + 6.4, 1.8).fill(GREEN);
          doc.font("text").fontSize(size).fillColor(INK).text(item, X + left, y, { width: WIDTH - left, lineGap: 2.2 });
          doc.x = X; doc.y = y + h + (b.kind === "check" ? 5 : 3);
        }
        doc.y += 3;
        return;
      case "table": {
        const widths = widthsOf(b.columns), named = b.columns.some((c) => c.label), high = (r: string[]) => rowHigh(r, widths);
        room(Math.max((named ? 24 : 0) + high(b.rows[0]) + 20, whole(b)));
        if (named) headRow(b.columns, widths, b.mark);
        for (const r of b.rows) {
          const h = high(r);
          if (doc.y + h > BOTTOM) { next(); if (named) headRow(b.columns, widths, b.mark); }
          const y = doc.y;
          let x = X;
          r.forEach((c, i) => { if (i === b.mark) doc.rect(x, y, widths[i], h).fill(MINT); doc.font(i === 0 || i === b.mark ? "semi" : "text").fontSize(9).fillColor(i === 0 ? NAVY : INK).text(c, x + PAD, y + 4.5, { width: widths[i] - 2 * PAD, lineGap: 1 }); x += widths[i]; });
          doc.moveTo(X, y + h).lineTo(X + WIDTH, y + h).lineWidth(0.5).strokeColor(RULE).stroke();
          doc.x = X; doc.y = y + h;
        }
        doc.y += 8;
        return;
      }
      case "sheet": {
        const widths = widthsOf(b.columns), high = (i: number) => Math.max(b.tall ?? 21, b.first ? cellHeight(b.first[i] ?? "", widths[0], "medium", 8.8) + 9 : 0);
        room(Math.max(24 + Math.min(3, b.rows) * (b.tall ?? 21), whole(b)));
        const grid = (top: number) => { let x = X; for (const w of [0, ...widths]) { x += w; doc.moveTo(x, top).lineTo(x, doc.y).lineWidth(0.5).strokeColor(LINE).stroke(); } };
        let top = doc.y;
        headRow(b.columns, widths);
        for (let i = 0; i < b.rows; i++) {
          const h = high(i);
          if (doc.y + h > BOTTOM && !b.first && !b.exact && i >= b.rows * 0.35) break;
          if (doc.y + h > BOTTOM) { grid(top); next(); top = doc.y; headRow(b.columns, widths); }
          const y = doc.y;
          let x = X;
          widths.forEach((w, n) => {
            if (n === 0 && b.first) doc.font("medium").fontSize(8.8).fillColor(NAVY).text(b.first[i] ?? "", x + PAD, y + 4.5, { width: w - 2 * PAD, lineGap: 1 });
            else form.line(x + 1, y + 1, w - 2, h - 2, `${b.columns[n].label}${b.first ? `, ${b.first[i]}` : `, row ${i + 1}`}`, (b.tall ?? 0) > 24, n === 1 ? b.values?.[i] : "");
            x += w;
          });
          doc.moveTo(X, y + h).lineTo(X + WIDTH, y + h).lineWidth(0.5).strokeColor(LINE).stroke();
          doc.x = X; doc.y = y + h;
        }
        grid(top);
        doc.y += 10;
        return;
      }
      case "fill": {
        const per = b.half ? 2 : 1, gap = 18, w = (WIDTH - gap * (per - 1)) / per;
        for (let i = 0; i < b.fields.length; i += per) {
          room(34);
          const y = doc.y;
          b.fields.slice(i, i + per).forEach((label, n) => {
            const x = X + n * (w + gap);
            doc.font("semi").fontSize(8.4).fillColor(SOFT).text(label, x, y, { width: w, lineBreak: false });
            form.line(x, y + 11, w, 17, label);
            doc.moveTo(x, y + 28.5).lineTo(x + w, y + 28.5).lineWidth(0.6).strokeColor(LINE).stroke();
          });
          doc.x = X; doc.y = y + 35;
        }
        doc.y += 3;
        return;
      }
      case "box": {
        const label = b.label ? doc.font("semi").fontSize(9).heightOfString(b.label, { width: WIDTH }) + 4 : 0, h = Math.min(b.height, BOTTOM - TOP - 90);
        room(label + h + 8);
        if (b.label) doc.font("semi").fontSize(9).fillColor(SOFT).text(b.label, X, doc.y, { width: WIDTH });
        const y = doc.y + 3;
        doc.roundedRect(X, y, WIDTH, h, 4).lineWidth(0.7).strokeColor(LINE).stroke();
        form.line(X + 3, y + 3, WIDTH - 6, h - 6, b.label || "Notes", true);
        doc.x = X; doc.y = y + h + 9;
        return;
      }
      case "month": {
        // Three to a page: the title, the deadlines and room for the council's own plans.
        const inner = b.items.reduce((h, t) => h + doc.font("text").fontSize(9.2).heightOfString(t, { width: WIDTH - 40, lineGap: 1.6 }) + 4, 0), h = Math.max(232, 30 + inner + 76);
        room(h);
        const y = doc.y;
        doc.roundedRect(X, y, WIDTH, h - 10, 5).lineWidth(0.7).strokeColor(LINE).stroke();
        doc.font("bold").fontSize(11.5).fillColor(NAVY).text(b.title, X + 10, y + 8, { width: WIDTH - 20 });
        doc.y = y + 28;
        for (const t of b.items) { const at = doc.y; form.tick(X + 10, at + 0.4); doc.font("text").fontSize(9.2).fillColor(INK).text(t, X + 28, at, { width: WIDTH - 40, lineGap: 1.6 }); doc.y += 4; }
        const at = doc.y + 2;
        doc.font("semi").fontSize(8.4).fillColor(SOFT).text("Our plans, meetings, exams and holidays", X + 10, at, { width: WIDTH - 20 });
        form.line(X + 10, at + 12, WIDTH - 20, y + h - 16 - (at + 12), `Plans for ${b.title}`, true);
        doc.x = X; doc.y = y + h;
      }
    }
  };
  return { draw, next, words };
}

export async function renderWorkBook(r: BookRequest): Promise<Buffer> {
  const title = workBookTitle(r.type), kind = KIND_FACTS[r.type].name, name = r.council ? councilName(r.council.entry) : "";
  const pages = bookPages("other", { title, subtitle: name || kind, kindLabel: name ? kind : "For every " + kind, term: r.term, on: r.on, council: name || undefined, preparedBy: "MSA-Pakistan National Office", set: "short" });
  const { doc, finished, room } = openLetterhead(`${title}, ${name || kind}, ${r.term}`, title, pages);
  const seed = new Map(bylawsOn(r.on).map((c) => [c.id, c]));
  const { draw, next, words } = writer(doc, room, (id) => (seed.get(id)?.text ?? BYLAWS_2026.find(([book, no]) => book + no === id)?.[2] ?? "").split("\n").filter((l) => !/^\(NOC\)$|^SAMPLE /.test(l.trim())).join("\n"));
  const chapters = workBook({
    type: r.type, term: r.term, nga: r.nga,
    council: r.council && { name, institute: r.council.entry.institute, code: r.council.entry.code, head: r.council.head, facts: r.council.facts, holders: Object.fromEntries(holdersOf(r.council.entry, termKey(r.term))) },
  });

  doc.y = 128;
  words("Contents", { font: "head", size: 20, colour: NAVY, gap: 8 });
  const at = doc.bufferedPageRange().count - 1, rows = chapters.map((c, i) => {
    const y = doc.y;
    doc.font("bold").fontSize(11).fillColor(GREEN).text(String(i + 1), X, y, { width: 24, lineBreak: false });
    doc.font("semi").fontSize(11).fillColor(NAVY).text(c.title, X + 26, y, { width: WIDTH - 70 });
    if (c.lead) doc.font("text").fontSize(8.8).fillColor(SOFT).text(c.lead, X + 26, doc.y + 1, { width: WIDTH - 70 });
    doc.x = X; doc.y += 8;
    return y;
  });
  // A passed motion may have changed a rule after this book was written.
  const changed = listChanges().filter((c) => c.state === "passed" && c.kind !== "wording" && c.startsOn! <= r.on && (!c.until || c.until >= r.on));
  words(`Written from the Constitution and Bylaws, ${EDITION}.`, { size: 8.6, colour: SOFT, gap: 3 });
  if (changed.length) draw({ kind: "note", text: `Changed since then, so read the present text in the portal: ${changed.map((c) => `${c.book === "A" ? "Annex" : c.book === "C" ? "Constitution" : "Bylaws"} ${c.no}`).join(", ")}.` });

  const starts = chapters.map((c, i) => {
    next();
    const start = doc.bufferedPageRange().count;
    doc.y = TOP + 4;
    doc.font("bold").fontSize(10).fillColor(GREEN).text(`Chapter ${i + 1}`, X, doc.y, { width: WIDTH });
    doc.font("head").fontSize(22).fillColor(NAVY).text(c.title, X, doc.y + 1, { width: WIDTH });
    if (c.lead) doc.font("text").fontSize(10.5).fillColor(SOFT).text(c.lead, X, doc.y + 2, { width: WIDTH });
    doc.rect(X, doc.y + 7, 46, 3).fill(GREEN);
    doc.x = X; doc.y += 20;
    c.blocks.forEach((b, n) => draw(b, c.blocks[n + 1]));
    return start;
  });
  const end = doc.bufferedPageRange().count - 1;
  doc.switchToPage(at);
  doc.page.margins.bottom = 0;
  rows.forEach((y, i) => doc.font("semi").fontSize(10.5).fillColor(GREEN).text(String(starts[i]), X, y, { width: WIDTH, align: "right", lineBreak: false }));
  doc.switchToPage(end);
  closeLetterhead(doc, `${title}, ${name || kind}, ${showPartialDate(r.on)}`, null);
  return finished;
}
