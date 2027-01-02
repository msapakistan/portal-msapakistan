import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { addMonths, councilWork, KIND_FACTS, MIN_POSTS, ONCE, regularWork, WORK_TYPES, workBookTitle } from "../shared/councilWork";
import { TOOL_IDS, toolkitOf, toolOf } from "../shared/councilToolkit";
import { EMPTY_PROFILE, type CouncilStatus } from "../shared/councilProfile";
import { DEFAULT_COUNCILS } from "../shared/localCouncils";
import type { TrpcContext } from "./_core/context";
import * as access from "./config/modulePermissionService";
import { workWaiting } from "./councilWorkRouter";
import { deadlines, SHEETS, SLIDES, WORD, type ToolContext } from "./data/toolkit";
import { workBook } from "./data/workBook";
import { calendarFile } from "./services/officeFiles";
import { toolFile, toolkitZip } from "./services/toolkitService";
import { resetToolkitForTests } from "./services/toolkitUploadService";
import { appRouter } from "./routers";
import { bylawsOn } from "./services/bylawsService";
import { resetCouncilWorkForTests } from "./services/councilWorkService";
import { resetLocalCouncilsForTests, saveCouncilProfile } from "./services/localCouncilService";
import * as accounts from "./services/memberAccountService";
import { resetReportsForTests } from "./services/reportService";

type Account = ReturnType<typeof accounts.upsertUser>;
const as = (u: Account) => appRouter.createCaller({ user: u as TrpcContext["user"], req: { protocol: "https", headers: {}, socket: { remoteAddress: "127.0.0.1" } } as TrpcContext["req"], res: {} as TrpcContext["res"] }).councilWork;
const [first, second] = DEFAULT_COUNCILS, lc = `MSA-Pakistan ${first.short} LC`;
const make = (name: string, officialPosition?: string, localCouncil?: string) => accounts.upsertUser({ openId: `t:${name}`, name, email: `${name}@example.com`, role: officialPosition ? "official" : "user", officialPosition, localCouncil, membershipStatus: "Active" } as never);
const status = (s: CouncilStatus | null) => saveCouncilProfile(first.institute, { ...EMPTY_PROFILE, status: s });
let chair: Account, lvpm: Account, vpi: Account, member: Account;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2027-02-12T08:00:00Z") });
  accounts.resetMemberStoreForTests(); access.resetAllPermissions(); resetLocalCouncilsForTests(); resetReportsForTests(); resetCouncilWorkForTests(); resetToolkitForTests();
  [chair, lvpm, vpi, member] = [make("chair", "lc-president", lc), make("lvpm", "lc-vpm", lc), make("vpi", "vpi"), make("member", undefined, lc)];
  status("temporary");
});
afterEach(() => { vi.useRealTimers(); });
const ids = (list: Array<{ id: string }>) => list.map((t) => t.id.split(":")[0]);

