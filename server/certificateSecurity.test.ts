import { describe, expect, it } from "vitest";
import { cardRosette, goldSeal, GOLD_SEAL, microtextOf, ownMicrotext } from "@shared/cardSecurity";
import { BACK } from "@shared/cardLayout";
import { renderCertificatePdf, type CertificateContent } from "./services/certificatePdf";

const content = (number: string | null): CertificateContent => ({
  role: "participant", number, verifyUrl: number && `https://portal.example.org/verify?c=${number}&t=x`, name: "Sample Member", wording: { line: "of completion", opening: "For successfully completing" },
  sentence: [{ t: "For successfully completing a course.", bold: false }], committee: "SCORE", issuedOn: new Date("2027-01-02"), signatories: [], background: null,
});

describe("certificate security", () => {
  it("locks an issued certificate against editing, and leaves a preview open", async () => {
    for (const role of ["participant", "coordinator", "committee"] as const) {
      const pdf = await renderCertificatePdf({ ...content("MSAP-T-MM-XYF-345-GHT"), role });
      expect(pdf.includes("/Encrypt")).toBe(true);
      expect(pdf.length).toBeLessThan(400_000);
    }
    expect((await renderCertificatePdf(content(null))).includes("/Encrypt")).toBe(false);
  });
});

describe("membership card security", () => {
  it("draws the pattern and the seal from the ID, the same each time", () => {
    const draw = (id: string) => JSON.stringify([cardRosette(id, 200, 100, 90), goldSeal(id)]);
    expect(draw("MSAP-K1-0042")).toBe(draw("MSAP-K1-0042"));
    expect(draw("MSAP-K1-0042")).not.toBe(draw("MSAP-K1-0043"));
  });
  it("keeps the seal on the card, above the terms, and fills lines with the member's own text", () => {
    expect(GOLD_SEAL.x + GOLD_SEAL.r).toBeLessThanOrEqual(BACK.x + BACK.w);
    expect(GOLD_SEAL.y + GOLD_SEAL.r).toBeLessThan(BACK.terms);
    const own = microtextOf("Sample Member", "MSAP-K1-0042");
    expect(ownMicrotext(own, 340, 2.1)).toContain("SAMPLE MEMBER \u00b7 MSAP-K1-0042");
    expect(ownMicrotext(microtextOf("A very long name ".repeat(9), "X"), 88, 2.3).length).toBeLessThanOrEqual(53);
  });
});
