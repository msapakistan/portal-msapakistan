/** The Detailed CV: a tinted head with photo and contact table, then dates beside a fine timeline. Real text in reading order. */
import fs from "fs";
import path from "path";
import PDFDocument from "pdfkit";
import { byDate, CV_SECTIONS, showPeriod, UNDATED, type Cv, type CvEntry, type CvSectionId } from "@shared/cv";
import { MSAP_ASSETS_DIR } from "./documentService";

const FONTS = { text: ["SourceSans3-Regular", "Helvetica"], bold: ["SourceSans3-Semibold", "Helvetica-Bold"], italic: ["SourceSans3-It", "Helvetica-Oblique"], head: ["SourceSerif4Display-Semibold", "Times-Bold"] } as const;
type Face = keyof typeof FONTS;
const INK = "#1E2833", SOFT = "#566372", RULE = "#D5DCE2", TINT = "#F4F6F8";
const M = 46, DATES = 92, GUTTER = 26, SIZE = 10, GAP = 1.6;
const TIMED: CvSectionId[] = ["education", "clinical", "work", "positions", "research", "volunteering", "presentations", "awards", "certifications", "memberships"];

const bare = (url: string) => url.replace(/^https?:\/\/(www\.)?|\/$/g, "");
const points = (details: string) => details.split(/\r?\n/).map((l) => l.replace(/^\s*[-*\u2022]\s*/, "").trim()).filter(Boolean);

