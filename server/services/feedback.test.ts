import { beforeEach, describe, expect, it } from "vitest";
import * as fb from "./feedbackService";

const member = { id: 21, name: "Sana", membershipId: "MSAP-0021", localCouncil: "LC AKU" };
const official = { id: 1, name: "VP Members" };

describe("feedback", () => {
  beforeEach(() => fb.resetFeedbackStoreForTests());

  it("stores no identity for anonymous feedback", () => {
    const item = fb.submitFeedback(member, { type: "complaint", area: "events", subject: "Late start", body: "The event started an hour late.", anonymous: true });
    expect(item.submitter).toBeNull();
    expect(fb.listMyFeedback(member.id)).toHaveLength(0);
    expect(JSON.stringify(fb.listFeedback())).not.toContain("MSAP-0021");
  });

  it("lets officials respond to named feedback, which the member then sees", () => {
    const item = fb.submitFeedback(member, { type: "suggestion", area: "portal", subject: "Dark mode", body: "Please add a dark mode.", rating: 4 });
    fb.respondToFeedback(official, item.id, "Added to the roadmap.", "actioned");
    const [mine] = fb.listMyFeedback(member.id);
    expect(mine.response?.body).toBe("Added to the roadmap.");
    expect(mine.status).toBe("actioned");
  });

  it("clamps ratings and reports stats", () => {
    fb.submitFeedback(member, { type: "compliment", area: "national_office", subject: "Great NGA", body: "Very well organised.", rating: 9 });
    fb.submitFeedback(member, { type: "complaint", area: "portal", subject: "Slow page", body: "The card page is slow.", rating: 2 });
    expect(fb.feedbackStats()).toMatchObject({ total: 2, open: 2, compliment: 1, complaint: 1, averageRating: 3.5, ratings: 2 });
    expect(() => fb.submitFeedback(member, { type: "suggestion", area: "other", subject: "x", body: "short" })).toThrow(fb.FeedbackError);
  });
});
