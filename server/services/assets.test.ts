import { beforeEach, describe, expect, it } from "vitest";
import * as as from "./assetsService";

const treasurer = { id: 5, name: "Treasurer" };
const gs = { id: 7, name: "General Secretary" };

describe("inventory", () => {
  beforeEach(() => as.resetAssetsStoreForTests());

  it("tracks loans against stock and refuses to over-lend", () => {
    const item = as.saveItem({ name: "MSAP roll-up banner", category: "banner", quantity: 3 });
    const lent = as.lendItem(treasurer, item.id, { quantity: 2, toName: "LC KEMU", purpose: "Orientation", dueAt: "2020-01-01" });
    expect(lent.available).toBe(1);
    expect(lent.overdueLoans).toBe(1);
    expect(() => as.lendItem(treasurer, item.id, { quantity: 2, toName: "LC AKU", purpose: "" })).toThrow("Only 1 available");
    expect(() => as.saveItem({ id: item.id, name: item.name, category: "banner", quantity: 1 })).toThrow(as.AssetsError);
    const back = as.returnLoan(item.id, lent.loans[0].id, "needs_repair");
    expect(back.available).toBe(3);
    expect(back.condition).toBe("needs_repair");
    expect(as.inventoryStats()).toMatchObject({ items: 1, units: 3, onLoan: 0, needsAttention: 1 });
  });
});

describe("travel", () => {
  beforeEach(() => as.resetAssetsStoreForTests());
  const trip = { purpose: "NGA delegation", fromCity: "Lahore", toCity: "Islamabad", departDate: "2027-01-10", returnDate: "2027-01-12", mode: "road" as const, estimatedCost: 15000 };

  it("never lets anyone approve their own request", () => {
    const t = as.requestTravel(gs, trip);
    expect(t.number).toMatch(/^TR-\d{4}-0001$/);
    expect(() => as.decideTravel(gs, t.id, { approve: true })).toThrow("can't decide your own");
    const ok = as.decideTravel(treasurer, t.id, { approve: true, approvedAmount: 12000 });
    expect(ok.decision?.approvedAmount).toBe(12000);
    const done = as.completeTravel(gs, t.id, { actualCost: 11500 });
    expect(done.status).toBe("completed");
    expect(as.travelStats()).toMatchObject({ completed: 1, approvedAmount: 12000, spent: 11500 });
  });

  it("needs a reason to reject and valid dates", () => {
    const t = as.requestTravel(gs, trip);
    expect(() => as.decideTravel(treasurer, t.id, { approve: false })).toThrow("reason");
    expect(() => as.requestTravel(gs, { ...trip, returnDate: "2027-01-01" })).toThrow("before the departure");
  });
});
