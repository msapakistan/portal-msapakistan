import { beforeEach, describe, expect, it } from "vitest";
import { DEFAULT_COUNCILS } from "../shared/localCouncils";
import { mouStanding, startingTypes, typesFor, type DocumentInput } from "../shared/registry";
import type { TrpcContext } from "./_core/context";
import * as access from "./config/modulePermissionService";
import { appRouter } from "./routers";
import { currentTerm } from "./services/councilVacancyService";
import { resetLocalCouncilsForTests, saveCouncilRecords } from "./services/localCouncilService";
import * as accounts from "./services/memberAccountService";
import { resetMemberNoticesForTests } from "./services/memberNoticeService";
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
    const r = as(vpm).registry, chair = make("Chair"), next = make("Next Vpm"), other = make("Other");
    const service = { position: "Officer", group: "team" as const };
    const signer = async (more: Partial<DocumentInput>) => {
      const { id } = await r.save({ id: null, document: letter({ ...service, ...more }) });
      await r.send({ ids: [id] });
      return findDocument(id)!.signers.map((s) => s.name);
    };
    expect(await signer({ type: "appointment" })).toEqual(["Mem"]);
    await expect(signer({ type: "elected" })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(await signer({ type: "elected", signerId: chair.id })).toEqual(["Chair"]);
    expect(await signer({ type: "completion", term: "2024-25" })).toEqual(["Mem"]);
    await expect(signer({ type: "completion", term: currentTerm() })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    addNationalOfficials([{ term: "2099-00", group: "Executive Board", name: "Next Vpm", position: "Vice President for Members", council: "", note: "" }]);
    await expect(signer({ type: "completion", term: currentTerm(), signerId: other.id })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(await signer({ type: "completion", term: currentTerm(), signerId: next.id })).toEqual(["Next Vpm"]);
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
