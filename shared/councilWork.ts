/** What a council's President or Coordinator has to do, by kind of council, from the bylaws in force (7, 8.7, 15, 16, Annexes 1 and 2). The work book and the "Work to do" page both read this. */
import { z } from "zod";
import { COUNCIL_POST_IDS } from "./councilPosts";
import { COUNCIL_STATUS, showPartialDate } from "./councilProfile";
import { addDays } from "./departures";
import type { Standing } from "./reports";

export const WORK_TYPES = ["permanent", "temporary", "candidate", "coordinator"] as const;
export type WorkType = (typeof WORK_TYPES)[number];
export const isWorkType = (s: string | null | undefined): s is WorkType => (WORK_TYPES as readonly string[]).includes(s ?? "");
export const workBookTitle = (t: WorkType) => (t === "coordinator" ? "Coordinator Work Book" : "LC President Work Book");
export const headOf = (t: WorkType) => (t === "coordinator" ? "Coordinator" : "LC President");

/** What differs between the four kinds (8.7, 11.13.8, 15.1.12 to 15.1.14, 17.2.1). */
export const KIND_FACTS: Record<WorkType, { name: string; plenary: string; elections: string; noConfidence: string; proposals: string; deduction: number; next: string }> = {
  permanent: { name: COUNCIL_STATUS.permanent, plenary: "1 vote", elections: "Up to 10 votes", noConfidence: "1 vote", proposals: "Yes, with a second Permanent LC", deduction: 10_000, next: "Keep the status" },
  temporary: { name: COUNCIL_STATUS.temporary, plenary: "1 vote", elections: "Up to 10 votes", noConfidence: "1 vote", proposals: "No", deduction: 10_000, next: "Permanent LC, after one year and within three" },
  candidate: { name: COUNCIL_STATUS.candidate, plenary: "No vote", elections: "1 vote", noConfidence: "No vote", proposals: "No", deduction: 8_000, next: "Temporary LC, by two thirds at the NGA" },
  coordinator: { name: COUNCIL_STATUS.coordinator, plenary: "No vote", elections: "1 vote", noConfidence: "No vote", proposals: "No", deduction: 6_000, next: "Candidate LC, when five conditions are met" },
};

export const MIN_MEMBERS = 30, TERM_ACTIVITIES = 4;
/** 70% of the posts of a cabinet (7.2.1). */
export const MIN_POSTS = Math.ceil(COUNCIL_POST_IDS.length * 0.7);
/** Money owed to MSA-Pakistan above this costs the vote (8.7.6). */
export const MAX_DEBT = 2_000;

export const WORK_GROUPS = { regular: "Every month and every two months", term: "Once this term", nga: "Before and at the NGA", handover: "Handing over" } as const;
export type WorkGroup = keyof typeof WORK_GROUPS;
type Once = { id: string; group: Exclude<WorkGroup, "regular">; for: readonly WorkType[]; title: string; how: string; rule: string; path?: string; /** Days before the NGA. */ before?: number; /** Days after the head of the council took office. */ after?: number; when?: string; optional?: boolean };
const LC = ["permanent", "temporary", "candidate"] as const, ALL = WORK_TYPES;

