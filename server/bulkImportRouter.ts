/** Bulk import for other modules, and the local council list. */
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { officialProcedure, router, superAdminProcedure } from "./_core/trpc";
import { logAuditForUser } from "./config/auditService";
import { importEngine } from "./config/importExportEngine";
import { importProcedure } from "./memberInvitesRouter";
import { describeKinds, KIND_IDS, planBulkImport, runBulkImport } from "./services/bulkImport";
import * as councils from "./services/localCouncilService";
import * as accounts from "./services/memberAccountService";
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

export const councilsRouter = router({
  list: officialProcedure.query(() => {
    const members = accounts.countMembersByCouncil();
    return councils.listCouncils().map((c) => ({ ...c, name: councils.councilName(c), members: members.get(councils.councilName(c).toLowerCase()) ?? 0 }));
  }),
  save: superAdminProcedure.input(z.object({ previous: z.string().max(255).nullable(), entry })).mutation(({ ctx, input }) => {
    if (!councils.saveCouncil(input.previous, input.entry)) {
      throw new TRPCError({ code: "CONFLICT", message: "This institute or council name is already in the list." });
    }
    void logAuditForUser(ctx.user!, "council.saved", { category: "admin", entityType: "local_council", before: { institute: input.previous }, after: input.entry });
    return { ok: true };
  }),
  remove: superAdminProcedure.input(z.object({ institute: z.string().max(255) })).mutation(({ ctx, input }) => {
    councils.removeCouncil(input.institute);
    void logAuditForUser(ctx.user!, "council.removed", { category: "admin", entityType: "local_council", before: input });
    return { ok: true };
  }),
});
