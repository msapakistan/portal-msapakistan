/** NEF and NRF: two modules over the same activities. Councils see their own forms, national officials see all. */
import { TRPCError } from "@trpc/server";
import { and, desc, eq, isNotNull } from "drizzle-orm";
import { z } from "zod";
import { activityDetails } from "@shared/activities";
import { MAX_REPORT_FILES, NEF_DAYS, nefDetails, nefInput, nefStage, nrfInput, nrfStage, REPORTABLE, type NefDetails, type NefInput } from "@shared/activityForms";
import { pakistanDay } from "@shared/letterTerms";
import { hasFullAccess, isLocalPosition } from "@shared/officialPositions";
import { activities, activityReports } from "../drizzle/schema.modules";
import { protectedProcedure, router } from "./_core/trpc";
import { logAuditForUser } from "./config/auditService";
import { hasAccess, isModuleEnabled, termEnded } from "./config/modulePermissionService";
import { getDb } from "./db";
import { letterTermFor } from "./services/letterDesignService";
import { councilFor, councilName, listCouncils } from "./services/localCouncilService";
import * as accounts from "./services/memberAccountService";
import { deleteEvidence, evidenceFile, readEvidence, saveEvidence } from "./services/memberEditRequestService";
import { sendNotice } from "./services/memberNoticeService";

type User = NonNullable<ReturnType<typeof accounts.findUserById>>;
type Activity = typeof activities.$inferSelect;
type Report = typeof activityReports.$inferSelect;
type Content = { summary?: string; participants?: number | null; outcomes?: string; impact?: string; feedback?: string; challenges?: string; recommendations?: string; budgetActual?: number | null; files?: Array<{ key: string; name: string }>; note?: string | null; approvedBy?: string; imported?: boolean };

const fail = (code: "BAD_REQUEST" | "FORBIDDEN" | "NOT_FOUND" | "CONFLICT", message: string) => new TRPCError({ code, message });
const id = z.number().int().positive();
const note = z.string().trim().max(3_000);
const database = () => {
  const db = getDb();
  if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "The database is not available. Nothing was saved." });
  return db;
};
const nameOf = (u: User) => u.name?.trim() || "National Office";
const dayOf = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);
const today = () => pakistanDay(new Date());
const daysBetween = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);

const procedure = (area: "nef" | "nrf", level: "view" | "edit") => protectedProcedure.use(({ ctx, next }) => {
  const me = accounts.findUserById(ctx.user!.id) ?? (ctx.user as User);
  if (!hasAccess(me, area, level)) throw fail("FORBIDDEN", `${area.toUpperCase()} is not open to your account.`);
  return next({ ctx: { ...ctx, me } });
});

const office = (u: User) => u.role === "official" && !termEnded(u) ? u.officialPosition ?? null : null;
/** Officials of a council or coordinator institute work on its own forms only. */
const ownCouncil = (u: User): string | null | undefined => {
  const at = u.role === "official" ? u.officialPosition ?? "" : "";
  if (!isLocalPosition(at) && at !== "ci-coordinator") return undefined;
  const c = councilFor(u.localCouncil);
  return c ? councilName(c) : null;
};
/** The VPA decides on both forms; the President and administrators can too. */
const decides = (u: User) => hasFullAccess(u) || u.role === "admin" || office(u) === "vpa";
const budgetRole = (u: User, n: NefDetails | null): "vpf" | "president" | null =>
  !n ? null : !n.vpf && (office(u) === "vpf" || u.role === "superadmin") ? "vpf" : !n.president && hasFullAccess(u) ? "president" : null;

const sees = (u: User, a: Activity): boolean => {
  const own = ownCouncil(u);
  if (own !== undefined) return a.nefSubmittedBy === u.id || (own !== null && activityDetails(a.metadata).localCouncils.includes(own));
  return u.role === "user" || !u.role ? a.nefSubmittedBy === u.id : true;
};
const budgetReady = (a: Activity) => { const n = nefDetails(a.metadata); return !a.budget || !n || Boolean(n.vpf && n.president); };
/** §16.13: reported in a later term than the one it was proposed in. */
export const reportedLate = (a: Pick<Activity, "nefSubmittedAt" | "nrfSubmittedAt" | "metadata">): boolean =>
  Boolean(nefDetails(a.metadata) && a.nefSubmittedAt && a.nrfSubmittedAt && letterTermFor(a.nefSubmittedAt).id !== letterTermFor(a.nrfSubmittedAt).id);

