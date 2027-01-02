/** The page of one partner: its MOUs, letters and emails, and what was done together. */
import { inArray, like, or } from "drizzle-orm";
import { z } from "zod";
import { escapeMarks } from "@shared/letterText";
import { paperInput, pdfFile, programKey, programRef, renewalMail, seesAll, type Partner, type Program, type ProgramRef } from "@shared/registry";
import { activities, activityReports, events, projects } from "../drizzle/schema.modules";
import { trainingCourses } from "../drizzle/schema.platform";
import { router } from "./_core/trpc";
import { logAuditForUser } from "./config/auditService";
import { getDb } from "./db";
import { fail, mine, nameOf, official, partnerships, positionOf, row, sees, today } from "./registryRouter";
import { deleteEvidence, evidenceFile, readEvidence, saveEvidence } from "./services/memberEditRequestService";
import { sendOfficialMail } from "./services/emailService";
import { closeLetterhead, drawLetterText, INK, NAVY, openLetterhead, SOFT, WIDTH, X } from "./services/letterhead";
import * as store from "./services/registryService";

const id = z.number().int().positive();
const MAX_PAPERS = 300;
const day = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);
const find = (partnerId: number): Partner => {
  const p = store.findPartner(partnerId);
  if (!p) throw fail("NOT_FOUND", "This partner was removed. Go back to the list.");
  return p;
};
const reads = official.use(({ ctx, next }) => {
  if (!seesAll(ctx.me) && !mine(ctx.me).includes("mou")) throw fail("FORBIDDEN", "Your position can't open partners.");
  return next({ ctx });
});
const log = (me: Parameters<typeof nameOf>[0], action: string, p: Partner, more: object = {}) =>
  void logAuditForUser(me, `partner.${action}`, { category: "admin", entityType: "partner", entityId: p.id, after: { name: p.name, ...more } });

/** What was sent, as a page to keep with the partner. */
async function mailPage(m: { from: string; to: string; subject: string; body: string; attached: string | null }): Promise<string> {
  const { doc, finished, room } = openLetterhead(m.subject, "Email to a partner");
  doc.font("text").fontSize(9.5).fillColor(SOFT).text([`Email sent on ${today()}`, `From: ${m.from}`, `To: ${m.to}`, m.attached && `Attached: ${m.attached}`].filter(Boolean).join("\n"), X, 124, { width: WIDTH }).moveDown(1);
  doc.font("head").fontSize(14).fillColor(NAVY).text(m.subject, { width: WIDTH }).moveDown(0.7).fillColor(INK);
  drawLetterText(doc, escapeMarks(m.body), room);
  closeLetterhead(doc, null, null);
  return store.pdfUrl(await finished);
}

const pattern = (text: string) => `%${text.replace(/[\\%_]/g, "\\$&")}%`;
/** Activities, events, projects and trainings that name something, newest first. */
async function programsNaming(text: string): Promise<Program[]> {
  const db = getDb();
  if (!db || text.trim().length < 3) return [];
  const t = pattern(text.trim());
  const reported = (await db.select({ id: activityReports.activityId }).from(activityReports).where(like(activityReports.content, t)).limit(100)).map((r) => r.id);
  const [a, e, p, c] = await Promise.all([
    db.select({ id: activities.id, title: activities.title, on: activities.startDate }).from(activities).where(or(like(activities.title, t), like(activities.description, t), ...(reported.length ? [inArray(activities.id, reported)] : []))).limit(100),
    db.select({ id: events.id, title: events.title, on: events.startDate }).from(events).where(or(like(events.title, t), like(events.description, t))).limit(100),
    db.select({ id: projects.id, title: projects.title, on: projects.startDate }).from(projects).where(or(like(projects.title, t), like(projects.description, t))).limit(100),
    db.select({ id: trainingCourses.id, title: trainingCourses.title, on: trainingCourses.createdAt }).from(trainingCourses).where(or(like(trainingCourses.title, t), like(trainingCourses.description, t))).limit(100),
  ]);
  const as = (kind: ProgramRef["kind"], rows: Array<{ id: number; title: string; on: Date | null }>): Program[] => rows.map((r) => ({ kind, id: r.id, title: r.title, on: day(r.on) }));
  return [...as("activity", a), ...as("event", e), ...as("project", p), ...as("training", c)].sort((x, y) => (y.on ?? "").localeCompare(x.on ?? ""));
}
async function programsNow(refs: ProgramRef[]): Promise<Program[]> {
  const db = getDb();
  if (!db) return [];
  const ids = (kind: ProgramRef["kind"]) => refs.filter((r) => r.kind === kind).map((r) => r.id);
  const read = async (kind: ProgramRef["kind"], list: number[]): Promise<Program[]> => {
    if (!list.length) return [];
    const rows = kind === "activity" ? await db.select({ id: activities.id, title: activities.title, on: activities.startDate }).from(activities).where(inArray(activities.id, list))
      : kind === "event" ? await db.select({ id: events.id, title: events.title, on: events.startDate }).from(events).where(inArray(events.id, list))
      : kind === "project" ? await db.select({ id: projects.id, title: projects.title, on: projects.startDate }).from(projects).where(inArray(projects.id, list))
      : await db.select({ id: trainingCourses.id, title: trainingCourses.title, on: trainingCourses.createdAt }).from(trainingCourses).where(inArray(trainingCourses.id, list));
    return rows.map((r) => ({ kind, id: r.id, title: r.title, on: day(r.on) }));
  };
  return (await Promise.all((["activity", "event", "project", "training"] as const).map((k) => read(k, ids(k))))).flat();
}

