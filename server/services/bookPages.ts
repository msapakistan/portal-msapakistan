/** Draws the title page, inner pages and back page around a document on the letterhead. */
import type PDFDocument from "pdfkit";
import { EMBLEM_BOX, EMBLEM_PATHS, LOGO_BOX, LOGO_PATHS } from "@shared/letterArt";
import { PRC_DIVISION, type BookPages } from "@shared/publications";

type Doc = InstanceType<typeof PDFDocument>;
type Sheet = { W: number; H: number; X: number; WIDTH: number; TOP: number; BOTTOM: number };
const NAVY = "#1B355E", GREEN = "#106E5B", INK = "#23344E", SOFT = "#5D7086", RULE = "#C9D6D2", MINT = "#8FD3C1";
const NAME = "Medical Students' Association of Pakistan";

const art = (doc: Doc, paths: ReadonlyArray<readonly [string, string]> | readonly string[], box: { x: number; y: number }, x: number, y: number, k: number, colour: string, opacity = 1) => {
  doc.save().fillOpacity(opacity).translate(x, y).scale(k).translate(-box.x, -box.y);
  for (const p of paths) doc.path(typeof p === "string" ? p : p[1]).fill(colour);
  doc.restore();
};
const ground = (doc: Doc, s: Sheet) => { doc.rect(0, 0, s.W, s.H).fill(doc.linearGradient(0, 0, s.W, s.H).stop(0, NAVY).stop(0.55, "#17505F").stop(1, "#138A73")); };
/** The largest size at which the words fit their box. */
const fit = (doc: Doc, text: string, width: number, height: number, from: number, to: number) => { let size = from; while (size > to && (doc.fontSize(size).heightOfString(text, { width, lineGap: 2 }) > height || text.split(/\s+/).some((w) => doc.widthOfString(w) > width))) size--; return size; };

const readable = (doc: Doc, data: Buffer) => { try { return (doc as unknown as { openImage(b: Buffer): { width: number } }).openImage(data).width > 0; } catch { return false; } };

export function titlePage(doc: Doc, b: BookPages, s: Sheet): void {
  ground(doc, s);
  const lower = s.H * 0.56;
  if (b.picture && readable(doc, b.picture)) {
    doc.save().rect(0, lower, s.W, s.H - lower).clip().image(b.picture, 0, lower, { cover: [s.W, s.H - lower], align: "center", valign: "center" });
    doc.restore();
    doc.rect(0, lower, s.W, 7).fill("#138A73");
    doc.save().rect(0, s.H - 74, s.W, 74).fillOpacity(0.88).fill(NAVY).restore();
  } else art(doc, EMBLEM_PATHS, EMBLEM_BOX, s.W * 0.34, s.H * 0.5, 520 / EMBLEM_BOX.w, "#FFFFFF", 0.08);
  art(doc, LOGO_PATHS, LOGO_BOX, s.X, 58, 168 / LOGO_BOX.w, "#FFFFFF");
  const size = fit(doc.font("head"), b.title, s.WIDTH, 150, 38, 20);
  doc.font("head").fontSize(size).fillColor("#FFFFFF").text(b.title, s.X, 198, { width: s.WIDTH, lineGap: 2 });
  doc.rect(s.X, doc.y + 12, 64, 4).fill(MINT);
  doc.y += 30;
  if (b.subtitle) doc.font("semi").fontSize(15).fillColor("#FFFFFF").text(b.subtitle, s.X, doc.y, { width: s.WIDTH });
  if (b.kind && b.kind !== b.title) doc.font("light").fontSize(11.5).fillColor("#D5ECE5").text(b.kind, s.X, doc.y + 4, { width: s.WIDTH });
  if (b.draft) doc.font("bold").fontSize(12).fillColor("#FFD9A0").text("Draft, not released", s.X, doc.y + 8, { width: s.WIDTH });
  doc.font("semi").fontSize(11).fillColor("#FFFFFF").text(NAME, s.X, s.H - 54, { width: s.WIDTH * 0.7, lineBreak: false });
  doc.font("text").fontSize(9.5).fillColor("#D5ECE5").text(b.on, s.X, s.H - 37, { width: s.WIDTH * 0.7, lineBreak: false });
  doc.font("bold").fontSize(11).fillColor("#FFFFFF").text(b.term, s.X, s.H - 54, { width: s.WIDTH, align: "right", lineBreak: false });
}

