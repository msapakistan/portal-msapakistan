/**
 * tRPC routes for inventory (admin.inventory) and travel (admin.travel).
 * Inventory and travel decisions need finance access; any official can
 * request travel and see their own requests.
 */
import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { officialModuleProcedure, officialProcedure, router } from "./_core/trpc";
import { logAuditEvent, generateCorrelationId } from "./config/auditService";
import * as as from "./services/assetsService";

const finance = officialModuleProcedure("finance");
const id = z.number().int().positive();
const category = z.enum(as.ITEM_CATEGORIES);
const condition = z.enum(as.ITEM_CONDITIONS);

function call<T>(fn: () => T): T {
  try {
    return fn();
  } catch (err) {
    if (err instanceof as.AssetsError) throw new TRPCError({ code: err.code, message: err.message });
    throw err;
  }
}

type Ctx = { user?: { id: number; email?: string | null } | null; req: { socket?: { remoteAddress?: string } } };
function audit(ctx: Ctx, action: string, entityType: string, entityId: number, after?: unknown) {
  void logAuditEvent({
    userId: ctx.user?.id,
    actorEmail: ctx.user?.email ?? undefined,
    action,
    category: "finance",
    entityType,
    entityId,
    after: after as never,
    ipAddress: ctx.req.socket?.remoteAddress,
    correlationId: generateCorrelationId(),
  });
}

const itemInput = z.object({
  id: id.optional(),
  name: z.string().min(2).max(120),
  category,
  quantity: z.number().int().min(0).max(100000),
  location: z.string().max(255).optional(),
  custodian: z.string().max(255).optional(),
  condition: condition.optional(),
  notes: z.string().max(1000).optional(),
});

export const inventoryRouter = router({
  stats: finance.query(() => as.inventoryStats()),
  list: finance
    .input(z.object({ category: category.optional(), condition: condition.optional(), query: z.string().max(100).optional() }).optional())
    .query(({ input }) => as.listItems(input ?? {})),
  save: finance.input(itemInput).mutation(({ ctx, input }) => {
    const item = call(() => as.saveItem(input));
    audit(ctx, input.id ? "inventory.updated" : "inventory.added", "inventory_item", item.id, { name: item.name, quantity: item.quantity });
    return item;
  }),
  lend: finance
    .input(z.object({ id, quantity: z.number().int().min(1), toName: z.string().min(2).max(120), purpose: z.string().max(300), dueAt: z.string().nullable().optional() }))
    .mutation(({ ctx, input }) => {
      const item = call(() => as.lendItem(ctx.user!, input.id, input));
      audit(ctx, "inventory.lent", "inventory_item", input.id, { quantity: input.quantity, to: input.toName });
      return item;
    }),
  returnLoan: finance
    .input(z.object({ id, loanId: id, condition: condition.optional() }))
    .mutation(({ ctx, input }) => {
      const item = call(() => as.returnLoan(input.id, input.loanId, input.condition));
      audit(ctx, "inventory.returned", "inventory_item", input.id, { loanId: input.loanId });
      return item;
    }),
});

export const travelRouter = router({
  /** Finance officials see every request; others see only their own. */
  canDecide: officialProcedure.query(({ ctx }) => {
    const u = ctx.user as { role?: string; officialModuleAccess?: string[] | null };
    return u.role === "superadmin" || (u.officialModuleAccess ?? []).includes("finance");
  }),
  stats: finance.query(() => as.travelStats()),
  list: finance
    .input(z.object({ status: z.enum(as.TRAVEL_STATUSES).optional() }).optional())
    .query(({ input }) => as.listTravel(input ?? {})),
  mine: officialProcedure.query(({ ctx }) => as.listTravel({ requesterId: ctx.user.id })),
  request: officialProcedure
    .input(
      z.object({
        purpose: z.string().min(5).max(500),
        fromCity: z.string().min(2).max(80),
        toCity: z.string().min(2).max(80),
        departDate: z.string(),
        returnDate: z.string(),
        mode: z.enum(as.TRAVEL_MODES),
        estimatedCost: z.number().min(0).max(10_000_000),
      })
    )
    .mutation(({ ctx, input }) => {
      const t = call(() => as.requestTravel(ctx.user, input));
      audit(ctx, "travel.requested", "travel_request", t.id, { number: t.number, estimatedCost: t.estimatedCost });
      return t;
    }),
  decide: finance
    .input(z.object({ id, approve: z.boolean(), note: z.string().max(500).optional(), approvedAmount: z.number().min(0).nullable().optional() }))
    .mutation(({ ctx, input }) => {
      const t = call(() => as.decideTravel(ctx.user!, input.id, input));
      audit(ctx, input.approve ? "travel.approved" : "travel.rejected", "travel_request", t.id, t.decision);
      return t;
    }),
  complete: officialProcedure
    .input(z.object({ id, actualCost: z.number().min(0).max(10_000_000), note: z.string().max(500).optional() }))
    .mutation(({ ctx, input }) => {
      const t = call(() => as.completeTravel(ctx.user, input.id, input));
      audit(ctx, "travel.completed", "travel_request", t.id, { actualCost: t.actualCost });
      return t;
    }),
  cancel: officialProcedure.input(z.object({ id })).mutation(({ ctx, input }) => {
    const t = call(() => as.cancelTravel(ctx.user, input.id));
    audit(ctx, "travel.cancelled", "travel_request", t.id);
    return t;
  }),
});
