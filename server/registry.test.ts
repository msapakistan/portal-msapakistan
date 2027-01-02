import { beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_COUNCILS } from "../shared/localCouncils";
import { completionProblem, mouStanding, officeLine, renewalText, startingTypes, termBefore, typesFor, type DocumentInput } from "../shared/registry";
import type { TrpcContext } from "./_core/context";
import * as access from "./config/modulePermissionService";
import { appRouter } from "./routers";
import { currentTerm } from "./services/councilVacancyService";
import { resetLocalCouncilsForTests, saveCouncilRecords } from "./services/localCouncilService";
import * as accounts from "./services/memberAccountService";
import { resetMemberNoticesForTests } from "./services/memberNoticeService";
import * as emails from "./services/emailService";
import { senderFor } from "./services/emailService";
import { addNationalOfficials, resetNationalOfficialsForTests } from "./services/nationalOfficialService";
import { findDocument, resetRegistryForTests } from "./services/registryService";

type Account = ReturnType<typeof accounts.upsertUser>;
const as = (u: Account | null) => appRouter.createCaller({ user: u as TrpcContext["user"], req: { protocol: "https", headers: {}, socket: { remoteAddress: "127.0.0.1" } } as TrpcContext["req"], res: {} as TrpcContext["res"] });
const make = (name: string, more: object = {}) => accounts.upsertUser({ openId: `t:${name}`, name, email: `${name}@example.com`, role: "user", membershipStatus: "Active", ...more } as never);
const office = (name: string, officialPosition: string, more: object = {}) => make(name, { role: "official", officialPosition, ...more });
const INK = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";
const PDF = { name: "old.pdf", data: `data:application/pdf;base64,${Buffer.from("%PDF-1.4 made up").toString("base64")}` };
const [A] = DEFAULT_COUNCILS;
const letter = (more: Partial<DocumentInput> = {}): DocumentInput => ({ type: "appreciation", on: "2026-12-01", term: "2026-27", title: "Letter of appreciation", body: "We thank **Dr Made Up** for the help.", recipient: { name: "Dr Made Up", detail: "Somewhere", userId: null }, position: "", council: "", group: null, partnerId: null, from: null, until: null, signerId: null, ...more });
const ready = async (u: Account) => { await as(u).registry.saveSignature({ signature: INK }); return as(u).registry; };
let pres: Account, vpe: Account, vpm: Account;

beforeEach(() => {
  accounts.resetMemberStoreForTests();
  access.resetAllPermissions();
  resetLocalCouncilsForTests();
  resetMemberNoticesForTests();
  resetNationalOfficialsForTests();
  resetRegistryForTests();
  [pres, vpe, vpm] = [office("Pres", "president"), office("Ext", "vpe"), office("Mem", "vpm")];
});

