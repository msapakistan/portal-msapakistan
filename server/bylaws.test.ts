import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { levelsOf, readClause, readRow, addWorkingDays, compare, nextPlace } from "../shared/bylaws";
import { DEFAULT_COUNCILS } from "../shared/localCouncils";
import type { TrpcContext } from "./_core/context";
import * as access from "./config/modulePermissionService";
import { appRouter } from "./routers";
import { bylawsOn, bylawsPdf, latestBylaws, resetBylawsForTests } from "./services/bylawsService";
import { councilProfile, resetLocalCouncilsForTests, saveCouncilProfile } from "./services/localCouncilService";
import * as accounts from "./services/memberAccountService";
import { setTestPeriod } from "./services/registryService";

type Account = ReturnType<typeof accounts.upsertUser>;
const as = (u: Account | null) => appRouter.createCaller({ user: u as TrpcContext["user"], req: { protocol: "https", headers: {}, socket: { remoteAddress: "127.0.0.1" } } as TrpcContext["req"], res: {} as TrpcContext["res"] }).bylaws;
const make = (name: string, more: object = {}) => accounts.upsertUser({ openId: `t:${name}`, name, email: `${name}@example.com`, role: "user", membershipStatus: "Active", ...more } as never);
const [A, B] = DEFAULT_COUNCILS, lc = (c: typeof A) => `MSA-Pakistan ${c.short} LC`;
const base = { kind: "amend" as const, clause: "B1.3", no: "1.3", text: "The Association is established in Islamabad.", reason: "The seat has moved, as an example.", from: "ebto" as const, councils: [] as string[], meeting: "4th NGA", meetingOn: "2027-08-01" };
const vote = (id: number, more: object = {}) => ({ id, for: 20, against: 10, abstain: 3, quorum: true as const, decidedOn: "2027-08-02", startsOn: "2027-08-05", until: null, ...more });
const text = (id: string, on: string) => bylawsOn(on).find((c) => c.id === id)?.text;
let boss: Account, vpm: Account, member: Account;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2027-08-03T08:00:00Z") });
  accounts.resetMemberStoreForTests(); access.resetAllPermissions(); resetLocalCouncilsForTests(); resetBylawsForTests();
  for (const c of DEFAULT_COUNCILS.slice(0, 3)) saveCouncilProfile(c.institute, { ...councilProfile(c.institute), status: "permanent" });
  [boss, vpm, member] = [make("boss", { role: "superadmin" }), make("vpm", { role: "official", officialPosition: "vpm" }), make("member")];
});
afterEach(() => { vi.useRealTimers(); });

