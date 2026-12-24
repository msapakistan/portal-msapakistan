import { beforeEach, describe, expect, it } from "vitest";
import * as sg from "./safeguardingService";

const vpi = { id: 1, name: "VPI", role: "official", officialPosition: "vpi" };
const supco = { id: 2, name: "SupCo A", role: "official", officialPosition: "supco" };
const vpf = { id: 3, name: "VPF", role: "official", officialPosition: "vpf" };
const reporter = { id: 40, name: "Sara Khan", email: "sara@example.test", role: "user" };
const coccMember = { id: 41, name: "COCC Member", role: "user" };
const otherMember = { id: 42, name: "Someone Else", role: "user" };

function report(anonymous = false) {
  return sg.submitReport(reporter, {
    type: "harassment",
    description: "Repeated unwanted messages from a council member after the workshop.",
    whenWhere: "After the March workshop, on WhatsApp",
    urgent: true,
    anonymous,
  });
}

describe("safeguarding reports", () => {
  beforeEach(() => sg.resetSafeguardingStoreForTests());

  it("goes to the VPI and SupCo, then COCC investigates and SupCo decides", () => {
    const r = report();
    expect(r.number).toMatch(/^SG-\d{4}-0001$/);

    // VPI and SupCo both see it at once; other officials and the COCC don't.
    expect(sg.listReportsFor(vpi)).toHaveLength(1);
    expect(sg.listReportsFor(supco)).toHaveLength(1);
    expect(sg.listReportsFor(vpf)).toHaveLength(0);
    expect(() => sg.getReport(vpf, r.id)).toThrow("not found");

    // Only the VPI picks the committee; transfer needs members first.
    expect(() => sg.transferToCocc(supco, r.id, "Please interview both sides.")).toThrow("no members");
    expect(() => sg.addCoccMember(supco, { userId: 41, name: "COCC Member" })).toThrow("Only the VPI");
    sg.addCoccMember(vpi, { userId: 41, name: "COCC Member" });
    expect(sg.listReportsFor(coccMember)).toHaveLength(0); // not transferred yet

    sg.acknowledge(supco, r.id);
    sg.transferToCocc(supco, r.id, "Please interview both sides and review the messages.");
    expect(sg.listReportsFor(coccMember)).toHaveLength(1);
    expect(sg.listReportsFor(otherMember)).toHaveLength(0);

    expect(() => sg.decide(supco, r.id, { decision: "upheld", reasoning: "Too early to decide." })).toThrow("Wait for the COCC");
    expect(() => sg.submitFindings(vpi, r.id, { text: "x".repeat(30), recommendation: "Warning" })).toThrow("Only Code of Conduct");
    sg.submitFindings(coccMember, r.id, {
      text: "Messages confirmed; the respondent admitted sending them.",
      recommendation: "Written warning",
    });

    expect(() => sg.decide(vpi, r.id, { decision: "upheld", reasoning: "Findings confirmed." })).toThrow("Supervising Council judges");
    sg.decide(supco, r.id, { decision: "referred_to_disciplinary", reasoning: "Serious enough for the bylaw 6.23 process." });
    sg.closeReport(vpi, r.id, "Your report was upheld and action is being taken. Thank you for speaking up.");

    const mine = sg.myReports(reporter)[0];
    expect(mine.status).toBe("closed");
    expect(mine.outcome).toContain("upheld");
    // The reporter never sees findings or internal notes.
    expect(Object.keys(mine)).not.toContain("findings");
    expect(Object.keys(mine)).not.toContain("notes");
  });

  it("keeps anonymous reporters anonymous, even to handlers", () => {
    const r = report(true);
    const seen = sg.getReport(vpi, r.id) as Record<string, unknown>;
    expect(seen.reporter).toBeNull();
    expect(seen.reporterAccountId).toBeUndefined();
    // The reporter can still follow and reply to their own report.
    sg.messageReporter(vpi, r.id, "Thank you. Can you share screenshots?");
    sg.reporterReply(reporter, r.id, "Yes, sending them to the VPI email.");
    expect(sg.myReports(reporter)[0].messages).toHaveLength(2);
    expect(() => sg.reporterReply(otherMember, r.id, "Not mine")).toThrow("not found");
  });

  it("lists urgent reports first and counts what's waiting", () => {
    sg.submitReport(reporter, { type: "bullying", description: "Name-calling in the council group chat over several weeks." });
    report();
    const list = sg.listReportsFor(supco);
    expect(list[0].urgent).toBe(true);
    expect(sg.reportStats(supco)).toMatchObject({ total: 2, open: 2, urgentOpen: 1, newReports: 2 });
  });
});
