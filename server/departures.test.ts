import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_COUNCILS } from "../shared/localCouncils";
import { addDays, stepsOf, twoThirds } from "../shared/departures";
import type { TrpcContext } from "./_core/context";
import * as access from "./config/modulePermissionService";
import { settle } from "./departureRouter";
import { appRouter } from "./routers";
import { currentTerm, holdersOf } from "./services/councilVacancyService";
import { resetDeparturesForTests } from "./services/departureService";
import { councilProfile, resetLocalCouncilsForTests, saveCouncilProfile, saveCouncilRecords } from "./services/localCouncilService";
import * as accounts from "./services/memberAccountService";
import { resetMemberNoticesForTests } from "./services/memberNoticeService";
import { addNationalOfficials, listNationalOfficials, resetNationalOfficialsForTests } from "./services/nationalOfficialService";
import { listOpportunities, resetOpportunitiesForTests } from "./services/opportunityService";
import { resetRegistryForTests, setTestPeriod } from "./services/registryService";

type Account = ReturnType<typeof accounts.upsertUser>;
const as = (u: Account) => appRouter.createCaller({ user: u as TrpcContext["user"], req: { protocol: "https", headers: {}, socket: { remoteAddress: "127.0.0.1" } } as TrpcContext["req"], res: {} as TrpcContext["res"] }).departure;
const make = (name: string, more: object = {}) => accounts.upsertUser({ openId: `t:${name}`, name, email: `${name.replace(/ /g, "")}@example.com`, role: "user", membershipStatus: "Active", ...more } as never);
const office = (name: string, officialPosition: string, more: object = {}) => make(name, { role: "official", officialPosition, ...more });
const [A, B, C, D] = DEFAULT_COUNCILS, lc = (c: typeof A) => `MSA-Pakistan ${c.short} LC`;
const why = "This is a made-up explanation for the test.";
let pres: Account, vpi: Account, supco: Account, head: Account, member: Account, term: string;
const only = async (u: Account) => (await as(u).home()).cases[0];

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2027-01-04T08:00:00Z") });
  accounts.resetMemberStoreForTests(); access.resetAllPermissions(); resetLocalCouncilsForTests(); resetMemberNoticesForTests(); resetNationalOfficialsForTests(); resetOpportunitiesForTests(); resetRegistryForTests(); resetDeparturesForTests();
  term = currentTerm();
  [pres, vpi, supco, head] = [office("Pres", "president"), office("Int", "vpi"), office("Sup", "supco"), office("Head A", "lc-president", { localCouncil: lc(A) })];
  member = make("Local Officer", { localCouncil: lc(A) });
  saveCouncilRecords([{ institute: A.institute, record: { kind: "official", term, name: "Local Officer", position: "Vice President for Finances" } }]);
});
afterEach(() => { vi.useRealTimers(); });

