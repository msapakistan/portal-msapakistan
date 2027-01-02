/** The A4 letterhead that official letters, MOUs and committee reports are written on. */
import fs from "fs";
import path from "path";
import PDFDocument from "pdfkit";
import { readLetter, type Line } from "@shared/letterText";
import type { BookPages } from "@shared/publications";
import { backPage, innerPages, titlePage } from "./bookPages";
import { MSAP_ASSETS_DIR } from "./documentService";
import { BISMILLAH_BOX, BISMILLAH_PATHS, EMBLEM_BOX, EMBLEM_PATHS, LOGO_BOX, LOGO_PATHS } from "@shared/letterArt";

export const W = 595.28, H = 841.89, X = 62, WIDTH = W - 2 * X, TOP = 32, BOTTOM = H - 72;
export const NAVY = "#1B355E", GREEN = "#106E5B", INK = "#23344E", SOFT = "#5D7086", RULE = "#C9D6D2";
type Doc = InstanceType<typeof PDFDocument>;

/** Documents that have a title page and a back page. */
const books = new WeakMap<Doc, BookPages>();
const SHEET = { W, H, X, WIDTH, TOP, BOTTOM };

/** A new document with the official font, Montserrat, as "light", "text", "medium", "semi", "bold", "italic", "boldItalic" and "head", and the logo on its first page. With `book`, its title pages come before; `only` stops after them. */
export function openLetterhead(title: string, subject: string, book: BookPages | null = null, only = false): { doc: Doc; finished: Promise<Buffer>; room: (height: number) => void } {
  const doc = new PDFDocument({ size: [W, H], margins: { top: TOP, bottom: 0, left: X, right: X }, bufferPages: true, info: { Title: title, Author: "MSA-Pakistan", Subject: subject } });
  const chunks: Buffer[] = [];
  const finished = new Promise<Buffer>((resolve, reject) => { doc.on("data", (b: Buffer) => chunks.push(b)); doc.on("end", () => resolve(Buffer.concat(chunks))); doc.on("error", reject); });
  for (const [key, file, plain] of [["light", "Light", "Helvetica"], ["text", "Regular", "Helvetica"], ["medium", "Medium", "Helvetica"], ["semi", "SemiBold", "Helvetica-Bold"], ["bold", "Bold", "Helvetica-Bold"], ["italic", "Italic", "Helvetica-Oblique"], ["boldItalic", "BoldItalic", "Helvetica-BoldOblique"], ["head", "ExtraBold", "Helvetica-Bold"]]) {
    const found = path.join(MSAP_ASSETS_DIR, "letter-fonts", `Montserrat-${file}.ttf`);
    doc.registerFont(key, fs.existsSync(found) ? found : plain);
  }
  const room = (height: number) => { if (doc.y + height > BOTTOM) { doc.addPage(); doc.y = TOP; } };
  if (book) {
    books.set(doc, book);
    titlePage(doc, book, SHEET);
  } else ground(doc);
  doc.on("pageAdded", () => ground(doc));
  if (book) {
    innerPages(doc, book, SHEET, () => { doc.addPage(); doc.x = X; doc.y = TOP; });
    if (only) return { doc, finished, room };
    doc.addPage();
  }
  const k = 132 / LOGO_BOX.w;
  doc.save().translate(X, 44).scale(k).translate(-LOGO_BOX.x, -LOGO_BOX.y);
  for (const [colour, p] of LOGO_PATHS) doc.path(p).fill(colour);
  doc.restore();
  const b = 78 / BISMILLAH_BOX.w;
  doc.save().translate(W - X - 78, 46 + BISMILLAH_BOX.h * b).scale(b, -b);
  for (const p of BISMILLAH_PATHS) doc.path(p).fill(GREEN);
  doc.restore();
  doc.font("semi").fontSize(8.3).fillColor(NAVY).text("Medical Students' Association of Pakistan", X, 80, { width: WIDTH, align: "right" }).font("text").fontSize(8.3).fillColor(SOFT).text("msapakistan.org", { width: WIDTH, align: "right" });
  doc.moveTo(X, 114).lineTo(W - X, 114).lineWidth(0.8).strokeColor(RULE).stroke();
  return { doc, finished, room };
}