export async function renderDetailedCv(cv: Cv, photo: Buffer | null): Promise<Buffer> {
  const name = cv.person.name || "Your name";
  const doc = new PDFDocument({ size: cv.paper, margins: { top: M, left: M, right: M, bottom: 0 }, bufferPages: true, info: { Title: `${cv.person.name || "CV"} - Curriculum Vitae`, Author: cv.person.name, Subject: "Curriculum Vitae" } });
  const chunks: Buffer[] = [];
  const finished = new Promise<Buffer>((resolve, reject) => { doc.on("data", (b: Buffer) => chunks.push(b)); doc.on("end", () => resolve(Buffer.concat(chunks))); doc.on("error", reject); });
  for (const [face, [file, plain]] of Object.entries(FONTS)) {
    const full = path.join(MSAP_ASSETS_DIR, "cv-fonts", `${file}.ttf`);
    doc.registerFont(face, fs.existsSync(full) ? full : plain);
  }
  const W = doc.page.width, right = W - M, bottom = doc.page.height - 52, all = right - M;
  const x0 = M + DATES + GUTTER, wide = right - x0, rail = M + DATES + 12;
  let y = 0;
  /** The last dot of the timeline, while a section has one. */
  let dot: number | null = null;

  const set = (face: Face, size: number, colour = INK) => doc.font(face).fontSize(size).fillColor(colour);
  const high = (t: string, face: Face, size: number, w: number) => set(face, size).heightOfString(t, { width: w, lineGap: GAP });
  const line = (from: number, to: number) => { if (to > from) doc.moveTo(rail, from).lineTo(rail, to).lineWidth(0.8).strokeColor(RULE).stroke(); };
  const turn = () => {
    if (dot !== null) line(dot + 5, Math.min(y, bottom));
    doc.addPage();
    y = M + 4;
    if (dot !== null) dot = y - 9;
  };
  const room = (h: number) => { if (y + h > bottom && y > M + 4) turn(); };
  const write = (t: string, face: Face, size: number, colour: string, x: number, w: number, options: PDFKit.Mixins.TextOptions = {}) => {
    const h = high(t, face, size, w);
    room(Math.min(h, bottom - M));
    set(face, size, colour).text(t, x, y, { width: w, lineGap: GAP, ...options });
    y += h;
  };

  // ── Head: a tinted band across the page
  let hasPhoto = Boolean(cv.photo && photo);
  if (hasPhoto) try { (doc as unknown as { openImage: (b: Buffer) => unknown }).openImage(photo!); } catch { hasPhoto = false; }
  const PW = 88, PH = 106, tx = hasPhoto ? M + PW + 22 : M, tw = right - tx;
  const contacts = [
    ["Phone", cv.person.phone, cv.person.phone ? `tel:${cv.person.phone.replace(/[^\d+]/g, "")}` : ""], ["Email", cv.person.email, `mailto:${cv.person.email}`], ["Location", cv.person.place, ""],
    ...cv.person.links.filter((l) => l.url).map((l) => [l.label || "Link", bare(l.url), l.url]),
  ].filter(([, value]) => value);
  const nameSize = [30, 27, 24, 21].find((s) => set("head", s).widthOfString(name) <= tw) ?? 21;
  const headline = cv.person.headline ? high(cv.person.headline, "bold", 10.8, tw) + 4 : 0;
  const half = (tw - 20) / 2;
  const cell = ([label, value]: string[]) => 11 + high(value, "text", 9.6, half) + 5;
  const rows = Array.from({ length: Math.ceil(contacts.length / 2) }, (_, i) => contacts.slice(i * 2, i * 2 + 2));
  const table = rows.reduce((n, r) => n + Math.max(...r.map(cell)), 0);
  const inside = Math.max(hasPhoto ? PH : 0, high(name, "head", nameSize, tw) + 3 + headline + (rows.length ? 12 + table : 0));
  const band = 32 + inside + 14;
  doc.rect(0, 0, W, band).fill(TINT);
  doc.rect(0, 0, W, 6).fill(cv.accent);
  doc.rect(0, band, W, 0.8).fill(RULE);
  y = 32;
  if (hasPhoto) {
    doc.save().roundedRect(M, y, PW, PH, 5).clip().image(photo!, M, y, { cover: [PW, PH], align: "center", valign: "center" }).restore();
    doc.roundedRect(M, y, PW, PH, 5).lineWidth(0.8).strokeColor("#FFFFFF").stroke();
  }
  set("head", nameSize, cv.accent).text(name, tx, y - 3, { width: tw, lineGap: GAP });
  y += high(name, "head", nameSize, tw) + 3;
  if (cv.person.headline) { set("bold", 10.8, INK).text(cv.person.headline, tx, y, { width: tw, lineGap: GAP }); y += headline; }
  if (rows.length) {
    doc.rect(tx, y + 2, 34, 1.6).fill(cv.accent);
    y += 12;
    for (const row of rows) {
      row.forEach(([label, value, url], i) => {
        const x = tx + i * (half + 20);
        set("bold", 7.4, SOFT).text(label.toUpperCase(), x, y, { width: half, lineBreak: false });
        set("text", 9.6, INK).text(value, x, y + 11, { width: half, lineGap: GAP, ...(url ? { link: url } : {}) });
      });
      y += Math.max(...row.map(cell));
    }
  }
  y = band + 4;

  // ── Sections
  const heading = (label: string, next: number) => {
    dot = null;
    y += 8;
    room(26 + next);
    const w = set("head", 14, cv.accent).widthOfString(label);
    doc.text(label, M, y, { lineBreak: false });
    doc.rect(M + w + 10, y + 11, Math.max(0, all - w - 10), 0.8).fill(RULE);
    y += 23;
  };
  const bullets = (list: string[], x: number, w: number) => list.forEach((p) => {
    room(Math.min(high(p, "text", SIZE, w - 11), 60));
    doc.circle(x + 2.4, y + 7, 1.25).fill(cv.accent);
    write(p, "text", SIZE, INK, x + 11, w - 11);
    y += 1;
  });
  const mark = (at: number) => {
    if (dot !== null) line(dot + 5, at - 5);
    doc.circle(rail, at, 2.7).lineWidth(1.3).strokeColor(cv.accent).fillAndStroke("#FFFFFF", cv.accent);
    dot = at;
  };
  /** One role. `org` is left out where it stands above several roles. */
  const role = (e: CvEntry, org: string) => {
    const period = showPeriod(e), list = points(e.details);
    const title = high(e.title, "bold", 10.8, wide), under = org ? high(org, "text", SIZE, wide) : 0;
    room(title + under + (list.length ? Math.min(44, high(list[0], "text", SIZE, wide - 11)) : 0));
    // A date too long for one line, such as Sep 2024 – Present, goes on a second line.
    if (period) set("text", 9.2, SOFT).text(period, M, y + 1.4, { width: DATES, align: "right", lineGap: 0 });
    const pages = doc.bufferedPageRange().count, end = y + (period ? doc.heightOfString(period, { width: DATES }) : 0);
    mark(y + 7);
    write(e.title, "bold", 10.8, INK, x0, wide, e.link ? { link: e.link } : {});
    if (org) write(org, "text", SIZE, cv.accent, x0, wide);
    if (list.length) y += 2;
    bullets(list, x0, wide);
    if (doc.bufferedPageRange().count === pages) y = Math.max(y, end);
    y += 6;
  };
  const timeline = (shown: CvEntry[]) => {
    const groups: CvEntry[][] = [];
    for (const e of shown) {
      const same = e.org && groups.find((g) => g[0].org.toLowerCase() === e.org.toLowerCase() && g[0].place.toLowerCase() === e.place.toLowerCase());
      if (same) same.push(e); else groups.push([e]);
    }
    for (const g of groups) {
      const org = [g[0].org, g[0].place].filter(Boolean).join(", ");
      if (g.length > 1) {
        room(high(org, "bold", 10.8, wide) + 48);
        write(org, "bold", 10.8, cv.accent, x0, wide);
        y += 3;
      }
      g.forEach((e) => role(e, g.length > 1 ? "" : org));
    }
    dot = null;
  };
  const plain = (id: CvSectionId, e: CvEntry) => {
    if (id === "skills") {
      const value = points(e.details).join(", "), h = Math.max(high(e.title, "bold", SIZE, DATES + GUTTER - 10), high(value || " ", "text", SIZE, wide));
      room(h);
      set("bold", SIZE, INK).text(e.title, M, y, { width: DATES + GUTTER - 10, lineGap: GAP });
      set("text", SIZE, INK).text(value, x0, y, { width: wide, lineGap: GAP });
      y += h + 4;
      return;
    }
    // Publications: dates at the side, then the reference as running text.
    const period = UNDATED.includes(id) ? "" : showPeriod(e), under = [e.org, e.place].filter(Boolean).join(", ");
    room(high(e.title, "text", SIZE, wide) + (under ? 14 : 0));
    if (period) set("text", 9.2, SOFT).text(period, M, y + 0.6, { width: DATES, align: "right" });
    write(e.title, "text", SIZE, INK, x0, wide, e.link ? { link: e.link } : {});
    if (under) write(under, "italic", SIZE, SOFT, x0, wide);
    bullets(points(e.details), x0, wide);
    y += 6;
  };
  /** Short things side by side: languages with their level, and the people who vouch. */
  const columns = (shown: CvEntry[], count: number, lines: (e: CvEntry) => string[]) => {
    const w = (all - 20 * (count - 1)) / count;
    for (let i = 0; i < shown.length; i += count) {
      const cells = shown.slice(i, i + count).map((e) => ({ title: e.title, rest: lines(e).join("\n") }));
      const h = Math.max(...cells.map((c) => high(c.title, "bold", SIZE, w) + (c.rest ? high(c.rest, "text", 9.4, w) : 0)));
      room(h);
      cells.forEach((c, n) => {
        const x = M + n * (w + 20), at = y + high(c.title, "bold", SIZE, w);
        set("bold", SIZE, INK).text(c.title, x, y, { width: w, lineGap: GAP });
        if (c.rest) set("text", 9.4, SOFT).text(c.rest, x, at, { width: w, lineGap: GAP });
      });
      y += h + 7;
    }
  };

  if (cv.summary) { heading("Profile", 30); write(cv.summary, "text", 10.6, INK, M, all); y += 2; }
  for (const s of cv.sections) {
    const shown = s.entries.filter((e) => e.title);
    if (s.hidden || !shown.length) continue;
    heading(CV_SECTIONS[s.id].label, 34);
    const ordered = UNDATED.includes(s.id) ? shown : [...shown].sort(byDate);
    if (s.id === "interests") write(shown.map((e) => e.title).join(", "), "text", SIZE, INK, M, all);
    else if (s.id === "languages") columns(shown, 4, (e) => [e.org].filter(Boolean));
    else if (s.id === "references") columns(shown, 2, (e) => [[e.org, e.place].filter(Boolean).join(", "), ...points(e.details)].filter(Boolean));
    else if (TIMED.includes(s.id)) timeline(ordered);
    else ordered.forEach((e) => plain(s.id, e));
  }

  const { count } = doc.bufferedPageRange();
  for (let i = 0; i < count; i++) {
    doc.switchToPage(i);
    if (i) doc.rect(0, 0, W, 6).fill(cv.accent);
    const at = doc.page.height - 32;
    doc.rect(M, at - 7, all, 0.8).fill(RULE);
    set("text", 8.2, SOFT).text(`${name}, Curriculum Vitae`, M, at, { lineBreak: false });
    set("text", 8.2, SOFT).text(`Page ${i + 1} of ${count}`, M, at, { width: all, align: "right", lineBreak: false });
  }
  doc.end();
  return finished;
}
