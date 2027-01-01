import { beforeEach, describe, expect, it } from "vitest";
import { DEFAULT_COUNCILS } from "../shared/localCouncils";
import { hasFullAccess } from "../shared/officialPositions";
import type { TrpcContext } from "./_core/context";
import * as access from "./config/modulePermissionService";
import { appRouter } from "./routers";
import { councilProfile, resetLocalCouncilsForTests } from "./services/localCouncilService";
import { councilPostOf } from "../shared/councilPosts";
import { resetCvsForTests } from "./services/cvService";
import * as accounts from "./services/memberAccountService";
import { resetMemberNoticesForTests } from "./services/memberNoticeService";
import { resetOpportunitiesForTests } from "./services/opportunityService";

type Account = ReturnType<typeof accounts.upsertUser>;
const as = (u: Account) => appRouter.createCaller({ user: u as TrpcContext["user"], req: { protocol: "https", headers: {}, socket: { remoteAddress: "127.0.0.1" } } as TrpcContext["req"], res: {} as TrpcContext["res"] });
const make = (name: string, more: object = {}) => accounts.upsertUser({ openId: `t:${name}`, name, email: `${name}@example.com`, role: "user", membershipStatus: "Active", ...more } as never);
const [A, B] = DEFAULT_COUNCILS;
const post = { title: "National Officer", type: "position" as const, description: "A made-up position for this test.", requirements: "", council: null, places: 1, deadline: null, link: null, cvNeeded: true, status: "open" as const };
const why = "I would like to do this because of my experience.";

beforeEach(() => {
  accounts.resetMemberStoreForTests();
  access.resetAllPermissions();
  resetOpportunitiesForTests();
  resetCvsForTests();
  resetLocalCouncilsForTests();
  resetMemberNoticesForTests();
  access.setModuleEnabled("recruitment", true);
});

