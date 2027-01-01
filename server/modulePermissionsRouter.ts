/** Module switches, and the access of each position and person. Super admin only, except what people read about themselves. */
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { ACCESS_AREAS, ACCESS_LEVELS, MEMBER_TYPES, STATUS_TYPES, statusKey, typeKey } from "@shared/moduleAccess";
import { ACCOUNT_TYPES, hasFullAccess } from "@shared/officialPositions";
import { protectedProcedure, publicProcedure, router, superAdminProcedure } from "./_core/trpc";
import { logAuditForUser } from "./config/auditService";
import * as access from "./config/modulePermissionService";
import * as accounts from "./services/memberAccountService";

const POSITIONS = [...MEMBER_TYPES, ...STATUS_TYPES.map(statusKey), ...ACCOUNT_TYPES.map((t) => typeKey(t.id)), ...ACCOUNT_TYPES.flatMap((t) => t.positions as string[])];
const levels = z.partialRecord(z.enum(ACCESS_AREAS.map((a) => a.id) as [string, ...string[]]), z.enum(ACCESS_LEVELS));
const userId = z.number().int().positive();

const personRow = (u: NonNullable<ReturnType<typeof accounts.findUserById>>) => ({
  id: u.id, name: u.name ?? u.email ?? `Account ${u.id}`, email: u.email ?? null, membershipId: u.membershipId ?? null,
  role: u.role ?? "user", position: u.officialPosition ?? null, localCouncil: u.localCouncil ?? null,
});
const personOrThrow = (id: number) => {
  const user = accounts.findUserById(id);
  if (!user) throw new TRPCError({ code: "NOT_FOUND", message: "This account no longer exists." });
  return user;
};

export const modulePermissionsRouter = router({
  /** Only whether recruitment applications are open. */
  publicAvailability: publicProcedure.query(() => ({ recruitment: access.isModuleEnabled("recruitment") })),

  myAccess: protectedProcedure.query(({ ctx }) => ({ access: access.accessLevels(ctx.user), enabledModules: access.getModuleAvailabilityMap() })),

  overview: superAdminProcedure.query(() => {
    const people = access.peopleWithExceptions();
    return {
      modules: access.getModuleAvailability(),
      standard: Object.fromEntries(POSITIONS.map((p) => [p, access.standardLevels(p)])),
      positions: access.allPositionLevels(),
      people: Array.from(people).flatMap(([id, exceptions]) => {
        const user = accounts.findUserById(id);
        return user ? [{ ...personRow(user), exceptions: Object.keys(exceptions).length }] : [];
      }).sort((a, b) => a.name.localeCompare(b.name)),
    };
  }),

  setAvailability: superAdminProcedure.input(z.object({ moduleId: z.enum(access.MODULE_LIST.map((m) => m.id)), enabled: z.boolean() })).mutation(({ ctx, input }) => {
    const before = access.isModuleEnabled(input.moduleId);
    if (access.CORE_MODULE_IDS.includes(input.moduleId) && !input.enabled) throw new TRPCError({ code: "BAD_REQUEST", message: "Membership always stays on." });
    access.setModuleEnabled(input.moduleId, input.enabled);
    if (before !== input.enabled) {
      void logAuditForUser(ctx.user!, input.enabled ? "module.enabled" : "module.disabled", { category: "admin", entityType: "portal_module", before: { moduleId: input.moduleId, enabled: before }, after: input });
    }
  }),

  savePosition: superAdminProcedure.input(z.object({ position: z.string().refine((p) => p !== "president" && POSITIONS.includes(p), "Choose a position from the list."), levels })).mutation(({ ctx, input }) => {
    const before = access.positionLevels(input.position);
    access.setPositionLevels(input.position, input.levels as Record<string, (typeof ACCESS_LEVELS)[number]>);
    void logAuditForUser(ctx.user!, "access.position_saved", { category: "admin", entityType: "module_access", before: { position: input.position, ...before }, after: { position: input.position, ...access.positionLevels(input.position) } });
  }),

  searchPeople: superAdminProcedure.input(z.object({ text: z.string().trim().min(2).max(120) })).query(({ input }) => accounts.searchAccounts(input.text, 12).map(personRow)),

  person: superAdminProcedure.input(z.object({ userId })).query(({ input }) => {
    const user = personOrThrow(input.userId);
    const exceptions = access.peopleWithExceptions().get(user.id) ?? {};
    const official = accounts.isOfficialRole(user.role);
    // What this person has without their exceptions.
    const usual = access.withoutExceptions(user, official);
    return { person: personRow(user), full: hasFullAccess(user), official, ended: access.termEnded(user), exceptions, usual };
  }),

  /** Replaces all of a person's exceptions. */
  savePerson: superAdminProcedure.input(z.object({ userId, levels })).mutation(({ ctx, input }) => {
    const user = personOrThrow(input.userId);
    if (hasFullAccess(user)) throw new TRPCError({ code: "BAD_REQUEST", message: "The super admin and the President always have full access." });
    const before = access.peopleWithExceptions().get(user.id) ?? {};
    access.setPersonLevels(user.id, input.levels as Record<string, (typeof ACCESS_LEVELS)[number]>);
    void logAuditForUser(ctx.user!, "access.person_saved", { category: "admin", entityType: "module_access", entityId: user.id, before, after: input.levels });
  }),
});
