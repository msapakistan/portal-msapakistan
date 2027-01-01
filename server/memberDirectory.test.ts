import { beforeEach, describe, expect, it, vi } from "vitest";

const { queueNotice, smtp } = vi.hoisted(() => ({ queueNotice: vi.fn(async (): Promise<number | null> => 1), smtp: { on: true } }));
vi.mock("./services/emailService", async original => ({
  ...(await original<typeof import("./services/emailService")>()),
  queueMemberNoticeEmail: queueNotice,
  isSmtpConfigured: () => smtp.on,
}));

import { appRouter } from "./routers";
import type { TrpcContext } from "./_core/context";
import * as accounts from "./services/memberAccountService";
import { resetInvitationsForTests } from "./services/memberInvitationService";
import { resetMemberNoticesForTests, sendNextNoticeEmails } from "./services/memberNoticeService";

const callAs = (user: NonNullable<TrpcContext["user"]>) =>
  appRouter.createCaller({
    user,
    req: { protocol: "https", headers: {}, socket: { remoteAddress: "127.0.0.1" } } as TrpcContext["req"],
    res: {} as TrpcContext["res"],
  });
const as = (role: "user" | "official" | "admin" | "superadmin", officialPosition?: "vpm") =>
  callAs(accounts.upsertUser({ openId: `t:${role}`, name: role, email: `${role}@example.com`, role, officialPosition, membershipStatus: "Active" }));
const directory = (role: Parameters<typeof as>[0], position?: "vpm") => as(role, position).admin.members.directory;
const member = (n: number, invited = false) => {
  const u = accounts.upsertUser({ openId: `member:M-${n}`, membershipId: `M-${n}`, name: `Member ${n}`, email: `m${n}@example.com`, membershipStatus: "Active" });
  if (invited) accounts.issueSetupToken(u.id);
  return accounts.findUserById(u.id)!;
};
const text = { title: "Annual meeting", body: "Please join us on Sunday." };

