/** Opportunities: members see and apply; officials with the recruitment area post them and decide. */
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { pakistanDay } from "@shared/letterTerms";
import { acceptsApplications, applicationInput, opportunityInput, type Opportunity } from "@shared/opportunities";
import { officialModuleProcedure, protectedProcedure, router } from "./_core/trpc";
import { logAuditForUser } from "./config/auditService";
import { renderCvPdf } from "./services/cvPdf";
import * as cvs from "./services/cvService";
import { memberCases } from "./services/disciplinaryService";
import { councilFor, councilName, listCouncils } from "./services/localCouncilService";
import * as accounts from "./services/memberAccountService";
import { sendNotice } from "./services/memberNoticeService";
import * as store from "./services/opportunityService";

const id = z.number().int().positive();
type User = NonNullable<ReturnType<typeof accounts.findUserById>>;
const wrong = (message: string) => new TRPCError({ code: "BAD_REQUEST", message });
const gone = () => new TRPCError({ code: "NOT_FOUND", message: "This opportunity is no longer available." });
const today = () => pakistanDay(new Date());
const forMember = (user: User, o: Opportunity) => !o.council || councilFor(user.localCouncil ?? user.institution)?.institute === councilFor(o.council)?.institute;

const memberOnly = protectedProcedure.use(({ ctx, next }) => {
  const member = accounts.findUserById(ctx.user!.id);
  if (!member || (member.role ?? "user") !== "user") throw new TRPCError({ code: "FORBIDDEN", message: "Applications are sent from a member's own account." });
  return next({ ctx: { ...ctx, member } });
});

export const opportunityRouter = router({
  list: protectedProcedure.query(({ ctx }) => {
    const user = accounts.findUserById(ctx.user!.id);
    if (!user) return { opportunities: [], cvs: [] };
    const mine = new Map(store.applicationsOf(user.id).map((a) => [a.opportunityId, a]));
    return {
      opportunities: store.listOpportunities().filter((o) => mine.has(o.id) || (o.status !== "draft" && forMember(user, o))).map(({ createdBy: _by, ...o }) => {
        const a = mine.get(o.id);
        return { ...o, open: acceptsApplications(o, today()), application: a ? { id: a.id, status: a.status, note: a.note, appliedAt: a.appliedAt, text: a.text } : null };
      }),
      cvs: cvs.cvsOf(user.id).map((c) => ({ id: c.id, name: c.name })),
    };
  }),
  submit: memberOnly.input(applicationInput).mutation(({ ctx: { user, member }, input }) => {
    const o = store.findOpportunity(input.opportunityId);
    if (!o || o.status === "draft" || !forMember(member, o)) throw gone();
    if (!acceptsApplications(o, today())) throw wrong("Applications are closed.");
    if (member.membershipStatus !== "Active") throw wrong("Only active members can apply. Ask the National Office about your membership status.");
    if (memberCases(member.id).some((c) => c.outcome === "deny_opportunities")) throw wrong("Your account can't apply for opportunities at the moment. Please contact the National Office.");
    if (store.applicationsOf(member.id).some((a) => a.opportunityId === o.id && a.status !== "withdrawn")) throw new TRPCError({ code: "CONFLICT", message: "You have already applied." });
    if (input.cvId && !cvs.cvsOf(member.id).some((c) => c.id === input.cvId)) throw wrong("This CV no longer exists. Choose another one.");
    if (o.cvNeeded && !input.cvId) throw wrong("A CV is needed. Make one in the CV Builder first.");
    const a = store.apply({ ...input, userId: member.id });
    void logAuditForUser(user!, "opportunity.applied", { category: "member", entityType: "opportunity", entityId: o.id, after: { application: a.id } });
  }),
  withdraw: memberOnly.input(z.object({ id })).mutation(({ ctx, input }) => {
    const a = store.findApplication(input.id);
    if (a?.userId !== ctx.member.id) throw new TRPCError({ code: "NOT_FOUND", message: "Application not found." });
    if (a.status !== "submitted" && a.status !== "review") throw wrong("This application has already been answered.");
    store.moveApplication(a.id, "withdrawn", null);
  }),
});

