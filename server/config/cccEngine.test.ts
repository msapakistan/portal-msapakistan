import { beforeEach, describe, expect, it } from "vitest";
import { electionCheck, groupRoster, lcWeight, plenaryCheck } from "@shared/ccc/voteRules";
import * as ccc from "./cccEngine";

describe("CCC vote rules", () => {
  it("weights councils by type and delegation size", () => {
    expect(lcWeight("Permanent LC", 10)).toBe(10);
    expect(lcWeight("Temporary LC", 14)).toBe(10);
    expect(lcWeight("Permanent LC", 6)).toBe(6);
    expect(lcWeight("Candidate LC", 9)).toBe(1);
    expect(lcWeight("Coordinator Institute", 3)).toBe(1);
  });

  it("elects only on an absolute majority of eligible votes", () => {
    const panel = [
      { name: "A", type: "Permanent LC", delegates: 10 },
      { name: "B", type: "Permanent LC", delegates: 10 },
      { name: "C", type: "Candidate LC", delegates: 2 },
    ]; // 21 eligible, 11 needed
    const win = electionCheck({ panel, candidates: [{ name: "X", votes: 11 }, { name: "Y", votes: 10 }] });
    expect(win.total).toBe(21);
    expect(win.needed).toBe(11);
    expect(win.outcome).toBe("elected");

    const short = electionCheck({ panel, candidates: [{ name: "X", votes: 10 }, { name: "Y", votes: 9 }] });
    expect(short.outcome).toBe("no_absolute_majority");

    const tie = electionCheck({ panel, candidates: [{ name: "X", votes: 10 }, { name: "Y", votes: 10 }] });
    expect(tie.outcome).toBe("no_absolute_majority");

    const over = electionCheck({ panel, candidates: [{ name: "X", votes: 20 }, { name: "Y", votes: 5 }] });
    expect(over.outcome).toBe("invalid");
  });

  it("needs a one-third quorum and applies each majority formula", () => {
    expect(plenaryCheck({ totalRights: 9, present: 2, votesFor: 2 }).outcome).toBe("no_quorum");
    expect(plenaryCheck({ totalRights: 9, present: 3, votesFor: 2, votesAgainst: 1 }).outcome).toBe("passed");
    // absolute counts abstentions: 2 for of 5 cast is not more than half
    expect(
      plenaryCheck({ totalRights: 9, present: 5, votesFor: 2, votesAgainst: 1, abstentions: 2, majority: "absolute" }).outcome
    ).toBe("failed");
    // two-thirds: for must be at least double against
    expect(
      plenaryCheck({ totalRights: 9, present: 6, votesFor: 4, votesAgainst: 2, majority: "two_thirds" }).outcome
    ).toBe("passed");
    expect(
      plenaryCheck({ totalRights: 9, present: 6, votesFor: 3, votesAgainst: 2, majority: "two_thirds" }).outcome
    ).toBe("failed");
  });

  it("groups a roster into one panel row per council", () => {
    const rows = groupRoster([
      { lcName: "Lahore", lcType: "Permanent LC" },
      { lcName: "Lahore", lcType: "Permanent LC" },
      { lcName: "Quetta", lcType: "Candidate LC" },
    ]);
    expect(rows).toEqual([
      { name: "Lahore", type: "Permanent LC", delegates: 2 },
      { name: "Quetta", type: "Candidate LC", delegates: 1 },
    ]);
  });
});