describe("official letters", () => {
  it("numbers, signs and saves the PDF, which anyone with the code can check", async () => {
    const who = make("Receiver"), r = await ready(vpe);
    const { id } = await r.save({ id: null, document: letter({ recipient: { name: "Receiver", detail: "", userId: who.id } }) });
    await expect(as(pres).registry.sign({ ids: [id] })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect((await as(who).registry.forMe()).documents).toEqual([]);
    await r.send({ ids: [id] });
    await expect(as(who).registry.pdf({ id })).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(await r.sign({ ids: [id] })).toEqual({ finished: 1 });
    const d = findDocument(id)!;
    expect(d).toMatchObject({ number: "MSAP/2026/LOA/0001", status: "final" });
    expect(Buffer.from((await as(who).registry.pdf({ id })).data, "base64").toString("latin1")).toMatch(/^%PDF/);
    expect(await as(who).registry.open({ id })).toMatchObject({ log: [], may: { edit: false, cancel: false } });
    expect(await as(null).registry.verify({ number: d.number!, token: d.token })).toMatchObject({ valid: true, cancelled: false, name: "Receiver" });
    expect(await as(null).registry.verify({ number: d.number!, token: "wrong" })).toEqual({ valid: false });
    await expect(r.save({ id, document: letter() })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await r.cancel({ id, reason: "A mistake" });
    expect(await as(null).registry.verify({ number: d.number!, token: d.token })).toMatchObject({ cancelled: true });
  });

  it("keeps each position to the kinds it may issue, which only the President changes", async () => {
    const lc = office("Lcp", "lc-president", { localCouncil: A.institute }), member = make("Plain");
    await expect(as(lc).registry.save({ id: null, document: letter() })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(as(member).registry.home()).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(as(vpm).registry.setTable({ position: "lc-president", types: ["appreciation"] })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await as(pres).registry.setTable({ position: "lc-president", types: ["appreciation"] });
    const { id } = await as(lc).registry.save({ id: null, document: letter() });
    await expect(as(lc).registry.save({ id: null, document: letter({ type: "circular" }) })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(as(vpe).registry.open({ id })).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(typesFor({ role: "official", officialPosition: "president", termEnd: "2020-01-01" }, {})).toEqual([]);
    expect(startingTypes("vpa")).not.toContain("mou");
  });

  it("has the right person sign appointments and term completions", async () => {
    const r = as(vpm).registry, chair = make("Chair");
    const service = { position: "Officer", group: "team" as const };
    const signer = async (more: Partial<DocumentInput>) => {
      const { id } = await r.save({ id: null, document: letter({ ...service, ...more }) });
      await r.send({ ids: [id] });
      return findDocument(id)!.signers.map((s) => s.name);
    };
    expect(await signer({ type: "appointment" })).toEqual(["Mem"]);
    await expect(signer({ type: "elected" })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(await signer({ type: "elected", signerId: chair.id })).toEqual(["Chair"]);
    expect(await signer({ type: "completion", term: termBefore(currentTerm()) })).toEqual(["Mem"]);
    await expect(signer({ type: "completion", term: currentTerm() })).rejects.toThrow(/ends on 30 September/);
    await expect(signer({ type: "completion", term: "2023-24" })).rejects.toThrow(/last term/);
    await expect(r.prepareMany({ type: "completion", term: currentTerm(), on: "2026-12-01", title: "Done", body: "A long enough text", signerId: null, keys: ["x"] })).rejects.toThrow(/30 September/);
  });

  it("makes a letter for each official on the lists, once", async () => {
    make("Team One", { localCouncil: A.institute });
    addNationalOfficials([{ term: "2026-27", group: "Other", name: "Team One", position: "Web Lead", council: "", note: "" }, { term: "2026-27", group: "Executive Board", name: "Elected", position: "President", council: "", note: "" }]);
    saveCouncilRecords([{ institute: A.institute, record: { kind: "official", term: "2026-27", name: "Local One", position: "President" } }]);
    const r = as(vpm).registry, list = await r.candidates({ type: "appointment", term: "2026-27" });
    expect(list.map((p) => [p.name, p.group, Boolean(p.userId)])).toEqual([["Team One", "team", true], ["Local One", "council", false]]);
    expect((await r.candidates({ type: "elected", term: "2026-27" })).map((p) => p.name)).toEqual(["Elected"]);
    const many = { type: "appointment" as const, term: "2026-27", on: "2026-12-01", title: "Appointment as {position}", body: "**{name}** is {position} of {council} for {term}.", signerId: null, keys: list.map((p) => p.key) };
    expect(await r.prepareMany(many)).toEqual({ made: 2 });
    expect((await r.home()).documents.map((d) => d.title)).toContain("Appointment as Web Lead");
    await expect(r.prepareMany(many)).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });
});

it("issues completion letters from 1 October, for the term that has just ended", () => {
  expect([termBefore("2026-27"), termBefore("2000-01")]).toEqual(["2025-26", "1999-00"]);
  expect(completionProblem("2025-26", "2026-27")).toBeNull();
  expect(completionProblem("2026-27", "2026-27")).toMatch(/1 October/);
});

it("deletes drafts by their writer, and signed documents only by the President", async () => {
  const r = await ready(vpe), save = async () => (await r.save({ id: null, document: letter() })).id, [draft, signed] = [await save(), await save()];
  await r.send({ ids: [signed] });
  await r.sign({ ids: [signed] });
  await expect(as(vpm).registry.remove({ ids: [draft] })).rejects.toMatchObject({ code: "NOT_FOUND" });
  await expect(r.remove({ ids: [draft, signed] })).rejects.toMatchObject({ code: "FORBIDDEN" });
  expect(findDocument(draft)).toBeTruthy();
  expect(await r.remove({ ids: [draft] })).toEqual({ removed: 1 });
  expect(await as(pres).registry.remove({ ids: [signed] })).toEqual({ removed: 1 });
  expect(findDocument(signed)).toBeUndefined();
});

describe("MOUs and partners", () => {
  it("needs the President and the VPE, then whoever the President invites", async () => {
    const ext = await ready(vpe), boss = await ready(pres), contact = make("Contact"), gone = make("Gone", { membershipStatus: "Expired" });
    const { id: partnerId } = await ext.savePartner({ id: null, partner: { name: "Made Up Trust", kind: "other", website: null, contact: "", notes: "", history: [{ on: "2026-01-01", text: "First meeting" }] } });
    const { id } = await ext.save({ id: null, document: letter({ type: "mou", title: "Working together", partnerId, from: "2026-12-01", until: "2027-11-30", recipient: { name: "Made Up Trust", detail: "", userId: null } }) });
    await expect(ext.invite({ id, invited: [], contactId: contact.id })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(boss.invite({ id, invited: [gone.id], contactId: null })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await boss.invite({ id, invited: [], contactId: contact.id });
    await ext.send({ ids: [id] });
    await ext.sign({ ids: [id] });
    await boss.sign({ ids: [id] });
    expect(findDocument(id)!.status).toBe("signing");
    const c = as(contact).registry;
    expect((await c.forMe()).documents).toMatchObject([{ id, toSign: true }]);
    await c.sendBack({ id, note: "Please correct the date" });
    expect(findDocument(id)).toMatchObject({ status: "draft", number: "MSAP/2026/MOU/0001", signers: [{ name: "Contact", as: "contact", at: null }] });
    await ext.send({ ids: [id] });
    await c.saveSignature({ signature: INK });
    for (const r of [ext, boss, c]) await r.sign({ ids: [id] });
    expect(findDocument(id)).toMatchObject({ status: "final", number: "MSAP/2026/MOU/0001" });
    await ext.attachCopy({ id, file: PDF });
    expect((await ext.partners())!.partners[0].mous).toMatchObject([{ contact: "Contact", until: "2027-11-30" }]);
    await expect(ext.removePartner({ id: partnerId })).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });

  it("can't be sent while the VPE's place is empty, and knows when it ends", async () => {
    accounts.resetMemberStoreForTests();
    const boss = as(office("Pres", "president")).registry;
    const { id: partnerId } = await boss.savePartner({ id: null, partner: { name: "Trust", kind: "other", website: null, contact: "", notes: "", history: [] } });
    const { id } = await boss.save({ id: null, document: letter({ type: "mou", partnerId, from: "2026-12-01" }) });
    await expect(boss.send({ ids: [id] })).rejects.toThrow(/External Affairs/);
    expect(["2026-11-01", "2027-01-15", "2027-10-15", "2027-12-01"].map((t) => mouStanding({ from: "2026-12-01", until: "2027-11-30" }, t))).toEqual(["coming", "active", "ending", "ended"]);
  });

  it("reads a list of past MOUs and takes only those signed by both parties", async () => {
    const boss = as(pres).registry, head = "Partner\tKind\tAbout\tDate\tStarts\tEnds\tNumber\tSigned by MSA-Pakistan\tSigned by partner\tFile";
    const text = `${head}\nTrust\tHospital\tCamps\t2025-11-02\t\t2026-11-01\t\tA One, National President; B Two, VPE\tC Three, Director\ttrust.pdf\nLab\t\tTests\t2025-11-02\t\t\t\tA One, National President\t\tlab.pdf`;
    const [trust, lab] = await boss.checkMous({ text });
    expect(trust).toMatchObject({ problem: null, file: "trust.pdf", ready: { partner: { kind: "hospital" }, document: { from: "2025-11-02", until: "2026-11-01", term: "2025-26", signers: [{ name: "A One" }, {}, { name: "C Three", position: "Director" }] } } });
    expect(lab).toMatchObject({ ready: null, problem: expect.stringMatching(/both parties/) });
    const { id: partnerId } = await boss.savePartner({ id: null, partner: trust.ready!.partner });
    await boss.register({ document: { ...trust.ready!.document, partnerId }, file: PDF });
    expect((await boss.checkMous({ text }))[0].problem).toBe("Already in the register");
    await expect(as(vpm).registry.checkMous({ text })).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("registers a document signed before, and lists letters for the website", async () => {
    const r = as(vpm).registry, { signerId: _s, body: _b, ...old } = letter({ type: "completion", group: "council", position: "President", council: "Made Up LC", term: "2024-25" });
    await r.register({ document: { ...old, number: "MSAP/2025/TCL/001", signers: [{ name: "Old Vpm", position: "VPM" }] }, file: PDF });
    await expect(r.register({ document: { ...old, number: "msap/2025/tcl/001", signers: [{ name: "Old Vpm", position: "VPM" }] }, file: PDF })).rejects.toMatchObject({ code: "CONFLICT" });
    const list = await r.websiteList();
    expect(list.csv).toContain('"MSAP/2025/TCL/001","Term Completion — Local EBTO","Dr Made Up","President, 2024-25","Made Up LC","2026-12-01","","Old Vpm, VPM"');
    await expect(as(vpe).registry.websiteList()).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
});

it("keeps letters, events and renewed MOUs on the partner's page", async () => {
  const ext = as(vpe), blank = { kind: "other" as const, website: null, contact: "", notes: "", history: [] };
  const { id } = await ext.registry.savePartner({ id: null, partner: { name: "Made Up Trust", ...blank } }), other = await ext.registry.savePartner({ id: null, partner: { name: "Another", ...blank } });
  const { signerId: _s, body: _b, ...mou } = letter({ type: "mou", partnerId: id, from: "2025-01-01", until: "2025-12-31", recipient: { name: "Made Up Trust", detail: "", userId: null } });
  const signed = { ...mou, number: "", signers: [{ name: "Someone", position: "Director" }] };
  const old = await as(pres).registry.register({ document: signed, file: PDF });
  // The VPE opens an MOU that someone else added.
  expect((await ext.registry.pdf({ id: old.id })).name).toBe("old.pdf");
  const renewed = await ext.registry.register({ document: { ...signed, from: "2026-01-01", until: "2026-12-31", renews: old.id }, file: PDF });
  await expect(ext.registry.register({ document: { ...signed, partnerId: other.id, renews: old.id }, file: PDF })).rejects.toThrow(/same partner/);
  await ext.partner.addPaper({ id, paper: { kind: "email", title: "Their answer", on: "2026-02-01", from: "them" }, file: PDF });
  await ext.partner.addEvent({ id, event: { on: "2026-03-01", text: "First meeting" } });
  const page = await ext.partner.page({ id });
  expect(page).toMatchObject({ mayEdit: true, history: [{ text: "First meeting" }], papers: [{ title: "Their answer", by: "Ext" }] });
  expect(page.documents.map((d) => [d.id, d.renews])).toEqual([[renewed.id, old.id], [old.id, null]]);
  expect((await ext.partner.paper({ id, paperId: page.papers[0].id })).data).toBe(PDF.data);
  await ext.registry.savePartner({ id, partner: { name: "Made Up Trust", ...blank, history: page.history } });
  expect((await ext.partner.page({ id })).papers).toHaveLength(1);
  await expect(as(office("Act", "vpa")).partner.page({ id })).rejects.toMatchObject({ code: "FORBIDDEN" });
  await expect(as(office("Coun", "supco")).partner.addEvent({ id, event: { on: "2026-03-01", text: "Visit" } })).rejects.toMatchObject({ code: "FORBIDDEN" });
  await ext.partner.removeEvent({ id, event: { on: "2026-03-01", text: "First meeting" } });
  await ext.partner.removePaper({ id, paperId: page.papers[0].id });
  expect(await ext.partner.page({ id })).toMatchObject({ history: [], papers: [] });
});

describe("offices and renewals", () => {
  it("knows an official by the lists, also with only a member account", async () => {
    const council = `MSA-Pakistan ${A.short} LC`, person = make("Listed Person", { localCouncil: council }), plain = make("Listed Nobody", { localCouncil: council }), term = currentTerm();
    addNationalOfficials([{ term, group: "Executive Board", name: "Listed Person", position: "Vice President for Activities", council, note: "" }]);
    saveCouncilRecords([{ institute: A.institute, record: { kind: "official", term, name: "Listed Person", position: "President" } }]);
    const r = as(pres).registry;
    expect(await r.people({ text: "Listed" })).toEqual([{ id: person.id, name: "Listed Person", position: "Vice-President for Activities, MSA-Pakistan" }, { id: plain.id, name: "Listed Nobody", position: expect.stringMatching(/^Member, /) }]);
    const { id } = await r.save({ id: null, document: letter({ signerId: person.id }) });
    await r.send({ ids: [id] });
    await ready(person);
    await as(person).registry.sign({ ids: [id] });
    expect(findDocument(id)).toMatchObject({ status: "final", signers: [{ position: "Vice-President for Activities, MSA-Pakistan" }] });
    const other = await r.save({ id: null, document: letter({ signerId: plain.id }) });
    await expect(r.send({ ids: [other.id] })).rejects.toThrow(/can't issue/);
  });
  it("names the office of whoever signs", () => {
    expect(["National President, MSA-Pakistan", "Vice-President for External Affairs, MSA-Pakistan", "Local Council President, MSA-Pakistan RMU LC", "Supervising Council Member, MSA-Pakistan", "National Team Member, MSA-Pakistan", "Member, MSA-Pakistan", null].map(officeLine))
      .toEqual(["Office of the President", "Office of the Vice-President for External Affairs", "Office of the Local Council President, MSA-Pakistan RMU LC", "Office of the Supervising Council", "National Office", null, null]);
  });
  it("asks a partner to renew a signed MOU by email", async () => {
    const ext = await ready(vpe), boss = await ready(pres), page = as(vpe).partner;
    const { id } = await ext.savePartner({ id: null, partner: { name: "Made Up Trust", kind: "other", website: null, contact: "", email: "trust@example.org", notes: "", history: [] } });
    const { id: mouId } = await ext.save({ id: null, document: letter({ type: "mou", partnerId: id, from: "2026-01-01", until: "2026-12-31", title: "Camps" }) });
    const text = renewalText({ title: "Camps", from: "2026-01-01", until: "2026-12-31" }, "Made Up Trust", "2027-01-02", { name: "Ext", position: "VPE" }), mail = { to: "trust@example.org", attach: true, ...text };
    expect(text.body).toMatch(/ended on 31 December 2026/);
    await expect(page.askRenewal({ id, mouId, mail })).rejects.toThrow(/Only a signed MOU/);
    await ext.send({ ids: [mouId] });
    for (const r of [ext, boss]) await r.sign({ ids: [mouId] });
    await expect(as(vpm).partner.askRenewal({ id, mouId, mail })).rejects.toMatchObject({ code: "FORBIDDEN" });
    const sent = vi.spyOn(emails, "sendOfficialMail").mockResolvedValueOnce({ sent: false, why: "No" }).mockResolvedValueOnce({ sent: true, from: "hello@example.com" });
    await expect(page.askRenewal({ id, mouId, mail })).rejects.toThrow("No.");
    expect((await page.page({ id })).papers).toEqual([]);
    await page.askRenewal({ id, mouId, mail });
    expect(sent.mock.lastCall![0]).toMatchObject({ to: "trust@example.org", file: { name: expect.stringMatching(/MOU-0001/) } });
    const { papers: [kept] } = await page.page({ id });
    expect(kept).toMatchObject({ kind: "email", from: "us", title: "Renewal of our MOU: Camps" });
    expect((await page.paper({ id, paperId: kept.id })).data).toMatch(/^data:application\/pdf/);
  });
});

describe("signing on behalf and email", () => {
  it("lets only the super admin sign for officials, marked everywhere, until the test period ends", async () => {
    const root = make("Root", { role: "superadmin" }), guest = make("Guest"), ext = await ready(vpe);
    const { id: partnerId } = await ext.savePartner({ id: null, partner: { name: "Trust", kind: "other", website: null, contact: "", notes: "", history: [] } });
    const prepare = async () => { const { id } = await ext.save({ id: null, document: letter({ type: "mou", partnerId, from: "2026-12-01" }) }); await as(pres).registry.invite({ id, invited: [guest.id], contactId: null }); await ext.send({ ids: [id] }); return id; };
    const id = await prepare();
    for (const u of [pres, vpm, vpe]) await expect(as(u).registry.signFor({ id, userId: pres.id })).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(await as(root).registry.signFor({ id, userId: pres.id })).toEqual({ finished: false });
    await expect(as(root).registry.signFor({ id, userId: pres.id })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    // A member who was invited signs for themselves.
    await expect(as(root).registry.signFor({ id, userId: guest.id })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await ext.sign({ ids: [id] });
    await (await ready(guest)).sign({ ids: [id] });
    const d = findDocument(id)!;
    expect(d).toMatchObject({ status: "final", signers: [{ name: "Pres", signature: null, behalf: { id: root.id } }, { name: "Ext" }, { name: "Guest" }] });
    expect(d.log.map((l) => l.what)).toContain("Signed by the Super Admin on behalf of Pres");
    expect((await as(null).registry.verify({ number: d.number!, token: d.token }) as { signers: string[] }).signers[0]).toContain("Signed by the Super Admin on behalf of Pres");
    const later = await prepare();
    await expect(as(pres).registry.setTestPeriod({ on: false })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await as(root).registry.setTestPeriod({ on: false });
    await expect(as(root).registry.signFor({ id: later, userId: pres.id })).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("prints the contact details each official chose, and a phone number only from them", async () => {
    const r = await ready(vpe), p = await ready(pres), admin = as(make("Root", { role: "superadmin" })).registry;
    expect(await r.contact()).toEqual({ email: "Ext@example.com", phone: "" });
    expect(await as(make("Plain", { phone: "0300 1111111" })).registry.contact()).toEqual({ email: "", phone: "" });
    await expect(r.saveContact({ email: "office@example.com", phone: "call me" })).rejects.toThrow();
    const { id } = await r.save({ id: null, document: letter() });
    await r.send({ ids: [id] });
    await r.saveContact({ email: "office@example.com", phone: "+92 300 0000000" });
    await r.sign({ ids: [id] });
    expect(findDocument(id)!.signers[0].contact).toEqual({ email: "office@example.com", phone: "+92 300 0000000" });
    // On behalf of someone: their details, as they left them.
    await p.saveContact({ email: "", phone: "" });
    const { id: other } = await admin.save({ id: null, document: letter({ signerIds: [pres.id] }) });
    await admin.send({ ids: [other] });
    await admin.signFor({ id: other, userId: pres.id });
    expect(findDocument(other)!.signers[0].contact).toEqual({ email: "", phone: "" });
  });
  it("lets the super admin choose who signs in the test period, and prints a signature only when its owner allowed it", async () => {
    const r = await ready(vpe), p = await ready(pres), admin = as(make("Root", { role: "superadmin" })).registry;
    // Only the super admin chooses.
    const plain = await r.save({ id: null, document: letter({ signerIds: [pres.id] }) });
    expect(findDocument(plain.id)!.signerIds).toBeUndefined();
    const prep = async () => { const { id } = await admin.save({ id: null, document: letter({ signerIds: [pres.id, vpe.id] }) }); await admin.send({ ids: [id] }); return id; };
    const first = await prep();
    expect(findDocument(first)!.signers.map((s) => s.name)).toEqual(["Pres", "Ext"]);
    await admin.signFor({ id: first, userId: pres.id });
    expect(findDocument(first)!.signers[0]).toMatchObject({ signature: null, stamp: null, behalf: { name: "Root" } });
    await p.lendSignature({ on: true });
    expect((await admin.people({ text: "Pres" }))[0].lends).toBe(true);
    expect((await r.people({ text: "Pres" }))[0]).not.toHaveProperty("lends");
    const second = await prep();
    await admin.signFor({ id: second, userId: pres.id });
    await admin.signFor({ id: second, userId: vpe.id });
    expect(findDocument(second)).toMatchObject({ status: "final", signers: [{ name: "Pres", signature: expect.any(String), behalf: { name: "Root" } }, { name: "Ext", signature: null }] });
    await p.lendSignature({ on: false });
    const third = await prep();
    await admin.signFor({ id: third, userId: pres.id });
    expect(findDocument(third)!.signers[0].signature).toBeNull();
    // After the test period the usual rule is back.
    const { id: late } = await admin.save({ id: null, document: letter({ type: "mou", partnerId: (await r.savePartner({ id: null, partner: { name: "Trust", kind: "other", website: null, contact: "", notes: "", history: [] } })).id, from: "2026-12-01", signerIds: [vpm.id] }) });
    await admin.setTestPeriod({ on: false });
    await admin.send({ ids: [late] });
    expect(findDocument(late)!.signers.map((s) => s.name)).toEqual(["Pres", "Ext"]);
  });

  it("emails the signed letter when asked, and says when it could not", async () => {
    const r = await ready(vpe), send = async (more: Partial<DocumentInput>) => { const { id } = await r.save({ id: null, document: letter(more) }); await r.send({ ids: [id] }); await r.sign({ ids: [id] }); await new Promise((ok) => setTimeout(ok, 50)); return id; };
    const quiet = await send({}), asked = await send({ mail: true, recipient: { name: "Dr Made Up", detail: "", userId: null, email: "dr@example.org" } });
    expect(findDocument(quiet)!.mails).toBeUndefined();
    expect(findDocument(asked)!.mails).toMatchObject([{ to: "dr@example.org", from: null, why: expect.stringMatching(/not set up/) }]);
    await expect(r.email({ id: asked, to: "other@example.org" })).rejects.toThrow(/not set up/);
    await expect(as(vpm).registry.email({ id: asked, to: "other@example.org" })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(senderFor({ name: "Made Up", email: "vpe@msapakistan.org" }, "hello@msapakistan.org")).toEqual({ from: { name: "Made Up", address: "vpe@msapakistan.org" }, replyTo: "vpe@msapakistan.org", own: true });
    expect(senderFor({ name: "Made Up", email: "x@gmail.com" }, "hello@msapakistan.org")).toEqual({ from: { name: "Made Up via MSA-Pakistan", address: "hello@msapakistan.org" }, replyTo: "x@gmail.com", own: false });
  });
});