describe("opportunities", () => {
  it("lets members apply with a CV and officials answer", async () => {
    const boss = as(make("pres", { role: "official", officialPosition: "president" })).admin.opportunities;
    const member = make("m"), me = as(member);
    const { id } = await boss.save({ id: null, opportunity: post });
    await expect(me.opportunity.submit({ opportunityId: id, text: why, cvId: null })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    const cvId = (await me.cvMaker.open()).cvs[0].id;
    const other = as(make("o"));
    await expect(other.opportunity.submit({ opportunityId: id, text: why, cvId })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await me.opportunity.submit({ opportunityId: id, text: why, cvId });
    await expect(me.opportunity.submit({ opportunityId: id, text: why, cvId })).rejects.toMatchObject({ code: "CONFLICT" });
    const [first] = (await me.opportunity.list()).opportunities;
    await expect(other.opportunity.withdraw({ id: first.application!.id })).rejects.toMatchObject({ code: "NOT_FOUND" });
    await me.opportunity.withdraw({ id: first.application!.id });
    await me.opportunity.submit({ opportunityId: id, text: why, cvId });
    const { applicants } = await boss.applicants({ id });
    expect(applicants).toMatchObject([{ status: "submitted", hasCv: true, member: { name: "m" } }]);
    expect(Buffer.from(await boss.cv({ id: applicants[0].id }), "base64").toString("latin1")).toMatch(/^%PDF/);
    await boss.decide({ id: applicants[0].id, status: "accepted", note: "Welcome" });
    expect((await me.opportunity.list()).opportunities[0].application).toMatchObject({ status: "accepted", note: "Welcome" });
    expect((await me.member.officeNotices.mine()).some((n) => n.body.includes("accepted"))).toBe(true);
    await expect(boss.remove({ id })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect((await other.opportunity.list()).opportunities[0].application).toBeNull();
  });

  it("keeps drafts, other councils, past days and inactive members out", async () => {
    const boss = as(make("root", { role: "superadmin" })).admin.opportunities;
    const ours = as(make("a", { localCouncil: `MSA-Pakistan ${A.short} LC` }));
    const save = (more: object) => boss.save({ id: null, opportunity: { ...post, cvNeeded: false, ...more } });
    const draft = await save({ status: "draft" }), theirs = await save({ council: B.institute }), past = await save({ deadline: "2026-01-01" }), fine = await save({ council: A.institute });
    expect((await ours.opportunity.list()).opportunities.map((o) => [o.id, o.open])).toEqual([[fine.id, true], [past.id, false]]);
    const apply = (who: typeof ours, opportunityId: number) => who.opportunity.submit({ opportunityId, text: why, cvId: null });
    for (const o of [draft, theirs]) await expect(apply(ours, o.id)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(apply(ours, past.id)).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(apply(as(make("x", { membershipStatus: "Expired", localCouncil: `MSA-Pakistan ${A.short} LC` })), fine.id)).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await apply(ours, fine.id);
    await expect(ours.admin.opportunities.list()).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(as(make("vpf", { role: "official", officialPosition: "vpf" })).admin.opportunities.list()).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
});

describe("local council positions", () => {
  const lc = `MSA-Pakistan ${A.short} LC`, term = "2031-32";
  const call = { ...post, type: "council" as const, term, cvNeeded: false, places: null };

  it("runs from application to endorsement, interview and selection", async () => {
    const boss = as(make("root", { role: "superadmin" })).admin.opportunities;
    const head = as(make("head", { role: "official", officialPosition: "lc-president", localCouncil: lc }));
    const other = as(make("other", { role: "official", officialPosition: "lc-president", localCouncil: `MSA-Pakistan ${B.short} LC` }));
    const sara = as(make("Sara", { localCouncil: lc })), omar = as(make("Omar", { localCouncil: lc }));
    await expect(boss.save({ id: null, opportunity: { ...call, term: null } })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    const { id } = await boss.save({ id: null, opportunity: call }), again = (await boss.save({ id: null, opportunity: call })).id;
    const send = (who: typeof sara, posts: Array<"vpa" | "vpf" | "lpo">, opportunityId = id) => who.opportunity.submit({ opportunityId, text: why, cvId: null, posts });
    await expect(send(sara, [])).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(as(make("nolc")).opportunity.submit({ opportunityId: id, text: why, cvId: null, posts: ["vpa"] })).rejects.toMatchObject({ code: "NOT_FOUND" });
    await send(sara, ["vpa", "vpf"]);
    await send(sara, ["lpo"], again);
    await send(omar, ["vpa"]);

    const waiting = await head.admin.councilApplications.list();
    expect(waiting.map((a) => a.name).sort()).toEqual(["Omar", "Sara", "Sara"]);
    expect(await other.admin.councilApplications.list()).toEqual([]);
    const [s, o] = ["Sara", "Omar"].map((n) => waiting.find((a) => a.name === n && a.posts[0] === "vpa")!.id);
    await expect(other.admin.councilApplications.endorse({ id: s, answer: "yes", note: "" })).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(head.admin.councilApplications.endorse({ id: s, answer: "no", note: "" })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(as(make("vpi1", { role: "official", officialPosition: "lc-vpi", localCouncil: lc })).admin.councilApplications.list()).rejects.toMatchObject({ code: "FORBIDDEN" });
    await head.admin.councilApplications.endorse({ id: s, answer: "yes", note: "" });
    expect((await boss.applicants({ id })).applicants.find((a) => a.id === s)?.endorsement).toMatchObject({ answer: "yes", by: "head" });
    expect(JSON.stringify(await sara.opportunity.list())).not.toContain("endorsement");

    await expect(boss.decide({ id: s, status: "interview" })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await boss.decide({ id: s, status: "interview", interview: { on: "2031-10-10", time: "18:30", link: null } });
    expect((await sara.opportunity.list()).opportunities.find((x) => x.id === id)?.application?.interview).toMatchObject({ time: "18:30" });
    await expect(boss.decide({ id: s, status: "accepted", post: "lpo" })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await boss.decide({ id: s, status: "accepted", post: "vpa" });
    expect(councilProfile(A.institute).officials).toContainEqual({ term, name: "Sara", position: "Vice President for Activities" });
    // One person, one position; one position, one person.
    expect((await sara.opportunity.list()).opportunities.find((x) => x.id === again)?.application?.status).toBe("rejected");
    await expect(boss.decide({ id: o, status: "accepted", post: "vpa" })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    const ours = async () => (await boss.vacancies({ term })).councils.find((c) => c.institute === A.institute)!;
    expect((await ours()).filled).toEqual([{ post: "vpa", name: "Sara" }]);
    expect((await omar.opportunity.list()).opportunities.find((x) => x.id === id)?.posts).not.toContain("vpa");
    await boss.decide({ id: s, status: "rejected" });
    expect((await ours()).filled).toEqual([]);
    await boss.decide({ id: o, status: "accepted", post: "vpa" });
    expect((await ours()).filled).toEqual([{ post: "vpa", name: "Omar" }]);
  });

  it("reads positions as lists write them", () => {
    const cases: Array<[string, string | null]> = [
      ["President (interim)", "president"], ["Coordinator", "president"], ["Local Vice-President for Members", "vpm"], ["Director of Public Relations and Communication", "vpprc"],
      ["Local Officer, Medical Education (SCOME)", "lome"], ["Local Exchange Officer (SCOPE)", "leo"], ["Local Officer on Research Exchange (SCORE)", "lore"], ["Supervising Council", null], ["Local Secretary", null], ["Vice President for Internal Affairs", "vpi"],
    ];
    for (const [text, is] of cases) expect([text, councilPostOf(text)]).toEqual([text, is]);
  });
});

describe("who may open what", () => {
  it("closes the work of officials to members, and leaves the rest open", async () => {
    for (const m of access.MODULE_LIST) access.setModuleEnabled(m.id, true);
    const member = make("m");
    for (const area of ["finance", "governance", "meetings", "projects", "chapters", "nef", "nga", "audit", "cards"]) expect([area, access.accessLevel(member, area)]).toEqual([area, "none"]);
    for (const area of ["recruitment", "activities", "events", "training", "elections", "documents", "communications"]) expect([area, access.accessLevel(member, area)]).toEqual([area, "view"]);
    await expect(as(member).meetings.list()).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(as(member).governance.sections()).resolves.toBeDefined();
    access.setPersonLevels(member.id, { nef: "edit" });
    expect(access.hasAccess(member, "nef", "edit")).toBe(true);
    expect(access.accessLevel(make("off", { role: "official", officialPosition: "national-team" }), "governance")).toBe("view");
  });

  it("gives the National President what the super admin has, until the term ends", async () => {
    const president = make("pres", { role: "official", officialPosition: "president" });
    await expect(as(president).modulePermissions.overview()).resolves.toBeDefined();
    await expect(as(president).admin.officials.list()).resolves.toBeDefined();
    access.setPersonLevels(president.id, { finance: "none" });
    expect(access.officialAccess(president, "finance").level).toBe("edit");
    await expect(as(make("root", { role: "superadmin" })).modulePermissions.savePosition({ position: "president", levels: {} })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    const ended = { ...president, termEnd: new Date("2020-01-01") } as Account;
    await expect(as(ended).modulePermissions.overview()).rejects.toMatchObject({ code: "FORBIDDEN" });
    for (const u of [{ role: "official", officialPosition: "lc-president" }, { role: "user", officialPosition: "president" }, { role: "admin", officialPosition: "admin" }]) expect(hasFullAccess(u)).toBe(false);
    // Safeguarding reports stay with the VPI and the Supervising Council.
    expect(await as(president).admin.safeguarding.list().catch((e) => e.code)).not.toEqual(expect.arrayContaining([expect.anything()]));
  });
});
