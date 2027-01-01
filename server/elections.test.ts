import { beforeEach, describe, expect, it } from "vitest";
import { countRound, ELECTION_TEMPLATES, voteItemInput } from "../shared/elections";
import { EMPTY_PROFILE, type CouncilStatus } from "../shared/councilProfile";
import type { OfficialPosition } from "../shared/officialPositions";
import type { TrpcContext } from "./_core/context";
import * as ccc from "./config/cccEngine";
import * as access from "./config/modulePermissionService";
import { appRouter } from "./routers";
import { find, resetElectionsForTests, unitsFor } from "./services/electionService";
import { listCouncils, resetLocalCouncilsForTests, saveCouncilProfile } from "./services/localCouncilService";
import * as accounts from "./services/memberAccountService";
import { resetMemberNoticesForTests } from "./services/memberNoticeService";
import { listNationalOfficials, resetNationalOfficialsForTests } from "./services/nationalOfficialService";
import { resetDelegationsForTests } from "./services/ngaDelegationService";

type Account = ReturnType<typeof accounts.upsertUser>;
const [A, B, C] = listCouncils();
const as = (u: Account) => appRouter.createCaller({ user: u as TrpcContext["user"], req: { protocol: "https", headers: {}, socket: { remoteAddress: "127.0.0.1" } } as TrpcContext["req"], res: {} as TrpcContext["res"] }).elections;
const make = (name: string, localCouncil: string, officialPosition?: OfficialPosition) => accounts.upsertUser({ openId: `t:${name}`, name, email: `${name}@example.com`, role: officialPosition ? "official" : "user", officialPosition, localCouncil, membershipStatus: "Active" } as never);
const category = (c: typeof A, status: CouncilStatus) => saveCouncilProfile(c.institute, { ...EMPTY_PROFILE, status });
const PDF = { name: "cv.pdf", data: `data:application/pdf;base64,${Buffer.from("%PDF-1.4 made up").toString("base64")}` };
const details = { title: "NGA 2099", term: "2099-00", place: "Somewhere", on: "2099-09-10", candidaturesUntil: "2099-08-20", votersUntil: "2099-09-09", about: "" };
const form = { motivation: "A made-up motivation letter for the test.", plan: "A made-up plan of action for the test." };
let vpm: Account, headA: Account, headB: Account, headC: Account, m: Account[];

beforeEach(() => {
  accounts.resetMemberStoreForTests();
  access.resetAllPermissions();
  resetLocalCouncilsForTests();
  resetDelegationsForTests();
  resetElectionsForTests();
  resetMemberNoticesForTests();
  resetNationalOfficialsForTests();
  ccc.resetCccStoreForTests();
  ccc.scheduleSession({ title: "NGA 2099", venue: "Somewhere", scheduledFor: "2099-09-10" });
  access.setModuleEnabled("elections", true);
  category(A, "permanent"); category(B, "permanent"); category(C, "candidate");
  vpm = make("vpm", "", "vpm");
  headA = make("headA", A.institute, "lc-president"); headB = make("headB", B.institute, "lc-president"); headC = make("headC", C.institute, "lc-president");
  m = ["m1", "m2", "m3"].map((n) => make(n, A.institute));
});
const start = async (template: keyof typeof ELECTION_TEMPLATES = "ebto") => {
  const { id: electionId } = await as(vpm).create({ template, details });
  return { electionId, e: find(electionId)! };
};

