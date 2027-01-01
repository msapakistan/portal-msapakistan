/** A local council's Executive Board and its own members; edit requests pass through the member and the National Office. */
import { TRPCError } from "@trpc/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { canStartEdit, COUNCIL_REQUEST_FIELDS, isCouncilBoard, MAX_EVIDENCE_CHARS, MAX_EVIDENCE_FILES, REQUEST_FIELDS, type RequestField } from "@shared/councilAccess";
import { activities, activityParticipants } from "../drizzle/schema.modules";
import { officialModuleProcedure, officialProcedure, protectedProcedure, router } from "./_core/trpc";
import { logAuditForUser } from "./config/auditService";
import { getDb } from "./db";
import { applyMemberEdit, editableFields } from "./memberDirectoryRouter";
import { councilFor, councilName, listCouncils } from "./services/localCouncilService";
import * as accounts from "./services/memberAccountService";
import * as requests from "./services/memberEditRequestService";
import { sendNotice } from "./services/memberNoticeService";

type Viewer = Parameters<typeof isCouncilBoard>[0];
type Member = NonNullable<ReturnType<typeof accounts.findUserById>>;

const boardCouncil = (user: Viewer) => (isCouncilBoard(user) ? councilFor(user!.localCouncil) : null);
const councilOfMember = (u: Member) => councilFor(u.localCouncil ?? u.institution);

/** The member, when this official's council is the member's council. */
export function memberOfBoard(user: Viewer, memberId: number): Member | null {
  const council = boardCouncil(user);
  const member = council && accounts.findUserById(memberId);
  return member && (member.role ?? "user") === "user" && councilOfMember(member)?.institute === council.institute ? member : null;
}

const board = officialProcedure.use(({ ctx, next }) => {
  const council = boardCouncil(ctx.user);
  if (!council) throw new TRPCError({ code: "FORBIDDEN", message: "This page is for the Executive Board of a local council." });
  return next({ ctx: { ...ctx, council } });
});
const userId = z.number().int().positive();
const requestId = z.object({ id: z.number().int().positive() });
const note = z.string().trim().max(500);

function ownMember(user: Viewer, id: number): Member {
  const member = memberOfBoard(user, id);
  if (!member) throw new TRPCError({ code: "NOT_FOUND", message: "This member is not in your council." });
  return member;
}
const moved = (ok: boolean) => {
  if (!ok) throw new TRPCError({ code: "CONFLICT", message: "This request has already been answered. Please reload the page." });
};
const withMember = (r: requests.EditRequest) => {
  const u = accounts.findUserById(r.userId);
  return { ...r, member: { name: u?.name ?? "Former member", membershipId: u?.membershipId ?? null, joinedPortal: Boolean(u?.passwordHash || u?.loginMethod === "google") } };
};
const list = (changes: requests.EditRequest["changes"]) =>
  (Object.entries(changes) as Array<[RequestField, { from: requests.FieldValue; to: requests.FieldValue }]>).map(([k, c]) => `${REQUEST_FIELDS[k]}: ${c.to ?? "empty"} (instead of ${c.from ?? "empty"})`).join("\n");

async function activityHistory(id: number) {
  const db = getDb();
  if (!db) return [];
  return db
    .select({ title: activities.title, date: activities.startDate, role: activityParticipants.role, status: activityParticipants.status, certificate: activityParticipants.certificateIssued })
    .from(activityParticipants)
    .innerJoin(activities, eq(activities.id, activityParticipants.activityId))
    .where(eq(activityParticipants.userId, id))
    .limit(200);
}

/** What would really change, or an error when nothing would. */
function changesOf(member: Member, fields: z.infer<typeof editableFields>, allowed: readonly RequestField[]) {
  const changes: requests.EditRequest["changes"] = {};
  for (const key of allowed) {
    const raw = fields[key];
    if (raw === undefined) continue;
    const to = typeof raw === "string" ? raw.trim() || null : raw;
    const from = (member[key] as requests.FieldValue | undefined) ?? null;
    if (to !== from) changes[key] = { from, to };
  }
  if (!Object.keys(changes).length) throw new TRPCError({ code: "BAD_REQUEST", message: "Nothing was changed." });
  return changes;
}

/** True when the member would leave the council their record is in now. */
function leavesCouncil(member: Member, changes: requests.EditRequest["changes"]): boolean {
  const now = councilOfMember(member);
  if (!now) return false;
  const next = { localCouncil: member.localCouncil, institution: member.institution } as Record<string, string | null | undefined>;
  for (const key of ["localCouncil", "institution"] as const) if (changes[key]) next[key] = changes[key]!.to as string | null;
  return (["localCouncil", "institution"] as const).some((key) => changes[key] && councilFor(next[key])?.institute !== now.institute);
}

