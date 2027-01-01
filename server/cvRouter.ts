/** The CV Builder. Every call works on the signed-in person's own CVs. */
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { CV_PRESETS, cvSchema, MAX_CVS, type CvPreset } from "@shared/cv";
import { protectedProcedure, router } from "./_core/trpc";
import { renderCvPdf } from "./services/cvPdf";
import * as cvs from "./services/cvService";
import * as accounts from "./services/memberAccountService";

const id = z.number().int().positive();
const me = (userId: number) => {
  const user = accounts.findUserById(userId);
  if (!user) throw new TRPCError({ code: "NOT_FOUND", message: "Your account was not found." });
  return user;
};
const gone = () => new TRPCError({ code: "NOT_FOUND", message: "This CV no longer exists." });
const photoOf = (user: ReturnType<typeof me>) => { const m = /^data:image\/(?:png|jpeg);base64,(.+)$/.exec(user.profilePhotoUrl ?? ""); return m ? Buffer.from(m[1], "base64") : null; };
const lines = (user: ReturnType<typeof me>) => cvs.recordLines(user, accounts.getPortalBaseUrl());

export const cvRouter = router({
  open: protectedProcedure.query(async ({ ctx }) => {
    const user = me(ctx.user!.id);
    if (!cvs.cvsOf(user.id).length) {
      const first = await cvs.startingCv(user, accounts.getPortalBaseUrl());
      if (!cvs.cvsOf(user.id).length) cvs.addCv(user.id, first, null);
    }
    const fromRecord = await lines(user);
    return { cvs: cvs.cvsOf(user.id).map((c) => cvs.withRecord(c, fromRecord)), fromRecord, hasPhoto: Boolean(photoOf(user)) };
  }),
  /** A copy of one of the member's CVs, arranged for a purpose. */
  create: protectedProcedure.input(z.object({ from: id, name: cvSchema.shape.name, preset: z.enum(Object.keys(CV_PRESETS) as [CvPreset, ...CvPreset[]]).nullable() })).mutation(async ({ ctx, input }) => {
    const mine = cvs.cvsOf(ctx.user!.id), from = mine.find((c) => c.id === input.from);
    if (!from) throw gone();
    if (mine.length >= MAX_CVS) throw new TRPCError({ code: "BAD_REQUEST", message: `You can keep ${MAX_CVS} CVs. Delete one first.` });
    return cvs.withRecord(cvs.addCv(ctx.user!.id, { ...from, name: input.name }, input.preset), await lines(me(ctx.user!.id)));
  }),
  save: protectedProcedure.input(z.object({ id, cv: cvSchema })).mutation(async ({ ctx, input }) => {
    const row = cvs.saveCv(ctx.user!.id, input.id, cvs.withRecord(input.cv, await lines(me(ctx.user!.id))));
    if (!row) throw gone();
    return { updatedAt: row.updatedAt };
  }),
  remove: protectedProcedure.input(z.object({ id })).mutation(({ ctx, input }) => {
    if (cvs.cvsOf(ctx.user!.id).length < 2) throw new TRPCError({ code: "BAD_REQUEST", message: "This is your only CV. Make another one before you delete it." });
    if (!cvs.removeCv(ctx.user!.id, input.id)) throw gone();
  }),
  /** The PDF, in base64. */
  draw: protectedProcedure.input(z.object({ cv: cvSchema })).mutation(async ({ ctx, input }) => {
    const user = me(ctx.user!.id);
    return (await renderCvPdf(cvs.withRecord(input.cv, await lines(user)), photoOf(user))).toString("base64");
  }),
});
