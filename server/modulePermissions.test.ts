import { beforeEach, describe, expect, it } from "vitest";
import type { OfficialPosition } from "../shared/officialPositions";
import type { TrpcContext } from "./_core/context";
import { officialRouteLevel } from "./_core/trpc";
import * as access from "./config/modulePermissionService";
import { appRouter } from "./routers";
import * as accounts from "./services/memberAccountService";

const user = (name: string, role: "user" | "official" | "admin" | "superadmin", officialPosition?: OfficialPosition, moduleAccess: string[] = []) =>
  accounts.upsertUser({ openId: `t:${name}`, name, email: `${name.replace(/\s/g, ".").toLowerCase()}@example.com`, role, officialPosition, moduleAccess, membershipStatus: "Active" } as never);
const as = (u: ReturnType<typeof user>) => appRouter.createCaller({
  user: u as TrpcContext["user"],
  req: { protocol: "https", headers: {}, socket: { remoteAddress: "127.0.0.1" } } as TrpcContext["req"],
  res: {} as TrpcContext["res"],
});
const level = (u: ReturnType<typeof user>, area: string) => access.officialAccess(u, area).level;

beforeEach(() => {
  accounts.resetMemberStoreForTests();
  access.resetAllPermissions();
});

describe("module switches", () => {
  it("keep membership open and everything else closed until the super admin opens it", () => {
    expect(access.isModuleEnabled("members")).toBe(true);
    expect(access.isModuleEnabled("recruitment")).toBe(false);
    access.setModuleEnabled("recruitment", true);
    expect(access.isModuleEnabled("recruitment")).toBe(true);
    expect(() => access.setModuleEnabled("members", false)).toThrow(/must remain/);
  });
});