const proposed = () => database().select().from(activities).where(isNotNull(activities.nefSubmittedAt)).orderBy(desc(activities.nefSubmittedAt), desc(activities.id)).limit(5_000);
const reports = () => database().select().from(activityReports).where(eq(activityReports.reportType, "nrf")).orderBy(desc(activityReports.submittedAt), desc(activityReports.id)).limit(5_000);
async function activityFor(u: User, activityId: number): Promise<Activity> {
  const [a] = await database().select().from(activities).where(eq(activities.id, activityId)).limit(1);
  if (!a || !sees(u, a)) throw fail("NOT_FOUND", "This activity is not in the list any more. Reload the page.");
  return a;
}

const ended = (a: Activity) => (dayOf(a.endDate ?? a.startDate) ?? "9999") <= today();
/** Activities imported from before the portal are not asked for a report once half a year has passed. */
const dueReport = (a: Activity) => (REPORTABLE as readonly string[]).includes(a.status) && ended(a)
  && !((a.metadata as { imported?: boolean } | null)?.imported && daysBetween(dayOf(a.endDate ?? a.startDate)!, today()) > 180);

const common = (a: Activity) => ({
  id: a.id, title: a.title, level: a.activityLevel, committee: a.standingCommittee, councils: activityDetails(a.metadata).localCouncils,
  startDate: dayOf(a.startDate), endDate: dayOf(a.endDate ?? a.startDate), term: letterTermFor(a.startDate ?? a.nefSubmittedAt ?? a.createdAt).name,
});

/** Tells the sender when it is a member; officials see it under "Needs your attention". */
const tell = (u: User, to: number | null, title: string, body: string) => void (to && to !== u.id && sendNotice({ name: nameOf(u) }, { title, body, userIds: [to], email: false }));
const log = (u: User, action: string, a: Pick<Activity, "id" | "title">, more: object = {}) =>
  void logAuditForUser(u, action, { category: "admin", entityType: "activity", entityId: a.id, after: { title: a.title, ...more } });

const columns = (i: NefInput, before: Activity | null) => {
  const { objectives, coordinators, budgetUse, localCouncils, sdgs, startDate, endDate, ...rest } = i;
  const old = before && nefDetails(before.metadata), same = before?.budget === i.budget && old?.budgetUse === budgetUse;
  return {
    ...rest, startDate: new Date(`${startDate}T00:00:00Z`), endDate: new Date(`${endDate}T00:00:00Z`), type: before?.type ?? "activity", category: "nef",
    metadata: {
      ...((before?.metadata ?? {}) as object), localCouncils, sdgs, monthOnly: false,
      // A changed budget has to be looked at again.
      nef: { objectives, coordinators, budgetUse, vpf: same ? old?.vpf ?? null : null, president: same ? old?.president ?? null : null, decidedBy: null } satisfies NefDetails,
    },
  };
};