describe("work to do of a council", () => {
  it("gives fees, calendar and financial report their days in the term", () => {
    const due = (type: "permanent" | "coordinator", kind: string) => regularWork(type, "2026-27").filter((r) => r.id.startsWith(kind)).map((r) => r.due);
    expect(due("permanent", "fees")).toHaveLength(12);
    expect(due("permanent", "fees").slice(2, 5)).toEqual(["2026-12-10", "2027-01-10", "2027-02-10"]);
    expect(due("permanent", "calendar")).toEqual(["2026-11-14", "2027-01-14", "2027-03-14", "2027-05-14", "2027-07-14", "2027-09-14"]);
    expect(due("permanent", "money")[0]).toBe("2026-10-07");
    expect([due("coordinator", "calendar"), due("coordinator", "money")]).toEqual([[], []]);
    expect([addMonths("2027-01-31", 1), addMonths("2026-10-25", 12)]).toEqual(["2027-02-28", "2027-10-25"]);
  });
  it("shows what is overdue and only the next one of what repeats", async () => {
    const { work, conditions } = await as(chair).home({ council: null });
    expect(work.filter((t) => t.id.startsWith("fees:")).map((t) => [t.due, t.state])).toEqual([["2027-01-10", "late"], ["2027-02-10", "late"], ["2027-03-10", "open"]]);
    expect(work.find((t) => t.title.includes("membership report of December"))).toMatchObject({ state: "late", auto: true, path: "/admin/reports" });
    expect(conditions!.title).toBe("Your way to Permanent LC");
  });
  it("gives each kind of council its own work", async () => {
    const of = async (s: CouncilStatus) => { status(s); return ids((await as(chair).home({ council: null })).work); };
    const [permanent, temporary, candidate, coordinator] = [await of("permanent"), await of("temporary"), await of("candidate"), await of("coordinator")];
    expect([permanent, temporary, candidate, coordinator].map((l) => l.includes("bcp"))).toEqual([true, false, false, false]);
    expect([temporary.includes("apply-permanent"), candidate.includes("apply-temporary"), permanent.includes("apply-permanent")]).toEqual([true, true, false]);
    expect([coordinator.includes("team"), coordinator.includes("supco"), candidate.includes("supco")]).toEqual([true, false, true]);
    status("closed");
    expect((await as(chair).home({ council: null })).work).toEqual([]);
  });
  it("lets only the President tick, keeps who did it, and lets them undo it", async () => {
    await expect(as(lvpm).tick({ id: "fees:2027-01", done: true })).rejects.toThrow("President or Coordinator");
    await expect(as(vpi).tick({ id: "fees:2027-01", done: true })).rejects.toThrow("President or Coordinator");
    await expect(as(chair).tick({ id: "bcp:2026-27", done: true })).rejects.toThrow("not work");
    await expect(as(chair).tick({ id: "__proto__", done: true })).rejects.toThrow("not work");
    const before = workWaiting(chair.id);
    await as(chair).tick({ id: "fees:2027-01", done: true });
    expect((await as(lvpm).home({ council: null })).work.find((t) => t.id === "fees:2027-01")).toMatchObject({ state: "done", doneOn: "2027-02-12", by: "chair" });
    expect(workWaiting(chair.id)).toEqual({ count: before.count - 1, late: before.late - 1 });
    await as(chair).tick({ id: "fees:2027-01", done: false });
    expect(workWaiting(chair.id)).toEqual(before);
    expect(workWaiting(lvpm.id)).toEqual({ count: 0, late: 0 });
  });
  it("shows a board its own council only, and national officials every council", async () => {
    await expect(as(chair).home({ council: second.short })).rejects.toThrow("not open to you");
    await expect(as(chair).file({ council: second.short, type: null, tool: "book" })).rejects.toThrow("not open to you");
    await expect(as(chair).file({ council: null, type: "permanent", tool: "all" })).rejects.toThrow("own council");
    await expect(as(member).home({ council: null })).rejects.toThrow();
    expect(await as(vpi).home({ council: first.short })).toMatchObject({ mayTick: false, council: { type: "temporary" } });
    expect((await as(vpi).home({ council: second.short })).council).toMatchObject({ type: "coordinator", status: "Coordinator Institute" });
    expect((await as(vpi).home({ council: "LCWU" }))).toMatchObject({ council: { type: null, status: "Observer Institute" }, work: [], files: [] });
  });
  it("counts the deadlines before the NGA from its date", () => {
    const work = councilWork({ type: "permanent", today: "2027-07-20", term: "2026-27", nga: "2027-08-10", reports: [], members: 40, filled: MIN_POSTS, noc: true, activities: 2, delegates: 0, statusSince: null, councilSince: null, officeSince: null, done: {} });
    expect(work.find((t) => t.id === "bcp:2026-27")).toMatchObject({ due: "2027-07-20", state: "soon", optional: true });
    expect(work.find((t) => t.id === "fees-all:2026-27")).toMatchObject({ due: "2027-07-27" });
    expect(work.find((t) => t.id === "noc")).toMatchObject({ state: "done" });
  });
});