export const partnerRouter = router({
  page: reads.input(z.object({ id })).query(async ({ ctx: { me }, input }) => {
    const { papers = [], programs = [], notOurs = [], ...p } = find(input.id);
    const documents = store.listDocuments().filter((d) => d.partnerId === p.id && (d.status !== "draft" || sees(d, me))).map((d) => ({ ...row(d, me), opens: sees(d, me), hasCopy: Boolean(d.copy), contact: d.signers.find((s) => s.as === "contact")?.name ?? null }));
    const known = new Set([...programs.map(programKey), ...notOurs]), live = new Map((await programsNow(programs)).map((x) => [programKey(x), x]));
    const mayEdit = mine(me).includes("mou");
    return {
      ...p, mayEdit, today: today(), documents, me: { name: nameOf(me), position: positionOf(me) },
      papers: papers.map(({ key: _key, ...x }) => x).sort((a, b) => b.on.localeCompare(a.on) || b.id - a.id),
      // A program that was deleted since keeps the title it had.
      programs: programs.map((x) => live.get(programKey(x)) ?? x),
      found: mayEdit ? (await programsNaming(p.name)).filter((x) => !known.has(programKey(x))).slice(0, 50) : [],
    };
  }),
  search: partnerships.input(z.object({ id, text: z.string().trim().min(3).max(100) })).query(async ({ input }) => {
    const known = new Set((find(input.id).programs ?? []).map(programKey));
    return (await programsNaming(input.text)).filter((x) => !known.has(programKey(x))).slice(0, 30);
  }),
  addPrograms: partnerships.input(z.object({ id, programs: z.array(programRef).min(1).max(100) })).mutation(async ({ ctx: { me }, input }) => {
    const rows = await programsNow(input.programs), p = find(input.id);
    if (!rows.length) throw fail("NOT_FOUND", "These are no longer in the portal. Reload the page.");
    const keys = new Set(rows.map(programKey));
    store.updatePartner(p.id, { programs: [...(p.programs ?? []).filter((x) => !keys.has(programKey(x))), ...rows], notOurs: (p.notOurs ?? []).filter((k) => !keys.has(k)) });
    log(me, "programs_added", p, { programs: rows.map((r) => r.title) });
  }),
  /** Takes a program off the page, and doesn't suggest it again. */
  dropProgram: partnerships.input(z.object({ id, program: programRef })).mutation(({ ctx: { me }, input }) => {
    const p = find(input.id), key = programKey(input.program);
    store.updatePartner(p.id, { programs: (p.programs ?? []).filter((x) => programKey(x) !== key), notOurs: Array.from(new Set([...(p.notOurs ?? []), key])) });
    log(me, "program_removed", p, { program: key });
  }),
  addEvent: partnerships.input(z.object({ id, event: z.object({ on: paperInput.shape.on, text: z.string().trim().min(3, "Write what happened").max(500) }) })).mutation(({ ctx: { me }, input }) => {
    const p = find(input.id);
    if (p.history.length >= 200) throw fail("BAD_REQUEST", "This partner already has 200 events written by hand.");
    store.updatePartner(p.id, { history: [...p.history, input.event].sort((a, b) => b.on.localeCompare(a.on)) });
    log(me, "event_added", p, input.event);
  }),
  removeEvent: partnerships.input(z.object({ id, event: z.object({ on: z.string(), text: z.string() }) })).mutation(({ ctx: { me }, input }) => {
    const p = find(input.id), at = p.history.findIndex((h) => h.on === input.event.on && h.text === input.event.text);
    if (at < 0) throw fail("NOT_FOUND", "This event was removed already.");
    store.updatePartner(p.id, { history: p.history.filter((_, i) => i !== at) });
    log(me, "event_removed", p, input.event);
  }),
  addPaper: partnerships.input(z.object({ id, paper: paperInput, file: z.union([pdfFile, evidenceFile]) })).mutation(async ({ ctx: { me }, input }) => {
    if ((find(input.id).papers?.length ?? 0) >= MAX_PAPERS) throw fail("BAD_REQUEST", `A partner keeps at most ${MAX_PAPERS} letters and emails.`);
    const [file] = await saveEvidence([input.file]);
    const p = find(input.id);
    store.updatePartner(p.id, { papers: [...(p.papers ?? []), { ...input.paper, id: store.newId(), key: file.key, name: file.name, by: nameOf(me), at: new Date().toISOString() }] });
    log(me, "paper_added", p, { title: input.paper.title });
  }),
  /** Asks the partner to renew an MOU. The email is kept with the partner's letters. */
  askRenewal: partnerships.input(z.object({ id, mouId: id, mail: renewalMail })).mutation(async ({ ctx: { me }, input: { mail, ...input } }) => {
    const p = find(input.id), mou = store.findDocument(input.mouId);
    if (!mou || mou.type !== "mou" || mou.partnerId !== p.id || mou.status !== "final") throw fail("BAD_REQUEST", "Only a signed MOU of this partner can be renewed.");
    if ((p.papers?.length ?? 0) >= MAX_PAPERS) throw fail("BAD_REQUEST", `A partner keeps at most ${MAX_PAPERS} letters and emails.`);
    const name = `${(mou.number ?? "MOU").replace(/\//g, "-")}.pdf`, data = mail.attach ? await store.picture(mou.copy?.key ?? mou.file?.key ?? null) : null;
    if (mail.attach && !data) throw fail("BAD_REQUEST", "The PDF of this MOU could not be found. Send the email without it.");
    const r = await sendOfficialMail({ from: { name: nameOf(me), email: me.email ?? null }, to: mail.to, subject: mail.subject, text: mail.body, link: null, file: data ? { name, data } : null, heading: "Renewal of our partnership" });
    if (!r.sent) throw fail("BAD_REQUEST", `${r.why}.`);
    log(me, "renewal_emailed", p, { mou: mou.number, to: mail.to });
    const [file] = await saveEvidence([{ name: "renewal-email.pdf", data: await mailPage({ from: `${nameOf(me)} (${r.from})`, to: mail.to, subject: mail.subject, body: mail.body, attached: data ? name : null }) }]);
    const now = find(p.id);
    store.updatePartner(p.id, { ...(!now.email && { email: mail.to }), papers: [...(now.papers ?? []), { kind: "email", title: mail.subject, on: today(), from: "us", id: store.newId(), key: file.key, name: file.name, by: nameOf(me), at: new Date().toISOString() }] });
    return { from: r.from };
  }),
  removePaper: partnerships.input(z.object({ id, paperId: id })).mutation(async ({ ctx: { me }, input }) => {
    const p = find(input.id), paper = p.papers?.find((x) => x.id === input.paperId);
    if (!paper) throw fail("NOT_FOUND", "This document was removed already.");
    store.updatePartner(p.id, { papers: p.papers!.filter((x) => x.id !== paper.id) });
    await deleteEvidence([{ key: paper.key, name: paper.name }]);
    log(me, "paper_removed", p, { title: paper.title });
  }),
  /** As a data URL: a PDF or a picture. */
  paper: reads.input(z.object({ id, paperId: id })).query(async ({ input }) => {
    const paper = find(input.id).papers?.find((x) => x.id === input.paperId), data = paper && (await readEvidence(paper.key));
    if (!paper || !data) throw fail("NOT_FOUND", "The file could not be found.");
    return { name: paper.name, data };
  }),
});
