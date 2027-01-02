import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { TrpcContext } from "./_core/context";
import * as access from "./config/modulePermissionService";
import { appRouter } from "./routers";
import { bylawsPdf, resetBylawsForTests } from "./services/bylawsService";
import * as accounts from "./services/memberAccountService";
import { addNationalOfficials, resetNationalOfficialsForTests } from "./services/nationalOfficialService";
import { bookPages, resetPublicationsForTests } from "./services/publicationService";

type Account = ReturnType<typeof accounts.upsertUser>;
const as = (u: Account) => appRouter.createCaller({ user: u as TrpcContext["user"], req: { protocol: "https", headers: {}, socket: { remoteAddress: "127.0.0.1" } } as TrpcContext["req"], res: {} as TrpcContext["res"] }).publications;
const make = (name: string, officialPosition: string) => accounts.upsertUser({ openId: `t:${name}`, name, email: `${name}@example.com`, role: "official", officialPosition, membershipStatus: "Active" } as never);
const about = { title: "Annual Report", subtitle: "Term 2026-27", term: "2026-27", on: "2027-03-01", preparedBy: "Example Author" };
const message = { name: "Example Person", position: "President", text: "A message of some length for the test.", kinds: ["annual" as const], agreed: false };
const pages = (pdf: Buffer) => (pdf.toString("latin1").match(/\/Type \/Page\b(?!s)/g) ?? []).length;
let prc: Account;
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2027-03-01T08:00:00Z") });
  accounts.resetMemberStoreForTests(); access.resetAllPermissions(); resetPublicationsForTests(); resetNationalOfficialsForTests(); resetBylawsForTests();
  prc = make("prc", "vpprc");
});
afterEach(() => { vi.useRealTimers(); });

describe("title pages of documents", () => {
  it("is set by the public relations officers, and prints a message only once its author agreed", async () => {
    await expect(as(make("vpf", "vpf")).home({ term: null })).rejects.toThrow("Only the Vice-President for Public Relations");
    const home = await as(prc).home({ term: null });
    expect(home.now).toBe("2026-27");
    await as(prc).saveTerm({ term: "2026-27", credits: "Editor: Example Editor\nPhotos by everyone", messages: [message] });
    expect(bookPages("annual", about)).toMatchObject({ messages: [], credits: [["Editor", "Example Editor"], ["Credits", "Photos by everyone"]] });
    await as(prc).saveTerm({ term: "2026-27", credits: "", messages: [{ ...message, agreed: true }] });
    expect(bookPages("annual", about)?.messages).toHaveLength(1);
    expect(bookPages("bylaws", about)?.messages).toEqual([]);
    expect(bookPages("regular", about)).toMatchObject({ set: "short", team: [], messages: [] });
  });
  it("takes the team of the term from the officials list", () => {
    const row = (name: string, position: string, term = "2026-27", group: "Executive Board" | "Supervising Council" = "Executive Board") => ({ term, group, name, position, council: "", note: "" });
    addNationalOfficials([row("V", "Vice-President for Activities"), row("P", "National President"), row("Old", "National President", "2025-26"), row("S", "Member", "2026-27", "Supervising Council")]);
    expect(bookPages("annual", about)?.team.map((g) => [g.title, g.people.map((p) => p.name)])).toEqual([["Executive Board", ["P", "V"]], ["Supervising Council", ["S"]]]);
  });
  it("puts the pages around the document, or leaves them out", async () => {
    const all = pages(await bylawsPdf("2027-03-01")), { settings } = await as(prc).home({ term: null });
    await as(prc).save({ ...settings, pages: { ...settings.pages, bylaws: "none" } });
    expect(all - pages(await bylawsPdf("2027-03-01"))).toBe(4);
    await expect(as(prc).preview({ kind: "bylaws", term: "2026-27" })).rejects.toThrow("no extra pages");
    const own = { title: "First Aid Guide", subtitle: "", kind: "Guide", term: "2026-27", preparedBy: "", on: "2027-03-01", pages: "short" as const };
    expect(pages(Buffer.from((await as(prc).own(own)).split(",")[1], "base64"))).toBe(3);
  }, 30_000);
});
