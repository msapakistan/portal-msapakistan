/** Draws an activity certificate: A4 landscape. Coordinates are a 2000 x 1414 grid. The 2025-26 page is here, the committee designs in certificateArt.ts. */
import { randomBytes } from "node:crypto";
import fs from "fs";
import path from "path";
import PDFDocument from "pdfkit";
import QRCode from "qrcode";
import { COMMITTEES } from "@shared/activities";
import type { CertificateRole, CertificateWording } from "@shared/certificates";
import { drawCommitteeDesign } from "./certificateArt";
import { checkAt, microtext, rosette } from "./certificateSecurity";
import { MSAP_ASSETS_DIR } from "./documentService";
import { LOGO_BOX, LOGO_PATHS } from "@shared/letterArt";

const PAGE: [number, number] = [841.89, 595.28];
const W = 2000, H = 1414, K = PAGE[0] / W;
const NAVY = "#02375A", TEAL = "#1CA6A8", INK = "#1B355E", LINE = "#93A9B9";
const FONTS = { title: "Almendra-Bold", name: "Italianno-Regular", text: "Fraunces-Light", bold: "Fraunces-Bold", caps: "NotoSerif-Regular", capsBold: "NotoSerif-Bold", head: "BebasNeue-Regular", sans: "NunitoSans-Medium", sansBold: "NunitoSans-ExtraBold" };
export type FontKey = keyof typeof FONTS;

export type CertificateContent = {
  role: CertificateRole;
  /** Null on a preview. */
  number: string | null;
  verifyUrl: string | null;
  name: string;
  wording: CertificateWording;
  sentence: Array<{ t: string; bold: boolean }>;
  committee: string | null;
  issuedOn: Date;
  signatories: Array<{ name: string; title: string; signature: Buffer | null; stamp: Buffer | null }>;
  background: Buffer | null;
};

export type Pen = {
  doc: PDFKit.PDFDocument;
  c: CertificateContent;
  put: (t: string, x: number, y: number, font: FontKey, size: number, colour: string, spacing?: number) => void;
  centred: (t: string, cx: number, y: number, font: FontKey, size: number, colour: string, spacing?: number) => void;
  fit: (t: string, font: FontKey, size: number, width: number, least: number) => number;
  widthOf: (t: string, font: FontKey, size: number, spacing?: number) => number;
  fade: (x1: number, y1: number, x2: number, y2: number, ...stops: Array<[number, string, number?]>) => PDFKit.Mixins.ColorValue;
  logo: (x: number, y: number, width: number) => void;
  qr: (x: number, y: number, side: number, colour: string) => void;
  sentence: (o: { x: number; y: number; width: number; height: number; size: number; centre: boolean; text: FontKey; bold: FontKey; colour: string; boldColour?: string }) => void;
  signatures: (o: { places: number[]; width: number; y: number; name: FontKey; nameSize: number; text: FontKey; colour: string; nameColour: string; line: string; thick: number; last: number }) => void;
};

