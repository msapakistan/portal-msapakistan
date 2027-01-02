/** The reports the bylaws ask for, who writes them and when they are due (Annex 1, bylaws 11 and 15). */
import { z } from "zod";
import { addDays } from "./departures";

type Every = "month" | "two-months" | "quarter" | "term";
type Section = { id: string; label: string; hint: string };
export type ReportType = { label: string; rule: string; /** Positions, or the board of every council. */ by: string[] | "council"; every: Every; /** Days after the period ends, or before the NGA. */ days: number; sections: Section[] };
const s = (id: string, label: string, hint: string): Section => ({ id, label, hint });
const EB = ["president", "vpi", "vpe", "vpa", "vpcb", "vpm", "vpf", "vpprc"], TO = ["npo", "norp", "nora", "nome", "nore", "neo", "nowa"];
const NEXT = s("next", "Plan for the next period", "What you will do next, and by when"), HELP = s("help", "Problems and support needed", "What did not work and who can help");
const MONEY = [s("income", "Income", "Each source with its amount in PKR"), s("expenses", "Expenses", "Each item with its amount in PKR"), s("balance", "Account balance", "Balance at the end of the period"), s("debts", "Debts and obligations", "What is still to be paid or received")];

export const REPORT_TYPES = {
  "ebto-month": { label: "Monthly report of an EBTO member", rule: "Annex 1.21", by: [...EB, ...TO], every: "month", days: 2, sections: [s("done", "Work done", "What you did this month"), s("meetings", "Meetings and contacts", "Meetings held or attended, and with whom"), HELP, NEXT] },
  "ebto-term": { label: "Annual report of an EBTO member", rule: "Annex 1.18", by: [...EB, ...TO], every: "term", days: 21, sections: [s("goals", "Goals and plan of action", "What you set out to do"), s("done", "What was achieved", "Results, with numbers where you have them"), s("open", "What was not achieved", "And why"), s("advice", "Advice for the next official", "What they should know and continue")] },
  "supco-term": { label: "Annual report of the Supervising Council", rule: "Annex 1.16", by: ["supco"], every: "term", days: 14, sections: [s("done", "Supervision and advice", "What the council oversaw"), s("cases", "Cases and decisions", "Without names where a case is confidential"), s("advice", "Recommendations", "For the NGA and the next council")] },
  "lc-members": { label: "Membership report of a council", rule: "Annex 1.15", by: "council", every: "two-months", days: 7, sections: [s("changes", "Changes in the membership", "Who left or graduated, and lists still to be corrected"), s("fees", "Membership fees", "Collected and transferred, with dates"), HELP] },
  "lc-term": { label: "Annual report of a council", rule: "Annex 1.12", by: "council", every: "term", days: 14, sections: [s("board", "Board and team", "Changes in the year"), s("done", "Activities and results", "The most important ones, and what came of them"), s("money", "Finances", "Income, expenses and balance"), HELP, NEXT] },
  "finance-month": { label: "Monthly financial report", rule: "Annex 1.25", by: ["vpf"], every: "month", days: 7, sections: MONEY },
  "finance-quarter": { label: "Quarterly financial report", rule: "Bylaws 15.3.1", by: ["vpf"], every: "quarter", days: 14, sections: [...MONEY, s("priorities", "Financial priorities", "Compared with the budget, with the councils' input")] },
  "finance-term": { label: "Annual financial report", rule: "Annex 1.20 and bylaws 11.8.7", by: ["vpf"], every: "term", days: 14, sections: [...MONEY, s("audit", "Audit", "Who reviewed the accounts and what they found")] },
  "taskforce-term": { label: "Report of the Financial Task Force", rule: "Finance guidelines 1.4", by: ["president"], every: "term", days: 14, sections: [s("checked", "What was checked", "Accounts, receipts and the cash register, with dates"), s("found", "What was found", "Differences, missing receipts, and how they were settled"), s("advice", "Recommendations", "For the NGA and the next term")] },
  "status-term": { label: "Report on councils' change of status", rule: "Annex 1.17", by: ["vpi"], every: "term", days: 7, sections: [s("applied", "Applications", "Each council, its present status and the one it applies for"), s("met", "Conditions met", "For each council, against bylaws 7"), s("advice", "Recommendation", "For each council")] },
  "policy-term": { label: "Report on policy statements", rule: "Annex 1.19", by: ["vpe"], every: "term", days: 14, sections: [s("inforce", "Policy statements in force", "Title and year"), s("done", "What was done with them", "Campaigns, meetings, publications"), s("advice", "Changes proposed", "New, amended or expired statements")] },
  "impact-term": { label: "Annual activities impact report", rule: "Bylaws 11.5.14", by: ["vpa"], every: "term", days: 14, sections: [s("impact", "Impact", "What changed because of the activities"), s("committees", "Standing committees", "One paragraph for each"), s("advice", "Lessons and recommendations", "For the next term")] },
} as const satisfies Record<string, ReportType>;
export type ReportKey = keyof typeof REPORT_TYPES;
export const REPORT_KEYS = Object.keys(REPORT_TYPES) as [ReportKey, ...ReportKey[]];
export const reportType = (k: ReportKey): ReportType => REPORT_TYPES[k];

export type Period = { key: string; label: string; from: string; to: string; due: string | null };
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const SPAN = { month: 1, "two-months": 2, quarter: 3, term: 12 };
const iso = (y: number, m: number) => new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 10);
/** The portal asks for reports from this month on; earlier ones were not handed in here. */
export const FIRST_MONTH = "2027-01-01";

/** The periods of the term that runs on `today`, from 1 October; the last one is the one still running. */
export function periodsOf(every: Every, days: number, today: string, nga: string | null): Period[] {
  const y = Number(today.slice(0, 4)) - (Number(today.slice(5, 7)) < 10 ? 1 : 0), list: Period[] = [], n = SPAN[every];
  if (every === "term") return [{ key: `${y}-${String(y + 1).slice(2)}`, label: `Term ${y}-${String(y + 1).slice(2)}`, from: iso(y, 9), to: iso(y + 1, 9), due: nga && nga >= iso(y, 9) ? addDays(nga, -days) : null }];
  for (let i = 0; i < 12; i += n) {
    const from = iso(y, 9 + i), to = iso(y, 9 + i + n);
    if (from > today) break;
    const a = new Date(from), b = new Date(Date.parse(to) - 86_400_000);
    const label = n === 1 ? `${MONTHS[a.getUTCMonth()]} ${a.getUTCFullYear()}` : `${MONTHS[a.getUTCMonth()]}${a.getUTCFullYear() === b.getUTCFullYear() ? "" : ` ${a.getUTCFullYear()}`} to ${MONTHS[b.getUTCMonth()]} ${b.getUTCFullYear()}`;
    if (to > FIRST_MONTH) list.push({ key: from.slice(0, 7), label, from, to, due: addDays(to, days - 1) });
  }
  return list;
}
export type Standing = "sent" | "draft" | "back" | "open" | "late";
export const STANDING: Record<Standing, string> = { sent: "Handed in", draft: "Draft", back: "Sent back to you", open: "To write", late: "Overdue" };
export const standing = (r: { state: "draft" | "sent" | "back" } | undefined, due: string | null, today: string): Standing => (r?.state === "sent" ? "sent" : r?.state === "back" ? "back" : due && due < today ? "late" : r ? "draft" : "open");

export const reportInput = z.object({ type: z.enum(REPORT_KEYS), period: z.string().regex(/^\d{4}-\d{2}$/), text: z.record(z.string().max(20), z.string().max(10_000)), send: z.boolean() });
