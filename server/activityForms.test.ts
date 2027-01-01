import { beforeEach, describe, expect, it } from "vitest";
import { nefInput, nefStage, nrfStage } from "../shared/activityForms";
import { reportedLate } from "./activityFormsRouter";
import * as access from "./config/modulePermissionService";
import * as accounts from "./services/memberAccountService";

const official = (position: string, moduleAccess: string[] = []) =>
  accounts.upsertUser({ openId: `t:${position}`, name: position, email: `${position}@example.com`, role: "official", officialPosition: position, moduleAccess, membershipStatus: "Active" } as never);
const form = { title: "Made-up camp", description: "A made-up health camp for testing.", objectives: "", activityLevel: "local", standingCommittee: null, localCouncils: ["A"], coordinators: [{ name: "Made Up", contact: "" }], startDate: "2027-02-01", endDate: "2027-02-01", venue: "", city: "", mode: "in_person", maxParticipants: null, budget: null, budgetUse: "", sdgs: [] };

beforeEach(() => { accounts.resetMemberStoreForTests(); access.resetAllPermissions(); });

describe("NEF and NRF", () => {
  it("are two modules, each with its own level", () => {
    const vpa = official("lc-vpa"), old = official("lc-lpo", ["nef-nrf"]);
    const levels = (u: typeof vpa) => ["nef", "nrf"].map((m) => access.officialAccess(u, m).level);
    expect([levels(vpa), levels(old)]).toEqual([["edit", "edit"], ["edit", "edit"]]);
    access.setPositionLevels("lc-vpa", { nef: "view" });
    expect(levels(vpa)).toEqual(["view", "edit"]);
    access.setModuleEnabled("nef", true);
    expect([access.isModuleEnabled("nef"), access.isModuleEnabled("nrf")]).toEqual([true, false]);
  });

  it("follow the bylaws on coordinators, councils and budgets", () => {
    const problem = (more: object) => nefInput.safeParse({ ...form, ...more }).error?.issues[0].message;
    expect(problem({})).toBeUndefined();
    expect(problem({ coordinators: Array(4).fill(form.coordinators[0]) })).toMatch(/at most 3/);
    expect(problem({ localCouncils: ["A", "B", "C"] })).toMatch(/16\.7/);
    expect(problem({ budget: 500 })).toMatch(/budget is for/);
    expect(problem({ endDate: "2027-01-01" })).toMatch(/before the start/);
  });

  it("names each stage, and marks a report sent in a later term", () => {
    expect(["submitted", "under_review", "rejected", "cancelled", "completed"].map(nefStage)).toEqual(["submitted", "changes", "rejected", "withdrawn", "approved"]);
    expect(["submitted", "draft", "approved"].map(nrfStage)).toEqual(["submitted", "changes", "approved"]);
    const a = { nefSubmittedAt: new Date("2026-06-01"), metadata: { nef: {} } };
    expect(reportedLate({ ...a, nrfSubmittedAt: new Date("2026-08-01") })).toBe(false);
    expect(reportedLate({ ...a, nrfSubmittedAt: new Date("2026-11-15") })).toBe(true);
  });
});
