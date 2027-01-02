import { beforeEach, describe, expect, it } from "vitest";
import { levelFor } from "../shared/funding";
import { DEFAULT_COUNCILS } from "../shared/localCouncils";
import type { TrpcContext } from "./_core/context";
import * as access from "./config/modulePermissionService";
import { fundingWaiting } from "./fundingRouter";
import { appRouter } from "./routers";
import { findFunding, resetFundingForTests } from "./services/fundingService";
import { resetLocalCouncilsForTests } from "./services/localCouncilService";
import * as accounts from "./services/memberAccountService";

type Account = ReturnType<typeof accounts.upsertUser>;
const as = (u: Account) => appRouter.createCaller({ user: u as TrpcContext["user"], req: { protocol: "https", headers: {}, socket: { remoteAddress: "127.0.0.1" } } as TrpcContext["req"], res: {} as TrpcContext["res"] }).funding;
const lc = (i: number) => `MSA-Pakistan ${DEFAULT_COUNCILS[i].short} LC`;
const make = (name: string, officialPosition?: string, localCouncil?: string) => accounts.upsertUser({ openId: `t:${name}`, name, email: `${name}@example.com`, role: officialPosition ? "official" : "user", officialPosition, localCouncil, membershipStatus: "Active" } as never);
const day = (n: number) => new Date(Date.now() + 5 * 3_600_000 + n * 86_400_000).toISOString().slice(0, 10);
const ask = (amount: number, more: object = {}) => ({ title: "Public health camp", kind: "activity" as const, amount, other: 0, purpose: "A free screening camp for two hundred people.", costs: "Strips 3,000. Banners 1,500.", neededOn: day(20), exception: "", ...more });
const why = "In line with the budget of this term.", receipt = { name: "r.pdf", data: `data:application/pdf;base64,${Buffer.from("%PDF-1.4 a receipt for the test").toString("base64")}` };
let president: Account, vpf: Account, vpa: Account, vpe: Account, supco: Account, chair: Account, other: Account, member: Account;

beforeEach(() => {
  accounts.resetMemberStoreForTests(); access.resetAllPermissions(); resetLocalCouncilsForTests(); resetFundingForTests();
  [president, vpf, vpa, vpe, supco] = [make("president", "president"), make("vpf", "vpf"), make("vpa", "vpa"), make("vpe", "vpe"), make("supco", "supco")];
  [chair, other, member] = [make("chair", "lc-president", lc(0)), make("other", "lc-president", lc(1)), make("member")];
});

describe("funding requests", () => {
  it("follows the limits of the bylaws", () => {
    expect([levelFor(5_000, false), levelFor(5_001, false), levelFor(15_000, false), levelFor(15_001, false), levelFor(10, true)]).toEqual(["vpf", "president", "president", "eb", "eb"]);
  });
  it("goes from a council's request to payment and receipts, with both signatories", async () => {
    const { id } = await as(chair).ask(ask(5_000));
    expect((await as(other).home()).requests).toEqual([]);
    await expect(as(other).decide({ id, ok: true, why })).rejects.toThrow("can't open");
    await expect(as(president).decide({ id, ok: true, why })).rejects.toThrow("not waiting");
    expect(fundingWaiting(vpf.id)).toBe(1);
    await as(vpf).decide({ id, ok: true, why });
    await as(vpf).release({ id, as: "vpf" });
    await expect(as(vpf).release({ id, as: "president" })).rejects.toThrow("not waiting for you");
    await expect(as(vpf).pay({ id, on: day(0), note: "TX-1" })).rejects.toThrow("both agree");
    await as(president).release({ id, as: "president" });
    await as(vpf).pay({ id, on: day(0), note: "TX-1" });
    await expect(as(vpf).receipts({ id, spent: 1, files: [receipt] })).rejects.toThrow("person who asked");
    await as(chair).receipts({ id, spent: 4_200, files: [receipt] });
    expect(findFunding(id)).toMatchObject({ state: "done", spent: 4_200, decision: { level: "vpf", ok: true } });
    await expect(as(member).home()).rejects.toThrow();
  });
  it("lets nobody decide on their own request, and moves it one office up", async () => {
    const { id } = await as(vpf).ask(ask(3_000));
    expect((await as(vpf).home()).requests[0]).toMatchObject({ level: "president", may: { decide: false, recuse: false } });
    await expect(as(vpf).decide({ id, ok: true, why })).rejects.toThrow("not waiting");
    await as(president).recuse({ id });
    expect((await as(vpa).home()).requests[0]).toMatchObject({ level: "eb", of: 2, may: { vote: true } });
  });
  it("needs two thirds of a board vote with enough voters", async () => {
    const { id } = await as(chair).ask(ask(40_000));
    await as(vpe).vote({ id, choice: "for" });
    await expect(as(vpf).close({ id, why })).rejects.toThrow("At least 2");
    await as(vpa).vote({ id, choice: "against" });
    await expect(as(supco).vote({ id, choice: "for" })).rejects.toThrow("can't vote");
    await as(vpa).recuse({ id });
    await expect(as(vpa).vote({ id, choice: "against" })).rejects.toThrow("can't vote");
    await as(president).vote({ id, choice: "for" });
    await as(vpf).vote({ id, choice: "against" });
    expect(await as(vpf).close({ id, why })).toEqual({ ok: true });
    expect(findFunding(id)!.decision).toMatchObject({ level: "eb", why, tally: "2 in favour, 1 against, 0 abstained" });
  });
  it("sends money already spent to the board, with a reason, and lets the Supervising Council act in an emergency", async () => {
    await expect(as(chair).ask(ask(900, { neededOn: day(-3) }))).rejects.toThrow("already spent");
    const { id } = await as(chair).ask(ask(900, { neededOn: day(-3), exception: "The hall had to be paid on the same day." }));
    expect(findFunding(id)!.level).toBe("eb");
    await expect(as(vpa).emergency({ id, why })).rejects.toThrow("Supervising Council");
    await as(supco).emergency({ id, why });
    expect(findFunding(id)).toMatchObject({ state: "approved", decision: { level: "supco" } });
  });
  it("shows declarations of interest only to those who keep them", async () => {
    await as(vpa).declare({ text: "My family owns a printing shop." });
    await as(vpa).declare({ text: "" });
    expect((await as(vpf).home()).declarations).toMatchObject([{ name: "vpa", text: "" }]);
    expect((await as(vpe).home()).declarations).toBeNull();
    expect((await as(vpa).home()).declaration).toMatchObject({ text: "" });
  });
});