describe("counting", () => {
  const people = (seats: number, majority: "absolute" | "relative", tally: Record<string, number>) => { const r = countRound({ kind: "people", seats, majority }, [1, 2, 3], tally); return { elected: r.rows.filter((x) => x.elected).map((x) => x.id), tie: r.tie }; };
  it("follows the majorities of the bylaws", () => {
    expect(people(1, "absolute", { "1": 5, "2": 3, abstain: 2 }).elected).toEqual([]);
    expect(people(1, "absolute", { "1": 6, "2": 3, abstain: 1 }).elected).toEqual([1]);
    expect(people(2, "absolute", { "1+2": 4, "1+3": 3, "2": 1 }).elected).toEqual([1, 2]);
    expect(people(1, "relative", { "1": 3, "2": 2, none: 4 }).elected).toEqual([]);
    expect(people(1, "relative", { "1": 3, "2": 3 })).toEqual({ elected: [], tie: true });
    const motion = (majority: "two_thirds" | "simple" | "absolute", tally: Record<string, number>) => countRound({ kind: "motion", seats: 1, majority }, [], tally).passed;
    expect([motion("two_thirds", { for: 4, against: 2, abstain: 9 }), motion("two_thirds", { for: 3, against: 2 }), motion("simple", { for: 1, abstain: 5 }), motion("absolute", { for: 1, abstain: 5 }), motion("two_thirds", {})]).toEqual([true, false, true, false, false]);
  });
  it("has templates that pass their own rules", () => {
    for (const t of Object.values(ELECTION_TEMPLATES)) for (const i of t.items) expect(voteItemInput.safeParse(i).error?.issues).toBeUndefined();
    expect(ELECTION_TEMPLATES.nga.items.filter((i) => i.section === "Executive Board")).toHaveLength(8);
  });
});

describe("voters", () => {
  it("are members who applied, chosen by the council's President within its votes", async () => {
    const { electionId, e } = await start();
    await expect(as(m[0]).get({ electionId })).rejects.toMatchObject({ code: "NOT_FOUND" });
    await as(vpm).setStage({ electionId, stage: "open" });
    expect((await as(m[0]).get({ electionId })).me.mayApply).toBe(true);
    await as(m[0]).applyToVote({ electionId });
    await as(m[1]).applyToVote({ electionId });
    const save = (who: Account, userIds: number[], plenaryUserId: number | null = null, council: string | null = null, proxyTo: string | null = null) => as(who).saveVoters({ electionId, council, userIds, plenaryUserId, proxyTo });
    await expect(save(headA, [m[2].id])).rejects.toThrow(/who applied/);
    await expect(save(m[0], [m[0].id])).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(save(headA, [m[0].id], m[0].id, B.institute)).rejects.toMatchObject({ code: "FORBIDDEN" });
    await as(headA).declineVoter({ electionId, userId: m[1].id, reason: "Another time" });
    await save(headA, [headA.id, m[0].id], m[0].id);
    expect((await as(m[0]).get({ electionId })).me).toMatchObject({ voter: true, mayApply: false });
    expect(Object.values(unitsFor(e, e.items[0])).sort()).toEqual([headA.id, m[0].id, headB.id, headC.id].sort());
    await as(vpm).setRights({ electionId, council: A.institute, rights: { votes: 1, plenary: false, reason: "No annual report" } });
    await expect(save(headA, [headA.id, m[0].id])).rejects.toThrow(/1 election vote/);
  });

  it("with one vote are the council's President, or the proxy they choose", async () => {
    const { electionId, e } = await start(), c1 = make("c1", C.institute);
    await as(vpm).setStage({ electionId, stage: "open" });
    expect((await as(c1).get({ electionId })).me).toMatchObject({ mayApply: false, votes: 1 });
    await expect(as(c1).applyToVote({ electionId })).rejects.toThrow(/one vote/);
    await as(headC).saveVoters({ electionId, council: null, userIds: [c1.id], plenaryUserId: null, proxyTo: null });
    expect(Object.values(unitsFor(e, e.items[0]))).toContain(c1.id);
    expect(Object.values(unitsFor(e, e.items[0]))).not.toContain(headC.id);
  });

  it("give one plenary vote per council, with a proxy only on change proposals", async () => {
    const { electionId, e } = await start("bylaws");
    await as(vpm).setStage({ electionId, stage: "open" });
    await expect(as(headC).saveVoters({ electionId, council: null, userIds: [headC.id], plenaryUserId: null, proxyTo: B.institute })).rejects.toThrow(/8\.7\.14/);
    await as(headA).saveVoters({ electionId, council: null, userIds: [headA.id], plenaryUserId: headA.id, proxyTo: B.institute });
    expect(unitsFor(e, e.items[0])).toEqual({ [`c${A.institute}`]: headB.id, [`c${B.institute}`]: headB.id });
    expect(unitsFor(e, { ...e.items[0], proxies: false })).toEqual({ [`c${A.institute}`]: headA.id, [`c${B.institute}`]: headB.id });
  });
});