export const nefRouter = router({
  list: procedure("nef", "view").query(async ({ ctx: { me } }) => {
    const own = ownCouncil(me), held = new Map((await reports()).map((r) => [r.activityId, r.status ?? "draft"]));
    return {
      mayPropose: hasAccess(me, "nef", "edit"), mayDecide: decides(me) && hasAccess(me, "nef", "edit"), council: own ?? null, councils: listCouncils().map(councilName),
      forms: (await proposed()).filter((a) => sees(me, a)).map((a) => {
        const sent = pakistanDay(a.nefSubmittedAt!), stage = nefStage(a.status), n = nefDetails(a.metadata);
        return {
          ...common(a), stage, description: a.description ?? "", venue: a.venue ?? "", city: a.city ?? "", mode: a.mode ?? "in_person" as const, maxParticipants: a.maxParticipants, sdgs: activityDetails(a.metadata).sdgs,
          budget: a.budget, details: n, sent, by: n?.reference !== undefined ? null : (a.nefSubmittedBy && accounts.findUserById(a.nefSubmittedBy)?.name) || null, note: a.nefDecisionNotes ?? "", decidedOn: a.nefDecisionAt ? pakistanDay(a.nefDecisionAt) : null,
          answerBy: new Date(Date.parse(sent) + NEF_DAYS * 86_400_000).toISOString().slice(0, 10), noticeDays: a.startDate ? daysBetween(sent, dayOf(a.startDate)!) : null,
          report: held.has(a.id) ? nrfStage(held.get(a.id)!) : dueReport(a) ? "due" as const : null,
          may: {
            edit: hasAccess(me, "nef", "edit") && (stage === "submitted" || stage === "changes") && (a.nefSubmittedBy === me.id || ownCouncil(me) !== undefined || decides(me)),
            decide: stage === "submitted" && decides(me), budget: stage === "submitted" && a.budget ? budgetRole(me, n) : null, budgetReady: budgetReady(a),
          },
        };
      }),
    };
  }),
  save: procedure("nef", "edit").input(z.object({ id: id.nullable(), form: nefInput })).mutation(async ({ ctx: { me }, input }) => {
    const own = ownCouncil(me);
    if (own === null) throw fail("BAD_REQUEST", "Your account has no council yet. Ask the super admin to add it.");
    if (own && !input.form.localCouncils.includes(own)) throw fail("BAD_REQUEST", `Keep ${own} in the list of councils.`);
    if (!own && !input.form.localCouncils.length && input.form.activityLevel === "local") throw fail("BAD_REQUEST", "Choose the council of this local activity.");
    const before = input.id ? await activityFor(me, input.id) : null;
    if (before && !["submitted", "changes"].includes(nefStage(before.status))) throw fail("CONFLICT", "This NEF has been decided already, so it can't be changed here.");
    const row = { ...columns(input.form, before), status: "submitted" as const, nefSubmittedAt: new Date(), nefDecision: null, nefDecisionAt: null };
    if (before) {
      await database().update(activities).set({ ...row, nefSubmittedAt: nefStage(before.status) === "changes" ? new Date() : before.nefSubmittedAt, updatedAt: new Date() }).where(eq(activities.id, before.id));
      log(me, "nef.changed", { id: before.id, title: row.title });
      return { id: before.id };
    }
    const [r] = await database().insert(activities).values({ ...row, nefSubmittedBy: me.id, organizedBy: me.id, createdBy: me.id });
    log(me, "nef.sent", { id: Number(r.insertId), title: row.title });
    return { id: Number(r.insertId) };
  }),
  withdraw: procedure("nef", "edit").input(z.object({ id })).mutation(async ({ ctx: { me }, input }) => {
    const a = await activityFor(me, input.id);
    if (!["submitted", "changes"].includes(nefStage(a.status))) throw fail("CONFLICT", "This NEF has been decided already.");
    await database().update(activities).set({ status: "cancelled", updatedAt: new Date() }).where(eq(activities.id, a.id));
    log(me, "nef.withdrawn", a);
  }),
  /** §16.14: the VPF and the President approve the budget before the VPA approves the activity. */
  approveBudget: procedure("nef", "edit").input(z.object({ id })).mutation(async ({ ctx: { me }, input }) => {
    const a = await activityFor(me, input.id), n = nefDetails(a.metadata) ?? { objectives: "", coordinators: [], budgetUse: "", vpf: null, president: null, decidedBy: null };
    const as = a.budget && nefStage(a.status) === "submitted" ? budgetRole(me, n) : null;
    if (!as) throw fail("FORBIDDEN", "This budget is not waiting for you.");
    const nef = { ...n, [as]: { by: nameOf(me), at: new Date().toISOString() } }, done = Boolean(nef.vpf && nef.president);
    await database().update(activities).set({ metadata: { ...((a.metadata ?? {}) as object), nef }, ...(done ? { budgetApprovedBy: me.id, budgetApprovedAt: new Date() } : {}) }).where(eq(activities.id, a.id));
    log(me, "nef.budget_approved", a, { as, budget: a.budget });
  }),
  decide: procedure("nef", "edit").input(z.object({ id, decision: z.enum(["approved", "changes", "rejected"]), note })).mutation(async ({ ctx: { me }, input }) => {
    if (!decides(me)) throw fail("FORBIDDEN", "The Vice President for Activities decides on an NEF.");
    const a = await activityFor(me, input.id);
    if (nefStage(a.status) !== "submitted") throw fail("CONFLICT", "This NEF is no longer waiting for a decision. Reload the page.");
    if (input.decision !== "approved" && !input.note) throw fail("BAD_REQUEST", "Write the reason, so the council knows what to do.");
    if (input.decision === "approved" && !budgetReady(a)) throw fail("BAD_REQUEST", "The VPF and the National President approve the budget first (bylaws 16.14).");
    const n = nefDetails(a.metadata);
    await database().update(activities).set({
      status: input.decision === "approved" ? "approved" : input.decision === "changes" ? "under_review" : "rejected", nefDecision: { approved: "accepted", changes: "revision_needed", rejected: "rejected" }[input.decision],
      nefDecisionNotes: input.note || null, nefDecisionAt: new Date(), nefApprovedAt: input.decision === "approved" ? new Date() : null, approvedBy: me.id, updatedAt: new Date(),
      ...(n ? { metadata: { ...(a.metadata as object), nef: { ...n, decidedBy: nameOf(me) } } } : {}),
    }).where(eq(activities.id, a.id));
    log(me, `nef.${input.decision}`, a, { note: input.note });
    const words = { approved: "was approved. After it takes place, report it with an NRF", changes: "needs changes", rejected: "was not approved" }[input.decision];
    tell(me, a.nefSubmittedBy, "Your NEF has an answer", `"${a.title}" ${words}.${input.note ? `\n\n${input.note}` : ""}`);
  }),
});

