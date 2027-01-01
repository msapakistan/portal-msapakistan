/**
 * Editing the membership letter. It carries the officials' signatures, so
 * only the super admin and the sitting National President can open it.
 */
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { letterDesignSchema, letterFileSchema } from "@shared/letterDesign";
import { letterDateFor, letterTermsSchema, termUntil } from "@shared/letterTerms";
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

const termId = z.number().int().positive();
const draft = z.object({ termId, design: letterDesignSchema });

export const adminLetterRouter = router({
  /** Without a term: the one running today. */
  get: editor.input(z.object({ termId: termId.optional() }).optional()).query(({ input }) => call(() => letters.letterDesignForEditing(input?.termId))),

  saveTerms: editor.input(letterTermsSchema).mutation(async ({ ctx, input }) => {
    const before = letters.letterDesignForEditing().terms.map(({ name, from }) => ({ name, from }));
    call(() => letters.saveLetterTerms(input));
    await logAuditForUser(ctx.user, "letter.terms_saved", {
      category: "config",
      entityType: "letter_design",
      before: { terms: before },
      after: { terms: input.map(({ name, from }) => ({ name, from })) },
    });
  }),

  version: editor.input(z.object({ id: z.number().int().positive() })).query(({ input }) => {
    const design = letters.letterVersion(input.id);
    if (!design) throw new TRPCError({ code: "NOT_FOUND", message: "That version is no longer kept." });
    return design;
  }),

  asset: editor.input(z.object({ id: z.string().max(64) })).query(({ input }) => letters.letterAssetUrl(input.id)),

  addAsset: editor
    .input(z.object({ kind: z.enum(["image", "font"]), dataUrl: z.string().max(4_000_000, "That file is too large. Please use one under 3 MB.") }))
    .mutation(({ input }) => ({ id: call(() => letters.addLetterAsset(input.dataUrl, input.kind)) })),

  preview: editor.input(draft).mutation(async ({ input }) => {
    const { terms } = call(() => letters.letterDesignForEditing(input.termId));
    // Dated today, or on the last day of a term that is over.
    const until = termUntil(terms, input.termId);
    const joined = letterDateFor(new Date(Math.min(Date.now(), until ? Date.parse(`${until}T07:00:00Z`) : Infinity)));
    const { pdf, fits } = await renderLetterPdf(input.design, sampleLetterMember(joined));
    return { pdf: pdf.toString("base64"), fits };
  }),

  save: editor.input(draft).mutation(async ({ ctx, input }) => {
    call(() => letters.saveLetterDesign(input.termId, input.design, ctx.user.name?.trim() || ctx.user.email || "National Office"));
    const saved = letters.letterDesignForEditing(input.termId);
    await logAuditForUser(ctx.user, "letter.design_saved", {
      category: "config",
      entityType: "letter_design",
      after: { term: saved.design.term, officials: input.design.officials.map((o) => o.name) },
    });
    return saved;
  }),

  exportFile: editor.input(letterDesignSchema).mutation(async ({ ctx, input }) => {
    const file = call(() => letters.exportLetterDesign(input));
    await logAuditForUser(ctx.user, "letter.design_exported", { category: "config", entityType: "letter_design" });
    return file;
  }),

  /** Opens a design file as a draft; nothing changes for members until it is saved. */
  importFile: editor.input(letterFileSchema).mutation(({ input }) => call(() => letters.importLetterDesign(input))),
});