const FOOT = 52;
/** The grey emblem behind the text of every page. */
function ground(doc: Doc): void {
  const size = 400, k = size / EMBLEM_BOX.w;
  // Text that runs on to this page takes the last colour used, which must stay its own.
  const own = doc as unknown as { _fillColor: unknown }, colour = own._fillColor;
  doc.save().fillOpacity(0.09).translate((W - size) / 2, (H - EMBLEM_BOX.h * k) / 2 + 20).scale(k).translate(-EMBLEM_BOX.x, -EMBLEM_BOX.y);
  for (const p of EMBLEM_PATHS) doc.path(p).fill("#7A8490");
  doc.restore();
  own._fillColor = colour;
}

/** Colour bands, our name in the footer and page numbers on every page, and a watermark when it is not final. Ends the document. */
export function closeLetterhead(doc: Doc, footer: string | null, watermark: string | null): void {
  const { count } = doc.bufferedPageRange(), book = books.get(doc);
  for (let i = book ? 1 : 0; i < count; i++) {
    doc.switchToPage(i);
    doc.page.margins.bottom = 0;
    const band = doc.linearGradient(0, 0, W, 0).stop(0, NAVY).stop(1, "#138A73");
    doc.rect(0, 0, W, 9).fill(band);
    if (watermark) { doc.save().fillOpacity(0.07).rotate(-38, { origin: [W / 2, H / 2] }).font("head").fontSize(88).fillColor("#B01C2A"); doc.text(watermark, (W - doc.widthOfString(watermark)) / 2, H / 2 - 60, { lineBreak: false }).restore(); }
    doc.font("text").fontSize(7.5).fillColor(SOFT);
    if (footer) doc.text(footer, X, H - FOOT - 13, { width: WIDTH * 0.75, lineBreak: false });
    doc.text(`Page ${i + 1} of ${book ? count + 1 : count}`, X, H - FOOT - 13, { width: WIDTH, align: "right", lineBreak: false });
    doc.rect(0, H - FOOT, W, FOOT).fill(band);
    // The official white logo.
    const k = 36 / LOGO_BOX.h;
    doc.save().translate(X, H - FOOT + 8).scale(k).translate(-LOGO_BOX.x, -LOGO_BOX.y);
    for (const [, p] of LOGO_PATHS) doc.path(p).fill("#FFFFFF");
    doc.restore();
    doc.font("semi").fontSize(9).fillColor("#FFFFFF").text("Medical Students Nationwide", X, H - FOOT + 14, { width: WIDTH, align: "right", lineBreak: false });
    doc.font("light").fontSize(8.5).text("msapakistan.org", X, H - FOOT + 27, { width: WIDTH, align: "right", lineBreak: false });
  }
  if (book) { doc.switchToPage(count - 1); doc.removeAllListeners("pageAdded"); doc.addPage(); backPage(doc, book, SHEET); }
  doc.end();
}

const SIZE = 10.2, GAP = 3.2;
/** The text of a letter, word by word, so that every style can share a line and a long paragraph can go on to the next page. */
export function drawLetterText(doc: Doc, body: string, room: (height: number) => void): void {
  const lines = readLetter(body);
  const font = (bold: boolean, heading: boolean, italic = false) => doc.font(italic ? (bold || heading ? "boldItalic" : "italic") : heading ? "head" : bold ? "bold" : "text").fontSize(heading ? 13 : SIZE);
  type Word = { text: string; width: number; bold: boolean; italic: boolean; underline: boolean };
  const layOut = (l: Line, width: number): Word[][] => {
    const rows: Word[][] = [[]];
    let used = 0;
    for (const s of l.spans) for (const text of s.text.split(/(\s+)/).filter(Boolean)) {
      font(s.bold, l.kind === "heading", s.italic);
      const space = /^\s+$/.test(text);
      // A word longer than the line, like a web address, is cut.
      const pieces = !space && doc.widthOfString(text) > width ? Array.from(text) : [text];
      for (const piece of pieces) {
        const w = doc.widthOfString(piece), row = rows[rows.length - 1];
        // Words of two styles may touch ("**Dr X**,"), so a line only breaks after a space or inside a long word.
        if (!space && used + w > width && row.length) {
          let from = row.length;
          if (pieces.length === 1) while (from > 0 && !/^\s+$/.test(row[from - 1].text)) from--;
          const moved = from > 0 && from < row.length ? row.splice(from) : [];
          rows.push(moved);
          used = moved.reduce((n, m) => n + m.width, 0);
        }
        if (space && !rows[rows.length - 1].length) continue;
        rows[rows.length - 1].push({ text: space ? " " : piece, width: space ? doc.widthOfString(" ") : w, bold: s.bold, italic: s.italic, underline: s.underline });
        used += space ? doc.widthOfString(" ") : w;
      }
    }
    return rows;
  };
  lines.forEach((l, n) => {
    if (!l) { doc.y += 7; return; }
    const indent = l.kind === "bullet" || l.kind === "number" ? 20 : 0, width = WIDTH - indent, heading = l.kind === "heading";
    const rows = layOut(l, width);
    const step = font(false, heading).currentLineHeight(true) + GAP, height = rows.length * step;
    const title = heading || (l.kind === "text" && l.spans.every((s) => s.bold || !s.text.trim()));
    // A short paragraph stays whole, and a heading stays with the lines under it.
    if (heading && n && lines[n - 1]) doc.y += 5;
    if (height < 60) room(height + (title && n < lines.length - 1 ? 70 : 0));
    rows.forEach((row, r) => {
      room(step);
      while (row.length && row[row.length - 1].text === " ") row.pop();
      const y = doc.y, used = row.reduce((w, x) => w + x.width, 0);
      let x = X + indent + (l.align === "center" ? (width - used) / 2 : l.align === "right" ? width - used : 0);
      if (!r && l.kind === "bullet") doc.circle(X + 9, y + SIZE * 0.68, 1.7).fill(GREEN);
      if (!r && l.kind === "number") font(false, false).fillColor(INK).text(l.mark, X, y, { lineBreak: false });
      for (const w of row) {
        font(w.bold, heading, w.italic).fillColor(heading ? NAVY : INK).text(w.text, x, y, { lineBreak: false });
        if (w.underline) doc.moveTo(x, y + SIZE * 1.18).lineTo(x + w.width, y + SIZE * 1.18).lineWidth(0.6).strokeColor(INK).stroke();
        x += w.width;
      }
      doc.x = X;
      doc.y = y + step;
    });
  });
}

