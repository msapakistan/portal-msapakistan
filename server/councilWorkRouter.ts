/** Work to do for a council's President or Coordinator, and the work book of each kind of council. */
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { canStartEdit, isCouncilBoard } from "@shared/councilAccess";
import { councilWork, conditionsOf, isWorkType, mayTick, tickInput, WORK_TYPES, type WorkFacts, type WorkType } from "@shared/councilWork";
import { MAX_EXTRAS, mayManageToolkit, nextTerm, startsLike, TOOL_IDS, toolTerm, uploadInput, uploadType } from "@shared/councilToolkit";
import { COUNCIL_POST_IDS, termKey } from "@shared/councilPosts";
import { COUNCIL_STATUS, isNationalOfficial } from "@shared/councilProfile";
import { pakistanDay } from "@shared/letterTerms";
import { inOffice } from "@shared/registry";
import { officialProcedure, router } from "./_core/trpc";
import { activityRows } from "./activityReportRouter";
import { logAuditForUser } from "./config/auditService";
import { nameOf, today } from "./registryRouter";
import { councilReports, ngaDay } from "./reportRouter";
import { currentTerm, vacancies } from "./services/councilVacancyService";
import { tick, ticksOf } from "./services/councilWorkService";
import { councilDocuments, councilFor, councilName, councilProfile, councilTest, listCouncils } from "./services/localCouncilService";
import * as accounts from "./services/memberAccountService";
import { delegationOf } from "./services/ngaDelegationService";
import { toolkitFile, toolkitZip } from "./services/toolkitService";
import { addUpload, copyTerm, filesFor, findUpload, hiddenOf, removeUpload, setHidden, termsUsed, uploadsOf } from "./services/toolkitUploadService";
import type { BookRequest } from "./services/workBookService";

type User = NonNullable<ReturnType<typeof accounts.findUserById>>;
type Council = ReturnType<typeof listCouncils>[number];
const fail = (code: "BAD_REQUEST" | "FORBIDDEN" | "NOT_FOUND", message: string) => new TRPCError({ code, message });
const HELD = ["completed", "reporting", "evaluation"];

/** The recorded status; a Coordinator's council without one is a Coordinator Institute. Suspended and closed councils have no work here. */
function typeOf(council: Council, head?: User): WorkType | null {
  const { status } = councilProfile(council.institute);
  return isWorkType(status) ? status : status === null && head?.officialPosition === "ci-coordinator" ? "coordinator" : null;
}
const headOfCouncil = (council: Council): User | undefined => {
  const ours = councilTest(council.institute);
  return accounts.councilOfficialAccounts().filter((a) => ours(a.localCouncil)).map((a) => accounts.findUserById(a.id)!).find(canStartEdit);
};

function factsOf(council: Council, type: WorkType, activities: number | null): WorkFacts {
  const profile = councilProfile(council.institute), ours = councilTest(council.institute), term = termKey(currentTerm()), head = headOfCouncil(council);
  const since = (event: string) => profile.history.find((h) => h.event === event)?.on ?? null;
  return {
    type, term, today: today(), nga: ngaDay(), reports: councilReports(council.institute), activities,
    members: accounts.membersWithCouncil().filter((m) => ours(m.localCouncil)).length,
    filled: COUNCIL_POST_IDS.length - vacancies(council, term).length,
    noc: councilDocuments(council.institute).some((d) => d.type === "noc") || profile.history.some((h) => h.event === "noc"),
    delegates: delegationOf(council.institute)?.userIds.length ?? 0,
    statusSince: since(type === "coordinator" ? "established" : type), councilSince: since("established"),
    officeSince: head?.termStart ? pakistanDay(new Date(head.termStart)) : null,
    done: ticksOf(council.institute),
  };
}
/** Activities held this term; null when the database can't say. */
const heldBy = (council: Council) => { const name = councilName(council), term = termKey(currentTerm()); return activityRows().then((rows) => rows.filter((a) => a.term === term && a.councils.includes(name) && HELD.includes(a.status)).length, () => null); };