/** Work that the council ticks off itself. What the portal can see by itself is added in `councilWork`. */
export const ONCE: Once[] = [
  { id: "team", group: "term", for: ["coordinator"], title: "Choose your team of two", how: "Pick two members, preferably from other years of study. Email their name, year, phone number and email address to vpi@msapakistan.org, copy to ebto@msapakistan.org.", rule: "Annex 2.9", after: 14 },
  { id: "classes", group: "term", for: ["coordinator"], title: "Introduce MSA-Pakistan in every class", how: "Visit each year of study with a five-minute presentation, and share the official pages.", rule: "Annex 2.11.16" },
  { id: "faculty", group: "term", for: ["coordinator"], title: "Win the support of your faculty", how: "Start with teachers who are likely to help, and ask one of them to be your patron if you can.", rule: "Annex 2.11.17" },
  { id: "supco", group: "term", for: LC, title: "Name your Local Supervising Council", how: "One or two people, preferably former LC Presidents or experienced officials, with no other post in your council.", rule: "Bylaws 7.9" },
  { id: "drive", group: "term", for: LC, title: "Hold a membership drive and an orientation seminar", how: "Put both in the calendar of events, then introduce the council to every class.", rule: "Bylaws 7.8.2" },
  { id: "bcp", group: "nga", for: ["permanent"], title: "Send bylaw change proposals, if you have any", how: "Find a second Permanent LC that proposes the change with you.", rule: "Bylaws 17.2, Annex 1.6", path: "/admin/bylaws?tab=changes", before: 21, optional: true },
  { id: "fees-all", group: "nga", for: ALL, title: "Transfer all membership fees that are left", how: `Nothing may be pending, and your council may not owe MSA-Pakistan more than PKR ${MAX_DEBT.toLocaleString("en-US")}.`, rule: "Annex 2.5, Bylaws 8.7.6", before: 14 },
  { id: "database", group: "nga", for: ALL, title: "Update your council's details in the national database", how: "Fill in the form that the national VPM opens: officials, contact details and numbers.", rule: "Annex 1.13", before: 14 },
  { id: "apply-permanent", group: "nga", for: ["temporary"], title: "Apply for Permanent LC", how: "Possible after one year as a Temporary LC. Send the application to the national VPI with proof of your reports, activities and finances.", rule: "Bylaws 7.2.3, Annex 1.5", before: 14 },
  { id: "apply-temporary", group: "nga", for: ["candidate"], title: "Apply for Temporary LC", how: "Send the application to the national VPI. The NGA decides with two thirds of the votes, so prepare to speak for your council.", rule: "Bylaws 7.2.2, Annex 1.5", before: 14 },
  { id: "claims", group: "nga", for: ALL, title: "Send reimbursement claims, if you have any", how: "With every receipt. Claims after this day are late.", rule: "Annex 1.23", before: 14, path: "/admin/funding", optional: true },
  { id: "papers", group: "nga", for: ALL, title: "Give the CCC your council's papers", how: "The information of Annex 2 goes to the Constitution Credential Committee at every NGA. Hand in the Credential Form with all participants before the second plenary.", rule: "Bylaws 7.1.12 and 8.1.15", before: 0 },
  { id: "call-president", group: "handover", for: LC, title: "Open the call for the next LC President", how: "On all social media of the council. Ask for a CV, a motivation letter and a plan of action, sent to you with copy to ebto@msapakistan.org and vpi@msapakistan.org.", rule: "Bylaws 7.6.2", when: "The national Executive Board sends the dates" },
  { id: "interviews", group: "handover", for: LC, title: "Interview the candidates", how: "Together with the national Executive Board and the Supervising Council. The national VPI sets the dates.", rule: "Bylaws 7.6.3 and 7.6.8", when: "On the dates from the national VPI" },
  { id: "handover", group: "handover", for: ALL, title: "Hand over your files, accounts and open work", how: "Use the handover pages of your work book. You stay in office until the next one is appointed.", rule: "Bylaws 7.6.1", when: "When the next one is appointed" },
];

export type WorkFacts = {
  type: WorkType; today: string;
  /** Like 2026-27. */
  term: string;
  nga: string | null;
  reports: Array<{ key: string; type: "lc-members" | "lc-term"; label: string; due: string | null; state: Standing; running: boolean }>;
  members: number; filled: number; noc: boolean; /** The day on the newest NOC. */ nocOn?: string | null; activities: number | null; delegates: number;
  /** Since when it has its present status, and when it joined, as far as the portal knows. */
  statusSince: string | null; councilSince: string | null; officeSince: string | null;
  done: Record<string, { on: string; by: string }>;
};
export type WorkState = "done" | "late" | "soon" | "open";
export const WORK_STATE: Record<WorkState, string> = { done: "Done", late: "Overdue", soon: "Due soon", open: "To do" };
export type Task = { id: string; group: WorkGroup; title: string; how: string; rule: string; due: string | null; when: string; state: WorkState; path: string | null; optional: boolean; /** The portal sees it by itself, so nobody ticks it. */ auto: boolean; doneOn: string | null; by: string | null };
/** One thing a council needs for its status; `met` is null when the portal can't know. */
export type Condition = { label: string; now: string; met: boolean | null; rule: string };