describe("CCC engine", () => {
  beforeEach(() => ccc.resetCccStoreForTests());

  function activeSession() {
    const s = ccc.scheduleSession({ title: "NGA 2026" });
    return ccc.startSession(s.id);
  }

  it("keeps one bylaws edition active at a time", () => {
    const a = ccc.createBylaw({ title: "Bylaws", edition: "2024", text: "Chapter 8 General Assembly\nArticle 8.4 Majorities" }, 1);
    expect(a.structure[0].articles).toEqual(["8.4 Majorities"]);
    const b = ccc.createBylaw({ title: "Bylaws", edition: "2026", text: "text" }, 1);
    expect(ccc.getActiveBylaw()?.id).toBe(b.id);
    ccc.setActiveBylaw(a.id);
    expect(ccc.listBylaws().filter((d) => d.isActive).map((d) => d.id)).toEqual([a.id]);
  });

  it("runs a session from scheduled to active to concluded", () => {
    const s = ccc.scheduleSession({ title: "NGA 2026" });
    expect(() => ccc.scheduleSession({ title: "Another" })).toThrow(/Conclude/);
    expect(() => ccc.saveMinutes(s.id, "x")).toThrow();
    ccc.startSession(s.id);
    ccc.concludeSession(s.id, 1);
    expect(ccc.saveMinutes(s.id, "# Minutes").minutes).toBe("# Minutes");
  });

  it("caps a council's roster at 10 delegates", () => {
    const s = activeSession();
    const lines = Array.from({ length: 12 }, (_, i) => `Member ${i}, m${i}@x.pk`).join("\n");
    expect(ccc.fileRoster({ sessionId: s.id, lcName: "Lahore", lcType: "Permanent LC", lines })).toEqual({ added: 10, skipped: 2 });
    expect(ccc.fileRoster({ sessionId: s.id, lcName: "lahore", lcType: "Permanent LC", lines: "One more" })).toEqual({ added: 0, skipped: 1 });
  });

  it("allows one ballot per council per motion, and none on revoked links", () => {
    const s = activeSession();
    const lahore = ccc.addCouncilAccess({ sessionId: s.id, lcName: "Lahore", lcEmail: "lhr@x.pk" });
    const karachi = ccc.addCouncilAccess({ sessionId: s.id, lcName: "Karachi", lcEmail: "khi@x.pk" });
    const quetta = ccc.addCouncilAccess({ sessionId: s.id, lcName: "Quetta", lcEmail: "qta@x.pk" });

    expect(ccc.castBallot(lahore.token, "for")).toEqual({ error: "No motion is open for voting right now." });

    const m = ccc.openMotion({ sessionId: s.id, title: "Adopt agenda", majorityType: "simple" });
    expect(() => ccc.openMotion({ sessionId: s.id, title: "Second", majorityType: "simple" })).toThrow(/Close/);

    expect(ccc.getBallotContext(lahore.token)).toMatchObject({ lc: "Lahore", motion: { id: m.id }, voted: null });
    expect(ccc.castBallot(lahore.token, "for")).toEqual({ lc: "Lahore", vote: "for" });
    expect(ccc.castBallot(lahore.token, "against")).toMatchObject({ voted: "for" });
    expect(ccc.castBallot(karachi.token, "for")).toEqual({ lc: "Karachi", vote: "for" });

    ccc.revokeAccess(quetta.id);
    expect(ccc.castBallot(quetta.token, "against")).toEqual({ error: "This voting link has been revoked by the CCC." });
    expect(ccc.castBallot("nope", "for")).toEqual({ error: "This voting link is not valid." });

    const record = ccc.closeMotion(m.id, 1);
    expect(record).toMatchObject({ kind: "plenary", votesFor: 2, totalVotingRights: 2, outcome: "passed" });
    expect(ccc.castBallot(karachi.token, "for")).toEqual({ error: "No motion is open for voting right now." });
  });

  it("refuses ballots once the session is concluded", () => {
    const s = activeSession();
    const lahore = ccc.addCouncilAccess({ sessionId: s.id, lcName: "Lahore", lcEmail: "" });
    ccc.openMotion({ sessionId: s.id, title: "M", majorityType: "simple" });
    ccc.concludeSession(s.id, 1);
    expect(ccc.listMotions(s.id)[0].status).toBe("closed");
    expect(ccc.castBallot(lahore.token, "for")).toEqual({ error: "The NGA session is not open for voting right now." });
    const minutes = ccc.templateMinutes(s.id);
    expect(minutes).toContain("## 5. Plenary motions");
    expect(minutes).toContain('"M"');
  });

  it("keeps an ordered agenda with one item under discussion", () => {
    const s = ccc.scheduleSession({ title: "NGA 2026" });
    const a = ccc.addAgendaItem({ sessionId: s.id, title: "Opening" });
    const b = ccc.addAgendaItem({ sessionId: s.id, title: "Reports" });
    ccc.moveAgendaItem(b.id, "up");
    expect(ccc.listAgenda(s.id).map((i) => i.title)).toEqual(["Reports", "Opening"]);
    ccc.setAgendaStatus(a.id, "current");
    ccc.setAgendaStatus(b.id, "current");
    const statuses = Object.fromEntries(ccc.listAgenda(s.id).map((i) => [i.title, i.status]));
    expect(statuses).toEqual({ Reports: "current", Opening: "pending" });
    expect(() => ccc.addAgendaItem({ sessionId: s.id, title: "  " })).toThrow();
  });

  it("takes a roll call of councils holding links and checks quorum", () => {
    const s = ccc.scheduleSession({ title: "NGA 2026" });
    for (const name of ["Lahore", "Karachi", "Quetta", "Multan"]) ccc.addCouncilAccess({ sessionId: s.id, lcName: name, lcEmail: "" });
    expect(ccc.rollCall(s.id)).toMatchObject({ total: 4, present: 0, quorumNeeded: 2, quorumMet: false });
    ccc.markAttendance(s.id, "lahore", true);
    ccc.markAttendance(s.id, "Karachi", true);
    expect(ccc.rollCall(s.id)).toMatchObject({ present: 2, quorumMet: true });
    ccc.markAttendance(s.id, "Karachi", false);
    expect(ccc.rollCall(s.id).present).toBe(1);
    expect(() => ccc.markAttendance(s.id, "Peshawar", true)).toThrow(/voting link/);
    expect(ccc.templateMinutes(s.id)).toContain("1 of 4 council(s) marked present");
  });
});
