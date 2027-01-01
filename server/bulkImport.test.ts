import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { DEFAULT_COUNCILS, matchCouncil, MEMBERSHIP_ID_FORMAT } from "@shared/localCouncils";
import { ACCOUNT_TYPES, OFFICIAL_POSITIONS, POSITION_COLUMN_VALUES } from "@shared/officialPositions";
import { users } from "../drizzle/schema";
import * as accounts from "./services/memberAccountService";
import { describeKinds, KIND_IDS, KINDS, planBulkImport, runBulkImport } from "./services/bulkImport";
import { councilFor, listCouncils, membershipIdIssuer, resetLocalCouncilsForTests, saveCouncil } from "./services/localCouncilService";
import { planMemberImport } from "./services/memberImport";

beforeEach(resetLocalCouncilsForTests);
afterEach(resetLocalCouncilsForTests);

describe("local councils and membership IDs", () => {
  it("matches what members write to one council", () => {
    expect(new Set(DEFAULT_COUNCILS.map((c) => c.institute)).size).toBe(70);
    for (const c of DEFAULT_COUNCILS) {
      expect(councilFor(c.institute)?.institute).toBe(c.institute);
      expect(councilFor(`MSA-Pakistan ${c.short} LC`)?.institute).toBe(c.institute);
    }
    expect(new Set(DEFAULT_COUNCILS.map((c) => c.code)).size).toBe(70);
    const two = [{ institute: "North College", short: "NC", code: "N1", aliases: ["City"] }, { institute: "South College", short: "SC", code: "S1", aliases: ["City"] }];
    expect(matchCouncil("city", two)).toBeNull();
    expect(matchCouncil("north college, lahore", two)?.code).toBe("N1");
    expect(matchCouncil("", two)).toBeNull();
  });

  it("numbers each council on from its highest ID", () => {
    accounts.upsertUser({ openId: "member:seq", name: "A", email: "seq@example.com", membershipId: "MSAP-Z9-0046/2026", membershipStatus: "Active" });
    const next = membershipIdIssuer(["MSAP-Z8-0009/2025"]);
    expect(next("Z9", 2026)).toBe("MSAP-Z9-0047/2026");
    expect(next("Z9", 2027)).toBe("MSAP-Z9-0048/2027");
    expect(next("Z8", 2026)).toBe("MSAP-Z8-0010/2026");
    expect(next("Z7", 2026)).toMatch(MEMBERSHIP_ID_FORMAT);
  });

  it("imports a council list, keeps the last number and refuses a name that is taken", async () => {
    const text = "Institute\tLC_Name\tLC_Code\tSystem_Counter\tAliases\nNew Test College\tMSA-Pakistan NTC LC\tq1\t12\tNTC Lahore, Test\nBad College\tBC\tcode\t\t";
    const plan = await planBulkImport("councils", text);
    expect(plan.rows.map((r) => r.outcome)).toEqual(["create", "problem"]);
    await runBulkImport("councils", text, { id: 1 });
    expect(listCouncils()).toHaveLength(71);
    expect(councilFor("ntc lahore")).toMatchObject({ short: "NTC", code: "Q1" });
    expect(membershipIdIssuer()("Q1", 2026)).toBe("MSAP-Q1-0013/2026");
    expect((await planBulkImport("councils", text)).rows[0].outcome).toBe("update");
    expect(saveCouncil(null, { institute: "Other", short: "ntc", code: "Q2", aliases: [] })).toBe(false);
    expect(saveCouncil("New Test College", { institute: "New Test College", short: "NTC", code: "Q2", aliases: [] })).toBe(true);
  });
});

