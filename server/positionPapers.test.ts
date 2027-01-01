import { expect, it } from "vitest";
import { isOfficePaper, positionFor } from "../shared/positionPapers";
import { termOfPaper } from "./services/memberRecordService";

const HELD = [{ title: "President", body: "Executive Board", term: "2025-26" }, { title: "President", body: "AAA", term: "2025-26" }, { title: "Vice President for Activities", body: "AAA", term: "2024-25" }, { title: "Supervising Council Member", body: "Supervising Council", term: "2026-27" }];
const at = (term: string | null, text: string, office = true) => positionFor({ term, text, office }, HELD);

it("finds the position a letter is about", () => {
  expect(at("2025-26", "National President Letter of appointment")).toBe(0);
  expect(at("2025/26", "Local Council President MSA-Pakistan AAA LC Appointment")).toBe(1);
  expect(at("2024-25", "Vice-President for Activities")).toBe(2);
  expect(at("2026-27", "Supervising Council")).toBe(3);
  expect(at("2024-25", "Certificate of appointment")).toBe(2); // the only position of that term
});
it("goes by the wording for a position that isn't on the list", () => {
  const held = [{ title: "Webmaster", body: "National", term: "2025-26" }, { title: "Vice President", body: "National", term: "2025-26" }];
  const of = (text: string) => positionFor({ term: "2025-26", text, office: true }, held);
  expect([of("Webmaster MSA-Pakistan Appointment letter"), of("Vice President Term completion"), of("Vice President for Members Appointment letter")]).toEqual([0, 1, -1]);
});
it("leaves everything else where it was", () => {
  expect(at("2023-24", "President")).toBe(-1);
  expect(at("2024-25", "Vice President for Finances")).toBe(-1);
  expect(at("2024-25", "Basic life support", false)).toBe(-1);
  expect(at("2025-26", "Certificate of appointment")).toBe(-1); // two positions, so no guess
  expect(at(null, "President")).toBe(-1);
});
it("reads the kind and the term of a certificate", () => {
  expect(["Term Completion Certificate", "Appointment letter", "Completion of tenure", "Course completion"].map(isOfficePaper)).toEqual([true, true, true, false]);
  expect(termOfPaper({ title: "Term completion 2025/26", details: "", on: "2026-11-01" })).toBe("2025-26");
  expect(termOfPaper({ title: "Term completion", details: "", on: "2026-10-20" })).toBe("2025-26");
  expect(termOfPaper({ title: "Award", details: "", on: "2026-11" })).toBe("2026-27");
  expect(termOfPaper({ title: "Award", details: "", on: null })).toBeNull();
});