const general = (type: (typeof WORK_TYPES)[number], nga: string | null = null) => ({ type, term: "2026-27", on: "2027-01-02", nga, council: null });
const toolkitWords = (type: (typeof WORK_TYPES)[number]) => { const c: ToolContext = { ...general(type), clause: () => "" }; return toolkitOf(type).map((id) => (WORD[id] ?? SHEETS[id] ?? SLIDES[id])?.(c) ?? ""); };
describe("toolkit", () => {
  it("has every file, and its own set for each kind of council", async () => {
    for (const id of TOOL_IDS) expect(id === "book" || id === "calendar" || id in WORD || id in SHEETS || id in SLIDES, id).toBe(true);
    const has = (id: (typeof TOOL_IDS)[number]) => WORK_TYPES.filter((t) => toolkitOf(t).includes(id));
    expect([has("proxy"), has("answers"), has("status"), has("warning")]).toEqual([["permanent"], ["coordinator"], ["temporary", "candidate", "coordinator"], ["permanent", "temporary", "candidate"]]);
    for (const t of WORK_TYPES) for (const id of toolkitOf(t)) if (id !== "book") expect((await toolFile(id, general(t))).data.length, `${t} ${id}`).toBeGreaterThan(500);
  });
  it("puts the council's name in, escapes it, and packs everything", async () => {
    const own = await as(chair).file({ council: null, type: null, tool: "permission" }), xml = Buffer.from(own.data, "base64").toString("utf8");
    expect(own.name).toBe(`Request to hold an activity, ${lc}.docx`);
    expect(xml).toContain(lc);
    expect(xml).toContain("chair");
    const marks = await toolFile("permission", { ...general("temporary"), council: { entry: first, head: "A & B <x>", facts: {} } } as never);
    expect(marks.data.toString("utf8")).toContain("A &amp; B &lt;x&gt;");
    const zip = (await toolkitZip(general("coordinator"))).data.toString("latin1");
    for (const id of toolkitOf("coordinator")) expect(zip).toContain(`${toolOf(id).title}.${toolOf(id).format}`);
  }, 20_000);
  it("gives a council only the files of its own kind", async () => {
    await expect(as(chair).file({ council: null, type: null, tool: "proxy" })).rejects.toThrow("not part of the toolkit");
    await expect(as(member).file({ council: null, type: null, tool: "noc" })).rejects.toThrow();
    expect((await as(vpi).file({ council: null, type: "permanent", tool: "proxy" })).name).toContain("Permanent LC.docx");
  });
  it("lists deadlines from January 2027, with those before the NGA once its date is known", () => {
    const of = (nga: string | null) => deadlines({ ...general("temporary", nga), clause: () => "" });
    expect(of(null)[0]).toMatchObject({ day: "2027-01-10" });
    expect(of(null).some((d) => d.id.startsWith("annual"))).toBe(false);
    expect(of("2027-08-10").find((d) => d.id.startsWith("annual"))).toMatchObject({ day: "2027-07-27" });
    const ics = calendarFile("A, B", "2027-01-02", of(null).map((d) => ({ ...d, text: d.how }))).toString();
    expect(ics).toContain("X-WR-CALNAME:A\\, B\r\n");
    expect(ics).toContain("DTSTART;VALUE=DATE:20270110\r\nDTEND;VALUE=DATE:20270111");
    expect(ics.split("\r\n").every((l) => Buffer.byteLength(l) <= 75)).toBe(true);
  });
});

