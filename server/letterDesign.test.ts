import { beforeEach, describe, expect, it } from "vitest";
import { DEFAULT_LETTER_DESIGN, type LetterDesign } from "../shared/letterDesign";
import { appRouter } from "./routers";
import type { TrpcContext } from "./_core/context";
import * as accounts from "./services/memberAccountService";
import { letterReferenceOf } from "./services/documentService";
import * as letters from "./services/letterDesignService";
import { generateMembershipLetterPdf, renderLetterPdf, sampleLetterMember } from "./services/letterPdf";

const PNG =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

const as = (role: "user" | "official" | "admin" | "superadmin", officialPosition?: "president" | "vpm", termEnd?: Date) => {
  const user = accounts.upsertUser({ openId: `t:${role}:${officialPosition}`, name: role, email: `${role}@example.com`, role, officialPosition, membershipStatus: "Active" });
  return appRouter.createCaller({
    user: { ...user, termEnd } as TrpcContext["user"],
    req: { protocol: "https", headers: {}, socket: { remoteAddress: "127.0.0.1" } } as TrpcContext["req"],
    res: {} as TrpcContext["res"],
  }).admin.letter;
};
/** Term 2026-27, which is running today. */
const T = 5;
const design = (patch: Partial<LetterDesign> = {}): LetterDesign => ({ ...structuredClone(DEFAULT_LETTER_DESIGN), ...patch });

