/** Reports the bylaws ask for: officials and councils write them, every official reads them once handed in. */
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { canStartEdit, isCouncilBoard } from "@shared/councilAccess";
import { COUNCIL_DOCUMENTS, isNationalOfficial, showPartialDate } from "@shared/councilProfile";
import { pakistanDay } from "@shared/letterTerms";
import { inOffice } from "@shared/registry";
import { periodsOf, REPORT_KEYS, REPORT_TYPES, reportInput, reportType, standing, type Period, type ReportKey } from "@shared/reports";
import { officialProcedure, router } from "./_core/trpc";
import { activityRows } from "./activityReportRouter";
import { logAuditForUser } from "./config/auditService";
import { nameOf, positionOf, today } from "./registryRouter";
import { councilDocuments, councilFor, councilName, councilProfile, councilTest, listCouncils } from "./services/localCouncilService";
import * as accounts from "./services/memberAccountService";
import { deleteEvidence, evidenceFile, readEvidence, saveEvidence } from "./services/memberEditRequestService";
import { openAssembly } from "./services/ngaDelegationService";
import { findReport, listReports, putReport, renderReport, type Report } from "./services/reportService";

type User = NonNullable<ReturnType<typeof accounts.findUserById>>;
/** Who a report belongs to: a council, one official, or the Supervising Council together. */
type Desk = { owner: string; title: string; types: ReportKey[]; sends: boolean; /** First day in office: nothing is asked for from before it. */ since?: string };
const fail = (code: "BAD_REQUEST" | "FORBIDDEN" | "NOT_FOUND" | "CONFLICT", message: string) => new TRPCError({ code, message });
const id = z.number().int().positive();
const HELD = ["completed", "reporting", "evaluation"];
const MAX_FILES = 5;

const signedIn = officialProcedure.use(({ ctx, next }) => {
  const me = accounts.findUserById(ctx.user!.id);
  if (!me || !(inOffice(me) || me.role === "superadmin")) throw fail("FORBIDDEN", "Reports are for officials in office.");
  return next({ ctx: { ...ctx, me } });
});
const typesOf = (position: string | null | undefined) => REPORT_KEYS.filter((k) => { const by = reportType(k).by; return by !== "council" && by.includes(position ?? ""); });
const COUNCIL_TYPES = REPORT_KEYS.filter((k) => reportType(k).by === "council");

/** Annex 1 asks Local Councils and Coordinator Institutes for reports, not Observer Institutes. */
const reports = (institute: string) => !["observer", "suspended", "closed"].includes(councilProfile(institute).status);
function deskOf(me: User): Desk | null {
  if (isCouncilBoard(me)) { const c = councilFor(me.localCouncil); return c && reports(c.institute) ? { owner: `c:${c.institute}`, title: councilName(c), types: COUNCIL_TYPES, sends: canStartEdit(me) } : null; }
  const types = inOffice(me) ? typesOf(me.officialPosition) : [];
  return types.length ? { owner: me.officialPosition === "supco" ? "supco" : `u:${me.id}`, title: me.officialPosition === "supco" ? "Supervising Council" : positionOf(me), types, sends: true, since: me.termStart && me.officialPosition !== "supco" ? pakistanDay(new Date(me.termStart)) : undefined } : null;
}
/** The day of the coming NGA; annual reports are due before it. */
const nga = () => { const s = openAssembly(); return s && (s.kind ?? "nga") === "nga" && /^\d{4}-\d{2}-\d{2}/.test(s.scheduledFor) ? s.scheduledFor.slice(0, 10) : null; };
const periods = (k: ReportKey, desk?: Desk): Period[] => periodsOf(reportType(k).every, reportType(k).days, today(), nga()).filter((p) => !desk?.since || p.to > desk.since);
/** Back to its writer: the office it was written for, or the Secretary General. */
const mayReturn = (me: User, r: Report) => me.role === "superadmin" || (inOffice(me) && (["president", "vpm"].includes(me.officialPosition ?? "") || (r.owner.startsWith("c:") && me.officialPosition === "vpi")) && deskOf(me)?.owner !== r.owner);
const log = (me: User, action: string, r: Report) => void logAuditForUser(me, `reports.${action}`, { category: "governance", entityType: "bylaw_report", entityId: r.id, after: { type: r.type, period: r.period, owner: r.owner } });
const stamp = (me: User, what: string) => ({ at: new Date().toISOString(), by: `${nameOf(me)}, ${positionOf(me)}`, what });

