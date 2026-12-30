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
});
