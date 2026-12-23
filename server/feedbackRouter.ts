/**
 * tRPC routes for member feedback. Members submit (member.feedback);
 * officials with membership access review and respond (admin.feedback).
 */
import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { officialModuleProcedure, protectedProcedure, rateLimitedProcedure, router } from "./_core/trpc";
import { logAuditEvent, generateCorrelationId } from "./config/auditService";
import * as fb from "./services/feedbackService";

const staff = officialModuleProcedure("members");
const type = z.enum(fb.FEEDBACK_TYPES);
const area = z.enum(fb.FEEDBACK_AREAS);
const status = z.enum(fb.FEEDBACK_STATUSES);

function call<T>(fn: () => T): T {
  try {
    return fn();
  } catch (err) {
    if (err instanceof fb.FeedbackError) throw new TRPCError({ code: err.code, message: err.message });
    throw err;
  }
}

type Ctx = { user?: { id: number; email?: string | null } | null; req: { socket?: { remoteAddress?: string } } };
function audit(ctx: Ctx, action: string, id: number) {
  void logAuditEvent({
    userId: ctx.user?.id,
    actorEmail: ctx.user?.email ?? undefined,
    action,
    category: "member",
    entityType: "feedback",
    entityId: id,
    ipAddress: ctx.req.socket?.remoteAddress,
    correlationId: generateCorrelationId(),
  });
}

export const memberFeedbackRouter = router({
  mine: protectedProcedure.query(({ ctx }) => fb.listMyFeedback(ctx.user!.id)),
  submit: rateLimitedProcedure(10, 60 * 60 * 1000)
    .input(
      z.object({
        type,
        area,
        subject: z.string().min(3).max(160),
        body: z.string().min(5).max(5000),
        rating: z.number().int().min(1).max(5).nullable().optional(),
        anonymous: z.boolean().optional(),
      })
    )
    .mutation(({ ctx, input }) => {
      const item = call(() => fb.submitFeedback(ctx.user!, input));
      // Anonymous feedback is not audited against the member's account.
      return { id: item.id, anonymous: item.anonymous };
    }),
});

export const adminFeedbackRouter = router({
  stats: staff.query(() => fb.feedbackStats()),
  list: staff
    .input(
      z
        .object({
          type: type.optional(),
          area: area.optional(),
          status: z.union([status, z.literal("open")]).optional(),
          query: z.string().max(100).optional(),
        })
        .optional()
    )
    .query(({ input }) => fb.listFeedback(input ?? {})),
  respond: staff
    .input(z.object({ id: z.number().int().positive(), body: z.string().min(2).max(5000), status: status.optional() }))
    .mutation(({ ctx, input }) => {
      const item = call(() => fb.respondToFeedback(ctx.user!, input.id, input.body, input.status));
      audit(ctx, "feedback.responded", input.id);
      return item;
    }),
  setStatus: staff
    .input(z.object({ id: z.number().int().positive(), status }))
    .mutation(({ ctx, input }) => {
      const item = call(() => fb.setFeedbackStatus(input.id, input.status));
      audit(ctx, "feedback.status_changed", input.id);
      return item;
    }),
});
