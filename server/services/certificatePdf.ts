/** Draws an activity certificate: A4 landscape, in the 2025-26 design. Coordinates are a 2000 x 1414 grid. */
import fs from "fs";
import path from "path";
import PDFDocument from "pdfkit";
import QRCode from "qrcode";
import { COMMITTEES } from "@shared/activities";
import type { CertificateWording } from "@shared/certificates";
import { MSAP_ASSETS_DIR } from "./documentService";
import { EMBLEM_BOX, LOGO_BOX, LOGO_PATHS } from "./letterArt";

const PAGE: [number, number] = [841.89, 595.28];
const W = 2000, H = 1414, K = PAGE[0] / W;
const NAVY = "#02375A", TEAL = "#1CA6A8", INK = "#1B355E", LINE = "#93A9B9";
const FONTS = { title: "Almendra-Bold", name: "Italianno-Regular", text: "Fraunces-Light", bold: "Fraunces-Bold", caps: "NotoSerif-Regular", capsBold: "NotoSerif-Bold" };
type FontKey = keyof typeof FONTS;

export type CertificateContent = {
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

export async function renderCertificatePdf(c: CertificateContent): Promise<Buffer> {
  const doc = new PDFDocument({ size: PAGE, margin: 0, info: { Title: `Certificate - ${c.name}`, Author: "MSA-Pakistan", Subject: "Activity certificate" } });
  const chunks: Buffer[] = [];
  const done = new Promise<Buffer>((resolve, reject) => {
    doc.on("data", (b: Buffer) => chunks.push(b));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
  });
  for (const [key, file] of Object.entries(FONTS)) {
    const found = path.join(MSAP_ASSETS_DIR, "certificate-fonts", `${file}.ttf`);
    doc.registerFont(key, fs.existsSync(found) ? found : key.toLowerCase().includes("bold") || key === "title" ? "Times-Bold" : "Times-Roman");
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

  doc.scale(K);
  if (c.background) {
    doc.image(c.background, 0, 0, { width: W, height: H });
  } else {
    doc.rect(0, 0, W, H).fill("#FAFAFA");
    doc.save().translate(455, 215).scale(1090 / EMBLEM_BOX.w).translate(-EMBLEM_BOX.x, -EMBLEM_BOX.y).fillOpacity(0.07);
    LOGO_PATHS.slice(0, 13).forEach(([colour, d]) => doc.path(d).fill(colour));
    doc.restore();
    doc.path("M0 0H1420C1400 30 1375 42 1330 42H0Z").fill(fade(0, 0, 1420, 0, [0, NAVY], [0.45, INK], [1, "#FAFAFA"]));
    doc.path(`M${W} ${H}H580C600 1384 625 1372 670 1372H${W}Z`).fill(fade(580, 0, 1420, 0, [0, "#FAFAFA"], [0.55, INK], [1, NAVY]));
    // The same corner twice; the second time turned half round.
    for (const turned of [false, true]) {
      doc.save();
      if (turned) doc.rotate(180, { origin: [W / 2, H / 2] });
      poly([1505, 0], [1710, 0], [W, 290], [W, 493]).fill(NAVY);
      poly([1710, 0], [1840, 0], [W, 160], [W, 290]).fill(fade(1775, 0, W, 225, [0, "#A9DAD6"], [0.7, TEAL], [1, "#17999C"]));
      poly([1840, 0], [1985, 0], [W, 15], [W, 160]).fill(fade(1880, 0, W, 120, [0, "#F4FAF9"], [1, "#9AD3D0"]));
      doc.restore();
    }
  }

  doc.save().translate(835, 62).scale(330 / LOGO_BOX.w).translate(-LOGO_BOX.x, -LOGO_BOX.y);
  for (const [colour, d] of LOGO_PATHS) doc.path(d).fill(colour);
  doc.restore();

  put(`ID: ${c.number ?? "given when issued"}`, 40, 96, "text", 32, NAVY);
  if (c.verifyUrl) {
    const qr = QRCode.create(c.verifyUrl, { errorCorrectionLevel: "M" }).modules;
    const size = 150, x = 40, y = 122, m = size / qr.size;
    for (let r = 0; r < qr.size; r++) for (let i = 0; i < qr.size; i++) if (qr.get(r, i)) doc.rect(x + i * m, y + r * m, m * 1.03, m * 1.03);
    doc.fill(NAVY);
    put("Scan to verify", 40, 300, "text", 22, NAVY);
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
  doc.rect(382, 791, 1236, 7).fill(LINE);

  // ---------- The sentence, in up to four lines ----------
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
    const gap = widthOf(" ", "text", size);
    const lines: Array<{ items: Array<{ t: string; bold: boolean; x: number }>; w: number }> = [{ items: [], w: 0 }];
    for (let i = 0; i < words.length;) {
      const group = [words[i++]];
      while (i < words.length && words[i].glued) group.push(words[i++]);
      const widths = group.map((g) => widthOf(g.t, g.bold ? "bold" : "text", size));
      const total = widths.reduce((a, b) => a + b, 0);
      let at = lines[lines.length - 1];
      if (at.items.length && at.w + gap + total > 1690) lines.push((at = { items: [], w: 0 }));
      let x = at.items.length ? at.w + gap : 0;
      group.forEach((g, n) => { at.items.push({ ...g, x }); x += widths[n]; });
      at.w = x;
    }
    return lines;
  };
  let size = 41;
  while (size > 22 && wrap(size).length * size * 1.27 > 165) size -= 1;
  const lines = wrap(size);
  lines.forEach((l, i) => l.items.forEach((w) => put(w.t, 1000 - l.w / 2 + w.x, 852 + i * size * 1.27, w.bold ? "bold" : "text", size, NAVY)));

  // ---------- Signatures ----------
  const places = { 1: [1000], 2: [581, 1419], 3: [500, 1000, 1500] }[c.signatories.length] ?? [];
  c.signatories.slice(0, 3).forEach((s, i) => {
    const cx = places[i];
    const width = c.signatories.length === 3 ? 360 : 398;
    if (s.stamp) doc.image(s.stamp, cx - 96, 1003, { fit: [150, 150], align: "center", valign: "center" });
    if (s.signature) doc.image(s.signature, cx - 100, 1010, { fit: [240, 130], align: "center", valign: "bottom" });
    doc.rect(cx - width / 2, 1132, width, 7).fill(LINE);
    centred(s.name, cx, 1187, "capsBold", fit(s.name, "capsBold", 42, width + 40, 24), TEAL);
    const rows = doc.font("text").fontSize(26);
    let row = "", y = 1235;
    for (const word of s.title.split(/\s+/)) {
      if (row && rows.widthOfString(`${row} ${word}`) > width + 10) { centred(row, cx, y, "text", 26, NAVY); y += 34; row = word; } else row = row ? `${row} ${word}` : word;
      doc.font("text").fontSize(26);
    }
    if (row && y < 1310) centred(row, cx, y, "text", 26, NAVY);
  });

  centred(`Issued : ${c.issuedOn.toLocaleDateString("en-GB", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "Asia/Karachi" })}`, 1000, 1357, "text", 34, NAVY);
  if (c.committee && Object.hasOwn(COMMITTEES, c.committee)) {
    const under = COMMITTEES[c.committee as keyof typeof COMMITTEES];
    put(c.committee, 1955 - widthOf(c.committee, "capsBold", 44), 1322, "capsBold", 44, "#2F47A0");
    put(under, 1955 - widthOf(under, "capsBold", 18), 1350, "capsBold", 18, "#2F47A0");
  }
  doc.end();
  return done;
}