describe("members directory", () => {
  beforeEach(() => {
    accounts.resetMemberStoreForTests();
    resetInvitationsForTests();
    resetMemberNoticesForTests();
    queueNotice.mockReset().mockResolvedValue(1);
    smtp.on = true;
  });

  it("is closed to members and to officials without members access", async () => {
    const m = member(1);
    for (const d of [directory("user"), directory("official")]) {
      await expect(d.list()).rejects.toMatchObject({ code: "FORBIDDEN" });
      await expect(d.get({ userId: m.id })).rejects.toMatchObject({ code: "FORBIDDEN" });
      await expect(d.update({ userId: m.id, fields: { name: "X" } })).rejects.toMatchObject({ code: "FORBIDDEN" });
      await expect(d.sendNotice({ userIds: [m.id], email: false, ...text })).rejects.toMatchObject({ code: "FORBIDDEN" });
      await expect(d.withdrawNotice({ id: 1 })).rejects.toMatchObject({ code: "FORBIDDEN" });
    }
  });

  it("lists members only, and never sends secrets to the browser", async () => {
    const m = member(1, true);
    const d = directory("superadmin");
    const all = await d.list();
    expect(all.map(r => r.id)).toEqual([m.id]);
    expect(all[0]).toMatchObject({ access: "invited", canEmail: true });
    expect(JSON.stringify([all, await d.get({ userId: m.id })])).not.toMatch(/passwordHash|setupToken|cnic|verificationToken/i);
    const officialId = accounts.findUserByIdentity("superadmin@example.com")!.id;
    await expect(d.get({ userId: officialId })).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(d.update({ userId: officialId, fields: { name: "X" } })).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(d.changeEmail({ userId: officialId, email: "x@example.com" })).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("edits only the given fields", async () => {
    const m = member(1);
    expect(await directory("admin").update({ userId: m.id, fields: { phone: "0300", graduationYear: 2028 } })).toEqual({ changed: true, reissue: false });
    expect(accounts.findUserById(m.id)).toMatchObject({ name: "Member 1", phone: "0300", graduationYear: 2028 });
  });

  it("asks for a card re-issue when an issued card shows old details", async () => {
    const m = member(1);
    await accounts.submitHolderSignature(m.id, "data:image/png;base64,iVBORw0KGgo=");
    await accounts.reviewCardSignature(m.id, "approve");
    const d = directory("admin");
    expect((await d.update({ userId: m.id, fields: { phone: "0300" } })).reissue).toBe(false);
    expect((await d.update({ userId: m.id, fields: { name: "New Name" } })).reissue).toBe(true);
    expect((await d.get({ userId: m.id })).card).toMatchObject({ issued: true, reissueRequested: true });
  });

  it("lets only the super admin change the sign-in email, and cancels the old link", async () => {
    const [m, other] = [member(1, true), member(2)];
    const change = { userId: m.id, email: "New@Example.com" };
    await expect(directory("admin").changeEmail(change)).rejects.toMatchObject({ code: "FORBIDDEN" });
    const d = directory("superadmin");
    await expect(d.changeEmail({ userId: m.id, email: other.email.toUpperCase() })).rejects.toMatchObject({ code: "CONFLICT" });
    expect(await d.changeEmail(change)).toEqual({ linkCancelled: true });
    expect(accounts.findUserBySetupTokenHash(m.setupTokenHash!)).toBeUndefined();
    expect(accounts.findUserByIdentity("m1@example.com")).toBeUndefined();
    expect(accounts.findUserByIdentity("new@example.com")?.id).toBe(m.id);
  });

  it("shows a notice only to its recipients, tracks reading and can withdraw it", async () => {
    const [a, b] = [member(1), member(2)];
    const d = directory("superadmin");
    const bossId = accounts.findUserByIdentity("superadmin@example.com")!.id;
    expect(await d.sendNotice({ userIds: [a.id, a.id, 9999, bossId], email: false, ...text })).toEqual({ recipients: 1, emails: 0 });
    const [mine] = await callAs(a).member.officeNotices.mine();
    expect(mine).toMatchObject({ ...text, read: false });
    expect(await callAs(b).member.officeNotices.mine()).toEqual([]);
    await callAs(b).member.officeNotices.markRead({ ids: [mine.id] });
    expect((await d.sentNotices())[0].read).toBe(0);
    await callAs(a).member.officeNotices.markRead({ ids: [mine.id] });
    expect((await d.sentNotices())[0]).toMatchObject({ read: 1, recipients: 1, recipientName: "Member 1" });
    await d.withdrawNotice({ id: mine.id });
    expect(await callAs(a).member.officeNotices.mine()).toEqual([]);
  });

  it("emails only invited members in the test phase, five a minute, and retries what wasn't queued", async () => {
    const invited = Array.from({ length: 6 }, (_, i) => member(i, true));
    const stranger = member(99);
    const d = directory("superadmin");
    expect(await d.sendNotice({ userIds: [...invited, stranger].map(m => m.id), email: true, ...text })).toEqual({ recipients: 7, emails: 6 });
    queueNotice.mockResolvedValueOnce(null);
    expect(await sendNextNoticeEmails()).toBe(0);
    expect((await d.sentNotices())[0].emailWaiting).toBe(6);
    expect(await sendNextNoticeEmails()).toBe(5);
    expect(await sendNextNoticeEmails()).toBe(1);
    expect(await sendNextNoticeEmails()).toBe(0);
    const addresses = queueNotice.mock.calls.slice(1).map(c => (c as unknown as [{ recipientEmail: string }])[0].recipientEmail);
    expect(new Set(addresses).size).toBe(6);
    expect(addresses).not.toContain(stranger.email);
  });

  it("stops waiting emails when a notice is withdrawn, and sends none without email settings", async () => {
    const m = member(1, true);
    const d = directory("superadmin");
    await d.sendNotice({ userIds: [m.id], email: true, ...text });
    await d.withdrawNotice({ id: (await d.sentNotices())[0].id });
    expect(await sendNextNoticeEmails()).toBe(0);
    smtp.on = false;
    expect((await d.sendNotice({ userIds: [m.id], email: true, ...text })).emails).toBe(0);
  });

  it("works for an official who is Vice-President for Members", async () => {
    const m = member(1);
    const d = directory("official", "vpm");
    expect(await d.list()).toHaveLength(1);
    expect((await d.update({ userId: m.id, fields: { phone: "1" } })).changed).toBe(true);
  });
});

describe("member photo", () => {
  beforeEach(() => accounts.resetMemberStoreForTests());
  const photo = (c: string) => "data:image/jpeg;base64," + c.repeat(200);
  const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

  it("is on the profile and draft card at once, and waits for approval on an issued card", async () => {
    const m = member(1);
    const mine = () => callAs(accounts.findUserById(m.id)!).member;
    await mine().card.setPhoto({ dataUrl: photo("A") });
    expect((await mine().portalProfile()).profilePhotoUrl).toBe(photo("A"));
    expect(await mine().card.get()).toMatchObject({ photoUrl: photo("A"), reissueRequested: false });

    await accounts.submitHolderSignature(m.id, PNG);
    await accounts.reviewCardSignature(m.id, "approve");
    await mine().card.setPhoto({ dataUrl: photo("B") });
    expect((await mine().portalProfile()).profilePhotoUrl).toBe(photo("B"));
    expect(await mine().card.get()).toMatchObject({ photoUrl: photo("A"), reissueRequested: true });
    const queued = accounts.listCardQueue({ status: "pending" });
    expect(queued).toMatchObject([{ request: "reissue", photoPreview: photo("B") }]);

    await accounts.reviewCardSignature(m.id, "approve", "reissue");
    expect(await mine().card.get()).toMatchObject({ photoUrl: photo("B"), reissueRequested: false });
  });
});