describe("leaving office", () => {
  it("follows the order of the bylaws, and two thirds means twice as many", () => {
    expect([stepsOf("removal", "council", null), stepsOf("removal", "head", null), stepsOf("removal", "national", "vpi"), stepsOf("resignation", "national", "president"), stepsOf("vonc", "national", null)])
      .toEqual([["vpi", "president"], ["vpi", "supco"], ["president", "supco", "vote"], ["vpi", "supco"], ["backing", "supco", "vote"]]);
    expect([twoThirds({ for: 4, against: 2 }), twoThirds({ for: 3, against: 2 }), twoThirds({ for: 0, against: 0 })]).toEqual([true, false, false]);
  });

  it("warns a council official for seven days, then the VPI and the President decide and the position opens", async () => {
    const key = `c:${A.institute}:vpf`;
    await expect(as(office("Head B", "lc-president", { localCouncil: lc(B) })).ask({ key, reasons: ["inactive"], text: why, reopen: true })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(as(member).ask({ key, reasons: ["inactive"], text: why, reopen: true })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await as(head).ask({ key, reasons: ["inactive"], text: why, reopen: true });
    await expect(as(head).ask({ key, reasons: ["inactive"], text: why, reopen: true })).rejects.toMatchObject({ code: "CONFLICT" });
    const c = await only(member);
    expect(c).toMatchObject({ subject: true, state: "vpi", earliest: "2027-01-11", may: { explain: true, decide: false } });
    await as(member).explain({ id: c.id, text: "I was ill and told the council." });
    await expect(as(vpi).decide({ id: c.id, ok: true, note: "" })).rejects.toThrow(/seven days/);
    await expect(as(pres).decide({ id: c.id, ok: true, note: "" })).rejects.toMatchObject({ code: "FORBIDDEN" });
    vi.setSystemTime(new Date("2027-01-11T08:00:00Z"));
    await as(vpi).decide({ id: c.id, ok: true, note: "" });
    expect(holdersOf(A, term).get("vpf")).toBe("Local Officer");
    await as(pres).decide({ id: c.id, ok: true, note: "" });
    expect(holdersOf(A, term).has("vpf")).toBe(false);
    expect(councilProfile(A.institute).officials).toMatchObject([{ name: "Local Officer", until: "2027-01-11" }]);
    expect(listOpportunities()).toMatchObject([{ type: "council", status: "open", council: expect.stringContaining(A.short), deadline: "2027-01-25" }]);
    expect(accounts.findUserById(member.id)!.active).not.toBe(false);
    expect(await only(pres)).toMatchObject({ state: "ended", decisions: [{ step: "vpi" }, { step: "president" }] });
  });

  it("takes a resignation with two weeks' notice and ends the office after the last day", async () => {
    const key = `c:${A.institute}:president`, resign = (u: Account, lastDay: string) => as(u).resign({ key, lastDay, text: why, handover: "" });
    await expect(resign(head, "2027-01-10")).rejects.toThrow(/two weeks/);
    await expect(resign(member, "2027-01-20")).rejects.toMatchObject({ code: "FORBIDDEN" });
    await resign(head, "2027-01-20");
    const { id } = await only(vpi);
    await as(vpi).decide({ id, ok: true, note: "" });
    await as(pres).decide({ id, ok: true, note: "" });
    expect(await only(head)).toMatchObject({ state: "approved", lastDay: "2027-01-20" });
    vi.setSystemTime(new Date("2027-01-20T12:00:00Z"));
    settle();
    expect(accounts.findUserById(head.id)!.active).not.toBe(false);
    vi.setSystemTime(new Date("2027-01-21T08:00:00Z"));
    settle();
    expect(accounts.findUserById(head.id)!.active).toBe(false);
    expect(holdersOf(A, term).has("president")).toBe(false);
  });

  it("sends a complaint about a national official to the VPI, the Supervising Council and a vote of the EBTO", async () => {
    const fin = office("Fin", "vpf"), act = office("Act", "vpa"), sup2 = office("Sup Two", "supco");
    addNationalOfficials([{ term, group: "Executive Board", name: "Fin", position: "Vice President for Finances", council: "", note: "" }]);
    const key = (await as(act).home()).people.find((p) => p.name === "Fin")!.key;
    await as(supco).ask({ key, reasons: ["refuses"], text: why, reopen: false });
    const { id } = await only(vpi);
    expect((await as(fin).home()).cases).toEqual([]);
    await as(vpi).decide({ id, ok: true, note: "" });
    expect(await only(fin)).toMatchObject({ by: null, may: { explain: true } });
    await expect(as(supco).decide({ id, ok: true, note: why, voteUntil: "2027-01-08" })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(as(sup2).decide({ id, ok: true, note: "", voteUntil: "2027-01-08" })).rejects.toThrow(/report/);
    await as(sup2).decide({ id, ok: true, note: why, voteUntil: "2027-01-08" });
    await expect(as(fin).vote({ id, choice: "against" })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await as(pres).vote({ id, choice: "for" });
    await as(vpi).vote({ id, choice: "against" });
    await expect(as(sup2).close({ id })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await as(vpi).vote({ id, choice: "abstain" });
    await as(act).vote({ id, choice: "for" });
    expect(await as(sup2).close({ id })).toEqual({ ok: true, for: 2, against: 0, abstain: 1 });
    expect(listNationalOfficials()).toMatchObject([{ name: "Fin", until: "2027-01-04" }]);
    expect(accounts.findUserById(fin.id)!.active).toBe(false);
    expect(await only(sup2)).toMatchObject({ needsSession: "2027-01-11", may: { session: true } });
    await as(sup2).session({ id, on: "2027-01-04", for: 10, against: 1, abstain: 0 });
    expect(await only(sup2)).toMatchObject({ needsSession: null, session: { for: 10 } });
  });

  it("needs three LC Presidents for no confidence, and only councils with voting rights vote", async () => {
    const heads = [B, C, D].map((c) => office(`Head ${c.short}`, "lc-president", { localCouncil: lc(c) })), act = office("Act", "vpa");
    for (const c of [A, B, C]) saveCouncilProfile(c.institute, { ...councilProfile(c.institute), status: c === C ? "candidate" : "permanent" });
    const { vonc, people } = await as(head).home();
    await as(head).noConfidence({ key: vonc.find((p) => p.name === "Act")!.key, text: why });
    expect(people.some((p) => p.name === "Local Officer")).toBe(true);
    const { id } = await only(heads[0]);
    await expect(as(head).back({ id })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await as(heads[0]).back({ id });
    await as(heads[1]).back({ id });
    await as(supco).decide({ id, ok: true, note: "", voteUntil: addDays("2027-01-04", 2) });
    await expect(as(heads[1]).vote({ id, choice: "for" })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await as(head).vote({ id, choice: "for" });
    await as(heads[0]).vote({ id, choice: "against" });
    expect(await as(supco).close({ id })).toMatchObject({ ok: false });
    expect(accounts.findUserById(act.id)!.active).not.toBe(false);
    expect(await only(head)).toMatchObject({ state: "refused" });
  });

  it("lets the super admin stand in only in the test period, and says so", async () => {
    const root = make("Root", { role: "superadmin" });
    await as(member).resign({ key: `c:${A.institute}:vpf`, lastDay: "2027-02-01", text: why, handover: "" });
    const { id } = await only(root);
    await as(root).decide({ id, ok: true, note: "" });
    setTestPeriod(false);
    await expect(as(root).decide({ id, ok: true, note: "" })).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect((await only(pres)).decisions[0].by).toMatch(/for the VPI, in the test period/);
  });
});
