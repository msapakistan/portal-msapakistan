/** The A4 letterhead that official letters, MOUs and committee reports are written on. */
import fs from "fs";
import path from "path";
import PDFDocument from "pdfkit";
import { MSAP_ASSETS_DIR } from "./documentService";
import { BISMILLAH_BOX, BISMILLAH_PATHS, EMBLEM_BOX, EMBLEM_PATHS, LOGO_BOX, LOGO_PATHS } from "./letterArt";

export const W = 595.28, H = 841.89, X = 62, WIDTH = W - 2 * X, TOP = 74, BOTTOM = H - 74;
export const NAVY = "#1B355E", GREEN = "#106E5B", INK = "#23344E", SOFT = "#5D7086", RULE = "#C9D6D2";
type Doc = InstanceType<typeof PDFDocument>;

/** A new document with the fonts "text", "bold" and "head", and the logo on its first page. */
export function openLetterhead(title: string, subject: string): { doc: Doc; finished: Promise<Buffer>; room: (height: number) => void } {
  const doc = new PDFDocument({ size: [W, H], margins: { top: TOP, bottom: 0, left: X, right: X }, bufferPages: true, info: { Title: title, Author: "MSA-Pakistan", Subject: subject } });
  const chunks: Buffer[] = [];
  const finished = new Promise<Buffer>((resolve, reject) => { doc.on("data", (b: Buffer) => chunks.push(b)); doc.on("end", () => resolve(Buffer.concat(chunks))); doc.on("error", reject); });
  for (const [key, file, plain] of [["text", "NunitoSans-Medium", "Helvetica"], ["bold", "NunitoSans-ExtraBold", "Helvetica-Bold"], ["head", "NunitoSans-Black", "Helvetica-Bold"]]) {
    const found = path.join(MSAP_ASSETS_DIR, "letter-fonts", `${file}.ttf`);
    doc.registerFont(key, fs.existsSync(found) ? found : plain);
  }
  const room = (height: number) => { if (doc.y + height > BOTTOM) { doc.addPage(); doc.y = TOP; } };
  const k = 132 / LOGO_BOX.w;
  doc.save().translate(X, 44).scale(k).translate(-LOGO_BOX.x, -LOGO_BOX.y);
  for (const [colour, p] of LOGO_PATHS) doc.path(p).fill(colour);
  doc.restore();
  const b = 78 / BISMILLAH_BOX.w;
  doc.save().translate(W - X - 78, 46 + BISMILLAH_BOX.h * b).scale(b, -b);
  for (const p of BISMILLAH_PATHS) doc.path(p).fill(GREEN);
  doc.restore();
  doc.font("text").fontSize(8.5).fillColor(SOFT).text("Medical Students' Association of Pakistan", X, 80, { width: WIDTH, align: "right" }).text("msapakistan.org", { width: WIDTH, align: "right" });
  doc.moveTo(X, 114).lineTo(W - X, 114).lineWidth(0.8).strokeColor(RULE).stroke();
  return { doc, finished, room };
}

/** Colour band, emblem and page numbers on every page, and a watermark when it is not final. Ends the document. */
export function closeLetterhead(doc: Doc, footer: string | null, watermark: string | null): void {
  const { count } = doc.bufferedPageRange();
  for (let i = 0; i < count; i++) {
    doc.switchToPage(i);
    doc.page.margins.bottom = 0;
    doc.rect(0, 0, W, 9).fill(doc.linearGradient(0, 0, W, 0).stop(0, NAVY).stop(1, "#138A73"));
    const e = 380 / EMBLEM_BOX.w;
    doc.save().fillOpacity(0.03).translate(W - 250, H - 420).scale(e).translate(-EMBLEM_BOX.x, -EMBLEM_BOX.y);
    for (const p of EMBLEM_PATHS) doc.path(p).fill(NAVY);
    doc.restore();
    if (watermark) { doc.save().fillOpacity(0.07).rotate(-38, { origin: [W / 2, H / 2] }).font("head").fontSize(88).fillColor("#B01C2A"); doc.text(watermark, (W - doc.widthOfString(watermark)) / 2, H / 2 - 60, { lineBreak: false }).restore(); }
    doc.moveTo(X, H - 52).lineTo(W - X, H - 52).lineWidth(0.6).strokeColor(RULE).stroke();
    doc.font("text").fontSize(8).fillColor(SOFT).text([footer, "Medical Students Nationwide"].filter(Boolean).join("   |   "), X, H - 44, { width: WIDTH * 0.75, lineBreak: false });
    doc.text(`Page ${i + 1} of ${count}`, X, H - 44, { width: WIDTH, align: "right", lineBreak: false });
  }
  doc.end();
}