export function backPage(doc: Doc, b: BookPages, s: Sheet): void {
  ground(doc, s);
  art(doc, EMBLEM_PATHS, EMBLEM_BOX, -150, s.H * 0.44, 560 / EMBLEM_BOX.w, "#FFFFFF", 0.07);
  const wide = 210;
  art(doc, LOGO_PATHS, LOGO_BOX, (s.W - wide) / 2, 270, wide / LOGO_BOX.w, "#FFFFFF");
  const line = (font: string, size: number, colour: string, text: string, gap: number) => { doc.font(font).fontSize(size).fillColor(colour).text(text, s.X, doc.y + gap, { width: s.WIDTH, align: "center" }); };
  doc.y = 270 + (wide / LOGO_BOX.w) * LOGO_BOX.h;
  line("head", 15, "#FFFFFF", "Medical Students Nationwide", 24);
  line("medium", 10.5, "#D5ECE5", NAME, 8);
  doc.y = s.H - 150;
  line("bold", 11, "#FFFFFF", b.title, 0);
  line("light", 9, "#D5ECE5", [b.subtitle, b.on].filter(Boolean).join(". "), 4);
  if (b.contact) line("bold", 9.5, "#FFFFFF", b.contact.replace(/\n+/g, "  |  "), 12);
  line("text", 8, "#D5ECE5", `© ${b.year} MSA-Pakistan`, 8);
}