describe("a secret ballot", () => {
  it("runs from candidature to the list of national officials", async () => {
    const { electionId, e } = await start(), itemId = e.items[0].id, at = { electionId, itemId };
    await as(vpm).setStage({ electionId, stage: "open" });
    await as(m[0]).stand({ ...at, form, files: [PDF] });
    await as(vpm).addCandidate({ ...at, userId: m[1].id, name: "", council: "" });
    const [first, second] = e.items[0].candidates;
    // Nobody nominates: both are with the CCC, and the candidate sees no decision before the report.
    expect([first.state, second.state]).toEqual(["submitted", "submitted"]);
    expect((await as(headB).get({ electionId })).items[0].candidates).toEqual([]);
    await expect(as(headB).file({ ...at, candidateId: first.id, key: first.files[0].key })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(as(vpm).reviewCandidate({ ...at, candidateId: first.id, state: "invalid", remarks: "" })).rejects.toThrow(/reason/);
    await as(vpm).reviewCandidate({ ...at, candidateId: first.id, state: "valid", remarks: "" });
    expect((await as(m[0]).get({ electionId })).items[0].candidates).toMatchObject([{ id: first.id, state: "submitted", contests: false }]);
    await expect(as(vpm).openRound({ ...at, candidateIds: [first.id] })).rejects.toThrow(/voting stage/);
    await as(vpm).setStage({ electionId, stage: "voting" });
    await expect(as(vpm).openRound({ ...at, candidateIds: [first.id] })).rejects.toThrow(/final CCC report/);
    // A member of the committee decides too; the report waits for every decision and for the deadline.
    const report = (await as(vpm).report({ electionId })).draft!;
    await expect(as(m[2]).reviewCandidate({ ...at, candidateId: second.id, state: "valid", remarks: "" })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await as(vpm).saveReport({ electionId, report: { ...report, committee: [{ userId: m[2].id, name: "m3", role: "" }] } });
    await expect(as(vpm).saveReport({ electionId, report: { ...report, committee: [{ userId: m[0].id, name: "m1", role: "" }] } })).rejects.toThrow(/candidate/);
    await expect(as(vpm).releaseReport({ electionId, kind: "final" })).rejects.toThrow(/open until/);
    e.candidaturesUntil = "2020-01-01";
    await expect(as(m[2]).releaseReport({ electionId, kind: "final" })).rejects.toThrow(/Still waiting: m2/);
    await as(m[2]).releaseReport({ electionId, kind: "preliminary" });
    expect((await as(m[0]).get({ electionId })).items[0].candidates).toMatchObject([{ id: first.id, state: "valid", contests: false }]);
    await as(m[2]).reviewCandidate({ ...at, candidateId: second.id, state: "valid", remarks: "" });
    await as(m[2]).releaseReport({ electionId, kind: "final" });
    expect(await as(headB).reportFile({ electionId, n: 1 })).toMatch(/^data:application\/pdf/);
    // A later change counts only when the report is released again.
    await as(vpm).reviewCandidate({ ...at, candidateId: second.id, state: "invalid", remarks: "13.8.2" });
    expect((await as(vpm).report({ electionId })).changed).toBe(true);
    expect((await as(headB).get({ electionId })).items[0].candidates.map((c) => c.contests)).toEqual([true, true]);
    await as(vpm).openRound({ ...at, candidateIds: [first.id, second.id] });
    const vote = (u: Account, choice: number[] | "none" | "abstain", round = 1, unit = `u${u.id}`) => as(u).vote({ ...at, round, unit, choice });
    await expect(vote(m[0], [first.id])).rejects.toThrow(/don't have/);
    await expect(vote(headA, [first.id, second.id])).rejects.toThrow(/at most 1/);
    await expect(vote(headA, [first.id], 1, `u${headB.id}`)).rejects.toMatchObject({ code: "FORBIDDEN" });
    await vote(headA, [first.id]);
    await expect(vote(headA, [first.id])).rejects.toMatchObject({ code: "CONFLICT" });
    await vote(headB, "abstain");
    // Nothing says who chose what, and nobody sees a count before the ballot closes.
    expect(JSON.stringify(e.items[0].rounds[0].tally)).not.toContain(String(headA.id) + '"');
    expect(e.items[0].rounds[0].open).toBeNull();
    expect((await as(vpm).get({ electionId })).items[0].rounds[0]).toMatchObject({ result: null, voted: 2, electors: 3, missing: ["headC"] });
    await as(vpm).closeRound(at);
    expect((await as(vpm).get({ electionId })).items[0].rounds[0].result).toMatchObject({ cast: 2, rows: [{ id: first.id, votes: 1, elected: false }, { votes: 0 }] });
    expect((await as(headA).get({ electionId })).items[0].rounds).toEqual([]);
    await as(vpm).openRound({ ...at, candidateIds: [first.id] });
    for (const u of [headA, headB, headC]) await vote(u, [first.id], 2);
    await as(vpm).closeRound(at);
    await expect(as(vpm).setStage({ electionId, stage: "finished" })).rejects.toThrow(/Announce/);
    await as(vpm).announce(at);
    expect(ccc.listVoteRecords("election")).toMatchObject([{ sessionId: e.sessionId, title: "President", outcome: "elected", votesFor: 0, present: 3 }]);
    await as(vpm).setStage({ electionId, stage: "finished" });
    expect((await as(headA).get({ electionId })).items[0]).toMatchObject({ seatsLeft: 0, rounds: [{ n: 1 }, { n: 2, result: { rows: [{ elected: true }] } }] });
    expect(await as(vpm).recordElected({ electionId })).toEqual({ added: 1 });
    expect(listNationalOfficials()[0]).toMatchObject({ name: "m1", position: "President", term: "2099-00", group: "Executive Board" });
    await expect(as(vpm).remove({ electionId })).rejects.toThrow(/six months/);
  });

  it("is not run by a candidate, nor by officials outside the commission", async () => {
    const { electionId, e } = await start(), itemId = e.items[0].id;
    await expect(as(headA).setStage({ electionId, stage: "open" })).rejects.toMatchObject({ code: expect.stringMatching(/FORBIDDEN|NOT_FOUND/) });
    await expect(as(make("vpa", "", "vpa")).create({ template: "nga", details })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await as(vpm).addCandidate({ electionId, itemId, userId: vpm.id, name: "", council: "" });
    await expect(as(vpm).setStage({ electionId, stage: "open" })).rejects.toThrow(/stand in this election/);
  });

  it("belongs to an NGA or SGA, apart from urgent online votes", async () => {
    ccc.resetCccStoreForTests();
    await expect(start("ebto")).rejects.toThrow(/part of an NGA or SGA/);
    expect((await start("online")).e.sessionId).toBeNull();
    const s = ccc.scheduleSession({ title: "SGA 2099", kind: "sga" });
    expect((await start("special")).e.sessionId).toBe(s.id);
    expect((await as(vpm).list()).assembly).toMatchObject({ kind: "sga", title: "SGA 2099" });
    expect(ccc.listAgenda(s.id)).toMatchObject([{ kind: "election" }]);
  });

  it("can be declared void and repeated", async () => {
    const { electionId, e } = await start("status"), at = { electionId, itemId: e.items[0].id };
    await as(vpm).setStage({ electionId, stage: "voting" });
    await as(vpm).openRound({ ...at, candidateIds: [] });
    await as(headA).vote({ ...at, round: 1, unit: `c${A.institute}`, choice: "for" });
    await as(vpm).voidRound({ ...at, reason: "A made-up mistake" });
    await as(vpm).openRound({ ...at, candidateIds: [] });
    await as(headA).vote({ ...at, round: 2, unit: `c${A.institute}`, choice: "against" });
    await as(vpm).closeRound(at);
    await as(vpm).announce(at);
    const rounds = (await as(headB).get({ electionId })).items[0].rounds;
    expect(rounds[0]).toMatchObject({ voided: "A made-up mistake", result: null });
    expect(rounds[1]).toMatchObject({ result: { passed: false }, votes: [{ choice: "against" }] });
  });
});
