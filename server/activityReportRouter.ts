/** The report and figures of each term's activities, for officials who can see activities. */
import { TRPCError } from "@trpc/server";
import { eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { activityDetails } from "@shared/activities";
import type { ReportRow } from "@shared/activityReport";
import { termKey } from "@shared/councilPosts";
import { showPartialDate } from "@shared/councilProfile";
import { pakistanDay } from "@shared/letterTerms";
import { activities, activityReports } from "../drizzle/schema.modules";
import { officialModuleProcedure, router } from "./_core/trpc";
import { getDb } from "./db";
import { logAuditForUser } from "./config/auditService";
import { highlightInput, messageInput, MAX_LINES, MESSAGE_POST_IDS, MESSAGE_POSTS, termStoryPart, type MessagePost } from "@shared/termStory";
import { holdersOf } from "./services/councilVacancyService";
import { councilFor } from "./services/localCouncilService";
import { listNationalOfficials } from "./services/nationalOfficialService";
import * as stories from "./services/termStoryService";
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
    return { id: a.id, title: a.title, on: a.startDate ? a.startDate.toISOString().slice(0, 10) : null, monthOnly: d.monthOnly, term: a.startDate ? termKey(letterTermFor(a.startDate).name) : null, status: a.status, level: a.level ?? "local", committee: a.committee || null, councils: d.localCouncils, sdgs: d.sdgs, participants: people.get(a.id) ?? null };
  });
}

/** Who held the post in that term, from the officials lists. */
function holder(term: string, council: string, post: MessagePost): { name: string; position: string } {
  if (council) {
    const entry = councilFor(council), held = entry ? holdersOf(entry, term).get(post) : undefined;
    return { name: held ?? "", position: `${MESSAGE_POSTS[post]}, ${council}` };
  }
  const found = listNationalOfficials().find((o) => termKey(o.term) === term && o.group === "Executive Board" && (post === "vpa" ? /vice.president.*activit/i.test(o.position) : /president/i.test(o.position) && !/vice/i.test(o.position)));
  return { name: found?.name ?? "", position: `${found?.position ?? MESSAGE_POSTS[post]}, MSA-Pakistan ${term}` };
}
const attempt = async <T,>(work: () => Promise<T>) => { try { return await work(); } catch (e) { throw e instanceof TRPCError ? e : new TRPCError({ code: "BAD_REQUEST", message: (e as Error).message }); } };

export const activityReportRouter = router({
  rows: procedure.query(async () => ({ rows: await activityRows(), now: termKey(letterTermFor(new Date()).name), written: stories.storyTerms() })),
  note: procedure.input(of).query(({ input }) => reportNote(input.term, input.council)),
  saveNote: procedure.input(of.extend({ text: z.string().trim().max(6_000) })).mutation(({ ctx, input }) => saveReportNote(input.term, input.council, input.text, ctx.user!.name ?? "An official")),
  story: procedure.input(of).query(({ input }) => ({ ...stories.termStory(input.term, input.council), holders: { president: holder(input.term, input.council, "president"), vpa: holder(input.term, input.council, "vpa") } })),
  picture: procedure.input(z.object({ key: z.string().max(80) })).query(({ input }) => stories.storyPicture(input.key)),
  /** The first lines of an activity's own description, to start from. */
  about: procedure.input(z.object({ id: z.number().int().positive() })).query(async ({ input }) => {
    const db = getDb(), [row] = db ? await db.select({ description: activities.description }).from(activities).where(eq(activities.id, input.id)).limit(1) : [];
    const text = (row?.description ?? "").replace(/\s+/g, " ").trim();
    return text.length <= 600 ? text : `${text.slice(0, 600).replace(/\s\S*$/, "")}…`.slice(0, MAX_LINES);
  }),
  saveMessage: procedure.input(of.extend({ post: z.enum(MESSAGE_POST_IDS), message: messageInput })).mutation(({ ctx, input }) => attempt(async () => {
    await stories.saveMessage(input.term, input.council, input.post, input.message, ctx.user!.name ?? "An official");
    void logAuditForUser(ctx.user!, "activity_report.message_saved", { category: "admin", entityType: "activity_report", after: { term: input.term, council: input.council, post: input.post, name: input.message.name, agreed: input.message.agreed } });
  })),
  saveHighlight: procedure.input(of.extend({ id: z.string().max(40).nullable(), highlight: highlightInput })).mutation(({ input }) => attempt(() => stories.saveHighlight(input.term, input.council, input.id, input.highlight))),
  moveHighlight: procedure.input(of.extend({ id: z.string().max(40), by: z.union([z.literal(-1), z.literal(1)]) })).mutation(({ input }) => stories.moveHighlight(input.term, input.council, input.id, input.by)),
  removeHighlight: procedure.input(of.extend({ id: z.string().max(40) })).mutation(({ input }) => stories.removeHighlight(input.term, input.council, input.id)),
  /** One report of a prepared content file. */
  load: procedure.input(termStoryPart).mutation(({ ctx, input }) => attempt(async () => {
    const by = ctx.user!.name ?? "An official", intro = Boolean(input.introduction) && !reportNote(input.term, input.council);
    if (intro) saveReportNote(input.term, input.council, input.introduction, by);
    return { ...(await stories.addStory(input, by)), intro };
  })),
  pdf: procedure.input(of.extend({ list: z.boolean() })).query(async ({ input }) =>
    `data:application/pdf;base64,${(await renderActivityReport(await activityRows(), input.term, input.council, input.list, showPartialDate(pakistanDay(new Date())))).toString("base64")}`),
});