const mayReport = (me: User, a: Activity) => hasAccess(me, "nrf", "edit") && (REPORTABLE as readonly string[]).includes(a.status) && ended(a);

export const nrfRouter = router({
  list: procedure("nrf", "view").query(async ({ ctx: { me } }) => {
    const all = (await database().select().from(activities).limit(10_000)).filter((a) => sees(me, a)), byId = new Map(all.map((a) => [a.id, a]));
    const held = (await reports()).filter((r) => byId.has(r.activityId)), reported = new Set(held.map((r) => r.activityId));
    return {
      mayReview: decides(me) && hasAccess(me, "nrf", "edit"), mayReport: hasAccess(me, "nrf", "edit"),
      due: all.filter((a) => !reported.has(a.id) && dueReport(a))
        .sort((a, b) => Number(b.endDate ?? b.startDate) - Number(a.endDate ?? a.startDate)).map((a) => ({ ...common(a), hasNef: Boolean(a.nefSubmittedAt) })),
      reports: held.map((r) => {
        const a = byId.get(r.activityId)!, c = (r.content ?? {}) as Content, stage = nrfStage(r.status ?? "draft");
        return {
          ...common(a), reportId: r.id, stage, hasNef: Boolean(a.nefSubmittedAt), sent: r.submittedAt ? pakistanDay(r.submittedAt) : null, by: c.imported ? null : (r.submittedBy && accounts.findUserById(r.submittedBy)?.name) || null,
          late: reportedLate(a), budget: a.budget, certificates: Boolean(a.certificateIssued),
          content: { summary: c.summary ?? "", participants: c.participants ?? null, outcomes: c.outcomes ?? "", impact: c.impact ?? "", feedback: c.feedback ?? "", challenges: c.challenges ?? "", recommendations: c.recommendations ?? "", budgetActual: c.budgetActual ?? null, files: c.files ?? [] },
          note: c.note ?? "", approvedBy: c.approvedBy ?? null,
          may: { edit: stage !== "approved" && mayReport(me, a), review: stage === "submitted" && decides(me) },
        };
      }),
    };
  }),
  save: procedure("nrf", "edit").input(z.object({ activityId: id, report: nrfInput, files: z.array(evidenceFile).max(MAX_REPORT_FILES) })).mutation(async ({ ctx: { me }, input }) => {
    const a = await activityFor(me, input.activityId);
    if (!(REPORTABLE as readonly string[]).includes(a.status)) throw fail("BAD_REQUEST", "Only an approved activity can be reported. Send its NEF first.");
    if (!mayReport(me, a)) throw fail("BAD_REQUEST", "An activity is reported after it has ended.");
    const [old] = (await database().select().from(activityReports).where(and(eq(activityReports.activityId, a.id), eq(activityReports.reportType, "nrf"))).limit(1)) as Report[];
    if (old?.status === "approved") throw fail("CONFLICT", "This report has been approved already.");
    const { keep, ...fields } = input.report, before = ((old?.content ?? {}) as Content).files ?? [], kept = before.filter((f) => keep.includes(f.key));
    if (kept.length + input.files.length > MAX_REPORT_FILES) throw fail("BAD_REQUEST", `Attach at most ${MAX_REPORT_FILES} files.`);
    const content = { ...fields, files: [...kept, ...(await saveEvidence(input.files))] }, row = { content, submittedBy: me.id, submittedAt: new Date(), status: "submitted" as const };
    await database().transaction(async (tx) => {
      if (old) await tx.update(activityReports).set(row).where(eq(activityReports.id, old.id));
      else await tx.insert(activityReports).values({ ...row, activityId: a.id, reportType: "nrf" });
      // The first day it was reported counts for the term, not the day of a correction.
      await tx.update(activities).set({ status: "reporting", nrfSubmittedAt: a.nrfSubmittedAt ?? new Date(), nrfSubmittedBy: me.id, actualCost: fields.budgetActual, updatedAt: new Date() }).where(eq(activities.id, a.id));
    });
    await deleteEvidence(before.filter((f) => !kept.includes(f)));
    log(me, old ? "nrf.changed" : "nrf.sent", a);
  }),
  review: procedure("nrf", "edit").input(z.object({ reportId: id, decision: z.enum(["approved", "changes"]), note })).mutation(async ({ ctx: { me }, input }) => {
    if (!decides(me)) throw fail("FORBIDDEN", "The Vice President for Activities reviews an NRF.");
    const [r] = await database().select().from(activityReports).where(eq(activityReports.id, input.reportId)).limit(1);
    if (!r || r.status !== "submitted") throw fail("CONFLICT", "This report is no longer waiting for a review. Reload the page.");
    if (input.decision === "changes" && !input.note) throw fail("BAD_REQUEST", "Write what has to change.");
    const a = await activityFor(me, r.activityId), ok = input.decision === "approved";
    await database().transaction(async (tx) => {
      await tx.update(activityReports).set({ status: ok ? "approved" : "draft", content: { ...(r.content as object), note: input.note || null, ...(ok ? { approvedBy: nameOf(me) } : {}) } }).where(eq(activityReports.id, r.id));
      if (ok) await tx.update(activities).set({ status: "completed", nrfApprovedAt: new Date(), updatedAt: new Date() }).where(eq(activities.id, a.id));
    });
    log(me, ok ? "nrf.approved" : "nrf.changes_asked", a, { note: input.note });
    tell(me, r.submittedBy, "Your NRF has an answer", `The report of "${a.title}" ${ok ? "was approved" : "needs changes"}.${input.note ? `\n\n${input.note}` : ""}`);
  }),
  file: procedure("nrf", "view").input(z.object({ reportId: id, key: z.string().max(80) })).query(async ({ ctx: { me }, input }) => {
    const [r] = await database().select().from(activityReports).where(eq(activityReports.id, input.reportId)).limit(1);
    if (r) await activityFor(me, r.activityId);
    const known = ((r?.content ?? {}) as Content).files?.some((f) => f.key === input.key), data = known ? await readEvidence(input.key) : null;
    if (!data) throw fail("NOT_FOUND", "This file is no longer available.");
    return data;
  }),
});