const SOON = 14;
const months = (from: string, n: number) => { const d = new Date(`${from.slice(0, 7)}-01T00:00:00Z`); d.setUTCMonth(d.getUTCMonth() + n); return d.toISOString().slice(0, 10); };
/** The same day some months later, or the last day of that month. */
export const addMonths = (day: string, n: number): string => { const first = months(day, n), last = addDays(months(day, n + 1), -1), same = first.slice(0, 8) + day.slice(8, 10); return same < last ? same : last; };
const monthName = (day: string) => new Date(day).toLocaleDateString("en-GB", { month: "long", timeZone: "UTC" });
const fullDay = (day: string | null) => (day && day.length === 10 ? day : day ? `${day}-01` : null);
/** The portal asks for nothing that was due before this day. */
export const FIRST_DAY = "2027-01-01";

/** Fees by the 10th for the month before (Annex 1.14, 2.11.21); the calendar by the 14th for the two months ahead (7.8.4). */
export function regularWork(type: WorkType, term: string): Array<{ id: string; title: string; how: string; rule: string; due: string }> {
  const start = `${term.slice(0, 4)}-10-01`, list: Array<{ id: string; title: string; how: string; rule: string; due: string }> = [];
  for (let i = 0; i < 12; i++) {
    const month = months(start, i), before = months(month, -1);
    list.push({ id: `fees:${month.slice(0, 7)}`, title: `Transfer the membership fees of ${monthName(before)}`, how: "To the account that the national President names. Email the bank receipt to vpm@msapakistan.org, copy to vpf@msapakistan.org and president@msapakistan.org. Tick this too when there were no new fees.", rule: "Bylaws 6.20, Annex 1.14", due: `${month.slice(0, 7)}-10` });
    if (type === "coordinator") continue;
    if (i % 2 === 1) list.push({ id: `calendar:${month.slice(0, 7)}`, title: `Put the activities of ${monthName(months(month, 1))} and ${monthName(months(month, 2))} in the calendar of events`, how: "Your local VPI and VPA fill in the sheet of the national VPI and VPA.", rule: "Bylaws 7.8", due: `${month.slice(0, 7)}-14` });
    if (i % 2 === 0) list.push({ id: `money:${month.slice(0, 7)}`, title: `Send the financial report of ${monthName(months(month, -2))} and ${monthName(before)}`, how: "From your local VPF to vpf@msapakistan.org, with income, expenses, balance and receipts. The bylaws ask for it every two months but name no day, so send it together with the membership report.", rule: "Bylaws 11.8.11", due: `${month.slice(0, 7)}-07` });
  }
  return list.sort((a, b) => a.due.localeCompare(b.due));
}

