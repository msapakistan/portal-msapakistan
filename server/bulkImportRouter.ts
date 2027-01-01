/** Bulk import for other modules, and the local council list. */
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { officialProcedure, router, superAdminProcedure } from "./_core/trpc";
import { logAuditForUser } from "./config/auditService";
import { importEngine } from "./config/importExportEngine";
import { importProcedure } from "./memberInvitesRouter";
import { describeKinds, KIND_IDS, planBulkImport, runBulkImport } from "./services/bulkImport";
import { councilDocumentInput, councilProfileSchema, isNationalOfficial } from "@shared/councilProfile";
import { activityDetails } from "@shared/activities";
import { councilPostOf, termKey } from "@shared/councilPosts";
import { activities } from "../drizzle/schema.modules";
import { getDb } from "./db";
import { letterTermFor } from "./services/letterDesignService";
import * as councils from "./services/localCouncilService";
import * as accounts from "./services/memberAccountService";
import { deleteEvidence, evidenceFile, readEvidence, saveEvidence } from "./services/memberEditRequestService";
import { recordFile } from "./services/memberRecordService";
import { recordForOfficial } from "./memberRecordRouter";
import { getInvitationSettings } from "./services/memberInvitationService";

const list = z.object({ kind: z.enum(KIND_IDS), text: z.string().min(1).max(5_000_000) });

export const bulkImportRouter = router({
  overview: superAdminProcedure.query(async () => ({
    enabled: getInvitationSettings().importEnabled,
    kinds: describeKinds(),
    history: (await importEngine.list({ limit: 20 })) as Array<{ id: number; type: string; fileName: string | null; successRows: number; errorRows: number; createdAt: Date }>,
  })),
  preview: importProcedure.input(list).mutation(({ input }) => planBulkImport(input.kind, input.text)),
  run: importProcedure.input(list.extend({ fileName: z.string().max(255).optional() })).mutation(async ({ ctx, input }) => {
    const result = await runBulkImport(input.kind, input.text, ctx.user!, input.fileName);
    if (result.error) throw new TRPCError({ code: "BAD_REQUEST", message: result.error });
    void logAuditForUser(ctx.user!, "import.completed", {
      category: "admin", entityType: input.kind, after: { saved: result.saved, skipped: result.skipped },
    });
    return result;
  }),
});

const entry = z.object({
  institute: z.string().trim().min(3).max(255),
  short: z.string().trim().min(2).max(60),
  code: z.string().trim().toUpperCase().regex(/^[A-Z]{1,3}\d{1,3}$/, "Write the code like F2."),
  aliases: z.array(z.string().trim().min(1).max(255)).max(30),
});

const national = officialProcedure.use(({ ctx, next }) => {
  if (!isNationalOfficial(ctx.user)) throw new TRPCError({ code: "FORBIDDEN", message: "Council histories are open to national officials only." });
  return next({ ctx });
});
const paper = z.object({ short: z.string().max(60), id: z.number().int().positive() });
const councilOrThrow = (name: string) => {
  const council = councils.listCouncils().find((c) => c.short.toLowerCase() === name.toLowerCase()) ?? councils.councilFor(name);
  if (!council) throw new TRPCError({ code: "NOT_FOUND", message: "This council is not in the Local Councils list." });
  return council;
};