describe("the constitution and bylaws", () => {
  it("starts from the whole 2026-27 edition, each paragraph once", async () => {
    const all = latestBylaws();
    expect(new Set(all.map((c) => c.id)).size).toBe(all.length);
    expect([all.filter((c) => c.book === "C" && !c.no.includes(".")).length, all.filter((c) => c.book === "B" && !c.no.includes(".")).length, all.filter((c) => c.book === "A" && !c.no.includes(".")).length]).toEqual([11, 19, 7]);
    expect(text("B17.2.6", "2027-01-01")).toBe("All bylaw change proposals require a two-thirds (⅔) majority to be accepted.");
    expect((await as(null).book({ on: null })).may).toEqual({ work: false, correct: false, council: null, permanent: false });
  });
  it("changes the text from the first day, once two thirds voted for it", async () => {
    const { id } = await as(boss).propose(base);
    expect((await as(member).book({ on: null })).changes).toEqual([]);
    expect(await as(boss).vote(vote(id, { for: 19 }))).toEqual({ ok: false });
    const again = await as(boss).propose(base);
    expect(await as(boss).vote(vote(again.id))).toEqual({ ok: true });
    expect([text("B1.3", "2027-08-04"), text("B1.3", "2027-08-05")]).toEqual(["The Association is established in Lahore, Punjab Province of Pakistan.", base.text]);
    const seen = (await as(member).book({ on: null })).changes;
    expect(seen.map((c) => [c.state, c.votes?.for, c.log.length])).toEqual([["passed", 20, 0]]);
    await expect(as(boss).vote(vote(again.id))).rejects.toThrow("already decided");
    await expect(as(member).propose(base)).rejects.toThrow();
  });
  it("adds and removes paragraphs, and keeps numbers unique", async () => {
    await expect(as(boss).propose({ ...base, kind: "add", clause: "B1.3", no: "1.2" })).rejects.toThrow("already exists");
    const added = await as(boss).propose({ ...base, kind: "add", clause: "B1.3", no: "1.4", text: "A new paragraph." }), gone = await as(boss).propose({ ...base, kind: "remove", clause: "B1.2" });
    await as(boss).vote(vote(added.id)); await as(boss).vote(vote(gone.id));
    expect(latestBylaws().filter((c) => c.book === "B" && c.no.startsWith("1.")).map((c) => c.no)).toEqual(["1.1", "1.3", "1.4"]);
  });
  it("removes an article with its paragraphs, and adds one with its own", async () => {
    const under1 = () => latestBylaws().filter((c) => c.book === "B" && /^1(\.|$)/.test(c.no)).length, size = latestBylaws().length, here = under1();
    const early = await as(boss).propose({ ...base, kind: "remove", clause: "B1", no: "1", text: "" });
    const edit = await as(boss).propose(base);
    await as(boss).vote(vote(edit.id));
    await expect(as(boss).vote(vote(early.id))).rejects.toThrow("were changed after this proposal");
    const gone = await as(boss).propose({ ...base, kind: "remove", clause: "B1", no: "1", text: "" });
    await expect(as(boss).vote(vote(gone.id, { startsOn: "2027-08-03" }))).rejects.toThrow("already has a change");
    await as(boss).vote(vote(gone.id));
    expect([under1(), latestBylaws().length]).toEqual([0, size - here]);
    expect(bylawsOn("2027-08-04")).toHaveLength(size);

    const place = nextPlace(latestBylaws(), "B", null)!;
    expect(place.no).toBe("20");
    const added = await as(boss).propose({ ...base, kind: "add", clause: place.after.id, no: place.no, text: "TRAINING", paragraphs: ["First rule.", "Second rule."] });
    await as(boss).vote(vote(added.id));
    expect(latestBylaws().filter((c) => c.book === "B").slice(-3).map((c) => [c.no, c.text])).toEqual([["20", "TRAINING"], ["20.1", "First rule."], ["20.2", "Second rule."]]);
    expect(nextPlace(latestBylaws(), "B", "20")).toMatchObject({ no: "20.3", after: { no: "20.2" } });
    await expect(as(boss).propose({ ...base, kind: "add", clause: "B2.1", no: "2.9", paragraphs: ["No."] })).rejects.toThrow("Only a new article");
  });
  it("gives each paragraph a level, and list items their place", () => {
    const levels = levelsOf(latestBylaws());
    expect(["B8", "B8.1", "B7.7.7", "B8.1.1", "B17.1"].map((id) => levels.get(id))).toEqual(["article", "section", "subsection", "text", "text"]);
    const read = (t: string) => readClause(t).map((l) => [l.kind, l.label, l.depth]);
    expect(read("Temporary LC to Permanent LC\ni) One:\na) In\nb) In\nii) Two")).toEqual([["lead", "", 0], ["item", "i)", 0], ["item", "a)", 1], ["item", "b)", 1], ["item", "ii)", 0]]);
    expect(read(["The list is:", ..."abcdefghij".split("").map((l) => `${l}. Item`)].join("\n")).slice(1).every(([, , depth]) => depth === 0)).toBe(true);
    // No word may get lost between the text and its lines.
    for (const c of latestBylaws()) expect((c.id === "A7.1" ? [{ label: "", text: c.text }] : readClause(c.text)).map((l) => l.label + l.text).join("").replace(/[\s:]/g, "")).toBe(c.text.replace(/[\s:]/g, ""));
  });
  it("reads the annexes that are tables", () => {
    const row = (id: string) => readRow(latestBylaws().find((c) => c.id === id)!);
    expect(row("A1.1")).toMatchObject({ table: "A1", cells: ["3 weeks before NGA", "2 weeks before NGA"], rest: [] });
    expect(row("A1.3")!.cells).toEqual(["Until 4 weeks after NGA", ""]);
    expect(row("A2.1")).toMatchObject({ title: "Permanent LC", cells: ["1", "10 (maximum)"] });
    expect([row("A2.5"), row("B1.1")]).toEqual([null, null]);
    expect(readRow({ book: "A", no: "1.26", text: "Fee transfer\nBy the 10th of each month" })).toMatchObject({ title: "Fee transfer", cells: null, rest: ["By the 10th of each month"] });
  });
  it("prints the motion and debate maze", async () => {
    expect((await bylawsPdf("2027-08-03")).toString("latin1")).toContain("/Width 2400");
  });
  it("refuses a vote on a text that changed since", async () => {
    const one = await as(boss).propose(base), two = await as(boss).propose({ ...base, text: "Another seat." });
    await as(boss).vote(vote(one.id));
    await expect(as(boss).vote(vote(two.id))).rejects.toThrow("was changed after this proposal");
  });
  it("suspends a paragraph for the meeting, when two councils ask", async () => {
    const ask = { ...base, kind: "suspend" as const, from: "councils" as const, councils: [lc(A), lc(B)], text: "" };
    await expect(as(boss).propose({ ...ask, clause: "B17.3.2" })).rejects.toThrow("can't be suspended");
    await expect(as(boss).propose({ ...ask, councils: [lc(A), lc(A)] })).rejects.toThrow("two different councils");
    const { id } = await as(boss).propose(ask);
    await expect(as(boss).vote(vote(id, { startsOn: "2027-08-02" }))).rejects.toThrow("last day of the meeting");
    await as(boss).vote(vote(id, { startsOn: "2027-08-02", until: "2027-08-04" }));
    expect((await as(null).book({ on: null })).suspended.map((s) => s.clause)).toEqual(["B1.3"]);
    await as(boss).resume({ id });
    expect((await as(null).book({ on: null })).suspended).toEqual([]);
    saveCouncilProfile(A.institute, { ...councilProfile(A.institute), status: "candidate" });
    await expect(as(boss).propose({ ...base, from: "councils", councils: [lc(A), lc(B)] })).rejects.toThrow("not a Permanent Local Council");
  });
  it("sends a proposal of one council to the other, and to the officials only once it accepts", async () => {
    vi.setSystemTime(new Date("2027-07-01T08:00:00Z"));
    const [C] = DEFAULT_COUNCILS.slice(2), head = (c: typeof A) => make(`head ${c.short}`, { role: "official", officialPosition: "lc-president", localCouncil: c.institute });
    const [one, two, three] = [head(A), head(B), head(C)], ours = { ...base, from: "councils" as const, councils: [lc(A), lc(B)] };
    await expect(as(one).propose(base)).rejects.toThrow("for your own council");
    await expect(as(one).propose({ ...ours, councils: [lc(B), lc(C)] })).rejects.toThrow("for your own council");
    const sent = await as(one).propose(ours), seen = async (u: Account) => (await as(u).book({ on: null })).changes.find((c) => c.id === sent.id);
    expect(sent).toMatchObject({ name: `BCP ${sent.id}`, waitsFor: [lc(B)], unreached: [] });
    expect([(await seen(two))?.answersFor, (await seen(one))?.answersFor, await seen(three), (await seen(boss))?.state]).toEqual([[lc(B)], [], undefined, "asked"]);
    await expect(as(boss).vote(vote(sent.id))).rejects.toThrow("has not accepted");
    await expect(as(three).answer({ id: sent.id, council: lc(B), yes: true, note: "" })).rejects.toThrow("that was asked");
    await expect(as(three).withdraw({ id: sent.id })).rejects.toThrow("Only the councils");
    await expect(as(two).answer({ id: sent.id, council: lc(B), yes: false, note: "" })).rejects.toThrow("Write why");
    await as(two).answer({ id: sent.id, council: lc(B), yes: false, note: "We see it differently." });
    expect([(await seen(one))?.state, (await seen(one))?.mayAskOther, (await seen(two))?.mayAskOther]).toEqual(["declined", true, false]);
    await as(one).askOther({ id: sent.id, council: lc(C) });
    vi.setSystemTime(new Date("2027-07-20T08:00:00Z"));
    expect(await as(three).answer({ id: sent.id, council: lc(C), yes: true, note: "" })).toEqual({ submitted: true, late: true });
    expect(await seen(three)).toMatchObject({ state: "proposed", submittedOn: "2027-07-20", dueOn: "2027-07-11", shareOn: "2027-07-18", late: true, councils: [lc(A), lc(C)] });
    vi.setSystemTime(new Date("2027-08-03T08:00:00Z"));
    expect(await as(boss).vote(vote(sent.id))).toEqual({ ok: true });
  });
  it("asks both councils when officials write it down, and lets the super admin answer only in the test period", async () => {
    const { id, unreached } = await as(boss).propose({ ...base, from: "councils", councils: [lc(A), lc(B)] });
    expect(unreached).toEqual([lc(A), lc(B)]);
    await as(boss).answer({ id, council: lc(A), yes: true, note: "" });
    setTestPeriod(false);
    await expect(as(boss).answer({ id, council: lc(B), yes: true, note: "" })).rejects.toThrow("that was asked");
    setTestPeriod(true);
    expect(await as(boss).answer({ id, council: lc(B), yes: true, note: "" })).toMatchObject({ submitted: true });
    expect((await as(boss).book({ on: null })).changes.find((c) => c.id === id)?.log.at(-1)?.what).toContain("by the super admin in its place");
  });
  it("lets only the VPM correct wording, until the NGA decides", async () => {
    const fix = { clause: "B1.2", no: "1.2", text: "The official abbreviation shall be ‘MSA-Pakistan’.", reason: "Closing quotation mark" };
    await expect(as(make("vpa", { role: "official", officialPosition: "vpa" })).correct(fix)).rejects.toThrow("Only the Vice-President for Members");
    expect(await as(vpm).correct(fix)).toEqual({ sendBy: "2027-08-10" });
    expect(text("B1.2", "2027-08-03")).toBe(fix.text);
    const [c] = (await as(boss).book({ on: null })).changes;
    await as(vpm).sent({ id: c.id });
    await as(boss).adopt({ id: c.id, yes: false });
    expect(text("B1.2", "2027-08-03")).toBe("The official abbreviation shall be ‘MSA-Pakistan.");
  });
  it("compares two texts word by word, counts working days and prints", async () => {
    expect(compare("one two three", "one 2 three four")).toEqual([{ text: "one ", kind: "same" }, { text: "two", kind: "out" }, { text: "2", kind: "in" }, { text: " three", kind: "same" }, { text: " four", kind: "in" }]);
    expect(compare("a b", "a b")).toEqual([{ text: "a b", kind: "same" }]);
    expect(addWorkingDays("2027-01-01", 5)).toBe("2027-01-08");
    expect((await bylawsPdf("2027-08-03")).subarray(0, 5).toString()).toBe("%PDF-");
  }, 20_000);
});
