import { beforeEach, describe, expect, it, vi } from "vitest";

const { queueInvitation } = vi.hoisted(() => ({ queueInvitation: vi.fn(async () => 1) }));
vi.mock("./services/emailService", async original => ({
  ...(await original<typeof import("./services/emailService")>()),
  queueMemberInvitationEmail: queueInvitation,
}));

import { appRouter } from "./routers";
import type { TrpcContext } from "./_core/context";
import { resetMemberStoreForTests, upsertUser } from "./services/memberAccountService";
import { mayEnter, resendOwnLink, resetInvitationsForTests } from "./services/memberInvitationService";

const as = (role: "user" | "official" | "admin" | "superadmin") =>
  appRouter.createCaller({
    user: upsertUser({ openId: `t:${role}`, email: `${role}@example.com`, role, membershipStatus: "Active" }),
    req: { protocol: "https", headers: {}, socket: { remoteAddress: "127.0.0.1" } } as TrpcContext["req"],
    res: {} as TrpcContext["res"],
  }).memberInvites;
const list = { text: "Membership ID,Name,Email\nT-1,A Member,a@example.com" };

describe("member access settings", () => {
  beforeEach(() => {
    resetMemberStoreForTests();
    resetInvitationsForTests();
    queueInvitation.mockClear();
  });

  it("imports only for the super admin, and only while the switch is on", async () => {
    const boss = as("superadmin");
    await expect(boss.runImport(list)).rejects.toThrow(/switched off/);
    await boss.updateSettings({ importEnabled: true });
    await expect(as("admin").runImport(list)).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(as("admin").updateSettings({ importEnabled: true })).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(await boss.runImport(list)).toEqual({ created: 1, skipped: 0 });
    await boss.updateSettings({ importEnabled: false });
    await expect(boss.previewImport(list)).rejects.toThrow(/switched off/);
  });

  it("is invite-only during the test phase and not after it", async () => {
    const boss = as("superadmin");
    await boss.updateSettings({ importEnabled: true });
    await boss.runImport(list);
    expect((await boss.updateSettings({ applicationsOpen: true })).applicationsOpen).toBe(false);
    expect(await resendOwnLink("a@example.com")).toBe(false);

    expect(await boss.updateSettings({ testPhase: false })).toMatchObject({ testPhase: false, applicationsOpen: true });
    expect(await resendOwnLink("a@example.com")).toBe(true);
    expect((await boss.updateSettings({ applicationsOpen: false })).applicationsOpen).toBe(false);

    await boss.updateSettings({ applicationsOpen: true });
    expect(await boss.updateSettings({ testPhase: true })).toMatchObject({ applicationsOpen: false });
    expect(mayEnter({ role: "user", passwordHash: null, setupTokenHash: null, loginMethod: null })).toBe(false);
  });

  it("keeps the whole list for officials and shows members only the test members", async () => {
    const boss = as("superadmin"), caller = (role: "user" | "superadmin") => appRouter.createCaller({ user: upsertUser({ openId: `t:${role}`, email: `${role}@example.com`, role, membershipStatus: "Active" }), req: { protocol: "https", headers: {}, socket: {} } as TrpcContext["req"], res: {} as TrpcContext["res"] });
    await boss.updateSettings({ importEnabled: true });
    await boss.runImport({ text: `${list.text}\nT-2,B Member,b@example.com` });
    expect(queueInvitation).not.toHaveBeenCalled();
    const all = await caller("superadmin").admin.members.directory.list(), a = all.find((m) => m.name === "A Member")!, b = all.find((m) => m.name === "B Member")!;
    expect([a.tester, b.tester]).toEqual([false, false]);
    const seen = async () => (await caller("user").directory.listMembers({})).map((m) => m.name);
    expect(await seen()).not.toContain("A Member");
    await expect(as("admin").setTesters({ userIds: [a.id], on: true })).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(await boss.setTesters({ userIds: [a.id], on: true })).toEqual({ changed: 1 });
    expect(await seen()).toContain("A Member");
    expect(await seen()).not.toContain("B Member");
    expect(await caller("user").directory.getMemberProfile({ memberId: b.id })).toBeNull();
    expect(queueInvitation).not.toHaveBeenCalled();
    // A link given by hand makes someone a test member.
    await boss.createLink({ userId: b.id });
    expect(await seen()).toContain("B Member");
    await boss.setTesters({ userIds: [b.id], on: false });
    expect(await seen()).not.toContain("B Member");
    await boss.updateSettings({ testPhase: false });
    expect(await seen()).toEqual(expect.arrayContaining(["A Member", "B Member"]));
  });
});
