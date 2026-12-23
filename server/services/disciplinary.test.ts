import { beforeEach, describe, expect, it } from "vitest";
import * as dc from "./disciplinaryService";

const president = { id: 1, name: "President", role: "official", officialPosition: "president" };
const supco = { id: 2, name: "SupCo A", role: "official", officialPosition: "supco" };
const vpe = { id: 3, name: "VPE", role: "official", officialPosition: "vpe" };
const npo = { id: 4, name: "NPO", role: "official", officialPosition: "npo" };
const vpf = { id: 5, name: "VPF", role: "official", officialPosition: "vpf" };
const lc = { id: 6, name: "LC President", role: "official", officialPosition: "lc-president" };
const member = { userId: 50, name: "Ali Raza", membershipId: "MSAP-0050", localCouncil: "LC KEMU" };

function newCase() {
  return dc.recordComplaint(supco, {
    respondent: member,
    complainant: { kind: "organisation", name: "Partner NGO" },
    category: "harm_to_association",
    allegation: "Used the MSA-Pakistan name to collect money without approval.",
  });
}

describe("disciplinary process (bylaw 6.23)", () => {
  beforeEach(() => dc.resetDisciplinaryStoreForTests());

  it("runs complaint, notice, response, panel, decision and implementation", () => {
    const c = newCase();
    expect(c.number).toMatch(/^DC-\d{4}-0001$/);
    expect(() => dc.issueNotice(supco, c.id, { text: "You are asked to explain the collection." })).toThrow("President issues");
    dc.issueNotice(president, c.id, { text: "You are asked to explain the collection of funds.", days: 3 });
    const notice = dc.myNotices(50)[0];
    expect(new Date(notice.respondBy).getTime() - new Date(notice.issuedAt).getTime()).toBe(7 * 86400000);
    expect(() => dc.formPanel(president, c.id, [supco, vpe, npo])).toThrow("still has time");
    dc.respondToNotice({ id: 50 }, c.id, "The money was for a flood relief camp; receipts attached.");
    expect(() => dc.formPanel(president, c.id, [supco, vpe, npo])).toThrow("involved"); // SupCo A recorded the complaint
    expect(() => dc.formPanel(president, c.id, [lc, vpe, npo])).toThrow("not a Supervising Council");
    const formed = dc.formPanel(president, c.id, [vpf, vpe, npo]);
    expect(formed.status).toBe("panel_hearing");
    expect(dc.canOpenCase(lc, formed)).toBe(false);
    expect(dc.canOpenCase(npo, formed)).toBe(true);
    expect(() => dc.castPanelVote(president, c.id, { outcome: "warning", reasoning: "x".repeat(25) })).toThrow("Only the Judging Panel");
    dc.castPanelVote(vpe, c.id, { outcome: "warning", reasoning: "Funds were used for relief but without approval." });
    const decided = dc.castPanelVote(npo, c.id, { outcome: "warning", reasoning: "Agree: a warning, as no personal gain was shown." });
    expect(decided.status).toBe("decided");
    dc.implementDecision(president, c.id, "Written warning emailed to the member.");
    expect(dc.myNotices(50)[0]).toMatchObject({ stage: "closed", outcome: "warning" });
    expect(dc.hasDisciplinaryAction(50)).toBe(true);
  });

  it("needs a 2/3 EBTO vote before an expulsion", () => {
    const c = newCase();
    dc.issueNotice(president, c.id, { text: "You are asked to explain the collection of funds." });
    dc.respondToNotice({ id: 50 }, c.id, "I have no explanation to give at this time.");
    dc.formPanel(president, c.id, [vpf, vpe, npo]);
    dc.castPanelVote(vpe, c.id, { outcome: "expulsion", reasoning: "Serious, deliberate harm to the Association." });
    dc.castPanelVote(vpf, c.id, { outcome: "expulsion", reasoning: "Agree, the evidence of harm is clear and documented." });
    expect(() => dc.implementDecision(president, c.id, "Expelled.")).toThrow("2/3 EBTO");
    expect(dc.recordExpulsionVote(president, c.id, { inFavour: 9, total: 15 }).expulsionVote?.carried).toBe(false);
    expect(dc.recordExpulsionVote(president, c.id, { inFavour: 10, total: 15 }).expulsionVote?.carried).toBe(true);
  });

  it("counts 7 working days for the panel", () => {
    const friday = new Date("2027-01-08T10:00:00");
    expect(dc.addWorkingDays(friday, 7).toDateString()).toBe(new Date("2027-01-19T10:00:00").toDateString());
  });
});