const staff = officialModuleProcedure("recruitment");
const existing = (n: number) => {
  const o = store.findOpportunity(n);
  if (!o) throw gone();
  return o;
};
const application = (n: number) => {
  const a = store.findApplication(n);
  if (!a || a.status === "withdrawn") throw new TRPCError({ code: "NOT_FOUND", message: "The member took this application back." });
  return a;
};
const checked = (input: z.infer<typeof opportunityInput>) => {
  if (!input.council) return { ...input, council: null };
  const council = councilFor(input.council);
  if (!council) throw wrong("Choose a local council from the list.");
  return { ...input, council: councilName(council) };
};

export const adminOpportunityRouter = router({
  councils: staff.query(() => listCouncils().map(councilName).sort()),
  list: staff.query(() => store.listOpportunities().map((o) => {
    const all = store.applicationsFor(o.id).filter((a) => a.status !== "withdrawn");
    return { ...o, open: acceptsApplications(o, today()), applications: all.length, waiting: all.filter((a) => a.status === "submitted").length };
  })),
  save: staff.input(z.object({ id: id.nullable(), opportunity: opportunityInput })).mutation(({ ctx, input }) => {
    const next = checked(input.opportunity);
    const before = input.id ? existing(input.id) : null;
    const saved = before ? (store.updateOpportunity(before.id, next), before.id) : store.addOpportunity(next, ctx.user!.name?.trim() || "National Office").id;
    void logAuditForUser(ctx.user!, before ? "opportunity.updated" : "opportunity.added", { category: "admin", entityType: "opportunity", entityId: saved, before, after: next });
    return { id: saved };
  }),
  remove: staff.input(z.object({ id })).mutation(({ ctx, input }) => {
    const before = existing(input.id);
    if (store.applicationsFor(before.id).length) throw wrong("Members have applied, so this can't be deleted. Close it instead.");
    store.removeOpportunity(before.id);
    void logAuditForUser(ctx.user!, "opportunity.removed", { category: "admin", entityType: "opportunity", entityId: before.id, before });
  }),
  applicants: staff.input(z.object({ id })).query(({ input }) => ({
    opportunity: existing(input.id),
    applicants: store.applicationsFor(input.id).filter((a) => a.status !== "withdrawn").map((a) => {
      const u = accounts.findUserById(a.userId);
      return {
        id: a.id, text: a.text, status: a.status, note: a.note, appliedAt: a.appliedAt, decidedBy: a.decidedBy, hasCv: cvs.cvsOf(a.userId).some((c) => c.id === a.cvId),
        member: { id: a.userId, name: u?.name ?? "Former member", email: u?.email ?? null, phone: u?.phone ?? null, membershipId: u?.membershipId ?? null, council: u?.localCouncil ?? u?.institution ?? null, status: u?.membershipStatus ?? null },
      };
    }),
  })),
  /** The applicant's CV as it is now, in base64. */
  cv: staff.input(z.object({ id })).query(async ({ ctx, input }) => {
    const a = application(input.id);
    const user = accounts.findUserById(a.userId), cv = cvs.cvsOf(a.userId).find((c) => c.id === a.cvId);
    if (!user || !cv) throw new TRPCError({ code: "NOT_FOUND", message: "The member has deleted this CV." });
    void logAuditForUser(ctx.user!, "opportunity.cv_opened", { category: "member", entityType: "member", entityId: user.id, after: { application: a.id } });
    return (await renderCvPdf(cvs.withRecord(cv, await cvs.recordLines(user, accounts.getPortalBaseUrl())), cvs.photoOf(user))).toString("base64");
  }),
  decide: staff.input(z.object({ id, status: z.enum(["review", "accepted", "rejected"]), note: z.string().trim().max(1000).default("") })).mutation(({ ctx, input }) => {
    const a = application(input.id), o = existing(a.opportunityId);
    if (a.status === input.status) return;
    store.moveApplication(a.id, input.status, ctx.user!.name?.trim() || "National Office", input.note);
    void logAuditForUser(ctx.user!, "opportunity.decided", { category: "admin", entityType: "opportunity", entityId: o.id, before: { application: a.id, status: a.status }, after: { status: input.status, note: input.note } });
    sendNotice(ctx.user!, { userIds: [a.userId], email: input.status !== "review", title: `Your application: ${o.title}`.slice(0, 200), body: `${{ review: "Your application is under review.", accepted: "Your application was accepted.", rejected: "You were not selected this time. Thank you for applying." }[input.status]}${input.note ? `\n\n${input.note}` : ""}` });
  }),
});
