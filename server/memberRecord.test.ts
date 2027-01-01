import { beforeEach, describe, expect, it } from "vitest";
import { DEFAULT_COUNCILS } from "../shared/localCouncils";
import type { OfficialPosition } from "../shared/officialPositions";
import type { TrpcContext } from "./_core/context";
import { moduleForProcedurePath } from "./_core/trpc";
import { appRouter } from "./routers";
import { planBulkImport, runBulkImport } from "./services/bulkImport";
import { issueNotice, recordComplaint, resetDisciplinaryStoreForTests } from "./services/disciplinaryService";
import * as councils from "./services/localCouncilService";
import * as accounts from "./services/memberAccountService";
import { resetEditRequestsForTests } from "./services/memberEditRequestService";
import { groupOf, resetMemberRecordsForTests } from "./services/memberRecordService";
import { addNationalOfficials, resetNationalOfficialsForTests } from "./services/nationalOfficialService";

const [A, B] = DEFAULT_COUNCILS;
const LC = (c: typeof A) => `MSA-Pakistan ${c.short} LC`;
const PDF = { name: "noc.pdf", data: `data:application/pdf;base64,${Buffer.from("%PDF-1.4 a made-up letter").toString("base64")}` };
type Account = ReturnType<typeof accounts.upsertUser>;
const callerOf = (user: Account) => appRouter.createCaller({
  user: user as TrpcContext["user"],
  req: { protocol: "https", headers: {}, socket: { remoteAddress: "127.0.0.1" } } as TrpcContext["req"],
  res: {} as TrpcContext["res"],
});
const member = (name: string, council = A, id = name) => accounts.upsertUser({ openId: `t:${id}`, name, email: `${id.replace(/\W/g, "")}@example.com`, localCouncil: LC(council), role: "user", membershipStatus: "Active", membershipId: `MSAP-${council.code}-${1000 + id.length}/2026` });
const official = (position: OfficialPosition, role: "official" | "admin" | "superadmin" = "official", localCouncil: string | null = null) =>
  accounts.upsertUser({ openId: `t:${role}:${position}`, name: `${role} ${position}`, email: `${role}-${position}@example.com`, role, officialPosition: position, localCouncil, membershipStatus: "Active" });
const root = () => callerOf(official("superadmin", "superadmin"));

beforeEach(() => {
  accounts.resetMemberStoreForTests();
  councils.resetLocalCouncilsForTests();
  resetNationalOfficialsForTests();
  resetMemberRecordsForTests();
  resetEditRequestsForTests();
  resetDisciplinaryStoreForTests();
});