const signedIn = officialProcedure.use(({ ctx, next }) => {
  const me = accounts.findUserById(ctx.user!.id);
  const own = me && isCouncilBoard(me) ? councilFor(me.localCouncil) : null, national = Boolean(me && (me.role === "superadmin" || (isNationalOfficial(me) && inOffice(me))));
  if (!me || !(own || national)) throw fail("FORBIDDEN", "This page is for the boards of councils and for national officials.");
  return next({ ctx: { ...ctx, me, own, national } });
});
/** A board sees its own council; national officials choose one. */
function chosen(ctx: { own: Council | null; national: boolean }, short: string | null): Council | null {
  if (!short || ctx.own?.short === short) return ctx.own;
  const c = ctx.national ? listCouncils().find((x) => x.short === short) : undefined;
  if (!c) throw fail("NOT_FOUND", "This council is not open to you.");
  return c;
}
const manager = signedIn.use(({ ctx, next }) => {
  if (!mayManageToolkit(ctx.me)) throw fail("FORBIDDEN", "Only the Vice-President for Internal Affairs, the President and the super admin can change the toolkit.");
  return next({ ctx });
});
const kindsInput = z.array(z.enum(WORK_TYPES)).min(1).max(WORK_TYPES.length);
const council = z.string().max(60).nullable();

/** Work due in two weeks or overdue, for the head of a council. Reports have their own line on the home page. */
export function workWaiting(userId: number): { count: number; late: number } {
  const me = accounts.findUserById(userId), c = me && canStartEdit(me) ? councilFor(me.localCouncil) : null, type = c && typeOf(c, me);
  const list = c && type ? councilWork(factsOf(c, type, null)).filter((t) => !t.id.startsWith("report:") && !t.optional && (t.state === "late" || t.state === "soon")) : [];
  return { count: list.length, late: list.filter((t) => t.state === "late").length };
}

