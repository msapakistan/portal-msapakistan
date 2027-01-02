import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { addMonths, councilWork, KIND_FACTS, MIN_POSTS, ONCE, regularWork, WORK_TYPES, workBookTitle } from "../shared/councilWork";
import { hasWords, TOOL_IDS, toolkitOf, toolOf } from "../shared/councilToolkit";
import { EMPTY_PROFILE, type CouncilStatus } from "../shared/councilProfile";
import { DEFAULT_COUNCILS } from "../shared/localCouncils";
import type { TrpcContext } from "./_core/context";
import * as access from "./config/modulePermissionService";
import { workWaiting } from "./councilWorkRouter";
import { deadlines, SHEETS, SLIDES, WORD, type ToolContext } from "./data/toolkit";
import { workBook } from "./data/workBook";
import { calendarFile } from "./services/officeFiles";
import { portalWords, wordsFile, toolFile, toolkitZip } from "./services/toolkitService";
import { resetToolkitForTests } from "./services/toolkitUploadService";
import { appRouter } from "./routers";
import { bylawsOn } from "./services/bylawsService";
import { resetCouncilWorkForTests } from "./services/councilWorkService";
import { councilProfile, resetLocalCouncilsForTests, saveCouncilProfile } from "./services/localCouncilService";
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
  }, 30_000);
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

describe("toolkit words changed on the portal", () => {
  const of = (tool: (typeof TOOL_IDS)[number], type: (typeof WORK_TYPES)[number] = "temporary") => as(vpi).words({ term: "2026-27", tool, type });
  it("makes the same file from the unchanged words, for every file", async () => {
    for (const nga of [null, "2027-08-10"]) for (const type of WORK_TYPES) for (const id of toolkitOf(type).filter(hasWords)) {
      const r = { ...general(type, nga), council: { entry: first, head: "Ayesha Khan", facts: {} } } as never, words = portalWords(id, general(type))!;
      expect(JSON.stringify(words), id).not.toMatch(/20(98|99)/);
      // Two lists hold no line breaks, so the page can show one point per line.
      if ("word" in words) for (const b of words.word.blocks) if ("items" in b) expect(b.items.join("")).not.toContain("\n");
      expect((await wordsFile(id, r, words)).data.equals((await toolFile(id, r)).data), `${type} ${id}`).toBe(true);
    }
  }, 30_000);
  it("gives councils the new words with their own names, until they are taken back", async () => {
    const { words, same } = await of("permission"), text = async () => Buffer.from((await as(chair).file({ council: null, type: null, tool: "permission" })).data, "base64").toString("utf8");
    expect(same).toEqual(["permanent", "temporary", "candidate"]);
    if (!("word" in words)) throw new Error("not a Word file");
    words.word.blocks.push({ kind: "text", text: "Greetings from {council}, {college}, {name}, {other}." });
    await as(vpi).saveWords({ term: "2026-27", tool: "permission", types: ["temporary"], words });
    expect(await text()).toContain(`Greetings from ${lc}, ${first.institute}, chair, {other}.`);
    expect((await of("permission")).words).toEqual(words);
    expect((await of("permission")).same).toEqual(["temporary"]);
    expect(JSON.stringify((await of("permission", "permanent")).words)).not.toContain("Greetings");
    const { uploads } = await as(vpi).manage({ term: "2026-27" });
    expect(uploads).toMatchObject([{ tool: "permission", words: true }]);
    expect(await as(vpi).copy({ from: "2026-27", to: "2027-28" })).toEqual({ copied: 1 });
    expect((await as(vpi).words({ term: "2027-28", tool: "permission", type: "temporary" })).words).toEqual(words);
    await as(vpi).remove({ id: uploads[0].id, types: ["temporary"] });
    expect(await text()).not.toContain("Greetings");
  });
  it("is for those who manage the toolkit, and only for Word files and slides", async () => {
    const { words } = await of("welcome"), base = { term: "2026-27", types: ["temporary" as const], words };
    await expect(as(chair).words({ term: "2026-27", tool: "noc", type: "temporary" })).rejects.toThrow("Only the Vice-President");
    await expect(as(chair).saveWords({ ...base, tool: "welcome" })).rejects.toThrow("Only the Vice-President");
    await expect(of("members")).rejects.toThrow("Only Word files and slides");
    await expect(as(vpi).saveWords({ ...base, tool: "noc" })).rejects.toThrow("Only Word files and slides");
    await expect(as(vpi).saveWords({ ...base, tool: "welcome", types: ["observer" as never] })).rejects.toThrow();
    await expect(of("proxy")).rejects.toThrow("not part of the toolkit");
  });
});

