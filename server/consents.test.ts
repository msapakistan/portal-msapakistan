import { beforeEach, describe, expect, it, vi } from "vitest";

const { stored, mail } = vi.hoisted(() => ({ stored: vi.fn(async () => ({ ok: true, data: { applicationRef: "APP-2027-00007", applicationId: "7" } })), mail: vi.fn(async (_: { to: string; file: Buffer }) => true) }));
vi.mock("./services/googleSheetsService", async (o) => ({ ...(await o<typeof import("./services/googleSheetsService")>()), submitMembershipApplication: stored }));
vi.mock("./services/emailService", async (o) => ({ ...(await o<typeof import("./services/emailService")>()), isSmtpConfigured: () => true, sendApplicationCopy: mail }));

import { ageOn, applicationNumber } from "@shared/consents";
import { appRouter } from "./routers";
import type { TrpcContext } from "./_core/context";
import { consentOfApplication, resetConsentsForTests } from "./services/consentService";
import { findUserById, issueSetupToken, resetMemberStoreForTests, upsertUser } from "./services/memberAccountService";
import { readTestPhaseFrom } from "./services/testPhase";
import { resetInvitationsForTests, updateInvitationSettings } from "./services/memberInvitationService";

const ctx = (user: TrpcContext["user"]) => ({ user, req: { protocol: "https", headers: {}, socket: { remoteAddress: `10.0.0.${Math.ceil(Math.random() * 250)}` } }, res: { cookie: () => undefined } } as unknown as TrpcContext);
const visitor = () => appRouter.createCaller(ctx(null));
const member = (email = "member@example.com") => upsertUser({ openId: `t:${email}`, email, name: "A Member", role: "user", membershipStatus: "Active" });
const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
const file = { fileName: "a.png", mimeType: "image/png", base64: PNG };
const yes = { privacy: true, documents: true, sharing: true, messages: true, newsletter: true, media: true } as const;
const form = {
  email: "New@Example.com", fullName: "New Person", contactNumber: "03001234567", age: 21, dateOfBirth: "2005-05-05", cnic: "35202-1234567-1", gender: "Female" as const, cityOfResidence: "Lahore", address: "House 1, Street 2",
  reasonForJoining: "To learn and to serve.", courseLevel: "Undergraduate (UG)" as const, courseOfStudy: "MBBS", yearOfStudy: "2nd year", institute: "A College", collegeRollNumber: "12", discoverySources: ["Institute"],
  profilePhoto: file, feeReceipt: file, cnicCopy: file, paymentAccountName: "New Person", termsAccepted: true as const, undertakingAccepted: true as const, introductionAcknowledged: true as const, incompleteAcknowledgement: true as const, consents: yes,
};

describe("consents", () => {
  beforeEach(() => {
    resetMemberStoreForTests(); resetInvitationsForTests(); resetConsentsForTests();
    stored.mockClear(); mail.mockClear();
    updateInvitationSettings({ testPhase: false });
    readTestPhaseFrom(() => false);
  });

  it("refuses an application unless every consent is given", async () => {
    await expect(visitor().membershipForm.submit({ ...form, consents: { ...yes, sharing: false as never } })).rejects.toThrow(/Sharing inside/);
    expect(stored).not.toHaveBeenCalled();
    for (const key of Object.keys(yes)) await expect(visitor().membershipForm.submit({ ...form, consents: { ...yes, [key]: false } })).rejects.toThrow(/Please agree to/);
    expect(stored).not.toHaveBeenCalled();
    await visitor().membershipForm.submit(form);
    expect(consentOfApplication(7)?.answers).toEqual(yes);
  });

  it("gives the applicant a PDF and emails it with their consents kept apart from the application", async () => {
    const r = await visitor().membershipForm.submit(form);
    expect(Buffer.from(r.copy.pdf!, "base64").subarray(0, 5).toString()).toBe("%PDF-");
    expect(r.copy.emailed).toBe(true);
    expect(mail.mock.calls[0][0]).toMatchObject({ to: "New@Example.com", number: "APP-2027-00007" });
    expect(consentOfApplication(7)?.copySentAt).toBeTruthy();
    expect((stored.mock.calls[0] as unknown[])[0]).not.toHaveProperty("consents");
  });

  it("sends no email by itself in the test phase", async () => {
    readTestPhaseFrom(() => true);
    const r = await visitor().membershipForm.submit(form);
    expect(r.copy).toMatchObject({ emailed: false, pdf: expect.any(String) });
    expect(mail).not.toHaveBeenCalled();
  });

  it("keeps the application when the email fails", async () => {
    mail.mockRejectedValueOnce(new Error("down"));
    const r = await visitor().membershipForm.submit(form);
    expect(r).toMatchObject({ success: true, copy: { emailed: false } });
    expect(r.copy.pdf).toBeTruthy();
  });

  it("asks applicants under 18 for a parent or guardian, by date of birth", async () => {
    const birth = `${new Date().getFullYear() - 16}-01-01`;
    await expect(visitor().membershipForm.submit({ ...form, dateOfBirth: birth })).rejects.toThrow(/under 18/);
    await visitor().membershipForm.submit({ ...form, dateOfBirth: birth, guardian: { name: "A Parent", contact: "03007654321" } });
    expect(consentOfApplication(7)?.guardian?.name).toBe("A Parent");
    expect(ageOn("2009-01-03", new Date(2027, 0, 2))).toBe(17);
    expect(ageOn("2009-01-02", new Date(2027, 0, 2))).toBe(18);
  });

  it("opens a member's account only after the policy, once, and not for officials", async () => {
    const m = member(), password = "longenough1";
    const first = issueSetupToken(m.id)!.rawToken;
    expect(await visitor().auth.setupTokenInfo({ token: first })).toMatchObject({ askConsent: true });
    await expect(visitor().auth.setupPassword({ token: first, password })).rejects.toThrow(/Privacy Policy/);
    await visitor().auth.setupPassword({ token: first, password, consent: { privacy: true, newsletter: true, media: true } });
    const again = issueSetupToken(m.id)!.rawToken;
    expect(await visitor().auth.setupTokenInfo({ token: again })).toMatchObject({ askConsent: false });
    const o = upsertUser({ openId: "t:o", email: "o@example.com", role: "official", membershipStatus: "Active" });
    expect(await visitor().auth.setupTokenInfo({ token: issueSetupToken(o.id)!.rawToken })).toMatchObject({ askConsent: false });
  });

  it("carries an applicant's answers over to their account, and lets them change their mind", async () => {
    await visitor().membershipForm.submit(form);
    const m = member("new@example.com"), mine = appRouter.createCaller(ctx(findUserById(m.id)!)).member.consent;
    expect(await mine.get()).toMatchObject({ newsletter: true, media: true });
    expect((await mine.get()).agreedAt).toBeTruthy();
    expect(await mine.change({ newsletter: false })).toMatchObject({ newsletter: false });
    const boss = upsertUser({ openId: "t:s", email: "s@example.com", role: "superadmin", membershipStatus: "Active" });
    expect(await appRouter.createCaller(ctx(boss)).admin.consent.list()).toMatchObject([{ email: "new@example.com", member: true, newsletter: false }]);
    await expect(appRouter.createCaller(ctx(findUserById(m.id)!)).admin.consent.list()).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("numbers applications by their record", () => expect(applicationNumber(12, "2027-03-01T00:00:00Z")).toBe("APP-2027-00012"));
});
