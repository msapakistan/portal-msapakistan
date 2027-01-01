/**
 * Editing the membership letter. It carries the officials' signatures, so
 * only the super admin and the sitting National President can open it.
 */
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { letterDesignSchema, letterFileSchema } from "@shared/letterDesign";
import { officialProcedure, router } from "./_core/trpc";
import { logAuditForUser } from "./config/auditService";
import * as letters from "./services/letterDesignService";
import { renderLetterPdf, sampleLetterMember } from "./services/letterPdf";
import { canEditLetter } from "@shared/letterAccess";

const editor = officialProcedure.use(async ({ ctx, next }) => {
  if (!canEditLetter(ctx.user)) {
    throw new TRPCError({ code: "FORBIDDEN", message: "Only the super admin and the National President can change the membership letter." });
  }
  return next({ ctx });
});

function call<T>(fn: () => T): T {
  try {
    return fn();
  } catch (error) {
    if (error instanceof letters.LetterDesignError) throw new TRPCError({ code: "BAD_REQUEST", message: error.message });
    throw error;
  }
}

export const adminLetterRouter = router({
  get: editor.query(() => letters.letterDesignForEditing()),

  version: editor.input(z.object({ id: z.number().int().positive() })).query(({ input }) => {
    const design = letters.letterVersion(input.id);
    if (!design) throw new TRPCError({ code: "NOT_FOUND", message: "That version is no longer kept." });
    return design;
  }),

  asset: editor.input(z.object({ id: z.string().max(64) })).query(({ input }) => letters.letterAssetUrl(input.id)),

  addAsset: editor
    .input(z.object({ kind: z.enum(["image", "font"]), dataUrl: z.string().max(4_000_000, "That file is too large. Please use one under 3 MB.") }))
    .mutation(({ input }) => ({ id: call(() => letters.addLetterAsset(input.dataUrl, input.kind)) })),

  preview: editor.input(letterDesignSchema).mutation(async ({ input }) => {
    const { pdf, fits } = await renderLetterPdf(input, sampleLetterMember());
    return { pdf: pdf.toString("base64"), fits };
  }),

  save: editor.input(letterDesignSchema).mutation(async ({ ctx, input }) => {
    call(() => letters.saveLetterDesign(input, ctx.user.name?.trim() || ctx.user.email || "National Office"));
    await logAuditForUser(ctx.user, "letter.design_saved", {
      category: "config",
      entityType: "letter_design",
      after: { term: input.term, officials: input.officials.map((o) => o.name) },
    });
    return letters.letterDesignForEditing();
  }),

  exportFile: editor.input(letterDesignSchema).mutation(async ({ ctx, input }) => {
    const file = call(() => letters.exportLetterDesign(input));
    await logAuditForUser(ctx.user, "letter.design_exported", { category: "config", entityType: "letter_design" });
    return file;
  }),

  /** Opens a design file as a draft; nothing changes for members until it is saved. */
  importFile: editor.input(letterFileSchema).mutation(({ input }) => call(() => letters.importLetterDesign(input))),
});
