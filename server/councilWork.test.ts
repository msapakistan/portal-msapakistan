import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { addMonths, councilWork, KIND_FACTS, MIN_POSTS, ONCE, regularWork, WORK_TYPES, workBookTitle } from "../shared/councilWork";
import { EMPTY_PROFILE, type CouncilStatus } from "../shared/councilProfile";
import { DEFAULT_COUNCILS } from "../shared/localCouncils";
import type { TrpcContext } from "./_core/context";
import * as access from "./config/modulePermissionService";
import { workWaiting } from "./councilWorkRouter";
import { workBook } from "./data/workBook";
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
  accounts.resetMemberStoreForTests(); access.resetAllPermissions(); resetLocalCouncilsForTests(); resetReportsForTests(); resetCouncilWorkForTests();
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
    await expect(as(chair).book({ council: second.short, type: null })).rejects.toThrow("not open to you");
    await expect(as(chair).book({ council: null, type: "permanent" })).rejects.toThrow("own council");
    await expect(as(member).home({ council: null })).rejects.toThrow();
    expect(await as(vpi).home({ council: first.short })).toMatchObject({ mayTick: false, council: { type: "temporary" } });
    expect((await as(vpi).home({ council: second.short })).council).toMatchObject({ type: null, status: null });
  });
  it("counts the deadlines before the NGA from its date", () => {
    const work = councilWork({ type: "permanent", today: "2027-07-20", term: "2026-27", nga: "2027-08-10", reports: [], members: 40, filled: MIN_POSTS, noc: true, activities: 2, delegates: 0, statusSince: null, councilSince: null, officeSince: null, done: {} });
    expect(work.find((t) => t.id === "bcp:2026-27")).toMatchObject({ due: "2027-07-20", state: "soon", optional: true });
    expect(work.find((t) => t.id === "fees-all:2026-27")).toMatchObject({ due: "2027-07-27" });
    expect(work.find((t) => t.id === "noc")).toMatchObject({ state: "done" });
  });
});

describe("work books", () => {
  it("makes the council's own book as a PDF", async () => {
    const book = await as(chair).book({ council: null, type: null });
    expect(book.name).toBe(`LC President Work Book, ${lc}.pdf`);
    expect(Buffer.from(book.data.split(",")[1], "base64").subarray(0, 4).toString()).toBe("%PDF");
  }, 20_000);
  it("differs by kind, and cites only paragraphs that the bylaws have", () => {
    const clauses = bylawsOn("2027-01-02"), known = new Set(clauses.map((c) => `${c.book}${c.no}`));
    const books = WORK_TYPES.map((type) => JSON.stringify(workBook({ type, term: "2026-27", nga: null, council: null })));
    expect(new Set(books).size).toBe(4);
    expect(WORK_TYPES.map(workBookTitle)).toEqual(["LC President Work Book", "LC President Work Book", "LC President Work Book", "Coordinator Work Book"]);
    const cited = [...books, JSON.stringify(ONCE), ...WORK_TYPES.map((t) => JSON.stringify(regularWork(t, "2026-27")))].join(" ");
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
