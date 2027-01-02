/** Interviewers and scores, clarification, references, reminders and totals of recruitment. Made-up people only. */
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { DEFAULT_COUNCILS } from "../shared/localCouncils";
import { START_SETTINGS } from "../shared/opportunities";
import type { TrpcContext } from "./_core/context";
import * as access from "./config/modulePermissionService";
import { appRouter } from "./routers";
import * as emails from "./services/emailService";
import { resetLocalCouncilsForTests } from "./services/localCouncilService";
import * as accounts from "./services/memberAccountService";
import { noticesFor, resetMemberNoticesForTests } from "./services/memberNoticeService";
import { resetOpportunitiesForTests } from "./services/opportunityService";
import { sendRecruitmentMessages } from "./services/recruitmentMessages";
import * as phase from "./services/testPhase";

type Account = ReturnType<typeof accounts.upsertUser>;
const as = (u: Account) => appRouter.createCaller({ user: u as TrpcContext["user"], req: { protocol: "https", headers: {}, socket: { remoteAddress: "127.0.0.1" } } as TrpcContext["req"], res: {} as TrpcContext["res"] });
const make = (name: string, more: object = {}) => accounts.upsertUser({ openId: `t:${name}`, name, email: `${name}@example.com`, role: "user", membershipStatus: "Active", ...more } as never);
const official = (name: string, officialPosition: string, more: object = {}) => make(name, { role: "official", officialPosition, ...more });
const [A, B] = DEFAULT_COUNCILS, lc = `MSA-Pakistan ${A.short} LC`, term = "2031-32";
const call = { title: "Council officials", type: "council" as const, description: "A made-up call for this test.", requirements: "", council: null, places: null, deadline: null, link: null, cvNeeded: false, status: "open" as const, term };
const why = "I would like to do this because of my experience.";
const reference = { name: "Dr Made Up", email: "teacher@example.com", relation: "My teacher" };
/** Noon in Pakistan, this many days from today. */
const noon = (days: number) => new Date(`${new Date(Date.now() + 5 * 3_600_000 + days * 86_400_000).toISOString().slice(0, 10)}T07:00:00Z`);
const dayOn = (days: number) => noon(days).toISOString().slice(0, 10);
const marks = { communication: 4, knowledge: 3, leadership: 5, motivation: 4, professionalism: 4 };
const score = { marks, recommendation: "yes" as const, strengths: "Clear", improve: "", note: "" };

beforeEach(() => {
  accounts.resetMemberStoreForTests();
  access.resetAllPermissions();
  resetOpportunitiesForTests();
  resetLocalCouncilsForTests();
  resetMemberNoticesForTests();
  access.setModuleEnabled("recruitment", true);
});
afterEach(() => { phase.readTestPhaseFrom(() => true); vi.restoreAllMocks(); });

async function applied() {
  const boss = as(official("vpi", "vpi")), sara = make("Sara", { localCouncil: lc }), npo = official("npo", "npo");
  const { id } = await boss.admin.opportunities.save({ id: null, opportunity: call });
  await as(sara).opportunity.submit({ opportunityId: id, text: why, cvId: null, posts: ["lpo"], reference });
  const one = async () => (await boss.admin.opportunities.applicants({ id })).applicants[0];
  return { boss, sara, npo, id, one, appId: (await one()).id };
}