describe("what a position or person may do", () => {
  it("follows the bylaws until something is changed", () => {
    expect(level(user("Vpf", "official", "vpf"), "finance")).toBe("edit");
    expect(level(user("Vpf", "official", "vpf"), "activities")).toBe("none");
    expect(level(user("Pres", "official", "president"), "card-queue")).toBe("edit");
    expect(level(user("Ticked", "official", "lc-president", ["nef-nrf"]), "nef")).toBe("edit");
    expect(level(user("Admin", "admin"), "nga")).toBe("edit");
    expect(level(user("Member", "user"), "finance")).toBe("none");
    expect(access.accessLevel(user("Member", "user"), "finance")).toBe("view");
    expect(access.accessLevel(user("Super", "superadmin"), "anything")).toBe("edit");
  });

  it("can be set for a kind of account and for a member status", async () => {
    const vpi = user("L1", "official", "lc-vpi"), vpf = user("L2", "official", "lc-vpf"), to = user("L3", "official", "lc-lpo");
    access.setPositionLevels("type:lc-eb", { documents: "view" });
    access.setPositionLevels("lc-vpf", { documents: "edit" });
    expect([vpi, vpf, to].map((u) => level(u, "documents"))).toEqual(["view", "edit", "none"]);
    expect(access.standardLevels("lc-vpi").documents).toBe("view");
    access.setPositionLevels("type:national-team", { nef: "none" });
    const boss = as(user("Boss", "superadmin")), m = user("M", "user");
    const mine = () => access.accessLevel(accounts.findUserById(m.id)!, "documents");
    await boss.modulePermissions.savePosition({ position: "status:Alumni", levels: { documents: "none" } });
    expect(mine()).toBe("view");
    await boss.admin.members.directory.changeStatus({ userId: m.id, status: "Alumni" });
    expect(mine()).toBe("none");
    await boss.admin.members.directory.changeStatus({ userId: m.id, status: "Expired" });
    access.setPositionLevels("member", { documents: "comment" });
    expect(mine()).toBe("comment");
    await expect(boss.modulePermissions.savePosition({ position: "status:Suspended", levels: {} })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(as(vpi).admin.members.directory.changeStatus({ userId: m.id, status: "Active" })).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("puts a person's exception before the position, and the position before the standard", () => {
    const vpa = user("Vpa", "official", "vpa");
    access.setPositionLevels("vpa", { activities: "view", finance: "comment", events: "edit" });
    expect(access.positionLevels("vpa")).toEqual({ activities: "view", finance: "comment" });
    expect([level(vpa, "activities"), level(vpa, "finance"), level(vpa, "events")]).toEqual(["view", "comment", "edit"]);
    access.setPersonLevels(vpa.id, { activities: "edit", finance: "none" });
    expect([level(vpa, "activities"), level(vpa, "finance")]).toEqual(["edit", "none"]);
    access.setPersonLevels(vpa.id, {});
    expect(level(vpa, "activities")).toBe("view");
    const expired = { ...vpa, termEnd: new Date("2020-01-01") };
    access.setPersonLevels(vpa.id, { activities: "edit" });
    expect(level(expired as never, "activities")).toBe("none");
  });

  it("never gives members the official pages, and closes a module to them", async () => {
    const member = user("Member", "user");
    access.setPersonLevels(member.id, { activities: "edit" });
    access.setModuleEnabled("activities", true);
    expect(level(member, "activities")).toBe("none");
    expect(access.hasAccess(member, "activities", "edit")).toBe(true);
    await expect(as(member).admin.activities.stats()).rejects.toMatchObject({ code: "FORBIDDEN" });
    access.setPersonLevels(member.id, {});
    await expect(as(member).activities.list()).resolves.toEqual([]);
    access.setPositionLevels("member", { activities: "none", members: "none" });
    await expect(as(member).activities.list()).rejects.toMatchObject({ code: "FORBIDDEN", message: "Activities is not open to your account." });
    await expect(as(member).member.getProfile()).resolves.toBeDefined();
  });

  it("lets View read and Edit change", async () => {
    access.setModuleEnabled("activities", true);
    const lc = user("Lc", "official", "lc-vpa");
    access.setPositionLevels("lc-vpa", { activities: "view" });
    await expect(as(lc).admin.activities.stats()).resolves.toBeDefined();
    await expect(as(lc).admin.activities.delete({ id: 1 })).rejects.toMatchObject({ code: "FORBIDDEN", message: expect.stringContaining("read this page") });
  });

  it("opens a module's own routes to whoever works in it, and honours a lower level set for it", () => {
    const vpprc = user("Vpprc", "official", "vpprc");
    expect(officialRouteLevel(vpprc, "config", "admin.documents.list")).toBe("edit");
    expect(officialRouteLevel(vpprc, "config", "admin.finance.list")).toBe("none");
    expect(officialRouteLevel(vpprc, "config", "admin.workflows.list")).toBe("none");
    const president = user("Pres", "official", "president");
    access.setPositionLevels("president", { finance: "view" });
    expect(officialRouteLevel(president, "config", "admin.finance.list")).toBe("view");
    expect(officialRouteLevel(president, "config", "admin.documents.list")).toBe("edit");
  });
});

describe("the permissions page", () => {
  it("is for the super admin only", async () => {
    for (const u of [user("Admin", "admin"), user("It", "official", "it-manager"), user("Member", "user")]) {
      await expect(as(u).modulePermissions.overview()).rejects.toMatchObject({ code: "FORBIDDEN" });
      await expect(as(u).modulePermissions.savePosition({ position: "member", levels: { finance: "edit" } })).rejects.toMatchObject({ code: "FORBIDDEN" });
    }
  });

  it("finds people by part of a name, and saves and lists their exceptions", async () => {
    const page = as(user("Super", "superadmin")).modulePermissions;
    const vpf = user("Zainab Test", "official", "vpf");
    user("Member Test", "user");
    expect((await page.searchPeople({ text: "test" })).map((p) => p.name)).toEqual(["Zainab Test", "Member Test"]);
    expect((await page.searchPeople({ text: vpf.email! }))[0].id).toBe(vpf.id);
    await page.savePerson({ userId: vpf.id, levels: { finance: "view" } });
    expect(await page.person({ userId: vpf.id })).toMatchObject({ official: true, exceptions: { finance: "view" }, usual: { finance: { level: "edit", source: "standard" } } });
    expect((await page.overview()).people).toMatchObject([{ id: vpf.id, exceptions: 1 }]);
    expect(await as(vpf).auth.me()).toMatchObject({ access: { finance: "view", members: "none" } });
    await expect(page.savePerson({ userId: 999_999, levels: {} })).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(page.savePosition({ position: "nobody", levels: {} })).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });
});