/** The pages between the title page and the text. `next` starts a new page of the letterhead. */
export function innerPages(doc: Doc, b: BookPages, s: Sheet, next: () => void): void {
  const room = (h: number) => { if (doc.y + h > s.BOTTOM) next(); };
  const heading = (text: string, gap = 0) => { doc.font("head").fontSize(19).fillColor(NAVY).text(text, s.X, doc.y + gap, { width: s.WIDTH }); doc.rect(s.X, doc.y + 6, 46, 3).fill(GREEN); doc.y += 22; };
  const words = (text: string, size = 10.2) => {
    for (const p of text.replace(/\r/g, "").split(/\n\s*\n/).map((t) => t.trim()).filter(Boolean)) {
      doc.font("text").fontSize(size).fillColor(INK);
      const height = doc.heightOfString(p, { width: s.WIDTH, lineGap: 2.8 });
      if (height < 90) room(height);
      // A long paragraph goes on to the next page.
      doc.page.margins.bottom = doc.page.height - s.BOTTOM;
      doc.text(p, s.X, doc.y, { width: s.WIDTH, lineGap: 2.8 });
      doc.page.margins.bottom = 0;
      doc.y += 8;
    }
  };
  if (b.set === "full") {
    next();
    const centre = (font: string, size: number, colour: string, text: string, gap: number) => { doc.font(font).fontSize(size).fillColor(colour).text(text, s.X, doc.y + gap, { width: s.WIDTH, align: "center", lineGap: 2 }); };
    const wide = 150;
    doc.save().translate((s.W - wide) / 2, 96).scale(wide / LOGO_BOX.w).translate(-LOGO_BOX.x, -LOGO_BOX.y);
    for (const [colour, p] of LOGO_PATHS) doc.path(p).fill(colour);
    doc.restore();
    doc.y = 250;
    const size = fit(doc.font("head"), b.title, s.WIDTH, 140, 30, 18);
    centre("head", size, NAVY, b.title, 0);
    if (b.subtitle) centre("semi", 13.5, GREEN, b.subtitle, 12);
    if (b.kind && b.kind !== b.title) centre("text", 11, SOFT, b.kind, 6);
    doc.rect((s.W - 64) / 2, doc.y + 24, 64, 3).fill(GREEN);
    doc.y += 34;
    if (b.preparedBy) { centre("light", 9.5, SOFT, "Prepared by", 16); centre("semi", 11.5, INK, b.preparedBy, 2); }
    doc.y = 610;
    centre("light", 9.5, SOFT, "Published by", 0);
    centre("bold", 12, INK, NAME, 3);
    centre("medium", 10, INK, PRC_DIVISION, 3);
    centre("text", 10, SOFT, b.on, 12);
  }
  next();
  heading("Publication details");
  const rows: Array<[string, string]> = ([["Title", b.title], ["Edition", b.subtitle], ["Kind of document", b.kind], ["Term", b.term], ["Date", b.on], ["Prepared by", b.preparedBy], ["Published by", `${NAME}, ${PRC_DIVISION}`], ...b.credits, ["Contact", b.contact]] as Array<[string, string]>).filter(([, v]) => v);
  for (const [label, value] of rows) {
    const height = Math.max(doc.font("text").fontSize(10).heightOfString(value, { width: s.WIDTH - 130 }), doc.font("bold").fontSize(9.5).heightOfString(label, { width: 120 })) + 11;
    room(height);
    const y = doc.y;
    doc.font("semi").fontSize(9.5).fillColor(GREEN).text(label, s.X, y + 5, { width: 120 });
    doc.font("text").fontSize(10).fillColor(INK).text(value, s.X + 130, y + 5, { width: s.WIDTH - 130 });
    doc.moveTo(s.X, y + height).lineTo(s.X + s.WIDTH, y + height).lineWidth(0.5).strokeColor(RULE).stroke();
    doc.y = y + height;
  }
  const small = (title: string, text: string) => { room(90); doc.font("bold").fontSize(12).fillColor(NAVY).text(title, s.X, doc.y + 18, { width: s.WIDTH }); doc.y += 5; words(text, 9.4); };
  small("Copyright", `© ${b.year} ${NAME} (MSA-Pakistan).\n\n${b.copyright}`);
  small(`Disclaimer of the ${PRC_DIVISION}`, b.disclaimer);

  if (b.team.length) {
    next();
    heading("Our team");
    doc.font("text").fontSize(10.5).fillColor(SOFT).text(`Term ${b.term}`, s.X, doc.y - 8, { width: s.WIDTH });
    const half = (s.WIDTH - 20) / 2;
    for (const g of b.team) {
      room(90);
      doc.font("bold").fontSize(12.5).fillColor(GREEN).text(g.title, s.X, doc.y + 14, { width: s.WIDTH });
      doc.y += 6;
      for (let i = 0; i < g.people.length; i += 2) {
        const pair = g.people.slice(i, i + 2), tall = Math.max(...pair.map((p) => doc.font("bold").fontSize(10.6).heightOfString(p.name, { width: half }) + doc.font("text").fontSize(8.8).heightOfString(p.position, { width: half }))) + 11;
        room(tall);
        const y = doc.y;
        pair.forEach((p, n) => { const x = s.X + n * (half + 20); doc.font("semi").fontSize(10.6).fillColor(NAVY).text(p.name, x, y, { width: half }); doc.font("text").fontSize(8.8).fillColor(SOFT).text(p.position, x, doc.y + 1, { width: half }); });
        doc.y = y + tall;
      }
    }
  }
  b.messages.forEach((m) => {
    next();
    heading(`Message from ${m.name}`);
    doc.font("semi").fontSize(10.5).fillColor(GREEN).text(m.position, s.X, doc.y - 8, { width: s.WIDTH });
    doc.y += 10;
    words(m.text, 10.8);
  });
}
