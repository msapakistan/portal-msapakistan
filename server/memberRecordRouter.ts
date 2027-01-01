/** A member's record: the member's own page, and the National Office adding to it. */
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { positionInput, positionRef, recordInput } from "@shared/memberRecord";
import { officialModuleProcedure, protectedProcedure, router } from "./_core/trpc";
import { logAuditForUser } from "./config/auditService";
import { canOpenCase, memberCasesFor } from "./services/disciplinaryService";
import * as accounts from "./services/memberAccountService";
import { deleteEvidence, evidenceFile, saveEvidence } from "./services/memberEditRequestService";
import { addEntries, changePosition, entriesOf, hasEntry, memberRecord, membershipChanges, recordFile, removeEntry } from "./services/memberRecordService";

const userId = z.number().int().positive();
const entryId = z.number().int().positive();

function memberOrThrow(id: number) {
  const user = accounts.findUserById(id);
  if (!user || (user.role ?? "user") !== "user") throw new TRPCError({ code: "NOT_FOUND", message: "Member not found." });
  return user;
}
type Viewer = Parameters<typeof canOpenCase>[0];

/** The record as one official may see it: disciplinary cases only when the case file is open to them. */
export async function recordForOfficial(viewer: Viewer, id: number) {
  const open = new Set(memberCasesFor(viewer, id).map((c) => c.id));
  return { ...(await memberRecord(memberOrThrow(id), (caseId) => open.has(caseId))), changes: membershipChanges(id) };
}

export const myRecordRouter = router({
  get: protectedProcedure.query(async ({ ctx }) => {
    const user = accounts.findUserById(ctx.user!.id);
    if (!user) throw new TRPCError({ code: "NOT_FOUND", message: "Your record was not found." });
    return { ...(await memberRecord(user, () => true)), changes: membershipChanges(user.id) };
  }),
  file: protectedProcedure.input(z.object({ entryId })).query(({ ctx, input }) => recordFile(ctx.user!.id, input.entryId)),
});

const staff = officialModuleProcedure("members");

export const adminMemberRecordRouter = router({
  get: staff.input(z.object({ userId })).query(({ ctx, input }) => recordForOfficial(ctx.user!, input.userId)),
  file: staff.input(z.object({ userId, entryId })).query(({ input }) => recordFile(input.userId, input.entryId)),
  add: staff.input(z.object({ userId, entry: recordInput, file: evidenceFile.nullable() })).mutation(async ({ ctx, input }) => {
    const member = memberOrThrow(input.userId);
    const entry = { ...input.entry, userId: member.id };
    if (hasEntry(entry)) throw new TRPCError({ code: "CONFLICT", message: "This is already on the member's record." });
    const [file = null] = input.file ? await saveEvidence([input.file]) : [];
    addEntries([{ ...entry, file, addedBy: ctx.user!.name?.trim() || "National Office" }]);
    void logAuditForUser(ctx.user!, "member.record_added", { category: "member", entityType: "member", entityId: member.id, after: input.entry });
  }),
  /** Adds a position when `was` is null. */
  savePosition: staff.input(z.object({ userId, was: positionRef.nullable(), position: positionInput })).mutation(({ ctx, input }) => {
    const member = memberOrThrow(input.userId);
    if (input.was) changePosition(member, input.was, input.position);
    else {
      const entry = { kind: "position" as const, title: input.position.title, issuer: input.position.body, on: input.position.term, details: "", link: null, userId: member.id };
      if (hasEntry(entry)) throw new TRPCError({ code: "CONFLICT", message: "This person already has this position in this term." });
      addEntries([{ ...entry, file: null, addedBy: ctx.user!.name?.trim() || "National Office" }]);
    }
    void logAuditForUser(ctx.user!, input.was ? "member.position_changed" : "member.position_added", { category: "member", entityType: "member", entityId: member.id, before: input.was, after: input.position });
  }),
  removePosition: staff.input(z.object({ userId, was: positionRef })).mutation(async ({ ctx, input }) => {
    const member = memberOrThrow(input.userId);
    const file = input.was.source === "added" ? entriesOf(member.id).find((e) => e.id === input.was.id)?.file : null;
    changePosition(member, input.was, null);
    if (file) await deleteEvidence([file]);
    void logAuditForUser(ctx.user!, "member.position_removed", { category: "member", entityType: "member", entityId: member.id, before: input.was });
  }),
  remove: staff.input(z.object({ userId, entryId })).mutation(async ({ ctx, input }) => {
    const gone = removeEntry(input.userId, input.entryId);
    if (!gone) throw new TRPCError({ code: "NOT_FOUND", message: "This entry has already been removed." });
    if (gone.file) await deleteEvidence([gone.file]);
    void logAuditForUser(ctx.user!, "member.record_removed", { category: "member", entityType: "member", entityId: input.userId, before: { kind: gone.kind, title: gone.title, on: gone.on } });
  }),
});
