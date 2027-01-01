import { beforeEach, describe, expect, it } from "vitest";
import { DEFAULT_LETTER_DESIGN, type LetterDesign } from "../shared/letterDesign";
import { appRouter } from "./routers";
import type { TrpcContext } from "./_core/context";
import * as accounts from "./services/memberAccountService";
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
      await expect(caller.save(design())).rejects.toMatchObject({ code: "FORBIDDEN" });
      await expect(caller.exportFile(design())).rejects.toMatchObject({ code: "FORBIDDEN" });
    }
    await expect(as("superadmin").get()).resolves.toMatchObject({ saved: false });
    await expect(as("official", "president").get()).resolves.toMatchObject({ saved: false });
  });

  it("uses a new term's officials and signature once saved, and keeps the old version", async () => {
    const caller = as("superadmin");
    const { id } = await caller.addAsset({ kind: "image", dataUrl: PNG });
    await caller.save(design());
    const next = design({ term: "2027-28" });
    next.officials[0] = { ...next.officials[0], name: "Fatima Noor", signature: id };
    const after = await caller.save(next);
    expect(after.design.officials[0].name).toBe("Fatima Noor");
    expect(after.versions.map((v) => v.term)).toEqual(["2027-28", "2026-27"]);
    await expect(caller.version({ id: after.versions[1].id })).resolves.toMatchObject({ term: "2026-27" });
    const pdf = await generateMembershipLetterPdf(sampleLetterMember());
    expect(pdf.subarray(0, 5).toString("latin1")).toBe("%PDF-");
    expect(pdf.toString("latin1")).toContain("/Subtype /Image");
  });

  it("gives no letter to a member who isn't active", async () => {
    await as("superadmin").save(design());
    await expect(generateMembershipLetterPdf({ ...sampleLetterMember(), status: "Suspended" })).rejects.toThrow(/active/);
  });

  it("replaces a letter stored before the design was saved", async () => {
    const member = accounts.upsertUser({ openId: "t:old", name: "Old Member", email: "old@example.com", membershipStatus: "Active" });
    accounts.upsertDocument(member.id, "Membership Letter", "https://drive.google.com/file/d/old/view", "MSAP-1");
    const letter = () => accounts.getMemberDocuments(member.id).filter((d) => d.type === "Membership Letter").map((d) => d.viewUrl);
    expect(letter()).toEqual(["https://drive.google.com/file/d/old/view"]);
    await as("superadmin").save(design());
    expect(letter()).toEqual(["/api/letter-pdf?inline=1"]);
  });

  it("moves between portals as a file, pictures included", async () => {
    const caller = as("superadmin");
    const { id } = await caller.addAsset({ kind: "image", dataUrl: PNG });
    const d = design();
    d.officials[1].stamp = id;
    const file = await caller.exportFile(d);
    letters.resetLetterDesignForTests();
    await expect(caller.save(d)).rejects.toThrow(/missing/);
    const opened = await caller.importFile(file);
    expect(opened).toEqual(d);
    await expect(caller.save(opened)).resolves.toMatchObject({ saved: true });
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
});
