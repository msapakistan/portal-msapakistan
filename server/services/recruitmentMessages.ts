/** What recruitment sends by itself: welcome messages, interview reminders, and reminders to councils. */
import { COUNCIL_POSTS, POST_DUTIES, type CouncilPost } from "@shared/councilPosts";
import { personKey, showPartialDate } from "@shared/councilProfile";
import { pakistanDay } from "@shared/letterTerms";
import { acceptsApplications, isWaiting, type Application, type Opportunity } from "@shared/opportunities";
import { inOffice } from "@shared/registry";
import type { LocalCouncilEntry } from "@shared/localCouncils";
import { isModuleEnabled } from "../config/modulePermissionService";
import { holdersOf, vacancies } from "./councilVacancyService";
import { queueOfficeEmail } from "./emailService";
import { councilFor, councilName, listCouncils } from "./localCouncilService";
import * as accounts from "./memberAccountService";
import { sendNotice } from "./memberNoticeService";
import * as store from "./opportunityService";
import { automaticEmails } from "./testPhase";

type User = NonNullable<ReturnType<typeof accounts.findUserById>>;
const OFFICE = { name: "National Office" };
const DAY = 86_400_000;
const daysBetween = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / DAY);
const portal = (path: string) => `${accounts.getPortalBaseUrl()}${path}`;

/** The accounts of a council's President or Coordinator. */
export const headsOf = (council: LocalCouncilEntry): User[] => accounts.listOfficials().map((o) => accounts.findUserById(o.id)!)
  .filter((u) => inOffice(u) && ["lc-president", "ci-coordinator"].includes(u.officialPosition ?? "") && councilFor(u.localCouncil)?.institute === council.institute);

/** The three messages to a new official of a council, by the days since they were selected. */
export function welcomeText(day: 0 | 3 | 7, post: CouncilPost, council: string, term: string): { title: string; body: string } {
  const { groups, toolkits } = store.settings(), what = `${COUNCIL_POSTS[post]}, ${council}`;
  if (day === 0) return { title: "Welcome to the team", body: `Welcome as ${what}, for ${term}.\n\nWhat you do: ${POST_DUTIES[post]}\n\n${groups[post] ? `Your first step is to join the WhatsApp group of your position: ${groups[post]}\nPlease do not pass this link on.` : "Your LC President or the national official of your position will add you to the WhatsApp group."}\n\nYour appointment letter appears under My achievements when it is signed.` };
  if (day === 3) return { title: "Your first steps in your position", body: `You are now ${what}.\n\n${toolkits[post] ? `Your toolkit: ${toolkits[post]}\n\n` : ""}${post === "president" ? "Your work book, letters, forms and deadlines are under Work and Toolkit in the Official Portal. Ask the National Office for your official account if you don't have it yet.\n\n" : ""}Before your first month ends:\n1. Meet your council's board and agree what you will do this term.\n2. Read the part of the Constitution and Bylaws about your position. It is in the portal under Constitution and Bylaws.\n3. Speak with the person who held your position before you, and take over their files.` };
  return { title: "One week in: how is it going?", body: `You have been ${what} for a week. How are you settling in?\n\nIf you have a question or need support, ask your LC President or write to the Helpdesk in the portal. If your council still has free positions, tell members who would do them well to apply under Opportunities.` };
}

function welcome(a: Application, o: Opportunity, today: string): void {
  const council = councilFor(a.council), user = accounts.findUserById(a.userId);
  if (!a.post || !a.decidedAt || !council || !user || !o.term) return;
  const since = daysBetween(pakistanDay(new Date(a.decidedAt)), today);
  const day = since >= 7 ? 7 : since >= 3 ? 3 : 0, key = `welcome${day}:${a.decidedAt}`;
  // Nothing late: people selected long ago, or a portal that was switched off, get no old messages.
  if (since > day + 3 || a.sent?.includes(key)) return;
  const holder = holdersOf(council, o.term).get(a.post);
  if (!holder || personKey(holder) !== personKey(user.name)) return;
  store.markSent(a.id, key);
  sendNotice(OFFICE, { userIds: [a.userId], email: automaticEmails(), ...welcomeText(day, a.post, councilName(council), o.term) });
}

