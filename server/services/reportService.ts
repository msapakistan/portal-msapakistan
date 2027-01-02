/** Reports handed in under the bylaws, and the reports as PDFs. */
import { showPartialDate } from "@shared/councilProfile";
import { reportType, type ReportKey } from "@shared/reports";
import { closeLetterhead, GREEN, INK, NAVY, openLetterhead, reportWriter, SOFT, WIDTH, X } from "./letterhead";
import { bookPages, termOfDay, todayIs } from "./publicationService";
import { registerSnapshotStore } from "./snapshotStore";

export type SavedFile = { key: string; name: string };
export type Report = {
  id: number; type: ReportKey; period: string; label: string;
  /** "c:institute" for a council, "u:12" for an official. */
  owner: string; title: string; text: Record<string, string>;
  /** Numbers from the portal, kept as they were on the day it was handed in. */
  figures: Array<[string, string]>;
  state: "draft" | "sent" | "back"; by: string; sentOn: string | null; due: string | null; files: SavedFile[];
  log: Array<{ at: string; by: string; what: string }>;
};
type State = { nextId: number; reports: Report[] };
const initial = (): State => ({ nextId: 1, reports: [] });
let state = initial();
const save = registerSnapshotStore("bylaw-reports", () => state, (saved: Partial<State>) => { state = { ...initial(), ...saved }; });
export function resetReportsForTests(): void { state = initial(); }

export const listReports = (): Report[] => state.reports;
export const findReport = (owner: string, type: ReportKey, period: string) => state.reports.find((r) => r.owner === owner && r.type === type && r.period === period);
export function putReport(r: Omit<Report, "id"> & { id?: number }): Report {
  const row = { ...r, id: r.id ?? state.nextId };
  state = r.id ? { ...state, reports: state.reports.map((x) => (x.id === r.id ? row : x)) } : { nextId: state.nextId + 1, reports: [...state.reports, row] };
  save();
  return row;
}

export async function renderReport(r: Report): Promise<Buffer> {
  const t = reportType(r.type), { doc, finished, room } = openLetterhead(`${t.label}, ${r.label}`, t.label, bookPages(t.every === "term" ? "annual" : "regular", { title: t.label, subtitle: r.label, term: termOfDay(r.sentOn ?? todayIs()), council: r.owner.startsWith("c:") ? r.title : undefined, on: r.sentOn ?? todayIs(), preparedBy: [r.by, r.title].filter((x, i, all) => x && all.indexOf(x) === i).join(", "), draft: r.state !== "sent" })), { head, words, table } = reportWriter(doc, room);
  doc.font("text").fontSize(9.5).fillColor(INK).text(r.sentOn ? `Handed in: ${showPartialDate(r.sentOn)}` : "Draft", X, 124, { width: WIDTH, align: "right" });
  doc.font("head").fontSize(19).fillColor(NAVY).text(t.label, X, 150, { width: WIDTH });
  doc.font("bold").fontSize(12).fillColor(GREEN).text(r.label, { width: WIDTH });
  doc.font("text").fontSize(10).fillColor(SOFT).text(`${r.title}. Written by ${r.by}. ${t.rule}.`, { width: WIDTH });
  if (r.figures.length) { head("Figures from the portal"); table({ title: "", empty: "", columns: [{ label: "Figure", width: 6 }, { label: "Number", width: 2 }], rows: r.figures }); }
  for (const s of t.sections) { head(s.label); words(r.text[s.id]?.trim() || "Nothing to report."); }
  if (r.files.length) { head("Attached files"); words(r.files.map((f) => f.name).join("\n")); }
  closeLetterhead(doc, `${t.label}, ${r.label}`, r.state === "sent" ? null : "DRAFT");
  return finished;
}