describe("membership letter design", () => {
  beforeEach(() => {
    accounts.resetMemberStoreForTests();
    letters.resetLetterDesignForTests();
  });

  it("opens only for the super admin and the sitting National President", async () => {
    for (const caller of [as("user"), as("admin"), as("official", "vpm"), as("official", "president", new Date("2020-01-01"))]) {
      await expect(caller.get()).rejects.toMatchObject({ code: "FORBIDDEN" });
      await expect(caller.asset({ id: "x" })).rejects.toMatchObject({ code: "FORBIDDEN" });
      await expect(caller.save({ termId: T, design: design() })).rejects.toMatchObject({ code: "FORBIDDEN" });
      await expect(caller.exportFile(design())).rejects.toMatchObject({ code: "FORBIDDEN" });
    }
    await expect(as("superadmin").get()).resolves.toMatchObject({ saved: false });
    await expect(as("official", "president").get()).resolves.toMatchObject({ saved: false });
  });

  it("uses a new term's officials and signature once saved, and keeps the old version", async () => {
    const caller = as("superadmin");
    const { id } = await caller.addAsset({ kind: "image", dataUrl: PNG });
    await caller.save({ termId: T, design: design() });
    const next = design();
    next.officials[0] = { ...next.officials[0], name: "Fatima Noor", signature: id };
    const after = await caller.save({ termId: T, design: next });
    expect(after.design.officials[0].name).toBe("Fatima Noor");
    expect(after.versions).toHaveLength(2);
    expect((await caller.version({ id: after.versions[1].id })).officials[0].name).toBe(DEFAULT_LETTER_DESIGN.officials[0].name);
    const pdf = await generateMembershipLetterPdf(sampleLetterMember());
    expect(pdf.subarray(0, 5).toString("latin1")).toBe("%PDF-");
    expect(pdf.toString("latin1")).toContain("/Subtype /Image");
  });

  it("gives each member the letter of the term they joined in", async () => {
    const caller = as("superadmin");
    const { terms } = await caller.get();
    const termOf = (d: string) => letters.letterTermFor(new Date(d)).name;
    expect(terms.map((t) => [t.name, t.from, t.until])).toEqual([
      ["2023", null, "2023-09-30"],
      ["2023-24", "2023-10-01", "2024-09-30"],
      ["2024-25", "2024-10-01", "2025-08-31"],
      ["2025-26", "2025-09-01", "2026-09-30"],
      ["2026-27", "2026-10-01", null],
    ]);
    expect(["2021-03-01", "2023-09-30", "2025-08-31", "2025-09-01", "2026-09-30", "2026-10-01"].map(termOf))
      .toEqual(["2023", "2023", "2024-25", "2025-26", "2025-26", "2026-27"]);
    // Days change at midnight in Pakistan, 19:00 UTC.
    expect([termOf("2026-09-30T18:59:00Z"), termOf("2026-09-30T19:01:00Z")]).toEqual(["2025-26", "2026-27"]);

    // Another term's letter never stands in for one that isn't ready.
    await caller.save({ termId: T, design: design() });
    const old = sampleLetterMember(new Date("2026-02-10"));
    await expect(generateMembershipLetterPdf(old)).rejects.toThrow(/being prepared/);
    await caller.save({ termId: 4, design: design({ term: "anything" }) });
    await expect(caller.get({ termId: 4 })).resolves.toMatchObject({ saved: true, design: { term: "2025-26" } });
    await expect(generateMembershipLetterPdf(old)).resolves.toBeInstanceOf(Buffer);
  });

  it("keeps an old term's letter however often a later one is saved", async () => {
    const caller = as("superadmin");
    await caller.save({ termId: 1, design: design() });
    for (let i = 0; i < 20; i++) await caller.save({ termId: T, design: design() });
    await expect(caller.get({ termId: 1 })).resolves.toMatchObject({ saved: true });
    expect((await caller.get()).versions).toHaveLength(15);
  });

  it("lets terms be added, renamed and moved, but not lost or mixed up", async () => {
    const caller = as("superadmin");
    await caller.save({ termId: 4, design: design() });
    const terms = (await caller.get()).terms.map(({ id, name, from }) => ({ id, name, from }));
    await caller.saveTerms([...terms.map((t) => (t.id === 4 ? { ...t, name: "2025/26" } : t)), { id: 6, name: "2027-28", from: "2027-10-01" }]);
    await expect(caller.get({ termId: 4 })).resolves.toMatchObject({ design: { term: "2025/26" } });
    expect(letters.letterTermFor(new Date("2027-12-01")).name).toBe("2027-28");
    await expect(caller.saveTerms(terms.filter((t) => t.id !== 4))).rejects.toThrow(/saved letter/);
    await expect(caller.saveTerms([...terms, { id: 6, name: "2027-28", from: "2026-10-01" }])).rejects.toThrow(/start after/);
    await expect(caller.saveTerms(terms.slice(1))).rejects.toThrow(/start date/);
  });

  it("follows a corrected joining date", async () => {
    await as("superadmin").save({ termId: T, design: design() });
    const member = accounts.upsertUser({ openId: "t:join", name: "Late Entry", email: "late@example.com", membershipId: "MSAP-F2-9001/2026", membershipStatus: "Active" });
    accounts.changeJoinDate(member.id, new Date("2026-03-05T07:00:00Z"));
    await expect(generateMembershipLetterPdf((await accounts.buildMemberCard(member.id))!)).rejects.toThrow(/being prepared/);
    accounts.changeJoinDate(member.id, new Date("2026-11-05T07:00:00Z"));
    await expect(generateMembershipLetterPdf((await accounts.buildMemberCard(member.id))!)).resolves.toBeInstanceOf(Buffer);
  });

  it("gives no letter to a member who isn't active", async () => {
    await as("superadmin").save({ termId: T, design: design() });
    await expect(generateMembershipLetterPdf({ ...sampleLetterMember(), status: "Suspended" })).rejects.toThrow(/active/);
  });

  it("replaces a letter stored before the design was saved", async () => {
    const member = accounts.upsertUser({ openId: "t:old", name: "Old Member", email: "old@example.com", membershipStatus: "Active" });
    accounts.upsertDocument(member.id, "Membership Letter", "https://drive.google.com/file/d/old/view", "MSAP-1");
    const letter = () => accounts.getMemberDocuments(member.id).filter((d) => d.type === "Membership Letter").map((d) => d.viewUrl);
    expect(letter()).toEqual(["https://drive.google.com/file/d/old/view"]);
    await as("superadmin").save({ termId: T, design: design() });
    expect(letter()).toEqual(["/api/letter-pdf?inline=1"]);
  });

  it("moves between portals as a file, pictures included", async () => {
    const caller = as("superadmin");
    const { id } = await caller.addAsset({ kind: "image", dataUrl: PNG });
    const d = design();
    d.officials[1].stamp = id;
    const file = await caller.exportFile(d);
    letters.resetLetterDesignForTests();
    await expect(caller.save({ termId: T, design: d })).rejects.toThrow(/missing/);
    const opened = await caller.importFile(file);
    expect(opened).toEqual(d);
    await expect(caller.save({ termId: T, design: opened })).resolves.toMatchObject({ saved: true });
  });

  it("refuses files that aren't usable pictures or fonts", async () => {
    const caller = as("superadmin");
    for (const dataUrl of ["data:image/svg+xml;base64,PHN2Zz4=", "data:image/png;base64,AAAA", "https://example.com/a.png"]) {
      await expect(caller.addAsset({ kind: "image", dataUrl })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    }
    await expect(caller.addAsset({ kind: "font", dataUrl: "data:font/ttf;base64,AAAA" })).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });

  it("prints the golden seal, or your own, and opens design files made before it", async () => {
    const pictures = async (patch: Partial<LetterDesign>) =>
      ((await renderLetterPdf(design(patch), sampleLetterMember())).pdf.toString("latin1").match(/\/Subtype \/Image/g) ?? []).length;
    const noRibbon = { ...DEFAULT_LETTER_DESIGN.parts, ribbon: false };
    const noSeal = await pictures({ parts: { ...noRibbon, seal: false } });
    expect(await pictures({ parts: noRibbon, sealStyle: "gold" })).toBeGreaterThan(noSeal);
    expect(await pictures({ parts: noRibbon, sealStyle: "faint" })).toBeGreaterThan(noSeal);
    const caller = as("superadmin");
    const { id } = await caller.addAsset({ kind: "image", dataUrl: PNG });
    const file = await caller.exportFile(design({ sealImage: id }));
    expect(Object.keys(file.assets)).toEqual([id]);
    const { sealStyle, sealImage, ...old } = design();
    await expect(caller.importFile({ ...file, design: old, assets: {} })).resolves.toMatchObject({ sealStyle, sealImage });
  });

  it("shrinks long text to one page and says when it can't", async () => {
    const more = (n: number) => design({ terms: Array.from({ length: 8 }, () => ({ title: "Clause:", body: "More words here. ".repeat(n) })) });
    await expect(renderLetterPdf(more(9), sampleLetterMember())).resolves.toMatchObject({ fits: true });
    await expect(renderLetterPdf(more(50), sampleLetterMember())).resolves.toMatchObject({ fits: false });
  });

  it("numbers the reference with the member's number, not the year", () => {
    expect(letterReferenceOf("MSAP-F2-0047/2026", "2025-26")).toBe("MSAP/MEM/2025-26/0047");
    expect(letterReferenceOf("MSAP-LHR-2026-0142", "2026-27")).toBe("MSAP/MEM/2026-27/0142");
  });
});