describe("letters and papers of the college", () => {
  const pdf = { name: "noc.pdf", data: `data:application/pdf;base64,${Buffer.from("%PDF-1.4 sample").toString("base64")}` }, noc = { type: "noc" as const, title: "", reference: "", on: "2027-01-20", version: null, link: null };
  const home = async (u: Account) => as(u).home({ council: u === vpi ? first.short : null }), add = (u: Account, document: Parameters<ReturnType<typeof as>["papers"]["save"]>[0]["document"] = noc) => as(u).papers.save({ council: null, id: null, document, file: pdf });
  it("counts an uploaded NOC everywhere, and no longer once it is removed", async () => {
    expect((await home(chair)).work.find((t) => t.id === "noc")?.state).not.toBe("done");
    await add(chair); await add(chair, { ...noc, type: "appreciation", title: "Blood drive" });
    const d = await home(chair), paper = d.papers.find((x) => x.type === "noc")!;
    expect(d.work.find((t) => t.id === "noc")?.state).toBe("done");
    expect(paper).toMatchObject({ byCouncil: true, addedBy: "chair", version: 1 });
    expect((await as(vpi).papers.all()).map((x) => [x.short, x.type]).sort()).toEqual([[first.short, "appreciation"], [first.short, "noc"]]);
    expect(await as(vpi).papers.file({ council: first.short, id: paper.id })).toBe(pdf.data);
    expect(councilProfile(first.institute).history.map((h) => h.event)).toEqual(["noc"]);
    status("coordinator"); saveCouncilProfile(first.institute, { ...councilProfile(first.institute), history: [{ event: "noc", on: "2027-01-20", note: "" }] });
    const letter = async () => Buffer.from((await as(chair).file({ council: null, type: null, tool: "status" })).data, "base64").toString("utf8");
    expect(await letter()).toContain("Dated 20 January 2027, attached");
    await as(chair).papers.save({ council: null, id: paper.id, document: { ...noc, on: "2027-01-21" }, file: null });
    expect(councilProfile(first.institute).history.map((h) => h.on)).toEqual(["2027-01-21"]);
    await as(chair).papers.remove({ council: null, id: paper.id });
    expect([councilProfile(first.institute).history, (await home(chair)).papers.length, (await home(chair)).work.find((t) => t.id === "noc")?.state === "done"]).toEqual([[], 1, false]);
  });
  it("lets only the President or Coordinator of that council change its own uploads", async () => {
    await expect(add(lvpm)).rejects.toThrow("Only the council's President");
    await expect(add(member)).rejects.toThrow();
    await expect(as(vpi).papers.save({ council: first.short, id: null, document: noc, file: pdf })).rejects.toThrow("Only the council's President");
    await expect(as(chair).papers.save({ council: second.short, id: null, document: noc, file: pdf })).rejects.toThrow("not open to you");
    await expect(as(chair).papers.all()).rejects.toThrow("national officials");
    const boss = make("boss", "vpi"); accounts.upsertUser({ openId: boss.openId, role: "superadmin" } as never);
    await as(accounts.findUserById(boss.id)!).papers.save({ council: first.short, id: null, document: noc, file: pdf });
    const { id } = (await home(lvpm)).papers[0];
    expect(await as(lvpm).papers.file({ council: null, id })).toBe(pdf.data);
    await expect(as(chair).papers.remove({ council: null, id })).rejects.toThrow("The National Office added this document");
  });
  it("is open to an Observer Institute, and refuses a wrong or empty file", async () => {
    status("observer");
    await add(chair);
    expect((await home(chair)).papers).toHaveLength(1);
    await expect(as(chair).papers.save({ council: null, id: null, document: noc, file: null })).rejects.toThrow("Attach the document");
    await expect(as(chair).papers.save({ council: null, id: null, document: noc, file: { name: "x.pdf", data: `data:application/pdf;base64,${Buffer.from("MZ program file").toString("base64")}` } })).rejects.toThrow("must be a PDF");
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
