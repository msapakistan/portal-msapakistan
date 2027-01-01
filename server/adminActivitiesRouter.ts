/** The Activities page: list, add, edit and delete one activity at a time. */
import { TRPCError } from "@trpc/server";
import { desc, eq } from "drizzle-orm";
import { z } from "zod";
import { ACTIVITY_STATUSES, activityInput, type ActivityInput } from "@shared/activities";
import { activities, activityParticipants } from "../drizzle/schema.modules";
import { activityCertificatesRouter, activityHasCertificates } from "./activityCertificatesRouter";
import { activityReportRouter } from "./activityReportRouter";
import { officialModuleProcedure, router } from "./_core/trpc";
import { logAuditForUser } from "./config/auditService";
import { activitiesEngine } from "./config/activitiesEngine";
import { getDb } from "./db";
import { letterTermFor } from "./services/letterDesignService";

const procedure = officialModuleProcedure("activities");
const id = z.number().int().positive();

const database = () => {
  const db = getDb();
  if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "The database is not available. Nothing was saved." });
  return db;
};
async function find(activityId: number) {
  const [row] = await database().select().from(activities).where(eq(activities.id, activityId)).limit(1);
  if (!row) throw new TRPCError({ code: "NOT_FOUND", message: "This activity has been deleted. Reload the page." });
  return row;
}

/** A day is kept as midnight UTC. The time of day stays when the day is not changed. */
const dateFor = (day: string | null, before?: Date | null): Date | null =>
  day === null ? null : before?.toISOString().slice(0, 10) === day ? before : new Date(`${day}T00:00:00Z`);

export function activityColumns(input: ActivityInput, before?: { startDate: Date | null; endDate: Date | null; metadata: unknown }) {
  const { localCouncils, sdgs, monthOnly, nga, startDate, endDate, ...columns } = input;
  const { localCouncil: _old, ...kept } = (before?.metadata ?? {}) as Record<string, unknown>;
  return {
    ...columns,
    startDate: dateFor(startDate, before?.startDate),
    endDate: dateFor(endDate, before?.endDate),
    metadata: { ...kept, localCouncils, sdgs, monthOnly, nga },
  };
}

export const adminActivitiesRouter = router({
  certificates: activityCertificatesRouter,
  report: activityReportRouter,
  list: procedure.query(async () => (await database().select().from(activities).orderBy(desc(activities.startDate), desc(activities.id)).limit(5_000)).map((a) => ({ ...a, term: letterTermFor(a.startDate ?? a.createdAt).name }))),
  stats: procedure.query(() => activitiesEngine.getStats()),
  create: procedure.input(activityInput).mutation(async ({ ctx, input }) => {
    const [result] = await database().insert(activities).values({ ...activityColumns(input), organizedBy: ctx.user!.id, createdBy: ctx.user!.id });
    const created = Number(result.insertId);
    void logAuditForUser(ctx.user!, "activity.created", { category: "admin", entityType: "activity", entityId: created, after: input });
    return { id: created };
  }),
  update: procedure.input(z.object({ id, activity: activityInput })).mutation(async ({ ctx, input }) => {
    const before = await find(input.id);
    await database().update(activities).set({ ...activityColumns(input.activity, before), updatedAt: new Date() }).where(eq(activities.id, input.id));
    void logAuditForUser(ctx.user!, "activity.updated", { category: "admin", entityType: "activity", entityId: input.id, before: { title: before.title, status: before.status }, after: input.activity });
  }),
  updateStatus: procedure.input(z.object({ id, status: z.enum(ACTIVITY_STATUSES) })).mutation(async ({ ctx, input }) => {
    const before = await find(input.id);
    await database().update(activities).set({ status: input.status, updatedAt: new Date() }).where(eq(activities.id, input.id));
    void logAuditForUser(ctx.user!, "activity.status_changed", { category: "admin", entityType: "activity", entityId: input.id, before: { status: before.status }, after: { status: input.status } });
  }),
  delete: procedure.input(z.object({ id })).mutation(async ({ ctx, input }) => {
    const { title, status, startDate } = await find(input.id);
    if (await activityHasCertificates(input.id)) throw new TRPCError({ code: "CONFLICT", message: "Certificates were issued for this activity. Cancel them first, or set its status to Cancelled." });
    await database().transaction(async (tx) => {
      await tx.delete(activityParticipants).where(eq(activityParticipants.activityId, input.id));
      await tx.delete(activities).where(eq(activities.id, input.id));
    });
    void logAuditForUser(ctx.user!, "activity.deleted", { category: "admin", entityType: "activity", entityId: input.id, before: { title, status, startDate } });
  }),
});