export function councilWork(f: WorkFacts): Task[] {
  const since = fullDay(f.councilSince) ?? "";
  const stateOf = (due: string | null, done: boolean, optional = false): WorkState => (done ? "done" : !due ? "open" : due < f.today ? (optional ? "open" : "late") : due <= addDays(f.today, SOON) ? "soon" : "open");
  const ticked = (id: string) => f.done[id] ?? null;
  const row = (t: Partial<Task> & Pick<Task, "id" | "group" | "title" | "how" | "rule">, done: boolean): Task => ({ due: null, when: "", path: null, optional: false, auto: false, doneOn: ticked(t.id)?.on ?? null, by: ticked(t.id)?.by ?? null, ...t, state: stateOf(t.due ?? null, done, t.optional) });
  const list: Task[] = [];

  // What is behind or coming next, not the whole year.
  const upcoming = new Set<string>();
  for (const r of regularWork(f.type, f.term)) {
    const kind = r.id.split(":")[0], done = Boolean(ticked(r.id));
    if (r.due < FIRST_DAY || r.due < since) continue;
    if (r.due >= f.today && !done) { if (upcoming.has(kind)) continue; upcoming.add(kind); }
    list.push(row({ ...r, group: "regular" }, done));
  }
  for (const r of f.reports) {
    const annual = r.type === "lc-term";
    if (r.running && !annual && f.reports.some((x) => x.type === r.type && !x.running && x.state !== "sent" && x.due && x.due >= f.today)) continue;
    list.push(row({
      id: `report:${r.key}`, group: annual ? "nga" : "regular", auto: true, path: "/admin/reports", due: r.due, when: annual && !r.due ? "2 weeks before the NGA" : "",
      title: annual ? "Hand in the annual report" : `Hand in the membership report of ${r.label}`,
      how: annual ? "Without it on time, your council loses its voting rights at the NGA (Annex 2.6)." : "Who joined, who left, and who is active, alumni or banned. Three missed reports in a row cost the voting rights (Annex 2.6).",
      rule: annual ? "Annex 1.12" : "Bylaws 6.18, Annex 1.15",
    }, r.state === "sent"));
  }
  for (const t of ONCE) {
    if (!t.for.includes(f.type)) continue;
    const id = `${t.id}:${f.term}`, due = t.before !== undefined ? (f.nga ? addDays(f.nga, -t.before) : null) : t.after !== undefined && f.officeSince ? addDays(f.officeSince, t.after) : null;
    // Someone who was appointed before the portal asked for this has no day to miss.
    const real = due && due >= FIRST_DAY ? due : null;
    list.push(row({ id, group: t.group, title: t.title, how: t.how, rule: t.rule, path: t.path ?? null, optional: t.optional ?? false, due: real, when: real ? "" : t.when ?? (t.before === undefined ? "" : t.before ? `${t.before / 7} weeks before the NGA` : "At the NGA") }, Boolean(ticked(id))));
  }
  const all = COUNCIL_POST_IDS.length;
  if (f.type !== "coordinator") list.push(row({ id: "posts", group: "term", auto: true, title: "Fill every post of your council", how: `${f.filled} of ${all} posts are filled. Open a call on the council's social media, and interview with the national official of each post.`, rule: "Bylaws 7.6.5 to 7.6.7" }, f.filled >= all));
  if (f.type !== "coordinator") list.push(row({ id: "noc", group: "term", auto: true, title: "Have your college's NOC on file", how: "Signed by the head of the college, on its letterhead. The President uploads it under College papers.", rule: "Bylaws 5.9", path: "/admin/council-work?tab=papers" }, f.noc));
  list.push(row({ id: "delegates", group: "nga", auto: true, path: "/admin/delegation", title: "Name your voting delegates", how: f.delegates ? `${f.delegates} named so far.` : "The portal opens this once the NGA is announced.", rule: "Bylaws 8.7.5", due: f.nga, when: f.nga ? "" : "Before the NGA" }, f.delegates > 0));
  const order: WorkState[] = ["late", "soon", "open", "done"];
  return list.sort((a, b) => order.indexOf(a.state) - order.indexOf(b.state) || Number(a.optional) - Number(b.optional) || (a.due ?? "9999").localeCompare(b.due ?? "9999"));
}

