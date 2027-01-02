/** Consents of members, and the list of them for officials who handle membership. */
import { z } from "zod";
import { accountConsentInput } from "@shared/consents";
import { officialModuleProcedure, protectedProcedure, router } from "./_core/trpc";
import { consentList, consentsOf, recordConsent } from "./services/consentService";
import { findUserById } from "./services/memberAccountService";

const me = (user: { id: number; email: string | null; name: string | null }) => ({ userId: user.id, applicationId: null, name: user.name || user.email || "Member", email: user.email ?? "" });

export const myConsentRouter = router({
  get: protectedProcedure.query(({ ctx }) => consentsOf(ctx.user!)),
  /** Agreeing to the policy in force, for members who joined before it. */
  agree: protectedProcedure.input(accountConsentInput).mutation(({ ctx, input }) => {
    recordConsent({ ...me(ctx.user!), from: "account", answers: input });
    return consentsOf(ctx.user!);
  }),
  /** The newsletter and photos can be changed at any time. */
  change: protectedProcedure.input(z.object({ newsletter: z.boolean().optional(), media: z.boolean().optional() })).mutation(({ ctx, input }) => {
    const answers = { ...(input.newsletter !== undefined && { newsletter: input.newsletter }), ...(input.media !== undefined && { media: input.media }) };
    if (Object.keys(answers).length) recordConsent({ ...me(ctx.user!), from: "settings", answers });
    return consentsOf(ctx.user!);
  }),
});

export const adminConsentRouter = router({
  list: officialModuleProcedure("members").query(() => consentList((id) => findUserById(id)?.email ?? null)),
});