describe("member list from the workflow sheet", () => {
  const sheet = [
    "TimeStamp\tEmail\tPersonal_Email\tFull_Name\tClass_Year\tYear_Grad\tInstitute\tPres_Status\tMem_ID",
    `Thu Oct 02 2025 21:21:11 GMT+0500 (Pakistan Standard Time)\ta@example.com\t\tMember A\t2nd year\t2029\t${DEFAULT_COUNCILS[0].institute}\tApproved\tMSAP-${DEFAULT_COUNCILS[0].code}-0300/2025`,
    `2026-03-01\tb@example.com\t\tMember B\t\t\t${DEFAULT_COUNCILS[0].institute}\tApproved\t`,
    `2026-03-01\tc@example.com\t\tMember C\t\t\t${DEFAULT_COUNCILS[0].institute}\tPending\t`,
    "2026-03-01\td@example.com\t\tMember D\t\t\tUnknown place\tApproved\t",
  ].join("\n");

  it("reads its headings, fills the council and only gives IDs when asked", () => {
    const strict = planMemberImport(sheet, () => undefined, { councilFor });
    // An approved member without an ID is added with the ID left blank; a pending one is not.
    expect(strict.rows.map((r) => r.outcome)).toEqual(["create", "create", "problem", "create"]);
    expect(strict.rows[1]).toMatchObject({ member: { membershipId: "" }, notes: [expect.stringMatching(/No ID yet/)] });
    const added = accounts.createImportedMembers(strict.rows.filter((r) => r.outcome === "create").map((r) => r.member));
    expect(added).toHaveLength(3);
    expect(accounts.findUserById(added[1])).toMatchObject({ membershipId: null, membershipStatus: "Active" });
    expect(accounts.changeMembershipId(added[1], "MSAP-Z5-0001/2026")).toBe("changed");
    expect(accounts.findUserByIdentity("MSAP-Z5-0001/2026")?.email).toBe("b@example.com");
    expect(strict.rows[0].member).toMatchObject({ name: "Member A", yearOfStudy: "2nd year", graduationYear: 2029, localCouncil: `MSA-Pakistan ${DEFAULT_COUNCILS[0].short} LC` });
    expect(strict.rows[0].member.joinDate?.toISOString().slice(0, 10)).toBe("2025-10-02");

    const giving = planMemberImport(sheet, () => undefined, { councilFor, issuer: membershipIdIssuer });
    expect(giving.rows.map((r) => r.outcome)).toEqual(["create", "create", "problem", "problem"]);
    expect(giving.rows[1].member.membershipId).toBe(`MSAP-${DEFAULT_COUNCILS[0].code}-0301/2026`);
  });
});

describe("bulk import of other modules", () => {
  it("accepts each module's own example file", async () => {
    for (const kind of describeKinds()) {
      const text = [kind.columns.map((c) => c.label), kind.columns.map((c) => c.example)].map((r) => r.join("\t")).join("\n");
      const plan = await planBulkImport(kind.id, text);
      expect(plan.error, kind.id).toBeNull();
      expect(plan.columns.every((c) => c.field), kind.id).toBe(true);
      // An NRF needs its activity in the portal first, and a certificate its member.
      expect(plan.rows[0].outcome, `${kind.id}: ${plan.rows[0].notes}`).toBe(["nrf", "memberRecords"].includes(kind.id) ? "problem" : "create");
    }
    expect(KIND_IDS).toEqual(expect.arrayContaining(["activities", "nef", "nrf"]));
  });

  it("explains rows it can't use", async () => {
    const plan = await planBulkImport("activities", "Title,Start date,End date,Level,Budget\nCamp,14/03/2026,13/03/2026,Local,100\nCamp,32/03/2026,,Village,ten\n,,,,5\nWalk,1/4/2026,,,\nWalk,01/04/2026,,,");
    expect(plan.rows.map((r) => r.outcome)).toEqual(["problem", "problem", "problem", "create", "problem"]);
    expect(plan.rows[1].notes).toHaveLength(3);
    expect(plan.rows[4].notes).toEqual(["Same as row 5"]);
    expect((await planBulkImport("events", "Title\nX")).error).toMatch(/Start date/);
  });
});