/** What the council needs to move up, or to keep its status and its votes. */
export function conditionsOf(f: WorkFacts): { title: string; note: string; list: Condition[] } {
  const past = f.reports.filter((r) => r.type === "lc-members" && r.due && r.due < f.today).sort((a, b) => b.due!.localeCompare(a.due!)), firstSent = past.findIndex((r) => r.state === "sent"), missed = firstSent < 0 ? past.length : firstSent;
  const since = fullDay(f.statusSince), lived = (n: number) => (since ? f.today >= addMonths(since, n) : null);
  const from = f.statusSince ? `Since ${showPartialDate(f.statusSince)}` : "The date is not on your council's page yet";
  const members: Condition = { label: `At least ${MIN_MEMBERS} members`, now: `${f.members} on the list`, met: f.members >= MIN_MEMBERS, rule: f.type === "coordinator" ? "Bylaws 7.2.1" : "Bylaws 5.9" };
  const noc: Condition = { label: "NOC signed by the head of the college", now: f.noc ? "On file" : "Not on file", met: f.noc, rule: f.type === "coordinator" ? "Bylaws 7.2.1" : "Bylaws 5.9" };
  const reports: Condition = { label: "Membership reports handed in on time", now: !past.length ? "None was due yet" : missed ? `${missed} missed in a row` : "The last one is handed in", met: past.length ? missed === 0 : null, rule: "Annex 2.5" };
  const fees: Condition = { label: "All membership fees transferred", now: `Debt of at most PKR ${MAX_DEBT.toLocaleString("en-US")}`, met: null, rule: "Annex 2.5, Bylaws 8.7.6" };
  const annual: Condition = { label: "Annual report two weeks before the NGA", now: f.reports.some((r) => r.type === "lc-term" && r.state === "sent") ? "Handed in" : "Not handed in yet", met: f.reports.some((r) => r.type === "lc-term" && r.state === "sent") || null, rule: "Annex 2.5" };
  if (f.type === "coordinator") return {
    title: "Your way to Candidate LC", note: "When all five are met, the national Executive Board approves the change. It is announced before the next NGA.",
    list: [{ label: "Coordinator Institute for at least one month", now: from, met: lived(1), rule: "Bylaws 7.2.1" }, members, noc, { label: "Cabinet with the structure of MSA-Pakistan's EBTO", now: `${COUNCIL_POST_IDS.length} posts`, met: null, rule: "Bylaws 7.2.1" }, { label: "At least 70% of the posts filled", now: `${f.filled} of ${COUNCIL_POST_IDS.length}, ${MIN_POSTS} needed`, met: f.filled >= MIN_POSTS, rule: "Bylaws 7.2.1" }],
  };
  if (f.type === "candidate") return { title: "Your way to Temporary LC", note: "The NGA decides with two thirds of the votes. These points show that your council is ready.", list: [members, noc, { label: "Posts filled", now: `${f.filled} of ${COUNCIL_POST_IDS.length}`, met: f.filled >= MIN_POSTS, rule: "Bylaws 7.2.1" }, reports, fees, annual] };
  if (f.type === "temporary") return {
    title: "Your way to Permanent LC", note: since ? `A Temporary LC that is not promoted by ${showPartialDate(addMonths(since, 36))} goes back to Candidate LC.` : "A Temporary LC that is not promoted within three years goes back to Candidate LC.",
    list: [{ label: "Temporary LC for one year", now: from, met: lived(12), rule: "Bylaws 7.2.3" }, reports, { label: "Financially sustainable", now: "The Executive Board decides", met: null, rule: "Bylaws 7.2.3" }, { label: `At least ${TERM_ACTIVITIES} activities held`, now: f.activities === null ? "Not known" : `${f.activities} this term`, met: f.activities === null ? null : f.activities >= TERM_ACTIVITIES, rule: "Bylaws 7.2.3" }, { label: "A team that can be replaced every year", now: `${f.filled} of ${COUNCIL_POST_IDS.length} posts filled`, met: null, rule: "Bylaws 7.2.3" }, fees, annual],
  };
  return { title: "Keep your status and your votes", note: "Three membership reports missed in a row, or three monthly transfers, cost the voting rights. Two NGAs without your council's papers can cost the status.", list: [members, noc, reports, fees, annual, { label: "Posts filled", now: `${f.filled} of ${COUNCIL_POST_IDS.length}`, met: f.filled === COUNCIL_POST_IDS.length, rule: "Bylaws 7.5" }] };
}

/** Whether this id is work that this council may tick off. */
export const mayTick = (type: WorkType, term: string, id: string): boolean => regularWork(type, term).some((r) => r.id === id) || ONCE.some((t) => t.for.includes(type) && id === `${t.id}:${term}`);
export const tickInput = z.object({ id: z.string().max(60), done: z.boolean() });
