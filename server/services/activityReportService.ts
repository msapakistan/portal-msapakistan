/** The introduction an official writes for a term's activity report, and the report as a PDF. */
import { activityFigures, councilShort, drawChart, type Figures, type ReportRow, type Shape } from "@shared/activityReport";
import { showPartialDate } from "@shared/councilProfile";
import { closeLetterhead, GREEN, INK, NAVY, openLetterhead, reportWriter, SOFT, WIDTH, X } from "./letterhead";
import { bookPages, todayIs } from "./publicationService";
import { registerSnapshotStore } from "./snapshotStore";
import { storyPictures, termStory } from "./termStoryService";
import { MESSAGE_POST_IDS, MESSAGE_POSTS } from "@shared/termStory";

type Note = { text: string; by: string; at: string };
let notes: Record<string, Note> = {};
const save = registerSnapshotStore("activity-report-notes", () => notes, (saved: Record<string, Note>) => { notes = { ...saved }; });
const keyOf = (term: string, council: string) => `${term}|${council}`;
export const reportNote = (term: string, council: string): Note | null => notes[keyOf(term, council)] ?? null;
export function saveReportNote(term: string, council: string, text: string, by: string): void {
  const { [keyOf(term, council)]: _old, ...rest } = notes;
  notes = text ? { ...rest, [keyOf(term, council)]: { text, by, at: new Date().toISOString() } } : rest;
  save();
}

type Doc = ReturnType<typeof openLetterhead>["doc"];
function draw(doc: Doc, shapes: Shape[], x: number, y: number): void {
  for (const s of shapes) {
    if (s.t === "rect") {
      const r = Math.min(s.r ?? 0, s.w, s.h);
      const [a, b, c, d] = [s.x + x, s.y + y, s.x + x + s.w, s.y + y + s.h];
      if (s.end === "right") doc.path(`M${a} ${b}H${c - r}Q${c} ${b} ${c} ${b + r}V${d - r}Q${c} ${d} ${c - r} ${d}H${a}Z`).fill(s.fill);
      else if (s.end === "top") doc.path(`M${a} ${d}V${b + r}Q${a} ${b} ${a + r} ${b}H${c - r}Q${c} ${b} ${c} ${b + r}V${d}Z`).fill(s.fill);
      else doc.rect(a, b, s.w, s.h).fill(s.fill);
    } else {
      doc.font(s.bold ? "bold" : "text").fontSize(s.size).fillColor(s.fill);
      const wide = doc.widthOfString(s.text), at = s.x + x - (s.anchor === "middle" ? wide / 2 : s.anchor === "end" ? wide : 0);
      doc.text(s.text, at, s.y + y, { lineBreak: false, baseline: "alphabetic" });
    }
  }
}

/** A photo cut to fill its frame. A file that can't be read leaves no gap. */
function photo(doc: Doc, data: Buffer, x: number, y: number, w: number, h: number): void {
  doc.save();
  doc.roundedRect(x, y, w, h, 5).clip();
  doc.image(data, x, y, { cover: [w, h], align: "center", valign: "center" });
  doc.restore();
}
function readable(doc: Doc, data: Buffer | undefined): data is Buffer {
  try { return Boolean(data && (doc as unknown as { openImage(b: Buffer): { width: number } }).openImage(data).width); } catch { return false; }
}