export const councilWorkRouter = router({
  home: signedIn.input(z.object({ council })).query(async ({ ctx, input }) => {
    const c = chosen(ctx, input.council), type = c && typeOf(c, headOfCouncil(c)), status = c && councilProfile(c.institute).status;
    const facts = c && type ? factsOf(c, type, await heldBy(c)) : null;
    return {
      national: ctx.national, councils: ctx.national ? listCouncils().map((x) => ({ short: x.short, name: councilName(x), status: councilProfile(x.institute).status })) : [],
      council: c && { short: c.short, name: councilName(c), institute: c.institute, type, status: status ? COUNCIL_STATUS[status] : null },
      mayTick: Boolean(c && ctx.own === c && canStartEdit(ctx.me)), today: today(), nga: facts?.nga ?? null, term: facts?.term ?? termKey(currentTerm()),
      work: facts ? councilWork(facts) : [], conditions: facts && conditionsOf(facts),
      files: type ? filesFor(type, termKey(currentTerm())) : [], manages: mayManageToolkit(ctx.me),
      sizes: ctx.national ? Object.fromEntries(WORK_TYPES.map((t) => [t, filesFor(t, termKey(currentTerm())).length])) as Record<WorkType, number> : null,
    };
  }),
  tick: signedIn.input(tickInput).mutation(({ ctx, input }) => {
    const c = ctx.own, type = c && typeOf(c, ctx.me);
    if (!c || !type || !canStartEdit(ctx.me)) throw fail("FORBIDDEN", "Only the council's President or Coordinator marks work as done.");
    if (!mayTick(type, termKey(currentTerm()), input.id)) throw fail("BAD_REQUEST", "This is not work that your council marks as done.");
    tick(c.institute, input.id, input.done ? { on: today(), by: nameOf(ctx.me) } : null);
    void logAuditForUser(ctx.me, input.done ? "council_work.done" : "council_work.reopened", { category: "governance", entityType: "council_work", after: { council: councilName(c), work: input.id } });
  }),
  /** One file of the toolkit, or all of them as a ZIP: with the council's own names and dates, or the general ones of a kind for national officials. */
  file: signedIn.input(z.object({ council, type: z.enum(WORK_TYPES).nullable(), tool: z.string().max(60) })).mutation(async ({ ctx, input }) => {
    let request: BookRequest, title: string;
    if (input.type) {
      if (!ctx.national) throw fail("FORBIDDEN", "You can open the toolkit of your own council.");
      request = { type: input.type, term: termKey(currentTerm()), on: today(), nga: ngaDay(), council: null }; title = COUNCIL_STATUS[input.type];
    } else {
      const c = chosen(ctx, input.council), head = c ? headOfCouncil(c) : undefined, type = c && typeOf(c, head);
      if (!c || !type) throw fail("BAD_REQUEST", "The National Office has not recorded the status of this council yet.");
      const facts = factsOf(c, type, input.tool === "all" || input.tool === "book" ? await heldBy(c) : null);
      request = { type, term: facts.term, on: facts.today, nga: facts.nga, council: { entry: c, head: head?.name?.trim() ?? "", facts } }; title = councilName(c);
    }
    const file = input.tool === "all" ? await toolkitZip(request) : await toolkitFile(input.tool, request);
    if (!file) throw fail("BAD_REQUEST", "This file is not part of the toolkit of this kind of council.");
    const { name, mime, data } = file, dot = name.lastIndexOf(".");
    return { name: input.tool === "all" ? name.replace(/(, .*)?\.zip$/, `, ${title}.zip`) : `${name.slice(0, dot)}, ${title}${name.slice(dot)}`, mime, data: data.toString("base64") };
  }),
  /** The files of a term, for those who look after them. */
  manage: manager.input(z.object({ term: toolTerm.nullable() })).query(({ input }) => {
    const now = termKey(currentTerm()), terms = Array.from(new Set([nextTerm(now), now, ...termsUsed()])).sort().reverse(), term = input.term && terms.includes(input.term) ? input.term : now;
    const earlier = terms.filter((t) => t < term && uploadsOf(t).length + hiddenOf(t).length > 0)[0] ?? null;
    return { now, terms, term, uploads: uploadsOf(term), hidden: hiddenOf(term), earlier };
  }),
  upload: manager.input(uploadInput).mutation(async ({ ctx, input }) => {
    const format = uploadType(input.name);
    if (!format) throw fail("BAD_REQUEST", "Use a PDF, Word (.docx), Excel (.xlsx), PowerPoint (.pptx), PNG or JPEG file.");
    if (!startsLike(format, Buffer.from(input.data.slice(0, 12), "base64").toString("latin1"))) throw fail("BAD_REQUEST", "The content of this file doesn't fit its name. Open it, save it again and retry.");
    if (!input.tool && uploadsOf(input.term).filter((u) => !u.tool).length >= MAX_EXTRAS) throw fail("BAD_REQUEST", `A term can have ${MAX_EXTRAS} added files at most.`);
    const u = await addUpload(input, format, nameOf(ctx.me), today());
    void logAuditForUser(ctx.me, "council_toolkit.uploaded", { category: "governance", entityType: "council_toolkit", after: { term: u.term, file: u.title, name: u.name, councils: u.types } });
  }),
  /** Takes an uploaded file away from these kinds of council; the portal's own file comes back. */
  remove: manager.input(z.object({ id: z.string().uuid(), types: kindsInput })).mutation(async ({ ctx, input }) => {
    const u = findUpload(input.id);
    if (!u) throw fail("NOT_FOUND", "This file was already removed.");
    await removeUpload(input.id, input.types);
    void logAuditForUser(ctx.me, "council_toolkit.removed", { category: "governance", entityType: "council_toolkit", before: { term: u.term, file: u.title, name: u.name, councils: input.types } });
  }),
  hide: manager.input(z.object({ term: toolTerm, types: kindsInput, tool: z.enum(TOOL_IDS), hide: z.boolean() })).mutation(({ ctx, input }) => {
    setHidden(input.term, input.types, input.tool, input.hide);
    void logAuditForUser(ctx.me, input.hide ? "council_toolkit.hidden" : "council_toolkit.shown", { category: "governance", entityType: "council_toolkit", after: input });
  }),
  copy: manager.input(z.object({ from: toolTerm, to: toolTerm })).mutation(async ({ ctx, input }) => {
    if (input.from >= input.to) throw fail("BAD_REQUEST", "Copy from an earlier term.");
    const copied = await copyTerm(input.from, input.to, nameOf(ctx.me), today());
    void logAuditForUser(ctx.me, "council_toolkit.copied", { category: "governance", entityType: "council_toolkit", after: { ...input, copied } });
    return { copied };
  }),
});
