/** Import existing members and send them their setup links. */
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { moduleEditProcedure, officialModuleProcedure, publicProcedure, router, superAdminProcedure } from "./_core/trpc";
import { logAuditForUser } from "./config/auditService";
import * as accounts from "./services/memberAccountService";
import * as invitations from "./services/memberInvitationService";
import { councilFor, membershipIdIssuer } from "./services/localCouncilService";
import { setTestPeriod } from "./services/registryService";
import { planMemberImport } from "./services/memberImport";

const listInput = z.object({
  text: z.string().min(1).max(5_000_000),
  /** Give members without an ID the next free one of their council. */
  assignIds: z.boolean().default(false),
});
/** Importing is the super admin's job, and only while they have it switched on. */
export const importProcedure = superAdminProcedure.use(({ next }) => {
  if (!invitations.getInvitationSettings().importEnabled) {
    throw new TRPCError({ code: "FORBIDDEN", message: "Member import is switched off." });
  }
  return next();
});

const plan = ({ text, assignIds }: z.infer<typeof listInput>) =>
  planMemberImport(text, accounts.findUserByIdentity, { councilFor, issuer: assignIds ? membershipIdIssuer : undefined });

export const memberInvitesRouter = router({
  /** For the public pages: is the membership form open? */
  applicationsOpen: publicProcedure.query(() => ({ open: invitations.getInvitationSettings().applicationsOpen })),

  overview: officialModuleProcedure("members").query(() => invitations.listInvitations()),

  previewImport: importProcedure.input(listInput).mutation(({ input }) => plan(input)),

  /** Creates the accounts. Sends nothing. */
  runImport: importProcedure.input(listInput).mutation(({ ctx, input }) => {
    const checked = plan(input);
    if (checked.error) throw new TRPCError({ code: "BAD_REQUEST", message: checked.error });
    const members = checked.rows.filter(r => r.outcome === "create").map(r => r.member);
    const ids = accounts.createImportedMembers(members);
    void logAuditForUser(ctx.user!, "member.imported", {
      category: "member",
      entityType: "member",
      after: { created: ids.length, userIds: ids },
    });
    return { created: ids.length, skipped: checked.rows.length - ids.length };
  }),

  /** One member, at any time: this is how testers get in during the test phase. */
  invite: officialModuleProcedure("members")
    .input(z.object({ userId: z.number().int().positive() }))
    .mutation(async ({ ctx, input }) => {
      const blockers = invitations.invitationBlockers();
      if (blockers.length) throw new TRPCError({ code: "PRECONDITION_FAILED", message: blockers.join(" ") });
      const sent = await invitations.sendInvitation(input.userId);
      if (!sent) throw new TRPCError({ code: "BAD_REQUEST", message: "Only an active member with an email address can be invited." });
      if (sent.emailId === null) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "The email could not be queued. Please try again." });
      void logAuditForUser(ctx.user!, "member.invited", { category: "member", entityType: "member", entityId: input.userId });
      return { ok: true };
    }),

  /** Whoever holds this link can open the account, so only the super admin gets it. */
  createLink: superAdminProcedure
    .input(z.object({ userId: z.number().int().positive() }))
    .mutation(({ ctx, input }) => {
      const url = invitations.createInvitationLink(input.userId);
      if (!url) throw new TRPCError({ code: "BAD_REQUEST", message: "A link can only be made for an active member who has no password yet." });
      void logAuditForUser(ctx.user!, "member.invite_link_created", { category: "member", entityType: "member", entityId: input.userId });
      return { url };
    }),

  startSending: superAdminProcedure
    .input(z.object({ audience: z.enum(["not-invited", "expired-or-failed", "testers"]) }))
    .mutation(async ({ ctx, input }) => {
      let added: number;
      try {
        added = await invitations.startSending(input.audience);
      } catch (error) {
        throw new TRPCError({ code: "PRECONDITION_FAILED", message: (error as Error).message });
      }
      void logAuditForUser(ctx.user!, "member.invitations_started", { category: "member", entityType: "member", after: { audience: input.audience, added } });
      return { added };
    }),

  /** Who takes part in the test phase. Sends nothing. */
  setTesters: superAdminProcedure
    .input(z.object({ userIds: z.array(z.number().int().positive()).min(1).max(5000), on: z.boolean() }))
    .mutation(({ ctx, input }) => {
      const changed = invitations.setTesters(input.userIds, input.on);
      void logAuditForUser(ctx.user!, input.on ? "member.testers_added" : "member.testers_removed", { category: "member", entityType: "member", after: { changed, userIds: input.userIds } });
      return { changed };
    }),

  stopSending: officialModuleProcedure("members").mutation(({ ctx }) => {
    const left = invitations.stopSending();
    void logAuditForUser(ctx.user!, "member.invitations_stopped", { category: "member", entityType: "member", after: { notSent: left } });
    return { left };
  }),

  updateSettings: superAdminProcedure
    .input(z.object({
      testPhase: z.boolean().optional(),
      applicationsOpen: z.boolean().optional(),
      importEnabled: z.boolean().optional(),
      dailyLimit: z.number().int().min(1).max(5000).optional(),
    }))
    .mutation(({ ctx, input }) => {
      const before = invitations.getInvitationSettings();
      const after = invitations.updateInvitationSettings(input);
      // One test phase: signing on behalf of officials and the silence of automatic emails end with it.
      if (before.testPhase && !after.testPhase) setTestPeriod(false);
      void logAuditForUser(ctx.user!, "member.invitation_settings", { category: "admin", entityType: "configuration", before, after });
      return after;
    }),
});