export async function renderActivityReport(all: ReportRow[], term: string, council: string, withList: boolean, on: string): Promise<Buffer> {
  const f: Figures = activityFigures(all, term, council), note = reportNote(term, council), story = termStory(term, council), pictures = await storyPictures(story);
  const { doc, finished, room } = openLetterhead(`Activity report ${term}`, "Activity report", bookPages("activity", { title: "Activity Report", subtitle: `Term ${term}${council ? `, ${councilShort(council)}` : ""}`, term, council, on: todayIs(), preparedBy: council ? "Local Vice-President for Activities" : "Vice-President for Activities", picture: story.highlights.flatMap((h) => h.photos.map((p) => pictures.get(p.key))).find((p) => p !== undefined) }));
  const { head, words, table } = reportWriter(doc, room);
  doc.font("text").fontSize(9.5).fillColor(INK).text(`Prepared: ${on}`, X, 124, { width: WIDTH, align: "right" });
  doc.font("head").fontSize(21).fillColor(NAVY).text("Activity report", X, 152, { width: WIDTH });
  doc.font("bold").fontSize(12.5).fillColor(GREEN).text(`Term ${term}${council ? `, ${councilShort(council)}` : ""}`, { width: WIDTH });
  const top = doc.y + 16, step = WIDTH / f.tiles.length;
  if (f.rows.length) f.tiles.forEach((t, i) => {
    doc.font("head").fontSize(24).fillColor(NAVY).text(t.value, X + i * step, top, { width: step - 12, lineBreak: false });
    doc.font("text").fontSize(8.8).fillColor(SOFT).text(t.label, X + i * step, top + 31, { width: step - 12 });
  });
  doc.x = X;
  doc.y = f.rows.length ? top + 62 : top;
  if (note) { head("Introduction"); words(note.text); }
  for (const post of MESSAGE_POST_IDS) {
    const m = story.messages[post], face = m?.photo ? pictures.get(m.photo.key) : undefined;
    if (!m?.text || !m.agreed) continue;
    room(190);
    head(`Message from the ${MESSAGE_POSTS[post]}`);
    const y = doc.y + 2, seen = readable(doc, face), x = X + (seen ? 76 : 0), w = WIDTH - (seen ? 76 : 0);
    if (seen) photo(doc, face, X, y, 62, 62);
    doc.font("bold").fontSize(11.5).fillColor(NAVY).text(m.name, x, y + (seen ? 14 : 0), { width: w });
    doc.font("text").fontSize(9.2).fillColor(SOFT).text(m.position, x, doc.y + 1, { width: w });
    doc.x = X;
    doc.y = Math.max(doc.y, seen ? y + 62 : 0) + 9;
    words(m.text);
  }
  if (story.highlights.length) {
    room(story.highlights[0].photos.length ? 290 : 130);
    head(council ? "Our activities" : "Activities from across Pakistan");
    for (const h of story.highlights) {
      const shown = h.photos.flatMap((p) => { const data = pictures.get(p.key); return readable(doc, data) ? [{ data, caption: p.caption }] : []; });
      const beside = shown.length === 1, side = 196, gap = 16, x = X + (beside ? side + gap : 0), w = WIDTH - (beside ? side + gap : 0), tall = beside ? 132 : 148, half = (WIDTH - 12) / 2;
      const text = () => doc.font("text").fontSize(9.8).fillColor(INK), caption = () => doc.font("italic").fontSize(8).fillColor(SOFT);
      const title = doc.font("bold").fontSize(11.5).heightOfString(h.title, { width: w }) + (h.line ? doc.font("text").fontSize(8.8).heightOfString(h.line, { width: w }) + 2 : 0);
      const lines = h.text ? text().heightOfString(h.text, { width: w, lineGap: 2.4 }) + 5 : 0;
      const under = Math.max(0, ...shown.map((p) => (p.caption ? caption().heightOfString(p.caption, { width: beside ? side : half }) + 4 : 0)));
      const pictured = shown.length ? tall + under : 0;
      room(beside ? Math.max(title + lines, pictured) : title + lines + (pictured ? pictured + 8 : 0));
      const y = doc.y;
      doc.font("bold").fontSize(11.5).fillColor(NAVY).text(h.title, x, y, { width: w });
      if (h.line) doc.font("text").fontSize(8.8).fillColor(GREEN).text(h.line, x, doc.y + 2, { width: w });
      if (h.text) text().text(h.text, x, doc.y + 5, { width: w, lineGap: 2.4 });
      let end = doc.y;
      const at = beside ? y : end + 8;
      shown.slice(0, 2).forEach((p, i) => {
        const px = X + i * (half + 12), pw = beside ? side : half;
        photo(doc, p.data, px, at, pw, tall);
        if (p.caption) caption().text(p.caption, px, at + tall + 4, { width: pw });
      });
      if (pictured) end = Math.max(end, at + pictured);
      doc.x = X;
      doc.y = end + 17;
    }
  }
  for (const c of f.charts) {
    const { shapes, h } = drawChart(c, WIDTH, 9.5, 170);
    room(h + 64);
    head(c.title);
    const y = doc.y + 4;
    draw(doc, shapes, X, y);
    doc.x = X;
    doc.y = y + h + 4;
    if (c.note) doc.font("text").fontSize(8.5).fillColor(SOFT).text(c.note, X, doc.y, { width: WIDTH });
    doc.y += 6;
  }
  if (f.councils.length > 10 || f.councils.some((c) => c.participants !== null)) {
    head("Local councils");
    const people = f.councils.some((c) => c.participants !== null);
    table({ title: "", empty: "", columns: [{ label: "Local council", width: 5 }, { label: "Activities", width: 1.4 }, ...(people ? [{ label: "Participants reported", width: 2 }] : [])], rows: f.councils.map((c) => [councilShort(c.name), String(c.activities), ...(people ? [c.participants === null ? "" : c.participants.toLocaleString("en-US")] : [])]) });
  }
  if (withList) {
    head("List of activities");
    table({
      title: "", empty: "No activity was held in this term.",
      columns: [{ label: "Date", width: 1.9 }, { label: "Activity", width: 4.5 }, { label: "Level", width: 1.8 }, { label: "Committee", width: 1.8 }, { label: "Local councils", width: 2.4 }],
      rows: f.rows.map((r) => [showPartialDate(r.monthOnly ? r.on!.slice(0, 7) : r.on!).replace(/^(\d* ?)([A-Z][a-z]{2})[a-z]*/, "$1$2"), r.title, r.level.charAt(0).toUpperCase() + r.level.slice(1), r.committee ?? "", r.councils.length > 4 ? `${r.councils.slice(0, 3).map(councilShort).join(", ")} and ${r.councils.length - 3} more` : r.councils.map(councilShort).join(", ")]),
    });
  }
  if (f.left.length) { head("What is not counted"); words(f.left.join("\n")); }
  closeLetterhead(doc, `Activity report, term ${term}`, null);
  return finished;
}