it("gives the interview to the national official of the position, who alone can score it", async () => {
  const { boss, sara, npo, appId, one } = await applied();
  const nora = official("nora", "nora"), me = as(npo).admin.interviews;
  expect((await one()).suggested).toBe(npo.id);
  const plan = (on: string, more = {}) => boss.admin.opportunities.decide({ id: appId, status: "interview", interview: { on, time: "18:00", link: null }, ...more });
  await expect(plan(dayOn(3), { interviewerId: sara.id })).rejects.toMatchObject({ code: "BAD_REQUEST" });
  await plan(dayOn(3));
  expect((await one()).interviewerId).toBe(npo.id);
  const [mine] = await me.mine();
  expect(mine).toMatchObject({ name: "Sara", mayScore: false });
  expect(JSON.stringify(mine)).not.toContain("Sara@example.com");
  await expect(me.score({ id: appId, ...score })).rejects.toMatchObject({ code: "BAD_REQUEST" });
  await plan(dayOn(0));
  expect((await as(npo).admin.attention.list()).find((i) => i.key === "interviews")?.count).toBe(1);
  expect(await as(nora).admin.interviews.mine()).toEqual([]);
  await expect(as(nora).admin.interviews.score({ id: appId, ...score })).rejects.toMatchObject({ code: "NOT_FOUND" });
  await expect(as(sara).admin.interviews.mine()).rejects.toMatchObject({ code: "FORBIDDEN" });
  await me.score({ id: appId, ...score });
  await me.score({ id: appId, ...score, marks: { ...marks, knowledge: 5 } });
  expect(await one()).toMatchObject({ average: 4.4, scores: [{ by: "npo", recommendation: "yes" }] });
  expect(JSON.stringify(await as(sara).opportunity.list())).not.toContain("recommendation");
  await boss.admin.opportunities.decide({ id: appId, status: "accepted", post: "lpo" });
  await expect(me.score({ id: appId, ...score })).rejects.toMatchObject({ code: "BAD_REQUEST" });
});

it("asks for a clarification, withholds a decision and keeps the reference", async () => {
  const { boss, sara, appId, one } = await applied();
  const decide = boss.admin.opportunities.decide, waiting = async () => (await boss.admin.opportunities.list())[0].waiting;
  await expect(decide({ id: appId, status: "clarify" })).rejects.toMatchObject({ code: "BAD_REQUEST" });
  await expect(as(sara).opportunity.reply({ id: appId, text: "Too early" })).rejects.toMatchObject({ code: "BAD_REQUEST" });
  await decide({ id: appId, status: "clarify", note: "Which year are you in?" });
  expect(await waiting()).toBe(0);
  await expect(as(make("o")).opportunity.reply({ id: appId, text: "Not mine" })).rejects.toMatchObject({ code: "NOT_FOUND" });
  await new Promise((r) => setTimeout(r, 5));
  await as(sara).opportunity.reply({ id: appId, text: "The third year" });
  expect(await one()).toMatchObject({ status: "review", reply: { text: "The third year" } });
  expect(await waiting()).toBe(1);

  const mail = vi.spyOn(emails, "sendOfficialMail").mockResolvedValueOnce({ sent: false, why: "No" }).mockResolvedValue({ sent: true, from: "a@example.com" });
  await expect(boss.admin.opportunities.askReference({ id: appId })).rejects.toMatchObject({ code: "BAD_REQUEST" });
  expect((await one()).reference?.askedAt).toBeUndefined();
  await boss.admin.opportunities.askReference({ id: appId });
  expect(mail.mock.calls[1][0]).toMatchObject({ to: reference.email, from: { email: "vpi@example.com" } });
  await boss.admin.opportunities.saveReference({ id: appId, recommends: true, note: "Reliable" });
  expect((await one()).reference).toMatchObject({ name: reference.name, answer: { recommends: true, note: "Reliable" } });
  expect(JSON.stringify(await as(sara).opportunity.list())).not.toContain("Reliable");

  await expect(decide({ id: appId, status: "withheld" })).rejects.toMatchObject({ code: "BAD_REQUEST" });
  await decide({ id: appId, status: "withheld", note: "Membership fee is missing" });
  expect(noticesFor(sara.id)[0].body).toContain("withheld");
  await decide({ id: appId, status: "accepted", post: "lpo" });
  expect((await one()).status).toBe("accepted");
});

