import { beforeEach, describe, expect, it } from "vitest";
import { canStartEdit, isCouncilBoard } from "../shared/councilAccess";
import { DEFAULT_COUNCILS } from "../shared/localCouncils";
import type { OfficialPosition } from "../shared/officialPositions";
import { moduleForProcedurePath } from "./_core/trpc";
import type { TrpcContext } from "./_core/context";
import { memberOfBoard } from "./councilMembersRouter";
import { appRouter } from "./routers";
import * as councils from "./services/localCouncilService";
import * as accounts from "./services/memberAccountService";
import * as requests from "./services/memberEditRequestService";

const [A, B] = DEFAULT_COUNCILS.map((c) => `MSA-Pakistan ${c.short} LC`);
const PDF = `data:application/pdf;base64,${Buffer.from("%PDF-1.4 a made-up migration letter").toString("base64")}`;
type Account = ReturnType<typeof accounts.upsertUser>;
const callerOf = (user: Account) =>
  appRouter.createCaller({
    user: user as TrpcContext["user"],
    req: { protocol: "https", headers: {}, socket: { remoteAddress: "127.0.0.1" } } as TrpcContext["req"],
    res: {} as TrpcContext["res"],
  });
const member = (name: string, localCouncil: string) =>
  accounts.upsertUser({ openId: `t:${name}`, name, email: `${name}@example.com`.replace(/ /g, "."), localCouncil, role: "user", membershipStatus: "Active" });
const official = (officialPosition: OfficialPosition, localCouncil: string | null = A) =>
  accounts.upsertUser({ openId: `t:${officialPosition}:${localCouncil}`, name: officialPosition, email: `${officialPosition}@example.com`, role: "official", officialPosition, localCouncil, membershipStatus: "Active" });