export async function renderCertificatePdf(c: CertificateContent): Promise<Buffer> {
  // Editors refuse to change an issued certificate. Anyone can still open and print it.
  const locked = c.number ? { pdfVersion: "1.7" as const, ownerPassword: randomBytes(24).toString("hex"), permissions: { printing: "highResolution" as const, modifying: false, copying: true, annotating: false, fillingForms: false, contentAccessibility: true, documentAssembly: false } } : {};
  const doc = new PDFDocument({ ...locked, size: PAGE, margin: 0, info: { Title: `Certificate - ${c.name}`, Author: "MSA-Pakistan", Subject: "Activity certificate" } });
  const chunks: Buffer[] = [];
  const done = new Promise<Buffer>((resolve, reject) => {
    doc.on("data", (b: Buffer) => chunks.push(b));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
  });
  for (const [key, file] of Object.entries(FONTS)) {
    const found = path.join(MSAP_ASSETS_DIR, file.startsWith("Nunito") ? "letter-fonts" : "certificate-fonts", `${file}.ttf`);
    const plain = key.startsWith("sans") || key === "head" ? ["Helvetica", "Helvetica-Bold"] : ["Times-Roman", "Times-Bold"];
    doc.registerFont(key, fs.existsSync(found) ? found : plain[/bold|title|head/i.test(key) ? 1 : 0]);
  }
  const widthOf = (t: string, font: FontKey, size: number, spacing = 0) => doc.font(font).fontSize(size).widthOfString(t, { characterSpacing: spacing });
  const put = (t: string, x: number, y: number, font: FontKey, size: number, colour: string, spacing = 0) =>
    doc.font(font).fontSize(size).fillColor(colour).text(t, x, y, { lineBreak: false, baseline: "alphabetic", characterSpacing: spacing });
  const centred = (t: string, cx: number, y: number, font: FontKey, size: number, colour: string, spacing = 0) => put(t, cx - (widthOf(t, font, size, spacing) - spacing) / 2, y, font, size, colour, spacing);
  const fit = (t: string, font: FontKey, size: number, width: number, least: number) => {
    while (size > least && widthOf(t, font, size) > width) size -= 1;
    return size;
  };
  const poly = (...p: Array<[number, number]>) => { doc.moveTo(...p[0]); p.slice(1).forEach((q) => doc.lineTo(...q)); return doc.closePath(); };
  const fade = (x1: number, y1: number, x2: number, y2: number, ...stops: Array<[number, string, number?]>) => {
    const g = doc.linearGradient(x1, y1, x2, y2);
    stops.forEach(([at, colour, opacity = 1]) => g.stop(at, colour, opacity));
    return g;
  };

  const logo = (x: number, y: number, width: number) => {
    doc.save().translate(x, y).scale(width / LOGO_BOX.w).translate(-LOGO_BOX.x, -LOGO_BOX.y);
    for (const [colour, d] of LOGO_PATHS) doc.path(d).fill(colour);
    doc.restore();
  };
  const qr = (x: number, y: number, side: number, colour: string) => {
    if (!c.verifyUrl) return;
    const code = QRCode.create(c.verifyUrl, { errorCorrectionLevel: "M" }).modules, m = side / code.size;
    for (let r = 0; r < code.size; r++) for (let i = 0; i < code.size; i++) if (code.get(r, i)) doc.rect(x + i * m, y + r * m, m * 1.03, m * 1.03);
    doc.fill(colour);
  };
  /** The sentence in as many lines as fit the height; the title and the councils print bold. */
  const sentence = (o: { x: number; y: number; width: number; height: number; size: number; centre: boolean; text: FontKey; bold: FontKey; colour: string; boldColour?: string }) => {
    const words: Array<{ t: string; bold: boolean; glued: boolean }> = [];
    let glued = false;
    for (const piece of c.sentence) {
      for (const bit of piece.t.split(/(\s+)/)) {
        if (!bit) continue;
        if (/^\s+$/.test(bit)) { glued = false; continue; }
        words.push({ t: bit, bold: piece.bold, glued });
        glued = true;
      }
    }
    const wrap = (size: number) => {
      const gap = widthOf(" ", o.text, size);
      const lines: Array<{ items: Array<{ t: string; bold: boolean; x: number }>; w: number }> = [{ items: [], w: 0 }];
      for (let i = 0; i < words.length;) {
        const group = [words[i++]];
        while (i < words.length && words[i].glued) group.push(words[i++]);
        const widths = group.map((g) => widthOf(g.t, g.bold ? o.bold : o.text, size));
        const total = widths.reduce((a, b) => a + b, 0);
        let at = lines[lines.length - 1];
        if (at.items.length && at.w + gap + total > o.width) lines.push((at = { items: [], w: 0 }));
        let x = at.items.length ? at.w + gap : 0;
        group.forEach((g, n) => { at.items.push({ ...g, x }); x += widths[n]; });
        at.w = x;
      }
      return lines;
    };
    let size = o.size;
    while (size > 20 && wrap(size).length * size * 1.3 > o.height) size -= 1;
    wrap(size).forEach((l, i) => l.items.forEach((w) => put(w.t, (o.centre ? o.x - l.w / 2 : o.x) + w.x, o.y + i * size * 1.3, w.bold ? o.bold : o.text, size, (w.bold && o.boldColour) || o.colour)));
  };
  const signatures = (o: { places: number[]; width: number; y: number; name: FontKey; nameSize: number; text: FontKey; colour: string; nameColour: string; line: string; thick: number; last: number }) => {
    c.signatories.slice(0, 3).forEach((s, i) => {
      const cx = o.places[i];
      microtext(pen, cx - o.width / 2, o.y + 5, o.width, o.line);
      // The stamp stands on the line, so that nothing cuts through it.
      if (s.stamp) doc.image(s.stamp, cx - 92, o.y - 148, { fit: [144, 144], align: "center", valign: "bottom" });
      if (s.signature) doc.image(s.signature, cx - 120, o.y - 122, { fit: [240, 130], align: "center", valign: "bottom" });
      centred(s.name, cx, o.y + 48 + o.thick, o.name, fit(s.name, o.name, o.nameSize, o.width + 30, 20), o.nameColour);
      let row = "", y = o.y + 89 + o.thick;
      for (const word of s.title.split(/\s+/)) {
        if (row && widthOf(`${row} ${word}`, o.text, 25) > o.width + 10) { centred(row, cx, y, o.text, 25, o.colour); y += 33; row = word; } else row = row ? `${row} ${word}` : word;
      }
      if (row && y < o.last) centred(row, cx, y, o.text, 25, o.colour);
    });
  };

  const pen: Pen = { doc, c, put, centred, fit, widthOf, fade, logo, qr, sentence, signatures };
  doc.scale(K);
  if (!c.background) {
    drawCommitteeDesign(pen);
    doc.end();
    return done;
  }
  doc.image(c.background, 0, 0, { width: W, height: H });
  rosette(pen, 1000, 760, 500, LINE);

  logo(835, 62, 330);

  put(`ID: ${c.number ?? "given when issued"}`, 40, 96, "text", 32, NAVY);
  if (c.verifyUrl) {
    qr(40, 122, 150, NAVY);
    put("Scan to verify", 40, 300, "text", 22, NAVY);
    put(checkAt(pen), 40, 330, "text", 19, NAVY);
  }

  centred("Certificate", 1000, 412, "title", 176, NAVY);
  const line = c.wording.line.toUpperCase();
  const lineSize = Math.min(50, fit(line, "caps", 50, 780, 24));
  const half = widthOf(line, "caps", lineSize, 7) / 2 + 42;
  centred(line, 1000, 514, "caps", lineSize, TEAL, 7);
  const arrow = (x: number, s: 1 | -1) => poly([x, 495], [x - 34 * s, 461], [x - 92 * s, 461], [x - 58 * s, 495], [x - 92 * s, 528], [x - 34 * s, 528]).fill(NAVY);
  arrow(1000 - half, 1);
  arrow(1000 + half, -1);

  centred("This certificate is awarded to :", 1000, 592, "text", 42, NAVY);
  const nameSize = fit(c.name, "name", 158, 1240, 60);
  centred(c.name, 1000, 730, "name", nameSize, INK);
  microtext(pen, 382, 797, 1236, NAVY);

  sentence({ x: 1000, y: 852, width: 1690, height: 168, size: 41, centre: true, text: "text", bold: "bold", colour: NAVY });
  signatures({ places: { 1: [1000], 2: [581, 1419], 3: [500, 1000, 1500] }[c.signatories.length] ?? [], width: c.signatories.length === 3 ? 360 : 398, y: 1132, name: "capsBold", nameSize: 42, text: "text", colour: NAVY, nameColour: TEAL, line: NAVY, thick: 7, last: 1310 });

  centred(`Issued : ${c.issuedOn.toLocaleDateString("en-GB", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "Asia/Karachi" })}`, 1000, 1357, "text", 34, NAVY);
  if (c.committee && Object.hasOwn(COMMITTEES, c.committee)) {
    const under = COMMITTEES[c.committee as keyof typeof COMMITTEES];
    put(c.committee, 1955 - widthOf(c.committee, "capsBold", 44), 1322, "capsBold", 44, "#2F47A0");
    put(under, 1955 - widthOf(under, "capsBold", 18), 1350, "capsBold", 18, "#2F47A0");
  }
  doc.end();
  return done;
}
