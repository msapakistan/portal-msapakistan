import { describe, expect, it } from "vitest";
import { readLetter, readSpans, writeLine } from "../shared/letterText";

const round = (line: string) => writeLine(readLetter(line)[0]!);
describe("letter text", () => {
  it("keeps every style through reading and writing", () => {
    for (const line of ["Plain words.", "We thank **Dr Made Up** for the *kind* help.", "## A heading", "- a point with ++underline++", "12. the twelfth", "^^ centred", ">> ***both*** right", "a **bold** ***both*** *slanted* end"]) expect(round(line)).toBe(line);
  });
  it("leaves lone stars and typed marks as they are", () => {
    expect(readSpans("5 * 3 and C++ is fine").map((s) => s.text).join("")).toBe("5 * 3 and C++ is fine");
    expect(readSpans("\\*\\*not bold\\*\\*")).toEqual([{ text: "**not bold**", bold: false, italic: false, underline: false }]);
    expect(round("\\*\\*not bold\\*\\*")).toBe("\\*\\*not bold\\*\\*");
  });
  it("reads letters written before the editor", () => {
    expect(readLetter("**1. Purpose**\n\nText")).toMatchObject([{ kind: "text", spans: [{ text: "1. Purpose", bold: true }] }, null, { spans: [{ text: "Text" }] }]);
  });
});