describe("account types", () => {
  it("keeps one person per position in each council", () => {
    const make = (email: string, position: "lc-vpm" | "lc-lome" | "it-manager" | "admin", localCouncil?: string) =>
      accounts.createOfficial({ name: email, email, position, localCouncil });
    const first = make("vpm1@example.com", "lc-vpm", "MSA-Pakistan AAA LC");
    expect(first.ok).toBe(true);
    expect(make("vpm2@example.com", "lc-vpm", "MSA-Pakistan AAA LC")).toMatchObject({ ok: false });
    expect(make("vpm2@example.com", "lc-vpm")).toMatchObject({ ok: false });
    expect(make("vpm3@example.com", "lc-vpm", "MSA-Pakistan BBB LC").ok).toBe(true);
    expect(make("lome@example.com", "lc-lome", "MSA-Pakistan AAA LC").ok).toBe(true);
    if (first.ok) accounts.updateOfficial(first.user.id, { active: false });
    expect(make("vpm2@example.com", "lc-vpm", "MSA-Pakistan AAA LC").ok).toBe(true);
  });

  it("gives each type only its own access", () => {
    const access = (email: string, position: "lc-president" | "national-team" | "it-manager" | "admin" | "vpa") => {
      const r = accounts.createOfficial({ name: email, email, position, localCouncil: "MSA-Pakistan CCC LC" });
      if (!r.ok) throw new Error(r.error);
      const u = accounts.findUserById(r.user.id)!;
      return (m: string) => accounts.canAccessModule(u, m);
    };
    for (const p of ["lc-president", "national-team"] as const) expect(access(`${p}@example.com`, p)("members")).toBe(false);
    const it = access("it@example.com", "it-manager");
    expect([it("config"), it("audit"), it("members"), it("officials")]).toEqual([true, true, false, false]);
    const admin = access("adm@example.com", "admin");
    expect([admin("members"), admin("finance"), admin("nef"), admin("officials")]).toEqual([true, true, true, false]);
    expect(access("vpa@example.com", "vpa")("nef")).toBe(true);
  });

  it("lists every position once and knows which the database column holds", () => {
    const listed = ACCOUNT_TYPES.flatMap((t) => t.positions);
    expect(new Set(listed).size).toBe(listed.length);
    expect(listed.every((p) => OFFICIAL_POSITIONS.includes(p))).toBe(true);
    expect([...users.officialPosition.enumValues].sort()).toEqual([...POSITION_COLUMN_VALUES].sort());
  });
});

it("shows a readable message when an ID is written wrongly", async () => {
  const { appRouter } = await import("./routers");
  const caller = appRouter.createCaller({ user: { id: 1, role: "superadmin", name: "S", email: "s@example.com" }, req: { headers: {} }, res: {} } as any);
  await expect(caller.admin.members.directory.changeMembershipId({ userId: 1, membershipId: "F2-47" })).rejects.toThrow(/Write the membership ID like MSAP-F2-0000\/2026/);
});

it("adds a past NEF to the activity that is already in the portal and keeps what is there", () => {
  const row = { id: 7, title: "Camp", description: "From the NEF", objectives: "Check 100 people", coordinators: "Made Up One; Made Up Two", reference: "PH01(25-26)", budget: 500, nefSubmittedAt: new Date("2026-01-02"), before: JSON.stringify({ description: "From the website", budget: null, metadata: { sdgs: [3] } }) };
  const set = (KINDS.nef as unknown as { toUpdate: (v: object, by: number) => Record<string, any> }).toUpdate(row, 1);
  expect(set).toMatchObject({ description: "From the website", budget: 500, nefDecision: "accepted", nefSubmittedBy: 1, metadata: { sdgs: [3], nef: { objectives: "Check 100 people", reference: "PH01(25-26)", coordinators: [{ name: "Made Up One", contact: "" }, { name: "Made Up Two", contact: "" }] } } });
  expect(set).not.toHaveProperty("status");
});
