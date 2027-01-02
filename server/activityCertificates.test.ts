import { beforeEach, describe, expect, it } from "vitest";
import { certificateList, zip, type ExportEntry } from "./certificateExport";
import { certificateNumber, certificateRole, certificateRowId, certificateSentence, DEFAULT_WORDING, signedByBylaws, signersOf, type CertificateDesign } from "../shared/certificates";
import type { OfficialPosition } from "../shared/officialPositions";
import type { TrpcContext } from "./_core/context";
import { moduleForProcedurePath } from "./_core/trpc";
import { readPeople } from "./activityCertificatesRouter";
import { setModuleEnabled } from "./config/modulePermissionService";
import { appRouter } from "./routers";
import { certificateDesign, resetCertificatesForTests } from "./services/certificateService";
import * as accounts from "./services/memberAccountService";
import { resetEditRequestsForTests } from "./services/memberEditRequestService";

const as = (role: "user" | "official" | "admin" | "superadmin", officialPosition?: OfficialPosition) => {
  const user = accounts.upsertUser({ openId: `t:${role}:${officialPosition}`, name: role, email: `${role}-${officialPosition}@example.com`, role, officialPosition, membershipStatus: "Active" });
  return appRouter.createCaller({ user: user as TrpcContext["user"], req: { protocol: "https", headers: {}, socket: { remoteAddress: "127.0.0.1" } } as TrpcContext["req"], res: {} as TrpcContext["res"] });
};
const DOT = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
const design: CertificateDesign = { signatories: [{ name: "First Official", title: "President", signature: DOT, stamp: null }], background: null, wording: DEFAULT_WORDING };
const activity = { title: "Health Camp", type: "workshop", activityLevel: "national", standingCommittee: "SCOPH", startDate: "2026-04-17", endDate: "2026-04-18", mode: "online", metadata: { localCouncils: ["MSA-Pakistan AAA LC", "MSA-Pakistan BBB LC", "MSA-Pakistan CCC LC"] } };
const read = (a: Parameters<typeof certificateSentence>[0], opening = "For participating in") => certificateSentence(a, opening).map((p) => p.t).join("");

beforeEach(() => {
  accounts.resetMemberStoreForTests();
  resetCertificatesForTests();
  resetEditRequestsForTests();
  setModuleEnabled("activities", true);
});

