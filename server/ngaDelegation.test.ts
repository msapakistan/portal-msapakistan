import { beforeEach, describe, expect, it } from "vitest";
import { electionCheck, lcWeight } from "../shared/ccc/voteRules";
import type { OfficialPosition } from "../shared/officialPositions";
import { DEFAULT_LIMITS } from "../shared/ngaDelegation";
import { EMPTY_PROFILE, type CouncilStatus } from "../shared/councilProfile";
import type { TrpcContext } from "./_core/context";
import * as ccc from "./config/cccEngine";
import * as access from "./config/modulePermissionService";
import { appRouter } from "./routers";
import { councilName, listCouncils, resetLocalCouncilsForTests, saveCouncilProfile } from "./services/localCouncilService";
import * as accounts from "./services/memberAccountService";
import { resetDelegationsForTests } from "./services/ngaDelegationService";

const council = listCouncils()[0], other = listCouncils()[1];
const user = (name: string, localCouncil: string, role: "user" | "official" | "superadmin" = "user", officialPosition?: OfficialPosition) =>
  accounts.upsertUser({ openId: `t:${name}`, name, email: `${name}@example.com`, role, officialPosition, localCouncil, membershipStatus: "Active" } as never);
const as = (u: ReturnType<typeof user>) => appRouter.createCaller({ user: u as TrpcContext["user"], req: { protocol: "https", headers: {}, socket: { remoteAddress: "127.0.0.1" } } as TrpcContext["req"], res: {} as TrpcContext["res"] });
const category = (status: CouncilStatus | null) => saveCouncilProfile(council.institute, { ...EMPTY_PROFILE, status });
const gov = (u: ReturnType<typeof user>) => [access.accessLevel(u, "governance"), access.accessLevel(u, "elections")];

let president: ReturnType<typeof user>, secretary: ReturnType<typeof user>, a: ReturnType<typeof user>, b: ReturnType<typeof user>, outsider: ReturnType<typeof user>, boss: ReturnType<typeof user>;
beforeEach(() => {
  accounts.resetMemberStoreForTests();
  ccc.resetCccStoreForTests();
  access.resetAllPermissions();
  resetLocalCouncilsForTests();
  resetDelegationsForTests();
  access.setModuleEnabled("governance", true);
  category("permanent");
  president = user("pres", council.institute, "official", "lc-president");
  secretary = user("sec", council.institute, "official", "lc-vpa");
  [a, b] = ["a", "b"].map((n) => user(n, council.institute));
  outsider = user("o", other.institute);
  boss = user("boss", "", "superadmin");
});
const send = (userIds: number[], plenaryUserId: number | null, who = president) => as(who).admin.councilMembers.delegation.save({ userIds, plenaryUserId });

describe("council delegations", () => {
  it("lets only the President name active members, within the category's limit", async () => {
    await expect(send([president.id], president.id)).rejects.toThrow(/No General Assembly/);
    ccc.scheduleSession({ title: "NGA" });
    await expect(send([a.id], a.id, secretary)).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(send([a.id, outsider.id], a.id)).rejects.toThrow(/active member of your council/);
    await expect(send([a.id], president.id)).rejects.toThrow(/plenary vote/);
    await expect(send([a.id], null)).rejects.toThrow(/plenary vote/);
    await as(boss).ccc.delegations.saveRules({ limits: { ...DEFAULT_LIMITS, "Permanent LC": { delegates: 2, plenary: true } }, closesOn: null });
    await expect(send([president.id, a.id, b.id], a.id)).rejects.toThrow(/at most 2/);
    await send([president.id, a.id], a.id);
    category("candidate");
    await expect(send([a.id], a.id)).rejects.toThrow(/no plenary vote/);
    await send([a.id], null);
    category("observer");
    await expect(send([a.id], null)).rejects.toThrow(/Observer Institute/);
    category("permanent");
    await as(boss).ccc.delegations.saveRules({ limits: DEFAULT_LIMITS, closesOn: "2020-01-01" });
    await expect(send([a.id], a.id)).rejects.toThrow(/last day/);
    await expect(as(president).ccc.delegations.saveRules({ limits: DEFAULT_LIMITS, closesOn: null })).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("gives delegates and the plenary voter their access until the assembly ends", async () => {
    const s = ccc.scheduleSession({ title: "NGA" });
    expect(gov(a)).toEqual(["none", "view"]);
    await send([president.id, a.id, b.id], a.id);
    expect([gov(a), gov(b), gov(president)]).toEqual([["edit", "edit"], ["comment", "edit"], ["comment", "edit"]]);
    access.setPositionLevels("nga-delegate", { governance: "view" });
    expect([gov(a)[0], gov(b)[0]]).toEqual(["edit", "view"]);
    access.setPositionLevels("member", { activities: "none" });
    expect(access.accessLevel(b, "activities")).toBe("none");
    access.setPersonLevels(b.id, { governance: "none" });
    expect(gov(b)[0]).toBe("none");
    // A limit lowered later leaves out those at the end of the list.
    await as(boss).ccc.delegations.saveRules({ limits: { ...DEFAULT_LIMITS, "Permanent LC": { delegates: 1, plenary: true } }, closesOn: null });
    expect(gov(a)).toEqual(["none", "view"]);
    await as(boss).ccc.delegations.saveRules({ limits: DEFAULT_LIMITS, closesOn: null });
    ccc.startSession(s.id);
    ccc.concludeSession(s.id, null);
    expect(gov(a)).toEqual(["none", "view"]);
  });

  it("fills the voter list, and a new proxy ends the old voting link", async () => {
    const s = ccc.scheduleSession({ title: "NGA" });
    ccc.startSession(s.id);
    await send([president.id, a.id, b.id], a.id);
    expect(ccc.listRoster(s.id).map((r) => r.memberName)).toEqual(["pres", "a", "b"]);
    expect(await as(a).member.seat.get()).toMatchObject({ plenary: true, ballot: null });
    await as(boss).ccc.access.add({ sessionId: s.id, lcName: councilName(council), lcEmail: "a@example.com" });
    const old = (await as(a).member.seat.get())!.ballot!;
    expect(old).toMatch(/^\/vote\//);
    expect((await as(b).member.seat.get())!.ballot).toBeNull();
    await send([president.id, b.id], b.id);
    expect(ccc.listRoster(s.id).map((r) => r.memberName)).toEqual(["pres", "b"]);
    const fresh = (await as(b).member.seat.get())!.ballot!;
    expect(fresh).not.toBe(old);
    expect(ccc.getBallotContext(old.slice(6))).toHaveProperty("error");
    expect(ccc.getBallotContext(fresh.slice(6))).not.toHaveProperty("error");
    expect(await as(a).member.seat.get()).toBeNull();
    expect(await as(outsider).member.seat.get()).toBeNull();
  });

  it("counts election votes with the limits in force", () => {
    const limits = { "Permanent LC": 12, "Temporary LC": 6, "Candidate LC": 2, "Coordinator Institute": 1 };
    expect([lcWeight("Permanent LC", 14, limits), lcWeight("Temporary LC", 9, limits), lcWeight("Candidate LC", 2, limits), lcWeight("Candidate LC", 9)]).toEqual([12, 6, 2, 1]);
    expect(electionCheck({ panel: [{ name: "X", type: "Temporary LC", delegates: 10 }], candidates: [{ name: "C", votes: 4 }], limits }).total).toBe(6);
  });
});
