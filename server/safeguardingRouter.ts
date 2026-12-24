/**
 * tRPC routes for safeguarding reports. Access is decided per report in
 * safeguardingService (VPI, Supervising Council, super admin, and COCC
 * members for transferred reports), never by module grants. Anyone signed in
 * can report a concern, members and officials alike.
 */
import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { protectedProcedure, rateLimitedProcedure, router } from "./_core/trpc";
import { logAuditEvent, generateCorrelationId } from "./config/auditService";
import * as sg from "./services/safeguardingService";
import * as accounts from "./services/memberAccountService";

const id = z.number().int().positive();

function call<T>(fn: () => T): T {
  try {
    return fn();
  } catch (err) {
    if (err instanceof sg.SafeguardingError) throw new TRPCError({ code: err.code, message: err.message });
    throw err;
  }
}

type Ctx = { user?: { id: number; email?: string | null } | null; req: { socket?: { remoteAddress?: string } } };
function audit(ctx: Ctx, action: string, reportId: number) {
  // Only the step is audited, never what the report says or who made it.
  void logAuditEvent({
    userId: ctx.user?.id,
    actorEmail: ctx.user?.email ?? undefined,
    action,
    category: "member",
    entityType: "safeguarding_report",
    entityId: reportId,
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

const submitInput = z.object({
  type: z.enum(sg.CONCERN_TYPES),
  description: z.string().min(20).max(5000),
  whenWhere: z.string().max(500).optional(),
  peopleInvolved: z.string().max(500).optional(),
  urgent: z.boolean().optional(),
  anonymous: z.boolean().optional(),
});

/** For the person reporting: submit, follow, reply. */
export const reportConcernRouter = router({
  submit: rateLimitedProcedure(5, 60 * 60 * 1000)
    .input(submitInput)
    .mutation(({ ctx, input }) => {
      if (!ctx.user) throw new TRPCError({ code: "UNAUTHORIZED", message: "Please sign in to report a concern." });
      const result = call(() => sg.submitReport(actorOf(ctx.user!), input));
      audit(ctx, "safeguarding.reported", result.id);
      return result;
    }),
  mine: protectedProcedure.query(({ ctx }) => sg.myReports(actorOf(ctx.user))),
  reply: protectedProcedure
    .input(z.object({ id, text: z.string().min(2).max(3000) }))
    .mutation(({ ctx, input }) => call(() => sg.reporterReply(actorOf(ctx.user), input.id, input.text))),
});

/** For the VPI, the Supervising Council and the Code of Conduct Committee. */
export const safeguardingCasesRouter = router({
  role: protectedProcedure.query(({ ctx }) => sg.myRole(actorOf(ctx.user))),
  stats: protectedProcedure.query(({ ctx }) => sg.reportStats(actorOf(ctx.user))),
  list: protectedProcedure
    .input(z.object({ status: z.enum(sg.REPORT_STATUSES).optional() }).optional())
    .query(({ ctx, input }) => sg.listReportsFor(actorOf(ctx.user), input ?? {})),
  get: protectedProcedure.input(z.object({ id })).query(({ ctx, input }) => call(() => sg.getReport(actorOf(ctx.user), input.id))),
  acknowledge: protectedProcedure.input(z.object({ id })).mutation(({ ctx, input }) => {
    call(() => sg.acknowledge(actorOf(ctx.user), input.id));
    audit(ctx, "safeguarding.reviewing", input.id);
  }),
  note: protectedProcedure
    .input(z.object({ id, text: z.string().min(2).max(3000) }))
    .mutation(({ ctx, input }) => call(() => sg.addNote(actorOf(ctx.user), input.id, input.text))),
  messageReporter: protectedProcedure
    .input(z.object({ id, text: z.string().min(2).max(3000) }))
    .mutation(({ ctx, input }) => {
      call(() => sg.messageReporter(actorOf(ctx.user), input.id, input.text));
      audit(ctx, "safeguarding.messaged_reporter", input.id);
    }),
  transfer: protectedProcedure
    .input(z.object({ id, brief: z.string().min(10).max(3000) }))
    .mutation(({ ctx, input }) => {
      call(() => sg.transferToCocc(actorOf(ctx.user), input.id, input.brief));
      audit(ctx, "safeguarding.transferred_to_cocc", input.id);
    }),
  findings: protectedProcedure
    .input(z.object({ id, text: z.string().min(20).max(8000), recommendation: z.string().min(5).max(2000) }))
    .mutation(({ ctx, input }) => {
      call(() => sg.submitFindings(actorOf(ctx.user), input.id, input));
      audit(ctx, "safeguarding.findings_submitted", input.id);
    }),
  decide: protectedProcedure
    .input(z.object({ id, decision: z.enum(sg.DECISIONS), reasoning: z.string().min(10).max(5000) }))
    .mutation(({ ctx, input }) => {
      call(() => sg.decide(actorOf(ctx.user), input.id, input));
      audit(ctx, "safeguarding.decided", input.id);
    }),
  close: protectedProcedure
    .input(z.object({ id, note: z.string().min(5).max(3000) }))
    .mutation(({ ctx, input }) => {
      call(() => sg.closeReport(actorOf(ctx.user), input.id, input.note));
      audit(ctx, "safeguarding.closed", input.id);
    }),
  cocc: router({
    list: protectedProcedure.query(({ ctx }) => {
      const a = actorOf(ctx.user);
      if (!sg.isHandler(a) && !sg.isCoccMember(a)) return [];
      return sg.listCocc();
    }),
    add: protectedProcedure.input(z.object({ identifier: z.string().min(3).max(120) })).mutation(({ ctx, input }) => {
      const u = accounts.findUserByIdentity(input.identifier.trim());
      if (!u) throw new TRPCError({ code: "NOT_FOUND", message: "No one found with that membership ID or email." });
      call(() =>
        sg.addCoccMember(actorOf(ctx.user), {
          userId: u.id,
          name: u.name ?? u.email ?? `User ${u.id}`,
          position: u.officialPosition ?? (u.membershipId ? `Member ${u.membershipId}` : null),
        })
      );
    }),
    remove: protectedProcedure
      .input(z.object({ userId: id }))
      .mutation(({ ctx, input }) => call(() => sg.removeCoccMember(actorOf(ctx.user), input.userId))),
  }),
});
