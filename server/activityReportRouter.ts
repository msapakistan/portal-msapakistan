/** The report and figures of each term's activities, for officials who can see activities. */
import { TRPCError } from "@trpc/server";
import { inArray } from "drizzle-orm";
import { z } from "zod";
import { activityDetails } from "@shared/activities";
import type { ReportRow } from "@shared/activityReport";
import { termKey } from "@shared/councilPosts";
import { showPartialDate } from "@shared/councilProfile";
import { pakistanDay } from "@shared/letterTerms";
import { activities, activityReports } from "../drizzle/schema.modules";
import { officialModuleProcedure, router } from "./_core/trpc";
import { getDb } from "./db";
import { renderActivityReport, reportNote, saveReportNote } from "./services/activityReportService";
import { letterTermFor } from "./services/letterDesignService";

const procedure = officialModuleProcedure("activities");
const of = z.object({ term: z.string().trim().min(1).max(20), council: z.string().trim().max(255) });

export async function activityRows(): Promise<ReportRow[]> {
  const db = getDb();
  if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "The database is not available." });
  const [list, reports] = await Promise.all([
    db.select({ id: activities.id, title: activities.title, startDate: activities.startDate, status: activities.status, level: activities.activityLevel, committee: activities.standingCommittee, metadata: activities.metadata }).from(activities).limit(20_000),
    db.select({ id: activityReports.activityId, content: activityReports.content }).from(activityReports).where(inArray(activityReports.status, ["submitted", "approved"])),
  ]);
  const people = new Map<number, number>();
  for (const r of reports) { const n = (r.content as { participants?: unknown } | null)?.participants; if (typeof n === "number") people.set(r.id, Math.max(n, people.get(r.id) ?? 0)); }
  return list.map((a) => {
    const d = activityDetails(a.metadata);
    return { title: a.title, on: a.startDate ? a.startDate.toISOString().slice(0, 10) : null, monthOnly: d.monthOnly, term: a.startDate ? termKey(letterTermFor(a.startDate).name) : null, status: a.status, level: a.level ?? "local", committee: a.committee || null, councils: d.localCouncils, sdgs: d.sdgs, participants: people.get(a.id) ?? null };
  });
}

export const activityReportRouter = router({
  rows: procedure.query(async () => ({ rows: await activityRows(), now: termKey(letterTermFor(new Date()).name) })),
  note: procedure.input(of).query(({ input }) => reportNote(input.term, input.council)),
  saveNote: procedure.input(of.extend({ text: z.string().trim().max(6_000) })).mutation(({ ctx, input }) => saveReportNote(input.term, input.council, input.text, ctx.user!.name ?? "An official")),
  pdf: procedure.input(of.extend({ list: z.boolean() })).query(async ({ input }) =>
    `data:application/pdf;base64,${(await renderActivityReport(await activityRows(), input.term, input.council, input.list, showPartialDate(pakistanDay(new Date())))).toString("base64")}`),
});