export const councilsRouter = router({
  list: officialProcedure.query(() => {
    const members = accounts.countMembersByCouncil();
    return councils.listCouncils().map((c) => ({ ...c, name: councils.councilName(c), status: councils.councilProfile(c.institute).status, members: members.get(councils.councilName(c).toLowerCase()) ?? 0 }));
  }),
  /** The list page: each council with its members, officials and activities of every term. */
  overview: officialProcedure.query(async () => {
    const all = councils.listCouncils(), name = (t: Date) => termKey(letterTermFor(t).name), now = name(new Date());
    type InTerm = { members: number; officials: number; activities: number; head: string };
    const rows = new Map(all.map((c) => [c.institute, { members: 0, terms: {} as Record<string, InTerm> }]));
    const at = (institute: string, term: string) => (rows.get(institute)!.terms[term] ??= { members: 0, officials: 0, activities: 0, head: "" });
    const found = new Map<string, string | null>();
    const which = (text: string | null | undefined) => { const key = text ?? ""; if (!found.has(key)) found.set(key, councils.councilFor(key)?.institute ?? null); return found.get(key)!; };
    for (const m of accounts.membersWithCouncil()) {
      const c = which(m.localCouncil);
      if (!c) continue;
      rows.get(c)!.members++;
      if (m.joined) at(c, name(new Date(m.joined))).members++;
    }
    for (const c of all) for (const o of councils.councilProfile(c.institute).officials) {
      const t = at(c.institute, termKey(o.term)), post = councilPostOf(o.position);
      t.officials++;
      if (!t.head && post === "president") t.head = o.name;
    }
    for (const o of accounts.councilOfficialAccounts()) {
      const c = which(o.localCouncil), post = councilPostOf(o.position);
      if (c && post === "president") at(c, now).head ||= o.name;
    }
    const db = getDb();
    if (db) for (const a of await db.select({ startDate: activities.startDate, createdAt: activities.createdAt, status: activities.status, metadata: activities.metadata }).from(activities))
      if (!["draft", "submitted", "under_review", "rejected", "cancelled"].includes(a.status)) for (const c of Array.from(new Set(activityDetails(a.metadata).localCouncils.map(which)))) if (c) at(c, name(a.startDate ?? a.createdAt)).activities++;
    return { term: now, councils: all.map((c) => ({ ...c, name: councils.councilName(c), status: councils.councilProfile(c.institute).status, ...rows.get(c.institute)! })) };
  }),
  /** By short name, or whatever a member's record says. */
  profile: national.input(z.object({ name: z.string().max(500) })).query(({ input }) => ({
    ...councils.councilOverview(councilOrThrow(input.name)),
    term: letterTermFor(new Date()).name,
  })),
  /** One member of any council, for the national team. Email and phone need Members access. */
  member: national.input(z.object({ userId: z.number().int().positive() })).query(async ({ ctx, input }) => {
    const record = await recordForOfficial(ctx.user!, input.userId);
    const u = accounts.findUserById(input.userId)!;
    const contact = accounts.canAccessModule(ctx.user!, "members");
    return {
      id: u.id, name: u.name, membershipId: u.membershipId, status: u.membershipStatus, photoUrl: u.profilePhotoUrl ?? null,
      institution: u.institution, localCouncil: u.localCouncil, discipline: u.discipline, yearOfStudy: u.yearOfStudy, graduationYear: u.graduationYear,
      joined: accounts.joinedAt(u), contact: contact ? { email: u.email, phone: u.phone } : null, record,
    };
  }),
  memberFile: national.input(z.object({ userId: z.number().int().positive(), entryId: z.number().int().positive() })).query(({ input }) => recordFile(input.userId, input.entryId)),

  documentFile: national.input(paper).query(async ({ input }) => {
    const { institute } = councilOrThrow(input.short);
    const file = councils.councilDocuments(institute).find((d) => d.id === input.id)?.file;
    const data = file ? await readEvidence(file.key) : null;
    if (!data) throw new TRPCError({ code: "NOT_FOUND", message: "This file is no longer available." });
    return data;
  }),
  /** Adds a document, or changes one when `id` is given. Without a new file the old one stays. */
  saveDocument: superAdminProcedure.input(z.object({ short: z.string().max(60), id: z.number().int().positive().nullable(), document: councilDocumentInput, file: evidenceFile.nullable() })).mutation(async ({ ctx, input }) => {
    const { institute } = councilOrThrow(input.short);
    const before = input.id === null ? null : councils.councilDocuments(institute).find((d) => d.id === input.id);
    if (before === undefined) throw new TRPCError({ code: "NOT_FOUND", message: "This document has been removed. Reload the page." });
    if (!input.file && !input.document.link && !before?.file) throw new TRPCError({ code: "BAD_REQUEST", message: "Attach the document or paste a link to it." });
    const [file] = input.file ? await saveEvidence([input.file]) : [];
    if (before) {
      councils.updateCouncilDocument(institute, before.id, input.document, file);
      if (file && before.file) await deleteEvidence([before.file]);
    } else {
      councils.addCouncilDocument(institute, input.document, file ?? null, ctx.user!.name?.trim() || "Super admin");
    }
    void logAuditForUser(ctx.user!, before ? "council.document_changed" : "council.document_added", { category: "admin", entityType: "local_council", before: { institute, ...before }, after: { institute, ...input.document } });
  }),
  removeDocument: superAdminProcedure.input(paper).mutation(async ({ ctx, input }) => {
    const { institute } = councilOrThrow(input.short);
    const gone = councils.removeCouncilDocument(institute, input.id);
    if (!gone) throw new TRPCError({ code: "NOT_FOUND", message: "This document has already been removed." });
    if (gone.file) await deleteEvidence([gone.file]);
    void logAuditForUser(ctx.user!, "council.document_removed", { category: "admin", entityType: "local_council", before: { institute, type: gone.type, on: gone.on, version: gone.version } });
  }),
  saveProfile: superAdminProcedure.input(z.object({ short: z.string().max(60), profile: councilProfileSchema })).mutation(({ ctx, input }) => {
    const { institute } = councilOrThrow(input.short);
    const before = councils.councilProfile(institute);
    councils.saveCouncilProfile(institute, input.profile);
    void logAuditForUser(ctx.user!, "council.profile_saved", { category: "admin", entityType: "local_council", before: { institute, ...before }, after: { institute, ...input.profile } });
  }),
  save: superAdminProcedure.input(z.object({ previous: z.string().max(255).nullable(), entry })).mutation(({ ctx, input }) => {
    if (!councils.saveCouncil(input.previous, input.entry)) {
      throw new TRPCError({ code: "CONFLICT", message: "This institute or council name is already in the list." });
    }
    void logAuditForUser(ctx.user!, "council.saved", { category: "admin", entityType: "local_council", before: { institute: input.previous }, after: input.entry });
    return { ok: true };
  }),
  remove: superAdminProcedure.input(z.object({ institute: z.string().max(255) })).mutation(async ({ ctx, input }) => {
    const files = councils.councilDocuments(input.institute).flatMap((d) => (d.file ? [d.file] : []));
    councils.removeCouncil(input.institute);
    await deleteEvidence(files);
    void logAuditForUser(ctx.user!, "council.removed", { category: "admin", entityType: "local_council", before: input });
    return { ok: true };
  }),
});
