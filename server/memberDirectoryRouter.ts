/** National Office members directory: find, open and edit members, and send them notices. */
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { MANUAL_STATUSES } from "@shared/moduleAccess";
import { officialModuleProcedure, protectedProcedure, router, superAdminProcedure } from "./_core/trpc";
import { logAuditForUser } from "./config/auditService";
import * as accounts from "./services/memberAccountService";
import { MEMBERSHIP_ID_EXAMPLE, MEMBERSHIP_ID_FORMAT } from "@shared/localCouncils";
import { pakistanDay } from "@shared/letterTerms";
import { councilFor, councilName, membershipIdIssuer } from "./services/localCouncilService";
import { letterTermFor } from "./services/letterDesignService";
import { isTester } from "./services/memberInvitationService";
import * as notices from "./services/memberNoticeService";

const staff = officialModuleProcedure("members");
const userId = z.number().int().positive();

function memberOrThrow(id: number) {
  const user = accounts.findUserById(id);
  if (!user || (user.role ?? "user") !== "user") {
    throw new TRPCError({ code: "NOT_FOUND", message: "Member not found." });
  }
  return user;
}

export const editableFields = z
  .object({
    name: z.string().trim().min(1).max(255),
    phone: z.string().max(25).nullable(),
    institution: z.string().max(255).nullable(),
    localCouncil: z.string().max(255).nullable(),
    discipline: z.string().max(100).nullable(),
    yearOfStudy: z.string().max(50).nullable(),
    graduationYear: z.number().int().min(1990).max(2100).nullable(),
  })
  .partial();

export async function applyMemberEdit(by: Parameters<typeof logAuditForUser>[0], id: number, fields: accounts.BulkChange["fields"]) {
  const { diffs } = accounts.applyBulkMemberChanges([{ id, fields }]);
  for (const d of diffs) {
    void logAuditForUser(by, "member.edited", {
      category: "member", entityType: "member", entityId: d.id, before: d.before, after: d.after,
    });
  }
  // An issued card keeps its approved details until a re-issue is approved.
  const card = await accounts.buildMemberCard(id);
  const reissue = Boolean(diffs.length && card?.issued && card.dataChangedSinceIssuance);
  if (reissue) await accounts.requestCardReissue(id);
  return { changed: diffs.length > 0, reissue };
}

