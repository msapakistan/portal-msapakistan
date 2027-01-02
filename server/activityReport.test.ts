import { describe, expect, it } from "vitest";
import { activityFigures, drawChart, posterShapes, type ReportRow } from "../shared/activityReport";
import { moduleForProcedurePath } from "./_core/trpc";
import { draftMessage, highlightInput, termStoryPart } from "../shared/termStory";
import { saveEvidence } from "./services/memberEditRequestService";
import { addStory, moveHighlight, removeHighlight, resetStoriesForTests, saveHighlight, saveMessage, storyPicture, termStory } from "./services/termStoryService";
import { renderActivityReport, saveReportNote } from "./services/activityReportService";

const row = (over: Partial<ReportRow>): ReportRow => ({ id: 1, title: "Sample", on: "2025-11-04", monthOnly: false, term: "2025-26", status: "completed", level: "local", committee: null, councils: ["MSA-Pakistan AAA LC"], sdgs: [], participants: null, ...over });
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

describe("messages and activities with photos", () => {
  const dot = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";
  const message = { name: "Sample Person", position: "President", text: "Thank you all.", photo: { data: dot, name: "a.png", caption: "" }, agreed: false };
  const pages = async () => (await renderActivityReport(ROWS, "2025-26", "", false, "2 January 2027")).length;
  it("prints a message only after the person agreed to its words", async () => {
    resetStoriesForTests();
    const before = await pages();
    await saveMessage("2025-26", "", "president", message, "Someone");
    expect(termStory("2025-26", "").messages.president).toMatchObject({ agreed: null });
    expect(Math.abs((await pages()) - before)).toBeLessThan(20);
    const { key } = termStory("2025-26", "").messages.president!.photo!, photo = { key, name: "a.png", caption: "" };
    await saveMessage("2025-26", "", "president", { ...message, photo, agreed: true }, "Someone");
    expect(termStory("2025-26", "").messages.president).toMatchObject({ agreed: { by: "Someone" }, photo: { key } });
    expect(await pages()).toBeGreaterThan(before + 200);
    expect(await storyPicture(key)).toBe(dot);
    await saveMessage("2025-26", "", "president", { ...message, photo: null }, "Someone");
    expect(await storyPicture(key)).toBeNull();
  });
  it("serves no other saved file as a picture of a report", async () => {
    const [other] = await saveEvidence([{ name: "private.png", data: dot }]);
    expect(await storyPicture(other.key)).toBeNull();
    await saveHighlight("2025-26", "", null, { title: "Camp", line: "", text: "", photos: [{ key: other.key, name: "x", caption: "" }] });
    expect(termStory("2025-26", "").highlights.at(-1)!.photos).toEqual([]);
  });
  it("adds a content file once, as drafts, and never over what is written", async () => {
    resetStoriesForTests();
    const part = termStoryPart.parse({ term: "2024-25", council: "", messages: { vpa: { ...message, agreed: true } }, highlights: [{ title: "Camp", line: "May 2025", text: "Lines", photos: [{ data: dot, name: "b", caption: "Team" }] }, { title: "Talk", line: "", text: "", photos: [] }] });
    expect(await addStory(part, "Someone")).toEqual({ messages: 1, highlights: 2 });
    expect(termStory("2024-25", "").messages.vpa!.agreed).toBeNull();
    expect(await addStory(part, "Someone")).toEqual({ messages: 0, highlights: 0 });
    const [first, second] = termStory("2024-25", "").highlights;
    moveHighlight("2024-25", "", second.id, -1);
    expect(termStory("2024-25", "").highlights.map((h) => h.title)).toEqual(["Talk", "Camp"]);
    await removeHighlight("2024-25", "", first.id);
    expect(await storyPicture(first.photos[0].key)).toBeNull();
  });
  it("starts a draft from the term's own figures, and refuses files that are not pictures", () => {
    expect(draftMessage("president", activityFigures(ROWS, "2025-26", ""))).toContain("held 2 activities with 2 local councils");
    expect(highlightInput.safeParse({ title: "Camp", line: "", text: "", photos: [{ data: "data:image/svg+xml;base64,AAAA", name: "x", caption: "" }] }).success).toBe(false);
  });
});