describe("activity certificates", () => {
  it("numbers and words them from the activity", () => {
    expect(certificateNumber(20, "participant", "SCORE", 2026)).toBe("MSAP-P-RE-00020-26");
    expect(new Set(["SCOPH", "SCORA", "SCOME", "SCORP", "SCOPE", "SCORE", "SCOWA", null].map((c) => certificateNumber(1, "coordinator", c, 2026))).size).toBe(8);
    for (const c of ["SCOPH", null]) expect(certificateRowId(certificateNumber(123456, "committee", c, 2026))).toBe(123456);
    for (const bad of ["", "MSAP-P-RE-20-26", "MSAP-X-RE-00020-26", "1 OR 1=1"]) expect(certificateRowId(bad)).toBeNull();
    expect(certificateRole("organizer")).toBe("committee");
    expect(certificateRole("toString")).toBe("participant");
    expect(read(activity)).toBe("For participating in \u201cHealth Camp,\u201d a National Public Health workshop conducted collaboratively by the Local Councils of AAA, BBB and CCC from 17 April 2026 to 18 April 2026, held online.");
    expect(read({ ...activity, activityLevel: "international", standingCommittee: null, type: "activity", endDate: null, mode: "hybrid", metadata: { localCouncils: [], monthOnly: true } })).toBe("For participating in \u201cHealth Camp,\u201d an International activity conducted by MSA-Pakistan in April 2026.");
  });

  it("reads lists of members and non-members", () => {
    const member = accounts.upsertUser({ openId: "t:m", name: "Member One", email: "one@example.com", membershipId: "MSAP-F2-0001/2026", membershipStatus: "Active" });
    const lines = readPeople(["Name\tEmail\tMembership ID\tRole\tCollege", "Guest One\tguest@example.com\t\t\tSome College", "\t\tMSAP-F2-0001/2026\tOrganising Committee\t", "Anyone\tone@example.com\t\tCoordinator\t", "Guest One\tGUEST@example.com\t\t\t", "Bad\tnot-an-email\t\t\t", "X\t\tMSAP-Z9-9999/2026\t\t", "\tnoname@example.com\t\t\t", "Y\t\t\tKing\t"].join("\n"), "participant", new Set());
    expect(lines.map((l) => [l.name, l.member, Boolean(l.person)])).toEqual([["Guest One", false, true], ["Member One", true, true], ["Member One", true, true], ["Guest One", false, false], ["Bad", false, false], ["X", false, false], ["", false, false], ["Y", false, false]]);
    expect(lines[1].person).toMatchObject({ userId: member.id, role: "committee" });
    expect(readPeople("Guest Two\tg2@example.com\nGuest Three\t", "participant", new Set()).map((l) => l.person?.name)).toEqual(["Guest Two", "Guest Three"]);
    expect(readPeople("Guest Two\tg2@example.com", "participant", new Set(["eg2@example.com|participant"]))[0].problem).toBe("Already on the list");
  });

  it("keeps signatures with the super admin and the President", async () => {
    expect(moduleForProcedurePath("admin.activities.certificates.issue")).toBe("activities");
    expect(moduleForProcedurePath("certificate.verify")).toBeNull();
    const termId = 5;
    for (const caller of [as("official", "vpa"), as("official", "npo"), as("user")]) await expect(caller.admin.activities.certificates.saveDesign({ termId, design })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(as("official", "vpf").admin.activities.certificates.findMembers({ text: "member" })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(as("superadmin").admin.activities.certificates.saveDesign({ termId: 99, design })).rejects.toMatchObject({ code: "NOT_FOUND" });
    await as("superadmin").admin.activities.certificates.saveDesign({ termId, design });
    const key = certificateDesign(termId)!.signatories[0].signature!;
    expect(key).toMatch(/^evidence:/);
    // A saved picture can be kept by its key, but no other file's key is accepted.
    await as("official", "president").admin.activities.certificates.saveDesign({ termId, design: { ...design, signatories: [{ ...design.signatories[0], signature: key }] } });
    await expect(as("superadmin").admin.activities.certificates.sample({ termId: 4, role: "participant", design: { ...design, background: key } })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    const pdf = await as("superadmin").admin.activities.certificates.sample({ termId, role: "coordinator", design: { ...design, background: null } });
    for (const r of ["coordinator", "committee", "participant"] as const) for (const committee of ["SCOWA", null] as const) {
      const made = await as("superadmin").admin.activities.certificates.sample({ termId, role: r, committee, design: design });
      expect(Buffer.from(made, "base64").subarray(0, 5).toString()).toBe("%PDF-");
    }
    expect(Buffer.from(pdf, "base64").subarray(0, 5).toString()).toBe("%PDF-");
    await expect(as("superadmin").admin.activities.certificates.sample({ termId, role: "participant", design: { ...design, background: "data:image/png;base64,AAAA" } })).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });
});

describe("certificate export", () => {
  const entry = (id: number, name: string, cancelledAt: string | null = null) => ({
    activity: { ...activity, id: 1, startDate: new Date("2026-04-17"), endDate: null, createdAt: new Date() }, row: { id, role: "participant", activityId: 1 },
    certificate: { number: certificateNumber(id, "participant", "SCOPH", 2026), token: "secret-token", name, issuedAt: "2026-05-01T20:00:00Z", issuedBy: "x", cancelledAt, emailedAt: null },
  }) as unknown as ExportEntry;

  it("lists what the website's import takes, without codes or cancelled ones, and is safe to open in a spreadsheet", () => {
    const text = certificateList([entry(1, '=HYPERLINK("x")'), entry(2, "Cancelled Person", "2026-06-01T00:00:00Z"), entry(3, "Ayesha, Khan")]);
    const [head, first, second] = text.slice(1).split("\r\n");
    expect(head).toBe('"ref_no","doc_type","holder_name","title","local_council","issue_date","expiry_date","issuing_officer"');
    expect(first).toContain(`"'=HYPERLINK(""x"")"`);
    expect(first).toContain('"2026-05-02"');
    expect(second).toContain('"Ayesha, Khan"');
    expect(text).not.toContain("Cancelled Person");
    expect(text).not.toContain("secret-token");
  });

  it("writes a ZIP with an index of its files", async () => {
    const chunks: Buffer[] = [];
    const files = async function* () { yield { name: "a.csv", data: Buffer.from("h\u00e9llo") }; yield { name: "pdf/b.pdf", data: Buffer.alloc(70_000, 7) }; };
    for await (const c of zip(files())) chunks.push(c);
    const all = Buffer.concat(chunks);
    // The end record points at the directory, and the directory at each file.
    const end = all.subarray(-22), at = end.readUInt32LE(16);
    expect([end.readUInt32LE(0), end.readUInt16LE(10), all.readUInt32LE(at), all.readUInt32LE(all.readUInt32LE(at + 42))]).toEqual([0x06054b50, 2, 0x02014b50, 0x04034b50]);
  });
});

describe("who signs certificates", () => {
  it("takes the VPM and VPA of the bylaws, and the next VPM for the NGA", () => {
    const sign = (name: string) => ({ name, title: "", signature: null, stamp: null });
    const design = { signatories: [sign("VPM"), sign("VPA")], nga: null } as unknown as CertificateDesign;
    expect(signersOf(design, false).map((s) => s.name)).toEqual(["VPM", "VPA"]);
    expect(signersOf(design, true)).toEqual([]);
    expect(signersOf({ ...design, nga: sign("Next VPM") }, true).map((s) => s.name)).toEqual(["Next VPM"]);
  });
  it("starts a term with the offices of bylaws 16.10, and notices any other", async () => {
    const { signers } = await as("superadmin").admin.activities.certificates.design({});
    expect(signers.map((x) => x.title)).toEqual(["Vice President for Members, MSA-Pakistan", "Vice President for Activities, MSA-Pakistan"]);
    expect(signedByBylaws(signers)).toBe(true);
    expect(signedByBylaws([{ title: "President, MSA-Pakistan" }, signers[1]])).toBe(false);
    expect(signedByBylaws([{ title: "National President" }, ...signers])).toBe(false);
  });
});
