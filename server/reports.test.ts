import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_COUNCILS } from "../shared/localCouncils";
import { periodsOf } from "../shared/reports";
import type { TrpcContext } from "./_core/context";
import * as access from "./config/modulePermissionService";
import { reportsWaiting } from "./reportRouter";
import { appRouter } from "./routers";
import { resetLocalCouncilsForTests } from "./services/localCouncilService";
import * as accounts from "./services/memberAccountService";
import { listReports, renderReport, resetReportsForTests } from "./services/reportService";

type Account = ReturnType<typeof accounts.upsertUser>;
const as = (u: Account) => appRouter.createCaller({ user: u as TrpcContext["user"], req: { protocol: "https", headers: {}, socket: { remoteAddress: "127.0.0.1" } } as TrpcContext["req"], res: {} as TrpcContext["res"] }).bylawReports;
const lc = `MSA-Pakistan ${DEFAULT_COUNCILS[0].short} LC`;
const make = (name: string, officialPosition?: string, localCouncil?: string) => accounts.upsertUser({ openId: `t:${name}`, name, email: `${name}@example.com`, role: officialPosition ? "official" : "user", officialPosition, localCouncil, membershipStatus: "Active" } as never);
const march = { type: "ebto-month" as const, period: "2027-03", text: { done: "Visited two councils." }, send: true };
let vpa: Account, vpm: Account, chair: Account, lvpm: Account, member: Account;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2027-04-05T08:00:00Z") });
  accounts.resetMemberStoreForTests(); access.resetAllPermissions(); resetLocalCouncilsForTests(); resetReportsForTests();
  [vpa, vpm, chair, lvpm, member] = [make("vpa", "vpa"), make("vpm", "vpm"), make("chair", "lc-president", lc), make("lvpm", "lc-vpm", lc), make("member", undefined, lc)];
});
afterEach(() => { vi.useRealTimers(); });

describe("reports under the bylaws", () => {
  it("gives every period its deadline, and asks for nothing from before January 2027", () => {
    expect(periodsOf("month", 2, "2027-04-05", null).map((p) => [p.label, p.due])).toEqual([["January 2027", "2027-02-02"], ["February 2027", "2027-03-02"], ["March 2027", "2027-04-02"], ["April 2027", "2027-05-02"]]);
    expect(periodsOf("two-months", 7, "2027-04-05", null).map((p) => [p.label, p.due])).toEqual([["December 2026 to January 2027", "2027-02-07"], ["February to March 2027", "2027-04-07"], ["April to May 2027", "2027-06-07"]]);
    expect([periodsOf("term", 14, "2027-04-05", null)[0].due, periodsOf("term", 14, "2027-04-05", "2027-08-20")[0].due]).toEqual([null, "2027-08-06"]);
  });
  it("lets the writer hand in once the month is over, and then everyone in office reads it", async () => {
    await expect(as(vpa).save({ ...march, period: "2027-04" })).rejects.toThrow("has not ended yet");
    await expect(as(vpa).save({ ...march, text: {} })).rejects.toThrow("Work done");
    const { id } = await as(vpa).save({ ...march, send: false });
    await expect(as(vpm).read({ id })).rejects.toThrow("not handed in");
    await as(vpa).save(march);
    await expect(as(vpa).save(march)).rejects.toThrow("already handed in");
    expect((await as(chair).read({ id })).text.done).toBe("Visited two councils.");
    expect((await as(chair).home()).sent).toMatchObject([{ term: "2026-27", late: true }]);
    await expect(as(member).home()).rejects.toThrow();
    expect((await renderReport(listReports()[0])).subarray(0, 4).toString()).toBe("%PDF");
  });
  it("sends a report back with a note, and only by the offices that may", async () => {
    const { id } = await as(vpa).save(march);
    await expect(as(chair).sendBack({ id, note: "Add the numbers" })).rejects.toThrow("can't send");
    await as(vpm).sendBack({ id, note: "Add the numbers" });
    expect((await as(vpa).home()).mine.find((m) => m.period === "2027-03")).toMatchObject({ state: "back", back: "Add the numbers" });
    await as(vpa).save(march);
    expect(listReports()[0].state).toBe("sent");
  });
  it("lets the council's board draft and its President hand in, with the portal's own numbers", async () => {
    const two = { type: "lc-members" as const, period: "2027-02", text: { changes: "Nobody left." }, send: true };
    await expect(as(lvpm).save(two)).rejects.toThrow("President or Coordinator");
    await as(lvpm).save({ ...two, send: false });
    await as(chair).save(two);
    expect(listReports()).toMatchObject([{ owner: `c:${DEFAULT_COUNCILS[0].institute}`, state: "sent", figures: expect.arrayContaining([["Active members", "1"]]) }]);
    await expect(as(chair).save(march)).rejects.toThrow("not yours");
  });
  it("shows national officials what is overdue and which councils are at risk", async () => {
    vi.setSystemTime(new Date("2027-06-20T08:00:00Z"));
    const mine = () => as(vpm).home().then((h) => h.overdue!.find((x) => x.title === lc));
    expect(await mine()).toMatchObject({ atRisk: true, late: [{}, {}, {}] });
    await as(chair).save({ type: "lc-members", period: "2027-04", text: { changes: "None" }, send: true });
    expect(await mine()).toMatchObject({ atRisk: false, late: [{}, {}] });
    expect((await as(chair).home()).overdue).toBeNull();
    expect(reportsWaiting(chair.id)).toEqual({ count: 2, late: 2 });
  });
  it("asks a new official for nothing from before their first day", async () => {
    const late = accounts.upsertUser({ openId: "t:new", name: "new", email: "new@example.com", role: "official", officialPosition: "vpe", termStart: new Date("2027-03-10T08:00:00Z") } as never);
    accounts.findUserById(late.id)!.termStart = new Date("2027-03-10T08:00:00Z");
    expect((await as(late).home()).mine.filter((m) => m.type === "ebto-month").map((m) => m.period)).toEqual(["2027-03", "2027-04"]);
  });
});
