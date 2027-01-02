import { describe, expect, it } from "vitest";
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
