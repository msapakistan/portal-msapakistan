import { beforeEach, describe, expect, it } from "vitest";
import { activityDetails, activityInput, type ActivityInput } from "../shared/activities";
import { councilName, DEFAULT_COUNCILS } from "../shared/localCouncils";
import type { OfficialPosition } from "../shared/officialPositions";
import type { TrpcContext } from "./_core/context";
import { moduleForProcedurePath } from "./_core/trpc";
import { activityColumns } from "./adminActivitiesRouter";
import { setModuleEnabled } from "./config/modulePermissionService";
import { appRouter } from "./routers";
import { KINDS, planBulkImport, runBulkImport } from "./services/bulkImport";
import { resetLocalCouncilsForTests } from "./services/localCouncilService";
import * as accounts from "./services/memberAccountService";
import { listNationalOfficials, resetNationalOfficialsForTests } from "./services/nationalOfficialService";

const as = (role: "user" | "official" | "admin" | "superadmin", officialPosition?: OfficialPosition) => {
  const user = accounts.upsertUser({ openId: `t:${role}:${officialPosition}`, name: role, email: `${role}-${officialPosition}@example.com`, role, officialPosition, membershipStatus: "Active" });
  return appRouter.createCaller({
    user: user as TrpcContext["user"],
    req: { protocol: "https", headers: {}, socket: { remoteAddress: "127.0.0.1" } } as TrpcContext["req"],
    res: {} as TrpcContext["res"],
  }).admin;
};
const person = { term: "2025/26", group: "Executive Board" as const, name: "Member One", position: "President", council: "", note: "" };
const [A, B] = DEFAULT_COUNCILS.filter((c) => c.institute.includes(",")).map((c) => ({ ...c, name: councilName(c) }));

beforeEach(() => {
  accounts.resetMemberStoreForTests();
  resetLocalCouncilsForTests();
  resetNationalOfficialsForTests();
});

describe("national officials of every term", () => {
  it("is read by national officials and changed by the super admin", async () => {
    expect(moduleForProcedurePath("admin.nationalOfficials.list")).toBe("members");
    await as("superadmin").nationalOfficials.add(person);
    await expect(as("superadmin").nationalOfficials.add({ ...person, term: "2025-26", name: "member one" })).rejects.toMatchObject({ code: "CONFLICT" });
    for (const caller of [as("user"), as("official", "lc-president")]) await expect(caller.nationalOfficials.list()).rejects.toMatchObject({ code: "FORBIDDEN" });
    const { officials } = await as("official", "vpf").nationalOfficials.list();
    expect(officials).toMatchObject([{ term: "2025-26", name: "Member One" }]);
    const { id, ...official } = officials[0];
    await expect(as("admin").nationalOfficials.update({ id, official })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await as("superadmin").nationalOfficials.update({ id, official: { ...official, position: "Vice President" } });
    expect(listNationalOfficials()).toMatchObject([{ id, position: "Vice President" }]);
    await as("superadmin").nationalOfficials.remove({ id });
    expect(listNationalOfficials()).toEqual([]);
    await expect(as("superadmin").nationalOfficials.remove({ id })).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("imports a list once, newest term first", async () => {
    const list = ["Term\tGroup\tName\tPosition\tLocal council", "2023-24\tSupervising Council\tMember Two\tMember\t", `2025/26\tExecutive Board\tMember One\tPresident\t${A.institute}`, "2025-26\tExecutive Board\tMember One\tPresident\t", "2025-26\tBoard\tMember Three\tPresident\t"].join("\n");
    expect((await planBulkImport("nationalOfficials", list)).rows.map((r) => r.outcome)).toEqual(["create", "create", "problem", "problem"]);
    await runBulkImport("nationalOfficials", list, { id: 1 });
    expect(listNationalOfficials().map((o) => [o.term, o.council])).toEqual([["2025-26", A.name], ["2023-24", ""]]);
    expect((await planBulkImport("nationalOfficials", list)).rows.map((r) => r.outcome)).toEqual(["exists", "exists", "problem", "problem"]);
    const fuller = list.replace("Member\t\n", `Member\t${B.institute}\n`);
    expect((await planBulkImport("nationalOfficials", fuller)).rows[0].outcome).toBe("update");
    await runBulkImport("nationalOfficials", fuller, { id: 1 });
    expect(listNationalOfficials().map((o) => o.council)).toEqual([A.name, B.name]);
  });
});

describe("activities", () => {
  const head = "Title\tStart date\tLocal councils\tSDGs\tStatus\tType\n";
  const row = (values: Record<string, unknown>) => KINDS.activities.toRow(values as never, 1) as { startDate: Date; metadata: unknown };

  it("imports several councils, SDGs and a date with only the month", async () => {
    const plan = await planBulkImport("activities", head + [
      `Camp\tMay 2023\t${A.institute}; ${B.short}; Nowhere\t3, SDG 5\tCompleted\tActivity`,
      `Camp\tMay 2023\t${B.short}\t\tCompleted\tActivity`,
      `Camp\t2023-05-01\t${B.short}\t\tCompleted\tActivity`,
      "Talk\t12/05/2023\t\t18\tCompleted\tActivity",
      "Walk\tspring\t\t\tCompleted\tActivity",
    ].join("\n"));
    expect(plan.rows.map((r) => r.outcome)).toEqual(["create", "create", "problem", "problem", "problem"]);
    expect(plan.rows[0].notes.join()).toContain("Nowhere");
    const saved = row({ title: "Camp", startDate: new Date("2023-05-01"), localCouncil: `${A.institute}; ${B.short}`, sdgs: ["3", "SDG 5"], monthOnly: 1 });
    expect(activityDetails(saved.metadata)).toEqual({ localCouncils: [A.name, B.name], sdgs: [3, 5], monthOnly: true, nga: false });
  });

  it("reads the first imports, which kept one council", () => {
    expect(activityDetails({ localCouncil: "MSA-Pakistan X LC" })).toEqual({ localCouncils: ["MSA-Pakistan X LC"], sdgs: [], monthOnly: false, nga: false });
    expect(activityDetails(null).localCouncils).toEqual([]);
  });

  it("saves every field of the form, and keeps the time of a day that did not change", () => {
    const input: ActivityInput = activityInput.parse({
      title: " Camp ", description: "", type: "campaign", status: "approved", activityLevel: "national", standingCommittee: "SCOPH", startDate: "2026-03-14", endDate: null,
      monthOnly: false, venue: "", city: "", mode: "online", maxParticipants: 20, budget: null, localCouncils: [A.name], sdgs: [3],
    });
    const startDate = new Date("2026-03-14T09:30:00Z");
    expect(activityColumns(input, { startDate, endDate: startDate, metadata: { imported: true, localCouncil: "Old" } })).toMatchObject({
      title: "Camp", activityLevel: "national", standingCommittee: "SCOPH", mode: "online", startDate, endDate: null, metadata: { imported: true, localCouncils: [A.name], sdgs: [3], monthOnly: false },
    });
    expect(activityColumns({ ...input, startDate: "2026-03-15" }, { startDate, endDate: null, metadata: null }).startDate).toEqual(new Date("2026-03-15"));
    expect(activityInput.safeParse({ ...input, endDate: "2026-03-13" }).success).toBe(false);
  });

  it("is open to the officials whose position gives them Activities", async () => {
    setModuleEnabled("activities", true);
    await expect(as("official", "vpf").activities.stats()).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(as("official", "vpa").activities.stats()).resolves.toBeDefined();
  });
});