export type ReportTable = { title: string; columns: Array<{ label: string; width: number }>; rows: string[][]; empty: string };
/** Numbered headings, paragraphs and tables of a report. */
export function reportWriter(doc: Doc, room: (height: number) => void) {
  let n = 0;
  const head = (title: string) => { room(80); doc.moveDown(0.6).font("head").fontSize(13.5).fillColor(NAVY).text(`${++n}. ${title}`, X, doc.y, { width: WIDTH }).moveDown(0.35); };
  const words = (body: string) => {
    for (const line of body.replace(/\r/g, "").split("\n")) {
      if (!line.trim()) { doc.y += 6; continue; }
      doc.font("text").fontSize(10.3).fillColor(INK);
      const height = doc.heightOfString(line, { width: WIDTH, lineGap: 2.6 });
      if (height < 60) room(height);
      doc.page.margins.bottom = doc.page.height - BOTTOM;
      doc.text(line, X, doc.y, { width: WIDTH, lineGap: 2.6 });
      doc.page.margins.bottom = 0;
    }
  };
  const table = (t: ReportTable) => {
    const total = t.columns.reduce((s, c) => s + c.width, 0), widths = t.columns.map((c) => (c.width / total) * WIDTH);
    const line = (cells: string[], header = false) => {
      doc.font(header ? "semi" : "text").fontSize(9.2);
      const height = Math.min(Math.max(...cells.map((c, i) => doc.heightOfString(c || " ", { width: widths[i] - 10 }))) + 9, BOTTOM - TOP - 30);
      if (doc.y + height > BOTTOM) { doc.addPage(); doc.y = TOP; if (!header) line(t.columns.map((c) => c.label), true); }
      const y = doc.y;
      if (header) doc.rect(X, y, WIDTH, height).fill("#E7F4F0");
      let x = X;
      cells.forEach((c, i) => {
        doc.font(header || /^(VALID|INVALID)$/.test(c) ? "semi" : "text").fontSize(9.2).fillColor(c === "INVALID" ? "#A3202C" : header || c === "VALID" ? GREEN : INK).text(c, x + 5, y + 4.5, { width: widths[i] - 10, height: height - 6, ellipsis: true });
        x += widths[i];
      });
      doc.moveTo(X, y + height).lineTo(X + WIDTH, y + height).lineWidth(0.5).strokeColor(RULE).stroke();
      doc.x = X;
      doc.y = y + height;
    };
    room(t.rows.length ? 64 : 40);
    if (t.title) doc.font("bold").fontSize(10.8).fillColor(INK).text(t.title, X, doc.y, { width: WIDTH }).moveDown(0.25);
    if (t.rows.length) { line(t.columns.map((c) => c.label), true); t.rows.forEach((row) => line(row)); } else words(t.empty);
    doc.y += 10;
  };
  return { head, words, table };
}
