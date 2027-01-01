/** Draws a CV as real text on A4 or Letter, so application software can read it. */
import fs from "fs";
import path from "path";
import PDFDocument from "pdfkit";
import { byDate, CV_SECTIONS, showPeriod, UNDATED, type Cv, type CvEntry, type CvSectionId } from "@shared/cv";
import { renderDetailedCv } from "./cvDetailedPdf";
import { MSAP_ASSETS_DIR } from "./documentService";

const INK = "#1F2933", SOFT = "#52606D";
const FACES = {
  sans: { text: "letter-fonts/NunitoSans-Medium.ttf", bold: "letter-fonts/NunitoSans-ExtraBold.ttf", italic: "letter-fonts/NunitoSans-MediumItalic.ttf" },
  serif: { text: "certificate-fonts/NotoSerif-Regular.ttf", bold: "certificate-fonts/NotoSerif-Bold.ttf", italic: "certificate-fonts/NotoSerif-Regular.ttf" },
};
const FALLBACK = { text: "Helvetica", bold: "Helvetica-Bold", italic: "Helvetica-Oblique" };
type Face = keyof typeof FALLBACK;

export async function renderCvPdf(cv: Cv, photo: Buffer | null): Promise<Buffer> {
  if (cv.template === "detailed") return renderDetailedCv(cv, photo);
  const M = 48;
  const doc = new PDFDocument({ size: cv.paper, margins: { top: M, left: M, right: M, bottom: 0 }, bufferPages: true, info: { Title: `${cv.person.name || "CV"} - Curriculum Vitae`, Author: cv.person.name, Subject: "Curriculum Vitae" } });
  const chunks: Buffer[] = [];
  const finished = new Promise<Buffer>((resolve, reject) => {
    doc.on("data", (b: Buffer) => chunks.push(b));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
  });
  const serif = cv.template === "classic" || cv.template === "academic";
  for (const [face, file] of Object.entries(FACES[serif ? "serif" : "sans"])) {
    const full = path.join(MSAP_ASSETS_DIR, file);
    doc.registerFont(face, fs.existsSync(full) ? full : FALLBACK[face as Face]);
  }
  const size = serif ? 9.4 : 10;
  const accent = cv.template === "classic" ? INK : cv.accent;
  const right = doc.page.width - M, bottom = doc.page.height - M - 8;
  // Headings or dates stand in a column of their own in two of the designs.
  const margin = cv.template === "european" ? 128 : cv.template === "academic" ? 92 : 0;
  const left = M + margin, width = right - left;
  const top = M;
  let y = top;

  const set = (face: Face, s: number, colour = INK) => doc.font(face).fontSize(s).fillColor(colour);
  const height = (t: string, face: Face, s: number, w: number) => set(face, s).heightOfString(t, { width: w, lineGap: 1.5 });
  const room = (h: number) => { if (y + h > bottom) { doc.addPage(); y = top; } };
  const write = (t: string, face: Face, s: number, colour: string, x = left, w = width, options: PDFKit.Mixins.TextOptions = {}) => {
    const h = height(t, face, s, w);
    room(Math.min(h, bottom - top));
    set(face, s, colour).text(t, x, y, { width: w, lineGap: 1.5, ...options });
    y += h;
  };

  // ── Name and contact details
  let photoBottom = 0, headWidth = right - M;
  if (cv.photo && photo) {
    try {
      doc.save().roundedRect(right - 72, M, 72, 90, 4).clip().image(photo, right - 72, M, { cover: [72, 90], align: "center", valign: "center" }).restore();
      photoBottom = M + 90;
      headWidth -= 90;
    } catch {
      doc.restore();
    }
  }
  {
    const middle = cv.template === "classic" && !photoBottom;
    const align = { align: middle ? "center" : "left" } as const;
    write(cv.person.name || "Your name", "bold", 23, cv.template === "classic" ? INK : accent, M, headWidth, align);
    if (cv.person.headline) { y += 1; write(cv.person.headline, "text", 11, SOFT, M, headWidth, align); }
    y += 4;
    const contacts = [
      ...[cv.person.place, cv.person.phone].filter(Boolean).map((t) => ({ t, link: "" })),
      ...(cv.person.email ? [{ t: cv.person.email, link: `mailto:${cv.person.email}` }] : []),
      ...cv.person.links.filter((l) => l.url).map((l) => ({ t: l.label || l.url.replace(/^https?:\/\/(www\.)?|\/$/g, ""), link: l.url })),
    ];
    if (contacts.length) {
      // Laid out by hand, so each address is a link and no address is split.
      const gap = "   |   ";
      const w = (t: string) => set("text", 9).widthOfString(t);
      const lines: Array<typeof contacts> = [[]];
      let used = 0;
      for (const c of contacts) {
        const need = w(c.t) + (lines[lines.length - 1].length ? w(gap) : 0);
        if (used + need > headWidth && lines[lines.length - 1].length) { lines.push([]); used = 0; }
        lines[lines.length - 1].push(c);
        used += need;
      }
      for (const line of lines) {
        let x = middle ? M + (headWidth - w(line.map((c) => c.t).join(gap))) / 2 : M;
        line.forEach((c, i) => {
          if (i) { set("text", 9, "#9AA5B1").text(gap, x, y, { lineBreak: false }); x += w(gap); }
          set("text", 9, SOFT).text(c.t, x, y, { lineBreak: false });
          if (c.link) doc.link(x, y, w(c.t), 12, c.link);
          x += w(c.t);
        });
        y += 14;
      }
    }
    y = Math.max(y, photoBottom) + 6;
    if (cv.template !== "classic") { doc.rect(M, y, right - M, 1.5).fill(accent); y += 6; }
  }

  const heading = (label: string, next: number) => {
    y += 9;
    if (cv.template === "european") {
      const h = height(label, "bold", 10.5, margin - 14);
      room(Math.max(h, next));
      set("bold", 10.5, accent).text(label, M, y, { width: margin - 14, lineGap: 1.5 });
      return;
    }
    room(22 + next);
    set("bold", cv.template === "modern" ? 12 : 10.5, accent).text(cv.template === "modern" ? label : label.toUpperCase(), M, y, { width: right - M, characterSpacing: cv.template === "modern" ? 0 : 0.8 });
    y += 15;
    doc.moveTo(M, y).lineTo(right, y).lineWidth(0.6).strokeColor(cv.template === "modern" ? accent : "#9AA5B1").stroke();
    y += 5;
  };

  if (cv.summary) {
    heading(cv.template === "european" ? "About me" : "Summary", 30);
    write(cv.summary, "text", size, INK, cv.template === "academic" ? M : left, cv.template === "academic" ? right - M : width);
  }

  const points = (details: string) => details.split(/\r?\n/).map((l) => l.replace(/^\s*[-*\u2022]\s*/, "").trim()).filter(Boolean);
  const bullets = (list: string[]) => list.forEach((p) => {
    room(height(p, "text", size, width - 12));
    doc.circle(left + 3, y + size * 0.72, 1.3).fill(accent);
    write(p, "text", size, INK, left + 12, width - 12);
    y += 0.5;
  });
  const entry = (id: CvSectionId, e: CvEntry) => {
    if (id === "skills" || id === "languages") {
      const value = id === "skills" ? points(e.details).join(", ") : e.org;
      const label = value ? `${e.title}: ` : e.title;
      const h = height(label + value, "text", size, width) + 2;
      room(h);
      set("bold", size, INK).text(label, left, y, { width, continued: Boolean(value), lineGap: 1.5 });
      if (value) set("text", size, INK).text(value, { lineGap: 1.5 });
      y += h;
      return;
    }
    const period = UNDATED.includes(id) ? "" : showPeriod(e);
    const beside = period && cv.template !== "academic" ? set("text", size - 0.6).widthOfString(period) + 12 : 0;
    const under = [e.org, e.place].filter(Boolean).join(", ");
    const title = height(e.title, "bold", size + 0.3, width - beside);
    room(title + (under ? 14 : 0) + (e.details ? 14 : 0));
    if (period && cv.template === "academic") set("text", size - 0.6, SOFT).text(period, M, y + 0.5, { width: margin - 10 });
    if (beside) set("text", size - 0.6, SOFT).text(period, right - beside, y + 0.5, { width: beside, align: "right", lineBreak: false });
    // A reference is long running text, so bold would be heavy.
    write(e.title, id === "publications" ? "text" : "bold", size + 0.3, INK, left, width - beside, e.link ? { link: e.link } : {});
    if (under) write(under, "italic", size, SOFT);
    const list = points(e.details);
    if (id === "references" || list.length === 1) list.forEach((p) => write(p, "text", size, INK));
    else bullets(list);
    y += 5;
  };
  for (const s of cv.sections) {
    const shown = s.entries.filter((e) => e.title);
    if (s.hidden || !shown.length) continue;
    if (s.id === "interests") {
      heading(CV_SECTIONS.interests.label, 14);
      write(shown.map((e) => e.title).join(", "), "text", size, INK);
      continue;
    }
    heading(CV_SECTIONS[s.id].label, 32);
    const inOrder = UNDATED.includes(s.id) ? shown : [...shown].sort(byDate);
    inOrder.forEach((e) => entry(s.id, e));
  }

  const { count } = doc.bufferedPageRange();
  if (count > 1) for (let i = 0; i < count; i++) {
    doc.switchToPage(i);
    set("text", 8, SOFT).text(`${cv.person.name}, page ${i + 1} of ${count}`, M, doc.page.height - 34, { width: right - M, align: "right", lineBreak: false });
  }
  doc.end();
  return finished;
}