describe("a local council's own members", () => {
  let ours: Account, theirs: Account;
  beforeEach(() => {
    accounts.resetMemberStoreForTests();
    councils.resetLocalCouncilsForTests();
    requests.resetEditRequestsForTests();
    ours = member("Our Member", A);
    theirs = member("Their Member", B);
  });

  it("opens with the members module, which is on from the start", () => {
    for (const path of ["admin.councils.profile", "admin.councilMembers.list", "admin.editRequests.list"]) expect(moduleForProcedurePath(path)).toBe("members");
  });

  it("shows a board only its own council's members", async () => {
    const president = official("lc-president");
    const { members, mayRequest } = await callerOf(president).admin.councilMembers.list();
    expect(members.map((m) => m.id)).toEqual([ours.id]);
    expect(mayRequest).toBe(true);
    await expect(callerOf(president).admin.councilMembers.get({ userId: ours.id })).resolves.toMatchObject({ record: { activities: [] } });
    await expect(callerOf(president).admin.councilMembers.get({ userId: theirs.id })).rejects.toMatchObject({ code: "NOT_FOUND" });
    // The same rule guards the card and letter downloads.
    expect(memberOfBoard(president, ours.id)?.id).toBe(ours.id);
    expect(memberOfBoard(president, theirs.id)).toBeNull();
    expect(memberOfBoard(president, president.id)).toBeNull();
    expect(memberOfBoard(ours, ours.id)).toBeNull();
    for (const other of [ours, official("vpf", null), official("lc-president", "Nowhere College")]) {
      await expect(callerOf(other).admin.councilMembers.list()).rejects.toMatchObject({ code: "FORBIDDEN" });
    }
    expect(isCouncilBoard({ ...president, termEnd: new Date("2020-01-01") })).toBe(false);
  });

  it("lets only the president or coordinator start a change, which the member confirms and the National Office decides", async () => {
    const secretary = official("lc-secretary");
    expect(canStartEdit(secretary)).toBe(false);
    await expect(callerOf(secretary).admin.councilMembers.list()).resolves.toMatchObject({ mayRequest: false });
    await expect(callerOf(secretary).admin.councilMembers.requestEdit({ userId: ours.id, fields: { phone: "0300" }, reason: "Wrong number" })).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(canStartEdit(official("ci-coordinator"))).toBe(true);

    const lc = callerOf(official("lc-president")).admin.councilMembers;
    const office = callerOf(accounts.upsertUser({ openId: "t:admin", name: "Office", email: "office@example.com", role: "admin", membershipStatus: "Active" })).admin.editRequests;
    const mine = callerOf(ours).member.editRequests;
    await expect(lc.requestEdit({ userId: ours.id, fields: { localCouncil: B }, reason: "Has moved away" })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(lc.requestEdit({ userId: theirs.id, fields: { phone: "0300" }, reason: "Wrong number" })).rejects.toMatchObject({ code: "NOT_FOUND" });
    await lc.requestEdit({ userId: ours.id, fields: { name: "Our Corrected Member" }, reason: "Spelling on the CNIC" });
    await expect(lc.requestEdit({ userId: ours.id, fields: { phone: "0300" }, reason: "Wrong number" })).rejects.toMatchObject({ code: "CONFLICT" });

    const [request] = await mine.mine();
    expect(request.state).toBe("member");
    await expect(office.decide({ id: request.id, approve: true })).rejects.toMatchObject({ code: "CONFLICT" });
    await expect(callerOf(theirs).member.editRequests.answer({ id: request.id, confirm: true })).rejects.toMatchObject({ code: "NOT_FOUND" });
    await mine.answer({ id: request.id, confirm: true });
    expect(accounts.findUserById(ours.id)?.name).toBe("Our Member");
    await office.decide({ id: request.id, approve: true });
    expect(accounts.findUserById(ours.id)?.name).toBe("Our Corrected Member");
    await expect(office.decide({ id: request.id, approve: false })).rejects.toMatchObject({ code: "CONFLICT" });
  });

  it("sends a member's own request straight to the National Office, with evidence for a change of council", async () => {
    const mine = callerOf(ours).member.editRequests;
    const office = callerOf(accounts.upsertUser({ openId: "t:admin", name: "Office", email: "office@example.com", role: "admin", membershipStatus: "Active" })).admin.editRequests;
    const ask = (patch: object) => mine.create({ fields: { localCouncil: B }, reason: "Migrated this year", transfer: "migration", evidence: [{ name: "letter.pdf", data: PDF }], ...patch });
    await expect(ask({ evidence: [] })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(ask({ transfer: null })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(ask({ fields: { institution: DEFAULT_COUNCILS[1].institute, localCouncil: null }, evidence: [] })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(ask({ fields: { localCouncil: "Nowhere" } })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(ask({ evidence: [{ name: "page.html", data: PDF.replace("application/pdf", "text/html") }] })).rejects.toThrow();
    await expect(ask({ evidence: [{ name: "fake.png", data: PDF.replace("application/pdf", "image/png") }] })).rejects.toThrow();
    await ask({});

    const [request] = await office.list();
    expect(request).toMatchObject({ from: "member", state: "office", transfer: "migration", evidence: [{ name: "letter.pdf" }] });
    // It went to the National Office only.
    expect((await callerOf(official("lc-president")).admin.councilMembers.list()).requests).toEqual([]);
    const file = { id: request.id, key: request.evidence[0].key };
    await expect(office.evidence(file)).resolves.toBe(PDF);
    await expect(office.evidence({ ...file, key: "member-edit-requests" })).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(callerOf(official("lc-president")).admin.editRequests.evidence(file)).rejects.toMatchObject({ code: "FORBIDDEN" });
    await office.decide({ id: request.id, approve: true });
    expect(accounts.findUserById(ours.id)?.localCouncil).toBe(B);
  });

  it("takes back a request with its evidence, and stops members changing official details directly", async () => {
    const me = callerOf(ours).member;
    await me.editRequests.create({ fields: { localCouncil: B }, reason: "Migrated this year", transfer: "readmission", evidence: [{ name: "a.pdf", data: PDF }] });
    const [request] = await me.editRequests.mine();
    await expect(callerOf(theirs).member.editRequests.withdraw({ id: request.id })).rejects.toMatchObject({ code: "NOT_FOUND" });
    await me.editRequests.withdraw({ id: request.id });
    await expect(requests.readEvidence(request.evidence[0].key)).resolves.toBeNull();
    await expect(me.updateProfile({ localCouncil: B })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(me.updateProfile({ name: "Our Member", phone: "0300 1234567" })).resolves.toMatchObject({ success: true });
  });
});