const MAGIC: Record<string, string> = { "application/pdf": "%PDF-", "image/png": "\x89PNG", "image/jpeg": "\xff\xd8\xff" };
const evidenceFile = z.object({
  name: z.string().trim().min(1).max(120),
  data: z.string().max(MAX_EVIDENCE_CHARS, "Each file must be under 1.5 MB.").refine((d) => {
    const m = /^data:(application\/pdf|image\/png|image\/jpeg);base64,([A-Za-z0-9+/]+=*)$/.exec(d);
    return Boolean(m && Buffer.from(m[2].slice(0, 24), "base64").toString("latin1").startsWith(MAGIC[m[1]]));
  }, "Evidence must be a PDF, PNG or JPEG file."),
});

export const councilMembersRouter = router({
  list: board.query(({ ctx }) => {
    const spelled = new Map<string, boolean>();
    const ours = (text: string | null) => {
      if (!text) return false;
      if (!spelled.has(text)) spelled.set(text, councilFor(text)?.institute === ctx.council.institute);
      return spelled.get(text)!;
    };
    return {
      mayRequest: canStartEdit(ctx.user),
      council: { name: councilName(ctx.council), short: ctx.council.short, code: ctx.council.code },
      members: accounts.listMembersForBulkEdit().filter((m) => ours(m.localCouncil ?? m.institution)),
      requests: requests.requestsWhere((r) => r.council === ctx.council.institute).map(withMember),
    };
  }),

  get: board.input(z.object({ userId })).query(async ({ ctx, input }) => {
    const member = ownMember(ctx.user, input.userId);
    const card = await accounts.buildMemberCard(member.id);
    return {
      photoUrl: member.profilePhotoUrl ?? null,
      joinedPortal: Boolean(member.passwordHash || member.loginMethod === "google"),
      card: card && { issued: card.issued, issuedAt: card.issuedAt, expiresAt: card.expiresAt },
      certificates: accounts.getMemberDocuments(member.id).filter((d) => d.type !== "Membership Letter" && d.type !== "Membership Card"),
      activities: await activityHistory(member.id),
      // Reasons stay with the National Office.
      statusHistory: accounts
        .listLifecycleCases({ limit: Number.MAX_SAFE_INTEGER })
        .filter((c) => c.userId === member.id)
        .map((c) => ({ id: c.id, action: c.action, status: c.status, requestedAt: c.requestedAt })),
    };
  }),

  requestEdit: board
    .input(z.object({ userId, fields: editableFields, reason: note.min(5, "Say why this should change.") }))
    .mutation(({ ctx, input }) => {
      if (!canStartEdit(ctx.user)) throw new TRPCError({ code: "FORBIDDEN", message: "Only the LC President or Coordinator can ask for a change." });
      const member = ownMember(ctx.user, input.userId);
      const changes = changesOf(member, input.fields, COUNCIL_REQUEST_FIELDS);
      if (leavesCouncil(member, changes)) throw new TRPCError({ code: "BAD_REQUEST", message: "Only the member can ask to move to another council. They do it under Settings, with evidence." });
      const by = `${ctx.user.name?.trim() || "An official"}, ${councilName(ctx.council)}`;
      const request = requests.addRequest({ userId: member.id, from: "council", council: ctx.council.institute, transfer: null, evidence: [], changes, reason: input.reason, requestedBy: by });
      if (!request) throw new TRPCError({ code: "CONFLICT", message: "This member already has a request waiting. Withdraw it first, or wait for the answer." });
      sendNotice(ctx.user, {
        userIds: [member.id], email: true, title: "Please check a change to your details",
        body: `${by} asked to correct your membership record:\n\n${list(changes)}\n\nReason: ${input.reason}\n\nOpen Notices in the member portal to confirm or decline. Nothing changes until you confirm and the National Office approves.`,
      });
      void logAuditForUser(ctx.user, "member.edit_requested", { category: "member", entityType: "member", entityId: member.id, after: { request: request.id, changes } });
    }),

  withdraw: board.input(requestId).mutation(({ ctx, input }) => {
    if (!canStartEdit(ctx.user)) throw new TRPCError({ code: "FORBIDDEN", message: "Only the LC President or Coordinator can withdraw a request." });
    if (requests.findRequest(input.id)?.council !== ctx.council.institute) throw new TRPCError({ code: "NOT_FOUND", message: "Request not found." });
    moved(requests.moveRequest(input.id, ["member", "office"], { state: "withdrawn", decidedAt: new Date().toISOString() }));
  }),
});

const memberOnly = protectedProcedure.use(({ ctx, next }) => {
  const member = accounts.findUserById(ctx.user!.id);
  if (!member || (member.role ?? "user") !== "user") throw new TRPCError({ code: "FORBIDDEN", message: "This is for members' own accounts." });
  return next({ ctx: { ...ctx, member } });
});