describe("a council's members and national service", () => {
  it("links names to members, and hides contact details and cases from those without access", async () => {
    const ours = member("Dr. Sample  Member");
    member("Other Person", B);
    addNationalOfficials([{ term: "2024-25", group: "Supervising Council", name: "sample member", position: "Member", council: LC(A), note: "" }, { term: "2024-25", group: "Executive Board", name: "Other Person", position: "President", council: LC(B), note: "" }]);
    const nome = callerOf(official("nome")).admin.councils;
    const page = await nome.profile({ name: A.short });
    expect(page.memberList.map((m) => m.id)).toEqual([ours.id]);
    expect(page.national.map((o) => o.name)).toEqual(["sample member"]);
    expect(page.people).toEqual({ "sample member": ours.id });

    const president = official("president");
    const c = recordComplaint(president, { respondent: { userId: ours.id, name: "Sample Member", membershipId: null, localCouncil: null }, complainant: { kind: "official", name: "An official" }, category: "misconduct", allegation: "A made-up allegation for this test." });
    await expect(nome.member({ userId: ours.id })).resolves.toMatchObject({ contact: null, record: { investigations: [], positions: [{ term: "2024-25", title: "Member", body: "Supervising Council" }] } });
    // Before the notice the member has not been told, so nothing shows.
    expect((await callerOf(ours).member.record.get()).investigations).toEqual([]);
    issueNotice(president, c.id, { text: "Please explain this made-up matter within seven days." });
    expect((await callerOf(ours).member.record.get()).investigations).toHaveLength(1);
    expect((await nome.member({ userId: ours.id })).record.investigations).toEqual([]);
    expect((await callerOf(president).admin.councils.member({ userId: ours.id })).record.investigations).toHaveLength(1);
    const lc = callerOf(official("lc-president", "official", LC(A))).admin;
    expect((await lc.councilMembers.get({ userId: ours.id })).record.investigations).toEqual([]);
    await expect(lc.councils.member({ userId: ours.id })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(callerOf(ours).admin.members.record.get({ userId: ours.id })).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("lets officials with edit access to Members correct positions where they are kept", async () => {
    const ours = member("Sample Member"), userId = ours.id;
    addNationalOfficials([{ term: "2024-25", group: "Supervising Council", name: "Sample Member", position: "Supervising Council", council: LC(A), note: "" }]);
    councils.saveCouncilProfile(A.institute, { ...councils.councilProfile(A.institute), officials: [{ term: "2023/24", name: "Sample Member", position: "Presidnt" }, { term: "2023/24", name: "Someone Else", position: "Secretary" }] });
    const office = callerOf(official("vpm")).admin;
    const record = async () => (await office.members.record.get({ userId })).positions;
    const pick = async (source: string) => { const { body: _b, ...p } = (await record()).find((x) => x.source === source)!; return p; };
    await office.members.record.savePosition({ userId, was: null, position: { title: "Vice President", body: "MSA-Pakistan", term: "2026-10-01" } });
    await office.members.record.savePosition({ userId, was: await pick("added"), position: { title: "Vice President", body: "Executive Board", term: "2026/27" } });
    await office.members.record.savePosition({ userId, was: await pick("council"), position: { title: "President", body: A.short, term: "2023-24" } });
    const before = await pick("national");
    await expect(office.members.record.savePosition({ userId, was: before, position: { title: "Member", body: "Made-up body", term: "2024-25" } })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await office.members.record.savePosition({ userId, was: before, position: { title: "Member", body: "Supervising Council", term: "2024-25" } });
    expect((await record()).map((p) => [p.term, p.title, p.body])).toEqual([["2026-27", "Vice President", "Executive Board"], ["2024-25", "Member", "Supervising Council"], ["2023-24", "President", A.short]]);
    expect(councils.councilProfile(A.institute).officials).toHaveLength(2);
    await expect(office.members.record.removePosition({ userId, was: before })).rejects.toMatchObject({ code: "CONFLICT" });
    const other = member("Other Person", B);
    await expect(office.members.record.removePosition({ userId: other.id, was: await pick("national") })).rejects.toMatchObject({ code: "CONFLICT" });
    for (const s of ["national", "council", "added"]) await office.members.record.removePosition({ userId, was: await pick(s) });
    expect(await record()).toEqual([]);
    expect(councils.councilProfile(A.institute).officials.map((o) => o.name)).toEqual(["Someone Else"]);
    await expect(callerOf(ours).admin.members.record.savePosition({ userId, was: null, position: { title: "President", body: "", term: "2026-27" } })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(callerOf(official("lc-president", "official", LC(A))).admin.members.record.savePosition({ userId, was: null, position: { title: "President", body: "", term: "2026-27" } })).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("does not guess between two members with the same name", async () => {
    const one = member("Same Name");
    member("Same Name", A, "Same Name again");
    addNationalOfficials([{ term: "2024-25", group: "Other", name: "Same Name", position: "Coordinator", council: LC(A), note: "" }]);
    expect((await root().admin.councils.profile({ name: A.short })).people).toEqual({});
    expect((await callerOf(one).member.record.get()).positions).toEqual([]);
  });
});

describe("college documents", () => {
  const doc = { type: "noc" as const, title: "", reference: "A-1", on: "2023-06-20", version: null, link: null };

  it("numbers versions, adds the date to the history and keeps files for national officials", async () => {
    const admin = root().admin.councils;
    await expect(admin.saveDocument({ short: A.short, id: null, document: doc, file: null })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(admin.saveDocument({ short: A.short, id: null, document: { ...doc, link: "javascript:alert(1)" }, file: null })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await admin.saveDocument({ short: A.short, id: null, document: doc, file: PDF });
    await admin.saveDocument({ short: A.short, id: null, document: { ...doc, on: "2024-02-21", link: "https://example.com/noc" }, file: null });
    await admin.saveDocument({ short: A.short, id: null, document: { ...doc, type: "support", link: "https://example.com/los" }, file: null });
    const vpf = callerOf(official("vpf")).admin.councils;
    const page = await vpf.profile({ name: A.short });
    expect(page.documents.map((d) => [d.type, d.version, d.on])).toEqual([["noc", 2, "2024-02-21"], ["support", 1, "2023-06-20"], ["noc", 1, "2023-06-20"]]);
    expect(page.profile.history.map((h) => `${h.event} ${h.on}`).sort()).toEqual(["noc 2023-06-20", "noc 2024-02-21", "support 2023-06-20"]);
    const first = page.documents[2];
    await expect(vpf.documentFile({ short: A.short, id: first.id })).resolves.toBe(PDF.data);
    await expect(vpf.documentFile({ short: B.short, id: first.id })).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(callerOf(official("lc-president", "official", LC(A))).admin.councils.documentFile({ short: A.short, id: first.id })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(callerOf(official("admin", "admin")).admin.councils.removeDocument({ short: A.short, id: first.id })).rejects.toMatchObject({ code: "FORBIDDEN" });
    // Editing without a new file keeps the old one, and renaming the council keeps its papers.
    await admin.saveDocument({ short: A.short, id: first.id, document: { ...doc, version: 1, title: "First NOC" }, file: null });
    councils.saveCouncil(A.institute, { ...A, institute: "Renamed Medical College" });
    await expect(vpf.documentFile({ short: A.short, id: first.id })).resolves.toBe(PDF.data);
    await admin.removeDocument({ short: A.short, id: first.id });
    expect((await vpf.profile({ name: A.short })).documents).toHaveLength(2);
  });

  it("comes in with the council history import, once", async () => {
    const list = ["LC\tRecord\tDate\tDetails\tLink\tVersion\tLetter number", `${LC(A)}\tLetter of support\t20/06/2023\t\thttps://example.com/a\t1\t993`, `${LC(A)}\tNOC from the college\t21/02/2024\t\thttps://example.com/b\t\t`, `${LC(A)}\tStatus\t\tPermanent LC\thttps://example.com/c\t\t`, `${LC(A)}\tNOC from the college\t21/02/2024\t\tC:/noc.pdf\t\t`].join("\n");
    councils.saveCouncilRecords([{ institute: A.institute, record: { kind: "event", event: "support", on: "2023-06-20", note: "" } }]);
    expect((await planBulkImport("councilHistory", list)).rows.map((r) => r.outcome)).toEqual(["create", "create", "problem", "problem"]);
    await runBulkImport("councilHistory", list, { id: 1 });
    expect(councils.councilDocuments(A.institute).map((d) => [d.type, d.on, d.version, d.reference]).sort()).toEqual([["noc", "2024-02-21", 1, ""], ["support", "2023-06-20", 1, "993"]]);
    expect(councils.councilProfile(A.institute).history).toHaveLength(2);
    expect((await planBulkImport("councilHistory", list)).rows.slice(0, 2).map((r) => r.outcome)).toEqual(["exists", "exists"]);
  });
});

describe("certificates and achievements on the record", () => {
  it("are added by the National Office and seen by the member and their council", async () => {
    expect(moduleForProcedurePath("admin.members.record.add")).toBe("members");
    const ours = member("Record Holder");
    const theirs = member("Someone Else", B);
    const entry = { kind: "certificate" as const, title: "Basic life support", issuer: "MSA-Pakistan", on: "2026-05", details: "", link: null };
    const office = callerOf(official("vpm")).admin.members.record;
    await office.add({ userId: ours.id, entry, file: PDF });
    await expect(office.add({ userId: ours.id, entry, file: null })).rejects.toMatchObject({ code: "CONFLICT" });
    await expect(callerOf(ours).admin.members.record.add({ userId: ours.id, entry, file: null })).rejects.toMatchObject({ code: "FORBIDDEN" });
    const { certificates, added } = await callerOf(ours).member.record.get();
    expect(certificates).toMatchObject([{ title: "Basic life support", on: "2026-05", entryId: added[0].id }]);
    await expect(callerOf(ours).member.record.file({ entryId: added[0].id })).resolves.toBe(PDF.data);
    await expect(callerOf(theirs).member.record.file({ entryId: added[0].id })).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(callerOf(official("lc-president", "official", LC(A))).admin.councilMembers.file({ userId: theirs.id, entryId: added[0].id })).rejects.toMatchObject({ code: "NOT_FOUND" });
    await office.remove({ userId: ours.id, entryId: added[0].id });
    expect((await callerOf(ours).member.record.get()).certificates).toEqual([]);
  });

  it("can be imported by membership ID", async () => {
    const ours = member("Import Holder");
    const list = ["Membership ID\tKind\tTitle\tDate", `${ours.membershipId}\tAchievement\tBest poster\tMay 2026`, "MSAP-Z9-0001/2026\tCertificate\tNobody\t"].join("\n");
    expect((await planBulkImport("memberRecords", list)).rows.map((r) => r.outcome)).toEqual(["create", "problem"]);
    await runBulkImport("memberRecords", list, { id: 1 });
    expect((await callerOf(ours).member.record.get()).achievements).toMatchObject([{ title: "Best poster", on: "2026-05" }]);
    expect((await planBulkImport("memberRecords", list)).rows[0].outcome).toBe("exists");
  });
});

it("sorts certificates added by hand by what they say", () => {
  const kinds = ["Activity Co-ordinator, World Health Day", "Member of the Organizing Committee", "Certificate of participation", "Basic life support"].map(groupOf);
  expect(kinds).toEqual(["coordinator", "committee", "participant", "other"]);
});
