/**
 * tRPC routes for the Helpdesk. Members (member.helpdesk) raise and follow
 * their own requests; officials with membership access (admin.helpdesk)
 * work the queue. Identity always comes from the session.
 */
import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { officialModuleProcedure, protectedProcedure, rateLimitedProcedure, router } from "./_core/trpc";
import { logAuditEvent, generateCorrelationId } from "./config/auditService";
import * as hd from "./services/helpdeskService";

const staff = officialModuleProcedure("members");
const category = z.enum(hd.TICKET_CATEGORIES);
const priority = z.enum(hd.TICKET_PRIORITIES);
const status = z.enum(hd.TICKET_STATUSES);

function call<T>(fn: () => T): T {
  try {
    return fn();
  } catch (err) {
    if (err instanceof hd.HelpdeskError) throw new TRPCError({ code: err.code, message: err.message });
    throw err;
  }
}

type Ctx = { user?: { id: number; email?: string | null } | null; req: { socket?: { remoteAddress?: string } } };
function audit(ctx: Ctx, action: string, ticketId: number, metadata?: unknown) {
  void logAuditEvent({
    userId: ctx.user?.id,
    actorEmail: ctx.user?.email ?? undefined,
    action,
    category: "member",
    entityType: "helpdesk_ticket",
    entityId: ticketId,
    ipAddress: ctx.req.socket?.remoteAddress,
    correlationId: generateCorrelationId(),
    metadata: metadata as never,
  });
}

export const memberHelpdeskRouter = router({
  mine: protectedProcedure.query(({ ctx }) => hd.listMyTickets(ctx.user!.id)),
  get: protectedProcedure
    .input(z.object({ id: z.number().int().positive() }))
    .query(({ ctx, input }) => call(() => hd.getMyTicket(ctx.user!.id, input.id))),
  create: rateLimitedProcedure(10, 60 * 60 * 1000)
    .input(
      z.object({
        subject: z.string().min(4).max(160),
        category,
        priority: priority.optional(),
        body: z.string().min(2).max(5000),
      })
    )
    .mutation(({ ctx, input }) => {
      const t = call(() => hd.createTicket(ctx.user!, input));
      audit(ctx, "helpdesk.ticket_created", t.id, { number: t.number, category: t.category });
      return t;
    }),
  reply: rateLimitedProcedure(30, 60 * 60 * 1000)
    .input(z.object({ id: z.number().int().positive(), body: z.string().min(2).max(5000) }))
    .mutation(({ ctx, input }) => call(() => hd.memberReply(ctx.user!, input.id, input.body))),
});

export const adminHelpdeskRouter = router({
  stats: staff.query(() => hd.helpdeskStats()),
  list: staff
    .input(
      z
        .object({
          status: z.union([status, z.literal("active"), z.literal("overdue")]).optional(),
          priority: priority.optional(),
          category: category.optional(),
          query: z.string().max(100).optional(),
        })
        .optional()
    )
    .query(({ input }) => hd.listTickets(input ?? {})),
  get: staff
    .input(z.object({ id: z.number().int().positive() }))
    .query(({ input }) => call(() => hd.getTicket(input.id))),
  reply: staff
    .input(
      z.object({
        id: z.number().int().positive(),
        body: z.string().min(2).max(5000),
        internal: z.boolean().optional(),
        waitForMember: z.boolean().optional(),
      })
    )
    .mutation(({ ctx, input }) => {
      const t = call(() => hd.staffReply(ctx.user!, input.id, input.body, input));
      audit(ctx, input.internal ? "helpdesk.internal_note" : "helpdesk.replied", input.id);
      return t;
    }),
  setStatus: staff
    .input(z.object({ id: z.number().int().positive(), status }))
    .mutation(({ ctx, input }) => {
      const t = call(() => hd.setTicketStatus(input.id, input.status));
      audit(ctx, "helpdesk.status_changed", input.id, { status: input.status });
      return t;
    }),
  setPriority: staff
    .input(z.object({ id: z.number().int().positive(), priority }))
    .mutation(({ ctx, input }) => {
      const t = call(() => hd.setTicketPriority(input.id, input.priority));
      audit(ctx, "helpdesk.priority_changed", input.id, { priority: input.priority });
      return t;
    }),
  /** Take the ticket yourself, or release it. */
  assignToMe: staff
    .input(z.object({ id: z.number().int().positive(), release: z.boolean().optional() }))
    .mutation(({ ctx, input }) => {
      const t = call(() => hd.assignTicket(input.id, input.release ? null : ctx.user!));
      audit(ctx, input.release ? "helpdesk.released" : "helpdesk.assigned", input.id);
      return t;
    }),
});
