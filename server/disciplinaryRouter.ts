/**
 * tRPC routes for disciplinary cases (bylaw 6.23). Case files are
 * confidential: access is decided per case in disciplinaryService, not by
 * module grants, so a module grant alone never opens a case file.
 */
import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { officialProcedure, protectedProcedure, router } from "./_core/trpc";
import { logAuditEvent, generateCorrelationId } from "./config/auditService";
import * as dc from "./services/disciplinaryService";
import * as accounts from "./services/memberAccountService";

const id = z.number().int().positive();

function call<T>(fn: () => T): T {
  try {
    return fn();
  } catch (err) {
    if (err instanceof dc.DisciplinaryError) throw new TRPCError({ code: err.code, message: err.message });
    throw err;
  }
}

type Ctx = { user?: { id: number; email?: string | null } | null; req: { socket?: { remoteAddress?: string } } };
function audit(ctx: Ctx, action: string, caseId: number) {
  // Only the step is audited, never the allegation or the member's reply.
  void logAuditEvent({
    userId: ctx.user?.id,
    actorEmail: ctx.user?.email ?? undefined,
    action,
    category: "member",
    entityType: "disciplinary_case",
    entityId: caseId,
    ipAddress: ctx.req.socket?.remoteAddress,
    correlationId: generateCorrelationId(),
  });
}

const actorOf = (u: { id: number; name?: string | null; email?: string | null; role?: string | null; officialPosition?: string | null }) => ({
  id: u.id,
  name: u.name,
  email: u.email,
  role: u.role,
  officialPosition: u.officialPosition ?? null,
});

export const adminDisciplinaryRouter = router({
  access: officialProcedure.query(({ ctx }) => {
    const a = actorOf(ctx.user);
    return { manage: dc.canManageCases(a), president: dc.isPresident(a), cases: dc.listCasesFor(a).length };
  }),
  stats: officialProcedure.query(({ ctx }) => dc.caseStats(actorOf(ctx.user))),
  list: officialProcedure.query(({ ctx }) =>
    dc.listCasesFor(actorOf(ctx.user)).map((c) => ({
      id: c.id,
      number: c.number,
      respondent: c.respondent,
      category: c.category,
      status: c.status,
      respondBy: c.notice?.respondBy ?? null,
      responded: Boolean(c.response),
      decideBy: c.panel?.decideBy ?? null,
      updatedAt: c.updatedAt,
    }))
  ),
  get: officialProcedure.input(z.object({ id })).query(({ ctx, input }) => call(() => dc.getCaseFor(actorOf(ctx.user), input.id))),
  /** Find the member a complaint is about, by membership ID or email. */
  findMember: officialProcedure.input(z.object({ identifier: z.string().min(3).max(120) })).query(({ ctx, input }) => {
    if (!dc.canManageCases(actorOf(ctx.user))) throw new TRPCError({ code: "FORBIDDEN", message: "Only the President or the Supervising Council records complaints." });
    const u = accounts.findUserByIdentity(input.identifier.trim());
    if (!u || (u.role ?? "user") !== "user") return null;
    return { userId: u.id, name: u.name ?? u.email ?? `Member ${u.id}`, membershipId: u.membershipId ?? null, localCouncil: u.localCouncil ?? null };
  }),
  /** Officials who may sit on a Judging Panel. */
  panelCandidates: officialProcedure.query(({ ctx }) => {
    if (!dc.isPresident(actorOf(ctx.user))) return [];
    return accounts
      .listOfficials()
      .filter((o) => o.active && !o.termExpired && dc.isPanelEligiblePosition(o.officialPosition))
      .map((o) => ({ id: o.id, name: o.name ?? o.email, position: o.officialPosition }));
  }),
  record: officialProcedure
    .input(
      z.object({
        respondentIdentifier: z.string().min(3).max(120),
        complainant: z.object({ kind: z.enum(["member", "official", "organisation"]), name: z.string().min(2).max(160) }),
        category: z.enum(dc.CASE_CATEGORIES),
        allegation: z.string().min(20).max(5000),
      })
    )
    .mutation(({ ctx, input }) => {
      const u = accounts.findUserByIdentity(input.respondentIdentifier.trim());
      if (!u || (u.role ?? "user") !== "user") throw new TRPCError({ code: "NOT_FOUND", message: "No member found with that membership ID or email." });
      const c = call(() =>
        dc.recordComplaint(actorOf(ctx.user), {
          respondent: { userId: u.id, name: u.name ?? u.email ?? `Member ${u.id}`, membershipId: u.membershipId ?? null, localCouncil: u.localCouncil ?? null },
          complainant: input.complainant,
          category: input.category,
          allegation: input.allegation,
        })
      );
      audit(ctx, "disciplinary.complaint_recorded", c.id);
      return c;
    }),
  issueNotice: officialProcedure
    .input(z.object({ id, text: z.string().min(20).max(5000), days: z.number().int().min(7).max(30).optional() }))
    .mutation(({ ctx, input }) => {
      const c = call(() => dc.issueNotice(actorOf(ctx.user), input.id, input));
      audit(ctx, "disciplinary.notice_issued", c.id);
      return c;
    }),
  formPanel: officialProcedure
    .input(z.object({ id, memberIds: z.array(id).length(3) }))
    .mutation(({ ctx, input }) => {
      const members = input.memberIds.map((mid) => {
        const o = accounts.findUserById(mid);
        if (!o) throw new TRPCError({ code: "NOT_FOUND", message: "Panel member not found." });
        return actorOf({ ...o, officialPosition: o.officialPosition ?? null });
      });
      const c = call(() => dc.formPanel(actorOf(ctx.user), input.id, members));
      audit(ctx, "disciplinary.panel_formed", c.id);
      return c;
    }),
  vote: officialProcedure
    .input(z.object({ id, outcome: z.enum(dc.OUTCOMES), reasoning: z.string().min(20).max(5000) }))
    .mutation(({ ctx, input }) => {
      const c = call(() => dc.castPanelVote(actorOf(ctx.user), input.id, input));
      audit(ctx, "disciplinary.panel_vote", c.id);
      return c;
    }),
  expulsionVote: officialProcedure
    .input(z.object({ id, inFavour: z.number().int().min(0), total: z.number().int().min(3).max(100) }))
    .mutation(({ ctx, input }) => {
      const c = call(() => dc.recordExpulsionVote(actorOf(ctx.user), input.id, input));
      audit(ctx, "disciplinary.expulsion_vote", c.id);
      return c;
    }),
  implement: officialProcedure
    .input(z.object({ id, note: z.string().min(5).max(2000) }))
    .mutation(({ ctx, input }) => {
      const c = call(() => dc.implementDecision(actorOf(ctx.user), input.id, input.note));
      audit(ctx, "disciplinary.implemented", c.id);
      return c;
    }),
  dismiss: officialProcedure
    .input(z.object({ id, reason: z.string().min(10).max(2000) }))
    .mutation(({ ctx, input }) => {
      const c = call(() => dc.dismissCase(actorOf(ctx.user), input.id, input.reason));
      audit(ctx, "disciplinary.dismissed", c.id);
      return c;
    }),
});

export const memberNoticesRouter = router({
  mine: protectedProcedure.query(({ ctx }) => dc.myNotices(ctx.user!.id)),
  respond: protectedProcedure
    .input(z.object({ id, text: z.string().min(10).max(10000) }))
    .mutation(({ ctx, input }) => {
      call(() => dc.respondToNotice(ctx.user!, input.id, input.text));
      audit(ctx, "disciplinary.member_responded", input.id);
      return { ok: true };
    }),
});