/** The member's own side: answer the council's request, or ask the National Office directly. */
export const memberEditRequestsRouter = router({
  mine: protectedProcedure.query(({ ctx }) => requests.requestsWhere((r) => r.userId === ctx.user!.id).slice(0, 20)),

  form: memberOnly.query(({ ctx: { member } }) => ({
    current: Object.fromEntries((Object.keys(REQUEST_FIELDS) as RequestField[]).map((k) => [k, (member[k] as requests.FieldValue | undefined) ?? null])) as Record<RequestField, requests.FieldValue>,
    councils: listCouncils().map(councilName),
  })),

  create: memberOnly
    .input(z.object({
      fields: editableFields,
      reason: note.min(5, "Say why this should change."),
      transfer: z.enum(["migration", "readmission"]).nullable(),
      evidence: z.array(evidenceFile).max(MAX_EVIDENCE_FILES),
    }))
    .mutation(async ({ ctx, input }) => {
      const { member } = ctx;
      const changes = changesOf(member, input.fields, Object.keys(REQUEST_FIELDS) as RequestField[]);
      if (changes.localCouncil?.to && !councilFor(String(changes.localCouncil.to))) throw new TRPCError({ code: "BAD_REQUEST", message: "Choose a local council from the list." });
      const moves = leavesCouncil(member, changes);
      if (moves && !input.transfer) throw new TRPCError({ code: "BAD_REQUEST", message: "Say whether you are changing council because of migration or readmission." });
      if (moves && !input.evidence.length) throw new TRPCError({ code: "BAD_REQUEST", message: "Attach evidence, such as your migration or admission letter." });
      const taken = () => new TRPCError({ code: "CONFLICT", message: "You already have a request waiting. Withdraw it first, or wait for the answer." });
      if (requests.hasOpenRequest(member.id)) throw taken();
      const evidence = await requests.saveEvidence(input.evidence);
      const request = requests.addRequest({
        userId: member.id, from: "member", council: null, transfer: moves ? input.transfer : null, evidence, changes, reason: input.reason, requestedBy: member.name?.trim() || "The member",
      });
      if (!request) {
        await requests.deleteEvidence(evidence);
        throw taken();
      }
      void logAuditForUser(ctx.user!, "member.edit_requested", { category: "member", entityType: "member", entityId: member.id, after: { request: request.id, changes } });
    }),

  withdraw: protectedProcedure.input(requestId).mutation(async ({ ctx, input }) => {
    const request = requests.findRequest(input.id);
    if (request?.userId !== ctx.user!.id || request.from !== "member") throw new TRPCError({ code: "NOT_FOUND", message: "Request not found." });
    moved(requests.moveRequest(input.id, ["office"], { state: "withdrawn", decidedAt: new Date().toISOString() }));
    await requests.deleteEvidence(request.evidence);
  }),

  answer: protectedProcedure.input(requestId.extend({ confirm: z.boolean() })).mutation(({ ctx, input }) => {
    if (requests.findRequest(input.id)?.userId !== ctx.user!.id) throw new TRPCError({ code: "NOT_FOUND", message: "Request not found." });
    moved(requests.moveRequest(input.id, ["member"], { state: input.confirm ? "office" : "declined", memberAt: new Date().toISOString() }));
    void logAuditForUser(ctx.user!, input.confirm ? "member.edit_confirmed" : "member.edit_declined", { category: "member", entityType: "member", entityId: ctx.user!.id, after: { request: input.id } });
  }),
});

const staff = officialModuleProcedure("members");

/** The National Office's queue: requests from members, and a council's once the member has confirmed. */
export const adminEditRequestsRouter = router({
  list: staff.query(() => requests.requestsWhere((r) => r.state !== "withdrawn").slice(0, 300).map(withMember)),
  evidence: staff.input(requestId.extend({ key: z.string().max(64) })).query(async ({ ctx, input }) => {
    const request = requests.findRequest(input.id);
    const data = request?.evidence.some((f) => f.key === input.key) ? await requests.readEvidence(input.key) : null;
    if (!data) throw new TRPCError({ code: "NOT_FOUND", message: "This file is no longer available." });
    void logAuditForUser(ctx.user!, "member.evidence_opened", { category: "member", entityType: "member", entityId: request!.userId, after: { request: input.id } });
    return data;
  }),

  decide: staff.input(requestId.extend({ approve: z.boolean(), note: note.default("") })).mutation(async ({ ctx, input }) => {
    const request = requests.findRequest(input.id);
    if (!request) throw new TRPCError({ code: "NOT_FOUND", message: "Request not found." });
    moved(requests.moveRequest(input.id, ["office"], {
      state: input.approve ? "approved" : "rejected", note: input.note, decidedAt: new Date().toISOString(), decidedBy: ctx.user!.name?.trim() || "National Office",
    }));
    const result = input.approve
      ? await applyMemberEdit(ctx.user!, request.userId, Object.fromEntries(Object.entries(request.changes).map(([k, c]) => [k, c!.to])))
      : null;
    void logAuditForUser(ctx.user!, input.approve ? "member.edit_approved" : "member.edit_rejected", { category: "member", entityType: "member", entityId: request.userId, after: { request: request.id, note: input.note } });
    sendNotice(ctx.user!, {
      userIds: [request.userId], email: false, title: input.approve ? "Your details were updated" : "Your details were not changed",
      body: input.approve ? `The National Office approved this change:\n\n${list(request.changes)}` : `The National Office did not approve ${request.from === "member" ? "your request" : "the change your council asked for"}.${input.note ? `\n\n${input.note}` : ""}`,
    });
    return { reissue: result?.reissue ?? false };
  }),
});