describe("toolkit files of the National Office", () => {
  const pdf = Buffer.from("%PDF-1.4 sample").toString("base64"), base = { term: "2026-27", title: "", text: "", group: "guides" as const, name: "Our slides.pdf", data: pdf };
  const list = async (who: Account) => (await as(who).home({ council: null })).files;
  it("replaces, adds and hides files for the chosen kinds only", async () => {
    await as(vpi).upload({ ...base, types: ["temporary", "permanent"], tool: "welcome" });
    await as(vpi).upload({ ...base, types: ["temporary"], tool: null, title: "Brand manual" });
    await as(vpi).hide({ term: "2026-27", types: ["temporary"], tool: "posts", hide: true });
    const files = await list(chair);
    expect(files.find((f) => f.id === "welcome")).toMatchObject({ format: "pdf", own: { name: "Our slides.pdf" } });
    expect(files.some((f) => f.id === "posts")).toBe(false);
    const got = await as(chair).file({ council: null, type: null, tool: "welcome" });
    expect([got.name, got.data]).toEqual([`Welcome to MSA-Pakistan, ${lc}.pdf`, pdf]);
    await expect(as(chair).file({ council: null, type: null, tool: "posts" })).rejects.toThrow("not part of the toolkit");
    const zip = Buffer.from((await as(chair).file({ council: null, type: null, tool: "all" })).data, "base64").toString("latin1");
    expect([zip.includes("Brand manual.pdf"), zip.includes("Welcome to MSA-Pakistan.pdf"), zip.includes("Welcome to MSA-Pakistan.pptx")]).toEqual([true, true, false]);
    status("candidate");
    expect((await list(chair)).find((f) => f.id === "welcome")!.own).toBeNull();
    expect((await list(chair)).some((f) => f.title === "Brand manual")).toBe(false);
  }, 20_000);
  it("keeps uploads with their term, and copies them to the next on request", async () => {
    await as(vpi).upload({ ...base, types: ["temporary"], tool: "noc" });
    await as(vpi).hide({ term: "2026-27", types: ["temporary"], tool: "posts", hide: true });
    vi.setSystemTime(new Date("2027-02-13T08:00:00Z"));
    expect((await as(vpi).manage({ term: "2027-28" }))).toMatchObject({ term: "2027-28", uploads: [], hidden: [], earlier: "2026-27" });
    expect(await as(vpi).copy({ from: "2026-27", to: "2027-28" })).toEqual({ copied: 1 });
    expect(await as(vpi).copy({ from: "2026-27", to: "2027-28" })).toEqual({ copied: 0 });
    const next = await as(vpi).manage({ term: "2027-28" });
    expect([next.uploads.length, next.hidden.length]).toEqual([1, 1]);
    // Removing the copy leaves the file of the first term as it was.
    await as(vpi).remove({ id: next.uploads[0].id, types: ["temporary"] });
    expect((await as(chair).file({ council: null, type: null, tool: "noc" })).data).toBe(pdf);
  });
  it("is for the VPI, the President and the super admin, and checks the file", async () => {
    for (const who of [chair, lvpm, make("vpm", "vpm")]) await expect(as(who).upload({ ...base, types: ["temporary"], tool: "noc" })).rejects.toThrow("Only the Vice-President for Internal Affairs");
    await expect(as(chair).manage({ term: null })).rejects.toThrow("Only the Vice-President");
    expect((await as(make("president", "president")).manage({ term: null })).now).toBe("2026-27");
    await expect(as(vpi).upload({ ...base, types: ["temporary"], tool: "noc", name: "x.docx" })).rejects.toThrow("doesn't fit its name");
    await expect(as(vpi).upload({ ...base, types: ["temporary"], tool: "noc", name: "x.exe" })).rejects.toThrow("Use a PDF");
    await expect(as(vpi).upload({ ...base, types: ["temporary"], tool: null })).rejects.toThrow("title");
  });
});

describe("work books", () => {
  it("makes the council's own book as a PDF", async () => {
    const book = await as(chair).file({ council: null, type: null, tool: "book" });
    expect(book.name).toBe(`Work book, ${lc}.pdf`);
    expect(Buffer.from(book.data, "base64").subarray(0, 4).toString()).toBe("%PDF");
  }, 20_000);
  it("differs by kind, and cites only paragraphs that the bylaws have", () => {
    const clauses = bylawsOn("2027-01-02"), known = new Set(clauses.map((c) => `${c.book}${c.no}`));
    const books = WORK_TYPES.map((type) => JSON.stringify(workBook({ type, term: "2026-27", nga: null, council: null })));
    expect(new Set(books).size).toBe(4);
    expect(WORK_TYPES.map(workBookTitle)).toEqual(["LC President Work Book", "LC President Work Book", "LC President Work Book", "Coordinator Work Book"]);
    const cited = [...books, JSON.stringify(ONCE), ...WORK_TYPES.map((t) => JSON.stringify(toolkitWords(t))), ...WORK_TYPES.map((t) => JSON.stringify(regularWork(t, "2026-27")))].join(" ");
    const list = (word: RegExp, book: string) => Array.from(cited.matchAll(word)).flatMap((m) => m[1].match(/\d+(\.\d+)+/g) ?? []).map((no) => book + no);
    const all = [...list(/[Bb]ylaws ((?:\d+(?:\.\d+)*(?:, | and | to )?)+)/g, "B"), ...list(/Annex(?:es)? ((?:\d+(?:\.\d+)*(?:, | and | to )?)+)/g, "A")];
    expect(all.length).toBeGreaterThan(100);
    expect(all.filter((no) => !known.has(no))).toEqual([]);
    // The amounts in the book are those of the bylaws.
    const deduction = (no: string) => clauses.find((c) => c.id === `B${no}`)!.text;
    expect(deduction("15.1.12")).toContain(KIND_FACTS.permanent.deduction.toLocaleString("en-US"));
    expect(deduction("15.1.13")).toContain(KIND_FACTS.candidate.deduction.toLocaleString("en-US"));
    expect(deduction("15.1.14")).toContain(KIND_FACTS.coordinator.deduction.toLocaleString("en-US"));
  });
});
