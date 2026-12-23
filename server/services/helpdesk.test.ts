import { beforeEach, describe, expect, it } from "vitest";
import * as hd from "./helpdeskService";

const member = { id: 11, name: "Ayesha Khan", email: "a@example.com", membershipId: "MSAP-0011" };
const other = { id: 12, name: "Bilal", email: "b@example.com", membershipId: "MSAP-0012" };
const official = { id: 1, name: "VP Members", email: "vpm@example.org" };

describe("helpdesk", () => {
  beforeEach(() => hd.resetHelpdeskStoreForTests());

  it("creates a numbered request and caps member priority at high", () => {
    const t = hd.createTicket(member, { subject: "Card shows old college", category: "card", priority: "urgent", body: "Please fix" });
    expect(t.number).toMatch(/^HD-\d{4}-0001$/);
    expect(t.priority).toBe("high");
    expect(t.status).toBe("open");
    expect(hd.listMyTickets(member.id)).toHaveLength(1);
    expect(hd.listMyTickets(other.id)).toHaveLength(0);
  });

  it("hides other members' requests and internal notes", () => {
    const t = hd.createTicket(member, { subject: "Login trouble", category: "account", body: "Cannot sign in" });
    expect(() => hd.getMyTicket(other.id, t.id)).toThrow(hd.HelpdeskError);
    hd.staffReply(official, t.id, "Checking the account log", { internal: true });
    hd.staffReply(official, t.id, "Please try the reset link again");
    const seen = hd.getMyTicket(member.id, t.id);
    expect(seen.messages.map((m) => m.body)).toEqual(["Cannot sign in", "Please try the reset link again"]);
    expect(seen.status).toBe("in_progress");
    expect(seen.assigneeName).toBe("VP Members");
  });

  it("tracks first-response targets and overdue requests", () => {
    const t = hd.createTicket(member, { subject: "Fee receipt", category: "finance", priority: "low", body: "Need a receipt" });
    const full = hd.getTicket(t.id);
    expect(new Date(full.firstResponseDue).getTime() - new Date(full.createdAt).getTime()).toBe(72 * 3_600_000);
    expect(hd.isOverdue(full, new Date(Date.now() + 73 * 3_600_000))).toBe(true);
    hd.staffReply(official, t.id, "Sent by email");
    expect(hd.isOverdue(hd.getTicket(t.id), new Date(Date.now() + 100 * 3_600_000))).toBe(false);
  });

  it("reopens on a member reply and refuses replies once closed", () => {
    const t = hd.createTicket(member, { subject: "Event certificate", category: "events", body: "Missing" });
    hd.staffReply(official, t.id, "Can you send the event name?", { waitForMember: true });
    expect(hd.getMyTicket(member.id, t.id).status).toBe("waiting_member");
    expect(hd.memberReply(member, t.id, "NGA 2026").status).toBe("in_progress");
    hd.setTicketStatus(t.id, "closed");
    expect(() => hd.memberReply(member, t.id, "One more thing")).toThrow(/closed/);
    expect(hd.helpdeskStats()).toMatchObject({ total: 1, closed: 1 });
  });
});