/** What the portal already knows about a council in this period. */
async function figuresFor(owner: string, p: Period): Promise<Array<[string, string]>> {
  if (!owner.startsWith("c:")) return [];
  const institute = owner.slice(2), ours = councilTest(institute), members = accounts.membersWithCouncil().filter((m) => ours(m.localCouncil));
  const joined = members.filter((m) => { const d = pakistanDay(m.joined); return d >= p.from && d < p.to; }).length;
  const council = councilFor(institute), name = council ? councilName(council) : "";
  const held = await activityRows().then((rows) => rows.filter((a) => a.councils.includes(name) && a.on && a.on >= p.from && a.on < p.to && HELD.includes(a.status)).length, () => null);
  const papers = councilDocuments(institute).filter((d) => d.on && d.on.padEnd(10, "-01") >= p.from && d.on < p.to);
  return [["Members on the list", String(members.length)], ["Active members", String(members.filter((m) => m.status === "Active").length)], ["New members in this period", String(joined)], ...(held === null ? [] : [["Activities held in this period", String(held)] as [string, string]]),
    ...(papers.length ? [["Letters and papers of the college in this period", papers.map((d) => `${d.title || COUNCIL_DOCUMENTS[d.type]}, ${showPartialDate(d.on)}`).join("; ").slice(0, 1000)] as [string, string]] : [])];
}

const termOf = (period: string) => { const [y, m] = period.split("-").map(Number), from = m > 12 || m >= 10 ? y : y - 1; return `${from}-${String(from + 1).slice(2)}`; };
const ended = (p: Period) => Boolean(p.due && p.due < today());
/** Annex 2.6: three membership reports in a row not handed in. */
const missedInRow = (owner: string) => { let n = 0; for (const p of periods("lc-members").filter(ended).reverse()) { if (findReport(owner, "lc-members", p.key)?.state === "sent") break; n++; } return n; };

/** A council's own reports of this term, for its work to do. */
export const councilReports = (institute: string) => COUNCIL_TYPES.flatMap((type) => periods(type).map((p) => ({ key: `${type}:${p.key}`, type: type as "lc-members" | "lc-term", label: p.label, due: p.due, running: p.to > today(), state: standing(findReport(`c:${institute}`, type, p.key), p.due, today()) })));
/** The day of the coming NGA, when it is set. */
export const ngaDay = nga;

function overdue() {
  const desks: Desk[] = [
    ...listCouncils().filter((c) => reports(c.institute)).map((c) => ({ owner: `c:${c.institute}`, title: councilName(c), types: COUNCIL_TYPES, sends: true })),
    ...accounts.nationalOfficialAccounts().flatMap((a) => { const u = accounts.findUserById(a.id), d = u && u.officialPosition !== "supco" ? deskOf(u) : null; return d ? [{ ...d, title: `${nameOf(u!)}, ${d.title}` }] : []; }),
    { owner: "supco", title: "Supervising Council", types: ["supco-term"], sends: true },
  ];
  return desks.flatMap((d) => {
    const late = d.types.flatMap((k) => periods(k, d).filter((p) => standing(findReport(d.owner, k, p.key), p.due, today()) === "late").map((p) => ({ type: k, label: p.label, due: p.due! })));
    return late.length ? [{ owner: d.owner, title: d.title, council: d.owner.startsWith("c:"), late, atRisk: d.owner.startsWith("c:") && missedInRow(d.owner) >= 3 }] : [];
  }).sort((a, b) => Number(b.atRisk) - Number(a.atRisk));
}
/** Reports this person still has to hand in now, for the home page. */
export function reportsWaiting(userId: number): { count: number; late: number } {
  const me = accounts.findUserById(userId), desk = me ? deskOf(me) : null;
  const list = desk ? desk.types.flatMap((k) => periods(k, desk).filter((p) => p.to <= today() || (p.due && p.due <= today())).map((p) => standing(findReport(desk.owner, k, p.key), p.due, today()))).filter((s) => s !== "sent") : [];
  return { count: list.length, late: list.filter((s) => s === "late").length };
}

const find = (n: number) => { const r = listReports().find((x) => x.id === n); if (!r) throw fail("NOT_FOUND", "This report is no longer there."); return r; };
const mayRead = (me: User, r: Report) => r.state === "sent" || deskOf(me)?.owner === r.owner;
const own = (me: User, type: ReportKey, key: string) => {
  const desk = deskOf(me), p = desk?.types.includes(type) ? periods(type, desk!).find((x) => x.key === key) : undefined;
  if (!desk || !p) throw fail("FORBIDDEN", "This report is not yours to write, or its period has not started.");
  return { desk, p, now: findReport(desk.owner, type, key) };
};

