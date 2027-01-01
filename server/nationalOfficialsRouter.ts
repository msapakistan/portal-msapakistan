/** National officials of every term: national officials read, the super admin edits. */
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { isNationalOfficial } from "@shared/councilProfile";
import { nationalOfficialInput, type NationalOfficialInput } from "@shared/nationalOfficials";
import { officialProcedure, router, superAdminProcedure } from "./_core/trpc";
import { logAuditForUser } from "./config/auditService";
import { letterTermFor } from "./services/letterDesignService";
import * as store from "./services/nationalOfficialService";

const id = z.number().int().positive();
const refuseTwice = (o: NationalOfficialInput, except?: number) => {
  if (store.hasNationalOfficial(o, except)) throw new TRPCError({ code: "CONFLICT", message: "This person already has this position in this term." });
};
const existing = (n: number) => {
  const official = store.findNationalOfficial(n);
  if (!official) throw new TRPCError({ code: "NOT_FOUND", message: "This entry has been removed. Reload the page." });
  return official;
};

export const nationalOfficialsRouter = router({
  list: officialProcedure.query(({ ctx }) => {
    if (!isNationalOfficial(ctx.user)) throw new TRPCError({ code: "FORBIDDEN", message: "This list is open to national officials only." });
    return { term: letterTermFor(new Date()).name.replace("/", "-"), officials: store.listNationalOfficials() };
  }),
  add: superAdminProcedure.input(nationalOfficialInput).mutation(({ ctx, input }) => {
    refuseTwice(input);
    store.addNationalOfficials([input]);
    void logAuditForUser(ctx.user!, "national_official.added", { category: "admin", entityType: "national_official", after: input });
  }),
  update: superAdminProcedure.input(z.object({ id, official: nationalOfficialInput })).mutation(({ ctx, input }) => {
    const before = existing(input.id);
    refuseTwice(input.official, input.id);
    store.updateNationalOfficial(input.id, input.official);
    void logAuditForUser(ctx.user!, "national_official.updated", { category: "admin", entityType: "national_official", before, after: input.official });
  }),
  remove: superAdminProcedure.input(z.object({ id })).mutation(({ ctx, input }) => {
    const before = existing(input.id);
    store.removeNationalOfficial(input.id);
    void logAuditForUser(ctx.user!, "national_official.removed", { category: "admin", entityType: "national_official", before });
  }),
});