function interviewReminder(a: Application, o: Opportunity, now: Date, today: string): void {
  const i = a.interview;
  if (a.status !== "interview" || !i || !a.decidedAt) return;
  const key = `interview:${i.on} ${i.time}`, starts = Date.parse(`${i.on}T${i.time}:00+05:00`), before = pakistanDay(new Date(Date.parse(i.on) - DAY));
  if (today < before || now.getTime() >= starts || a.sent?.includes(key)) return;
  store.markSent(a.id, key);
  // Somebody invited for today or tomorrow has only just been told.
  if (pakistanDay(new Date(a.decidedAt)) >= before) return;
  const when = `${today === i.on ? "today" : "tomorrow"}, ${showPartialDate(i.on)} at ${i.time}, Pakistan time`, link = i.link ? ` Join here: ${i.link}` : "";
  sendNotice(OFFICE, { userIds: [a.userId], email: automaticEmails(), title: `Reminder: your interview is ${today === i.on ? "today" : "tomorrow"}`, body: `Your interview for "${o.title}" is ${when}.${link} Please be there five minutes early.` });
  const interviewer = accounts.findUserById(a.interviewerId ?? 0), name = accounts.findUserById(a.userId)?.name ?? "a member";
  if (interviewer?.email && inOffice(interviewer) && automaticEmails()) void queueOfficeEmail({ type: "OFFICE_REMINDER", to: interviewer.email, name: interviewer.name ?? "colleague", title: `Reminder: you interview ${name} ${today === i.on ? "today" : "tomorrow"}`, body: `The interview for "${o.title}" is ${when}.${link}\nAfter it, give your scores under My Interviews.`, url: portal("/admin/interviews") });
}

const COUNCIL_TEXT = (free: CouncilPost[], term: string) => `These positions of your council are free in ${term}:\n${free.map((p) => `• ${COUNCIL_POSTS[p]}`).join("\n")}\n\nPlease ask members who would do them well to apply under Opportunities in the portal. If a position is filled already, tell the National Office, so that it is added to your council's page.`;
/** Emails the council's President or Coordinator. Returns how many emails are on their way. */
export async function remindVacancies(council: LocalCouncilEntry, term: string, type: "OFFICE_REMINDER" | "VACANCY_REMINDER", today: string): Promise<number> {
  const free = vacancies(council, term), heads = headsOf(council).filter((u) => u.email);
  if (!free.length || !heads.length) return 0;
  store.markReminded("vacancy", council.institute, today);
  const sent = await Promise.all(heads.map((u) => queueOfficeEmail({ type, to: u.email!, name: u.name ?? "colleague", title: `${free.length} free ${free.length === 1 ? "position" : "positions"} in ${councilName(council)}`, body: COUNCIL_TEXT(free, term), url: portal("/official") })));
  return sent.filter((id) => id !== null).length;
}
/** The term a council is recruiting for now, or null. */
export const recruitingFor = (council: LocalCouncilEntry, today: string): string | null =>
  store.listOpportunities().find((o) => o.type === "council" && o.term && acceptsApplications(o, today) && (!o.council || councilFor(o.council)?.institute === council.institute))?.term ?? null;

/** Applicants the head of a council still has to endorse. Nobody endorses their own application. */
export const toEndorse = (council: LocalCouncilEntry, head: { name?: string | null }): Application[] =>
  store.councilApplications(council.institute).filter((a) => isWaiting(a.status) && !a.endorsement && personKey(accounts.findUserById(a.userId)?.name) !== personKey(head.name));

function councilReminders(now: Date, today: string): void {
  const { on } = store.settings(), monday = new Date(now.getTime() + 5 * 3_600_000).getUTCDay() === 1;
  for (const council of listCouncils()) {
    if (on.endorsement && daysBetween(store.remindedOn("endorsement", council.institute) || "2000-01-01", today) >= 7 && store.councilApplications(council.institute).length) {
      let told = false;
      for (const head of headsOf(council)) {
        const late = toEndorse(council, head).filter((a) => daysBetween(pakistanDay(new Date(a.appliedAt)), today) >= 3);
        if (!late.length || !head.email) continue;
        told = true;
        void queueOfficeEmail({ type: "OFFICE_REMINDER", to: head.email, name: head.name ?? "colleague", title: `${late.length} ${late.length === 1 ? "applicant is" : "applicants are"} waiting for your endorsement`, body: `Members of ${councilName(council)} applied for a position and wait for your answer:\n${late.map((a) => `• ${accounts.findUserById(a.userId)?.name ?? "Member"}`).join("\n")}\n\nPlease say whether your council supports them.`, url: portal("/admin/council-members?tab=applicants") });
      }
      if (told) store.markReminded("endorsement", council.institute, today);
    }
    const term = on.vacancy && monday && daysBetween(store.remindedOn("vacancy", council.institute) || "2000-01-01", today) >= 6 ? recruitingFor(council, today) : null;
    if (term) void remindVacancies(council, term, "OFFICE_REMINDER", today);
  }
}

/** Called every minute. Each message goes out once, from nine in the morning in Pakistan. */
export function sendRecruitmentMessages(now = new Date()): void {
  if (!isModuleEnabled("recruitment")) return;
  const today = pakistanDay(now), { on } = store.settings();
  if (new Date(now.getTime() + 5 * 3_600_000).getUTCHours() < 9) return;
  for (const a of store.allApplications()) {
    const o = store.findOpportunity(a.opportunityId);
    if (!o) continue;
    if (on.welcome && a.status === "accepted") welcome(a, o, today);
    if (on.interview) interviewReminder(a, o, now, today);
  }
  // Councils are reminded by email only, and the portal sends none by itself in the test phase.
  if (automaticEmails()) councilReminders(now, today);
}