export const reportRouter = router({
  home: signedIn.query(({ ctx: { me } }) => {
    const desk = deskOf(me), day = today();
    return {
      today: day, nga: nga(), desk: desk && { title: desk.title, sends: desk.sends, council: desk.owner.startsWith("c:") },
      mine: desk ? desk.types.flatMap((type) => periods(type, desk).map((p) => { const r = findReport(desk.owner, type, p.key); return { type, period: p.key, label: p.label, due: p.due, running: p.to > day, id: r?.id ?? null, state: standing(r, p.due, day), back: r?.state === "back" ? (r.log[r.log.length - 1]?.what ?? "") : "" }; })) : [],
      sent: listReports().filter((r) => r.state === "sent").map((r) => ({ id: r.id, type: r.type, label: r.label, term: termOf(r.period), title: r.title, by: r.by, council: r.owner.startsWith("c:"), sentOn: r.sentOn!, late: Boolean(r.due && r.sentOn! > r.due) })).sort((a, b) => b.sentOn.localeCompare(a.sentOn) || b.id - a.id),
      overdue: isNationalOfficial(me) || me.role === "superadmin" ? overdue() : null,
    };
  }),
  open: signedIn.input(reportInput.pick({ type: true, period: true })).query(async ({ ctx: { me }, input }) => {
    const { desk, p, now } = own(me, input.type, input.period);
    return { label: p.label, due: p.due, state: now?.state ?? null, text: now?.text ?? {}, files: now?.files.map((f) => f.name) ?? [], figures: now?.state === "sent" ? now.figures : await figuresFor(desk.owner, p), log: now?.log ?? [], sends: desk.sends };
  }),
  save: signedIn.input(reportInput.extend({ files: z.array(evidenceFile).max(MAX_FILES).default([]), drop: z.array(z.number().int().min(0)).default([]) })).mutation(async ({ ctx: { me }, input }) => {
    const { desk, p, now } = own(me, input.type, input.period), t = reportType(input.type);
    if (now?.state === "sent") throw fail("CONFLICT", "This report was already handed in.");
    if (input.send && !desk.sends) throw fail("FORBIDDEN", "Your council's President or Coordinator hands the report in. Save it as a draft for them.");
    if (input.send && t.every !== "term" && p.to > today()) throw fail("BAD_REQUEST", `${p.label} has not ended yet. Save a draft and hand it in afterwards.`);
    const text = Object.fromEntries(t.sections.map((s) => [s.id, (input.text[s.id] ?? "").trim()]));
    if (input.send && !text[t.sections[0].id]) throw fail("BAD_REQUEST", `Fill in "${t.sections[0].label}" before you hand the report in.`);
    const gone = now?.files.filter((_, i) => input.drop.includes(i)) ?? [], kept = now?.files.filter((_, i) => !input.drop.includes(i)) ?? [];
    if (kept.length + input.files.length > MAX_FILES) throw fail("BAD_REQUEST", `A report takes up to ${MAX_FILES} files.`);
    const added = input.files.length ? await saveEvidence(input.files) : [], figures = await figuresFor(desk.owner, p);
    if (findReport(desk.owner, input.type, input.period)?.state === "sent") { await deleteEvidence(added); throw fail("CONFLICT", "This report was already handed in."); }
    const r = putReport({ id: now?.id, type: input.type, period: p.key, label: p.label, owner: desk.owner, title: desk.title, text, figures, files: [...kept, ...added], state: input.send ? "sent" : now?.state === "back" ? "back" : "draft", by: nameOf(me), sentOn: input.send ? today() : null, due: p.due, log: [...(now?.log ?? []), ...(input.send ? [stamp(me, "Handed in")] : [])] });
    await deleteEvidence(gone);
    if (input.send) log(me, "sent", r);
    return { id: r.id };
  }),
  read: signedIn.input(z.object({ id })).query(({ ctx: { me }, input }) => {
    const r = find(input.id);
    if (!mayRead(me, r)) throw fail("FORBIDDEN", "This report was not handed in yet.");
    return { ...r, files: r.files.map((f) => f.name), mayReturn: r.state === "sent" && mayReturn(me, r) };
  }),
  pdf: signedIn.input(z.object({ id })).mutation(async ({ ctx: { me }, input }) => {
    const r = find(input.id);
    if (!mayRead(me, r)) throw fail("FORBIDDEN", "This report was not handed in yet.");
    return `data:application/pdf;base64,${(await renderReport(r)).toString("base64")}`;
  }),
  file: signedIn.input(z.object({ id, index: z.number().int().min(0) })).mutation(async ({ ctx: { me }, input }) => {
    const r = find(input.id), f = r.files[input.index];
    if (!mayRead(me, r)) throw fail("FORBIDDEN", "This report was not handed in yet.");
    const data = f && (await readEvidence(f.key));
    if (!data) throw fail("NOT_FOUND", "This file is no longer there.");
    return data;
  }),
  sendBack: signedIn.input(z.object({ id, note: z.string().trim().min(5, "Write what has to be corrected").max(1000) })).mutation(({ ctx: { me }, input }) => {
    const r = find(input.id);
    if (r.state !== "sent" || !mayReturn(me, r)) throw fail("FORBIDDEN", "You can't send this report back.");
    log(me, "returned", putReport({ ...r, state: "back", sentOn: null, log: [...r.log, stamp(me, input.note)] }));
  }),
});