export const adminMemberDirectoryRouter = router({
  list: staff.query(() => {
    const testing = new Set(accounts.listMembersForBulkEdit().map((r) => r.id).filter(isTester));
    return accounts.listMembersForBulkEdit().map((row) => {
      const user = accounts.findUserById(row.id)!;
      return {
        ...row,
        term: row.joinDate ? letterTermFor(new Date(row.joinDate)).name : null,
        access: user.passwordHash || user.loginMethod === "google" ? "joined" as const : user.setupTokenHash ? "invited" as const : "not-invited" as const,
        lastSignedIn: user.lastSignedIn ?? null,
        canEmail: notices.canEmailMember(user),
        tester: testing.has(row.id),
      };
    });
  }),

  get: staff.input(z.object({ userId })).query(async ({ input }) => {
    const user = memberOrThrow(input.userId);
    const card = await accounts.buildMemberCard(user.id);
    return {
      bio: user.bio ?? null,
      photoUrl: user.profilePhotoUrl ?? null,
      card: card && {
        issued: card.issued,
        issuedAt: card.issuedAt,
        expiresAt: card.expiresAt,
        signature: card.holderSignature.status,
        reissueRequested: card.reissueRequested,
      },
      // Reasons and evidence stay in Lifecycle, which has its own access.
      statusHistory: accounts
        .listLifecycleCases({ limit: Number.MAX_SAFE_INTEGER })
        .filter((c) => c.userId === user.id)
        .map((c) => ({ id: c.id, action: c.action, status: c.status, requestedAt: c.requestedAt })),
      notices: notices.noticesFor(user.id),
    };
  }),

  update: staff
    .input(
      z.object({
        userId,
        fields: editableFields,
      })
    )
    .mutation(async ({ ctx, input }) => {
      memberOrThrow(input.userId);
      return applyMemberEdit(ctx.user!, input.userId, input.fields);
    }),

  /** The email address is the sign-in name and receives password links, so only the super admin changes it. */
  changeEmail: superAdminProcedure
    .input(z.object({ userId, email: z.string().trim().toLowerCase().email().max(320) }))
    .mutation(({ ctx, input }) => {
      const before = memberOrThrow(input.userId).email;
      const result = accounts.changeMemberEmail(input.userId, input.email);
      if (result === "taken") throw new TRPCError({ code: "CONFLICT", message: "Another account already uses this email address." });
      if (result === "unchanged") return { linkCancelled: false };
      void logAuditForUser(ctx.user!, "member.email_changed", {
        category: "member", entityType: "member", entityId: input.userId, before: { email: before }, after: { email: input.email },
      });
      return { linkCancelled: result === "changed-link-cancelled" };
    }),

  /** The next free ID for a member's council, or null when no council matches. */
  nextMembershipId: staff
    .input(z.object({ localCouncil: z.string().max(255).nullable(), institution: z.string().max(500).nullable() }))
    .query(({ input }) => {
      const council = councilFor(input.localCouncil, input.institution);
      return { council: council && councilName(council), membershipId: council && membershipIdIssuer()(council.code) };
    }),

  changeMembershipId: staff
    .input(
      z.object({
        userId,
        membershipId: z.string().trim().toUpperCase()
          .regex(MEMBERSHIP_ID_FORMAT, `Write the membership ID like ${MEMBERSHIP_ID_EXAMPLE}.`),
      })
    )
    .mutation(({ ctx, input }) => {
      const before = memberOrThrow(input.userId).membershipId;
      const result = accounts.changeMembershipId(input.userId, input.membershipId);
      if (result === "taken") throw new TRPCError({ code: "CONFLICT", message: "Another member already has this membership ID." });
      if (result === "changed") {
        void logAuditForUser(ctx.user!, "member.membership_id_changed", {
          category: "member", entityType: "member", entityId: input.userId, before: { membershipId: before }, after: { membershipId: input.membershipId },
        });
      }
      return { changed: result === "changed" };
    }),

  /** Suspending, terminating and reinstating need a second official, so they stay in Lifecycle. */
  changeStatus: staff.input(z.object({ userId, status: z.enum(MANUAL_STATUSES) })).mutation(({ ctx, input }) => {
    const before = memberOrThrow(input.userId).membershipStatus ?? null;
    if (before === "Suspended" || before === "Terminated") throw new TRPCError({ code: "BAD_REQUEST", message: "Reinstate this member in Lifecycle first." });
    accounts.changeMembershipStatus(input.userId, input.status);
    void logAuditForUser(ctx.user!, "member.status_changed", { category: "member", entityType: "member", entityId: input.userId, before: { status: before }, after: { status: input.status } });
  }),

  /** The joining date decides which term's officials sign the membership letter. */
  changeJoinDate: staff
    .input(
      z.object({
        userId,
        joinDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Enter the date the member joined.")
          .transform((d) => new Date(`${d}T07:00:00Z`))
          .refine((d) => d.getTime() > Date.UTC(1990, 0) && pakistanDay(d) <= pakistanDay(new Date()), "The joining date can't be in the future."),
      })
    )
    .mutation(({ ctx, input }) => {
      const before = accounts.joinedAt(memberOrThrow(input.userId));
      accounts.changeJoinDate(input.userId, input.joinDate);
      void logAuditForUser(ctx.user!, "member.join_date_changed", {
        category: "member", entityType: "member", entityId: input.userId, before: { joinDate: pakistanDay(before) }, after: { joinDate: pakistanDay(input.joinDate) },
      });
    }),

  sendNotice: staff
    .input(
      z.object({
        userIds: z.array(userId).min(1).max(50_000),
        title: z.string().trim().min(3).max(150),
        body: z.string().trim().min(5).max(5000),
        email: z.boolean(),
      })
    )
    .mutation(({ ctx, input }) => {
      const notice = notices.sendNotice(ctx.user!, input);
      if (!notice) throw new TRPCError({ code: "BAD_REQUEST", message: "None of the chosen members could be found." });
      void logAuditForUser(ctx.user!, "member.notice_sent", {
        category: "member", entityType: "member_notice", entityId: notice.id,
        after: { title: notice.title, recipients: notice.recipients.length, emails: notice.emailTotal },
      });
      return { recipients: notice.recipients.length, emails: notice.emailTotal };
    }),

  sentNotices: staff.query(() => notices.listSentNotices()),

  withdrawNotice: staff.input(z.object({ id: z.number().int().positive() })).mutation(({ ctx, input }) => {
    const notice = notices.withdrawNotice(input.id);
    if (!notice) throw new TRPCError({ code: "NOT_FOUND", message: "Notice not found." });
    void logAuditForUser(ctx.user!, "member.notice_withdrawn", {
      category: "member", entityType: "member_notice", entityId: notice.id, before: { title: notice.title, body: notice.body },
    });
    return { ok: true };
  }),
});

/** A member's own notices from the National Office. */
export const memberOfficeNoticesRouter = router({
  mine: protectedProcedure.query(({ ctx }) => notices.noticesFor(ctx.user!.id)),
  markRead: protectedProcedure
    .input(z.object({ ids: z.array(z.number().int().positive()).max(1000) }))
    .mutation(({ ctx, input }) => {
      notices.markNoticesRead(ctx.user!.id, input.ids);
      return { ok: true };
    }),
});
