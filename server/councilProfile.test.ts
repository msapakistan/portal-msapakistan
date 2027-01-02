import { beforeEach, describe, expect, it } from "vitest";
import { isNationalOfficial } from "../shared/councilProfile";
import { DEFAULT_COUNCILS } from "../shared/localCouncils";
import type { OfficialPosition } from "../shared/officialPositions";
import type { TrpcContext } from "./_core/context";
import { appRouter } from "./routers";
import { planBulkImport, runBulkImport } from "./services/bulkImport";
import * as councils from "./services/localCouncilService";
import * as accounts from "./services/memberAccountService";

const C = DEFAULT_COUNCILS[0];
const LC = `MSA-Pakistan ${C.short} LC`;
const as = (role: "user" | "official" | "admin" | "superadmin", officialPosition?: OfficialPosition) => {
  const user = accounts.upsertUser({ openId: `t:${role}:${officialPosition}`, name: role, email: `${role}-${officialPosition}@example.com`, role, officialPosition, membershipStatus: "Active" });
  return appRouter.createCaller({
    user: user as TrpcContext["user"],
    req: { protocol: "https", headers: {}, socket: { remoteAddress: "127.0.0.1" } } as TrpcContext["req"],
    res: {} as TrpcContext["res"],
  }).admin.councils;
};
const list = [
  "LC\tRecord\tDate\tTerm\tName\tDetails",
  `${LC}\tStatus\t\t\t\tPermanent LC`,
  `${LC}\tLocation\t\t\t\tLahore, Punjab`,
  `${LC}\tFirst member\t30/04/2023\t\tMember One\t`,
  `${LC}\tEstablished\t12 May 2023\t\t\tAppointed`,
  `${LC}\tFirst activity\tMay 2023\t\t\tHealth camp`,
  `${LC}\tOfficial\t\t2025-26\tPast Person\tPresident`,
  `${LC}\tOfficial\t\t2025-26\t\tPresident`,
  "Nowhere College\tStatus\t\t\t\tPermanent LC",
].join("\n");

describe("local council profiles", () => {
  beforeEach(() => {
    accounts.resetMemberStoreForTests();
    councils.resetLocalCouncilsForTests();
  });

  it("opens for national officials only, and only the super admin edits", async () => {
    for (const caller of [as("user"), as("official", "lc-president"), as("official", "ci-coordinator"), as("official", "it-manager")]) {
      await expect(caller.profile({ name: C.short })).rejects.toMatchObject({ code: "FORBIDDEN" });
    }
    for (const caller of [as("official", "nome"), as("official", "vpf"), as("official", "supco"), as("admin"), as("superadmin")]) {
      await expect(caller.profile({ name: LC })).resolves.toMatchObject({ council: { institute: C.institute } });
    }
    const { profile } = await as("superadmin").profile({ name: C.short });
    await expect(as("admin").saveProfile({ short: C.short, profile })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(as("superadmin").profile({ name: "nowhere" })).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(isNationalOfficial(null)).toBe(false);
  });

  it("imports statuses, dates and officials, and changes nothing the second time", async () => {
    const plan = await planBulkImport("councilHistory", list.replace("12 May 2023", "12/05/2023"));
    expect(plan.rows.map((r) => r.outcome)).toEqual(["update", "update", "update", "create", "create", "create", "problem", "problem"]);
    expect((await planBulkImport("councilHistory", list)).rows[3].outcome).toBe("problem");
    await runBulkImport("councilHistory", list.replace("12 May 2023", "12/05/2023"), { id: 1 });
    expect(councils.councilProfile(C.institute)).toMatchObject({
      status: "permanent", city: "Lahore", province: "Punjab", firstMember: { on: "2023-04-30", name: "Member One" },
      history: [{ event: "activity", on: "2023-05" }, { event: "established", on: "2023-05-12", note: "Appointed" }],
      officials: [{ term: "2025-26", name: "Past Person", position: "President" }],
    });
    const again = await planBulkImport("councilHistory", list.replace("12 May 2023", "12/05/2023"));
    expect(new Set(again.rows.slice(0, 6).map((r) => r.outcome))).toEqual(new Set(["exists"]));
    // A corrected day replaces the old one instead of standing beside it.
    await runBulkImport("councilHistory", `LC\tRecord\tDate\n${LC}\tEstablished\t2023-05-20`, { id: 1 });
    expect(councils.councilProfile(C.institute).history.filter((h) => h.event === "established")).toEqual([{ event: "established", on: "2023-05-20", note: "" }]);
  });

  it("adds what the portal knows: officials with accounts and an earlier first member", async () => {
    await runBulkImport("councilHistory", `LC\tRecord\tDate\tName\n${LC}\tFirst member\t2026-05-01\tLater Member`, { id: 1 });
    const early = accounts.upsertUser({ openId: "t:early", name: "Early Member", email: "early@example.com", localCouncil: LC, membershipStatus: "Active" });
    accounts.changeJoinDate(early.id, new Date("2026-02-01T07:00:00Z"));
    accounts.upsertUser({ openId: "t:lcp", name: "Now President", email: "lcp@example.com", role: "official", officialPosition: "lc-president", localCouncil: LC });
    accounts.upsertUser({ openId: "t:other", name: "Other President", email: "o@example.com", role: "official", officialPosition: "lc-president", localCouncil: `MSA-Pakistan ${DEFAULT_COUNCILS[1].short} LC` });
    await expect(as("admin").profile({ name: C.short })).resolves.toMatchObject({
      members: 1, firstMember: { on: "2026-02-01", name: "Early Member" }, accounts: [{ name: "Now President", position: "Local Council President" }],
    });
  });

  it("knows the statuses from the start, and takes the rest as Coordinator Institutes", async () => {
    const status = (short: string) => councils.councilProfile(DEFAULT_COUNCILS.find((c) => c.short === short)!.institute).status;
    expect(["FMU", "KIMS", "ADMC", "LCWU", "AUMDC", "NMU"].map(status)).toEqual(["permanent", "temporary", "candidate", "observer", "coordinator", "coordinator"]);
    await runBulkImport("councilHistory", "LC\tRecord\tDetails\nMSA-Pakistan FMU LC\tStatus\tSuspended\nMSA-Pakistan NMU LC\tStatus\tObserver Institute", { id: 1 });
    expect(["FMU", "NMU"].map(status)).toEqual(["suspended", "observer"]);
  });

  it("keeps the history when a council is renamed or its list is imported again", async () => {
    await runBulkImport("councilHistory", `LC\tRecord\tDetails\n${LC}\tStatus\tCandidate Local Council`, { id: 1 });
    councils.saveCouncil(C.institute, { ...C, institute: "Renamed College" });
    expect(councils.councilProfile("Renamed College").status).toBe("candidate");
    await runBulkImport("councils", `Institute\tLC name\tLC code\nRenamed Again\t${C.short}\t${C.code}`, { id: 1 });
    expect(councils.councilProfile("Renamed Again").status).toBe("candidate");
  });
});
