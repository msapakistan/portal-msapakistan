import { expect, it } from "vitest";
import { councilPostOf } from "../shared/councilPosts";
import { COUNCIL_POSITIONS, termChoices } from "../shared/positionChoices";

it("offers every term from the first to the next one", () => {
  expect(termChoices(new Date("2027-01-02"))).toEqual(["2027-28", "2026-27", "2025-26", "2024-25", "2023-24", "2023"]);
  expect(termChoices(new Date("2027-10-02"))[0]).toBe("2028-29");
});
it("offers council positions the free-positions list recognises", () => {
  expect(new Set(COUNCIL_POSITIONS.map(councilPostOf)).size).toBe(15);
  expect(COUNCIL_POSITIONS.every(councilPostOf)).toBe(true);
});
