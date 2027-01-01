import { describe, expect, it } from "vitest";
import { activityFigures, drawChart, posterShapes, type ReportRow } from "../shared/activityReport";
import { moduleForProcedurePath } from "./_core/trpc";
import { renderActivityReport, saveReportNote } from "./services/activityReportService";

const row = (over: Partial<ReportRow>): ReportRow => ({ title: "Sample", on: "2025-11-04", monthOnly: false, term: "2025-26", status: "completed", level: "local", committee: null, councils: ["MSA-Pakistan AAA LC"], sdgs: [], participants: null, ...over });
const ROWS = [
  row({ title: "Camp", committee: "SCOPH", sdgs: [3, 4], participants: 40 }),
  row({ title: "Talk", on: "2026-02-10", level: "national", councils: ["MSA-Pakistan AAA LC", "MSA-Pakistan BBB LC"], sdgs: [3] }),
  row({ title: "Planned", status: "approved" }), row({ title: "Dropped", status: "cancelled" }), row({ title: "No day", on: null, term: null }),
  row({ title: "Earlier", on: "2024-11-01", term: "2024-25" }),
];
const bars = (f: ReturnType<typeof activityFigures>, id: string) => f.charts.find((c) => c.id === id)?.bars.map((b) => [b.label, b.value]);

describe("the activity report of a term", () => {
  it("counts only what was held in the term, and says what it left out", () => {
    const f = activityFigures(ROWS, "2025-26", "");
    expect(f.tiles).toEqual([{ label: "Activities held", value: "2" }, { label: "Local councils took part", value: "2" }, { label: "National or international", value: "1" }, { label: "Participants, from 1 report", value: "40" }]);
    expect(bars(f, "months")).toEqual([["Nov", 1], ["Dec", 0], ["Jan", 0], ["Feb", 1]]);
    expect(bars(f, "sdgs")).toEqual([["3. Good health", 2], ["4. Quality education", 1]]);
    expect(bars(f, "councils")).toEqual([["AAA", 2], ["BBB", 1]]);
    expect(bars(f, "terms")).toEqual([["2024-25", 1], ["2025-26", 2]]);
    expect(f.left).toHaveLength(3);
  });
  it("can be about one council", () => {
    const f = activityFigures(ROWS, "2025-26", "MSA-Pakistan BBB LC");
    expect(f.rows.map((r) => r.title)).toEqual(["Talk"]);
    expect(bars(f, "councils")).toEqual([["AAA", 1]]);
  });
  it("keeps every shape inside its chart and picture", () => {
    const f = activityFigures(ROWS, "2025-26", "");
    for (const c of f.charts) for (const s of drawChart(c, 520, 13).shapes) { expect(s.x).toBeGreaterThanOrEqual(0); expect(s.x + (s.t === "rect" ? s.w : 0)).toBeLessThanOrEqual(520.5); }
    expect(posterShapes(f, "committees")!.every((s) => s.y >= 0 && s.y <= 1350)).toBe(true);
    expect(posterShapes(f, "nothing")).toBeNull();
  });
  it("makes the PDF, and belongs to the activities module", async () => {
    saveReportNote("2025-26", "", "A good term.", "Someone");
    expect((await renderActivityReport(ROWS, "2025-26", "", true, "2 January 2027")).subarray(0, 5).toString()).toBe("%PDF-");
    expect(moduleForProcedurePath("admin.activities.report.rows")).toBe("activities");
  });
});
