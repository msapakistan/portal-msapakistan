/** The introduction an official writes for a term's activity report, and the report as a PDF. */
import { activityFigures, councilShort, drawChart, type Figures, type ReportRow, type Shape } from "@shared/activityReport";
import { showPartialDate } from "@shared/councilProfile";
import { closeLetterhead, GREEN, INK, NAVY, openLetterhead, reportWriter, SOFT, WIDTH, X } from "./letterhead";
import { registerSnapshotStore } from "./snapshotStore";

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

export async function renderActivityReport(all: ReportRow[], term: string, council: string, withList: boolean, on: string): Promise<Buffer> {
  const f: Figures = activityFigures(all, term, council), note = reportNote(term, council);
  const { doc, finished, room } = openLetterhead(`Activity report ${term}`, "Activity report");
  const { head, words, table } = reportWriter(doc, room);
  doc.font("text").fontSize(9.5).fillColor(INK).text(`Prepared: ${on}`, X, 124, { width: WIDTH, align: "right" });
  doc.font("head").fontSize(21).fillColor(NAVY).text("Activity report", X, 152, { width: WIDTH });
  doc.font("bold").fontSize(12.5).fillColor(GREEN).text(`Term ${term}${council ? `, ${councilShort(council)}` : ""}`, { width: WIDTH });
  const top = doc.y + 16, step = WIDTH / f.tiles.length;
  f.tiles.forEach((t, i) => {
    doc.font("head").fontSize(24).fillColor(NAVY).text(t.value, X + i * step, top, { width: step - 12, lineBreak: false });
    doc.font("text").fontSize(8.8).fillColor(SOFT).text(t.label, X + i * step, top + 31, { width: step - 12 });
  });
  doc.x = X;
  doc.y = top + 62;
  if (note) { head("Introduction"); words(note.text); }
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