it("sends each welcome message and interview reminder once, and none that are late", async () => {
  const { boss, sara, appId } = await applied();
  const titles = () => noticesFor(sara.id).map((n) => n.title), run = (days: number) => { sendRecruitmentMessages(noon(days)); sendRecruitmentMessages(noon(days)); };
  const saved = { ...START_SETTINGS, groups: { lpo: "https://chat.example.com/lpo" }, toolkits: { lpo: "https://files.example.com/lpo" } };
  await expect(boss.admin.opportunities.saveSettings({ ...saved, groups: { lpo: "javascript:alert(1)" } })).rejects.toMatchObject({ code: "BAD_REQUEST" });
  await boss.admin.opportunities.saveSettings(saved);
  await boss.admin.opportunities.decide({ id: appId, status: "interview", interview: { on: dayOn(5), time: "18:00", link: null } });
  run(3);
  expect(titles()).toHaveLength(1);
  run(4); run(5);
  expect(titles().filter((t) => t.startsWith("Reminder"))).toEqual(["Reminder: your interview is tomorrow"]);
  await boss.admin.opportunities.decide({ id: appId, status: "accepted", post: "lpo" });
  const before = titles().length;
  sendRecruitmentMessages(new Date(noon(1).getTime() - 5 * 3_600_000)); // seven in the morning
  expect(titles()).toHaveLength(before);
  run(0);
  expect(noticesFor(sara.id)[0]).toMatchObject({ title: "Welcome to the team", body: expect.stringContaining("https://chat.example.com/lpo") });
  run(1); run(3);
  expect(noticesFor(sara.id)[0].body).toContain("https://files.example.com/lpo");
  run(30);
  expect(titles()).toHaveLength(before + 2);
  await boss.admin.opportunities.saveSettings({ ...saved, on: { ...saved.on, welcome: false } });
  run(7);
  expect(titles()).toHaveLength(before + 2);
  await boss.admin.opportunities.saveSettings(saved);
  await boss.admin.opportunities.decide({ id: appId, status: "rejected" });
  run(7);
  expect(titles()[0]).not.toContain("One week");
});

it("reminds councils by email: weekly, outside the test phase, or when somebody asks", async () => {
  const { boss, id, appId } = await applied();
  const head = official("head", "lc-president", { localCouncil: lc });
  const mail = vi.spyOn(emails, "queueOfficeEmail").mockResolvedValue(1), sent = () => mail.mock.calls.map(([m]) => `${m.type} ${m.to} ${m.title}`);
  const start = Array.from({ length: 7 }, (_, i) => i + 3).find((d) => noon(d).getUTCDay() === 1)!;
  sendRecruitmentMessages(noon(start));
  expect(sent()).toEqual([]);
  phase.readTestPhaseFrom(() => false);
  sendRecruitmentMessages(noon(start)); sendRecruitmentMessages(noon(start)); sendRecruitmentMessages(noon(start + 1));
  expect(sent()).toEqual(["OFFICE_REMINDER head@example.com 1 applicant is waiting for your endorsement", expect.stringMatching(/^OFFICE_REMINDER head@example.com 15 free positions/)]);
  expect((await as(head).admin.attention.list()).filter((i) => ["vacancies", "endorsements"].includes(i.key)).map((i) => i.count)).toEqual([15, 1]);
  await as(head).admin.councilApplications.endorse({ id: appId, answer: "yes", note: "" });
  await boss.admin.opportunities.save({ id, opportunity: { ...call, status: "closed" } });
  sendRecruitmentMessages(noon(start + 7));
  expect(sent()).toHaveLength(2);
  const r = await boss.admin.opportunities.remindCouncils({ term, institutes: [A.institute, B.institute] });
  expect(r).toMatchObject({ sent: 1, failed: 0 });
  expect(r.noHead).toHaveLength(1);
  expect(sent()[2]).toMatch(/^VACANCY_REMINDER head@example.com/);
  await expect(as(head).admin.opportunities.remindCouncils({ term, institutes: [A.institute] })).rejects.toMatchObject({ code: "FORBIDDEN" });
});

it("counts the applications", async () => {
  const { boss, appId } = await applied();
  await boss.admin.opportunities.decide({ id: appId, status: "accepted", post: "lpo" });
  const t = await boss.admin.opportunities.totals({ term });
  expect(t).toMatchObject({ total: 1, people: 1, terms: [term], notEndorsed: 0, byCouncil: [{ applied: 1, waiting: 0, selected: 1 }] });
  expect(t.byPost.find((p) => p.post === "lpo")).toEqual({ post: "lpo", first: 1, second: 0, selected: 1 });
  expect((await boss.admin.opportunities.totals({ term: "2030-31" })).total).toBe(0);
});