/** What waits on this official in either module, for the home page. */
export async function formsWaiting(user: { id: number }): Promise<Array<{ key: string; label: string; count: number; detail: string; path: string; urgent?: boolean }>> {
  const me = accounts.findUserById(user.id);
  if (!me || !getDb()) return [];
  const out = [], own = ownCouncil(me) !== undefined;
  if (isModuleEnabled("nef") && hasAccess(me, "nef", "edit")) {
    const mine = (await proposed()).filter((a) => sees(me, a)), open = mine.filter((a) => a.status === "submitted");
    const toDecide = decides(me) ? open.filter(budgetReady) : [], late = toDecide.filter((a) => daysBetween(pakistanDay(a.nefSubmittedAt!), today()) > NEF_DAYS).length;
    out.push({ key: "nef", label: "NEFs to decide", count: toDecide.length, detail: late ? `${late} waiting for more than ${NEF_DAYS} days` : "Activities proposed by councils and national officials", path: "/admin/nef?stage=submitted", urgent: late > 0 });
    out.push({ key: "nef-budget", label: "Activity budgets to approve", count: open.filter((a) => a.budget && budgetRole(me, nefDetails(a.metadata))).length, detail: "Needed before the activity can be approved", path: "/admin/nef?stage=submitted" });
    if (own) out.push({ key: "nef-changes", label: "NEFs to correct", count: mine.filter((a) => a.status === "under_review").length, detail: "The VPA asked for changes", path: "/admin/nef?stage=changes" });
  }
  if (isModuleEnabled("nrf") && hasAccess(me, "nrf", "edit")) {
    const held = new Map((await reports()).map((r) => [r.activityId, r.status]));
    if (decides(me)) out.push({ key: "nrf", label: "NRFs to review", count: Array.from(held.values()).filter((s) => s === "submitted").length, detail: "Certificates can follow once approved", path: "/admin/nrf?stage=submitted" });
    if (own) {
      const all = (await database().select().from(activities).limit(10_000)).filter((a) => sees(me, a) && dueReport(a));
      out.push({ key: "nrf-due", label: "Activities to report", count: all.filter((a) => !held.has(a.id) || held.get(a.id) === "draft").length, detail: "Held, but without an approved NRF", path: "/admin/nrf?stage=due" });
    }
  }
  return out;
}
