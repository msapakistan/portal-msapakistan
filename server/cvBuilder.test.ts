import { beforeEach, describe, expect, it } from "vitest";
import { applyPreset, byDate, cvSchema, cvScore, emptyEntry, showPeriod, type Cv } from "../shared/cv";
import type { TrpcContext } from "./_core/context";
import { appRouter } from "./routers";
import { renderCvPdf } from "./services/cvPdf";
import { resetCvsForTests } from "./services/cvService";
import * as accounts from "./services/memberAccountService";
import { addEntries, changePosition, memberRecord, resetMemberRecordsForTests } from "./services/memberRecordService";

const user = (name: string) => accounts.upsertUser({ openId: `t:${name}`, name, email: `${name}@example.com`, role: "user", membershipStatus: "Active", institution: "Some College" } as never);
const as = (u: ReturnType<typeof user>) => appRouter.createCaller({ user: u as TrpcContext["user"], req: { protocol: "https", headers: {}, socket: { remoteAddress: "127.0.0.1" } } as TrpcContext["req"], res: {} as TrpcContext["res"] }).cvMaker;
const body = ({ id: _id, updatedAt: _u, ...cv }: Cv & { id: number; updatedAt: string }): Cv => cv;

beforeEach(() => {
  accounts.resetMemberStoreForTests();
  resetMemberRecordsForTests();
  resetCvsForTests();
});

describe("the CV Builder", () => {
  it("starts from the profile, the old CV page and the record", async () => {
    const a = user("a");
    accounts.addCVEntry(a.id, { type: "Position", title: "Class representative", organization: "Some College", startDate: new Date("2024-03-10"), isCurrent: true });
    addEntries([{ kind: "achievement", title: "Best poster", issuer: "A Conference", on: "2025-06-02", details: "", link: null, userId: a.id, file: null, addedBy: "x" }]);
    const { cvs } = await as(a).open();
    expect(cvs).toHaveLength(1);
    const of = (id: string) => cvs[0].sections.find((s) => s.id === id)!.entries;
    expect(of("education")[0]).toMatchObject({ org: "Some College" });
    expect(of("positions")[0]).toMatchObject({ title: "Class representative", from: "2024-03", current: true, record: null });
    expect(of("awards")[0]).toMatchObject({ title: "Best poster", from: "2025-06" });
    expect(of("awards")[0].record).not.toBeNull();
    expect((await as(a).open()).cvs).toHaveLength(1);
  });

  it("keeps each member's CVs to themselves, and record lines true to the record", async () => {
    const a = user("a"), b = user("b");
    addEntries([{ kind: "achievement", title: "Best poster", issuer: "A Conference", on: "2025-06", details: "", link: null, userId: a.id, file: null, addedBy: "x" }]);
    const mine = (await as(a).open()).cvs[0];
    await as(b).open();
    await expect(as(b).save({ id: mine.id, cv: body(mine) })).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(as(b).create({ from: mine.id, name: "x", preset: null })).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(as(a).remove({ id: mine.id })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    const cv = body(mine);
    const awards = (fn: (e: Cv["sections"][number]["entries"]) => Cv["sections"][number]["entries"]) => ({ ...cv, sections: cv.sections.map((s) => (s.id === "awards" ? { ...s, entries: fn(s.entries) } : s)) });
    const kept = async () => (await as(a).open()).cvs[0].sections.find((s) => s.id === "awards")!.entries.map((e) => e.title);
    // A record line can't be reworded or made up, only taken out and put back.
    await as(a).save({ id: mine.id, cv: awards(([e]) => [{ ...e, title: "Nobel Prize" }, { ...e, id: "f", record: "awards|made up" }, { ...emptyEntry("o"), title: "Debate prize", org: "Some College" }]) });
    expect(await kept()).toEqual(["Best poster", "Debate prize"]);
    await as(a).save({ id: mine.id, cv: awards(() => []) });
    expect(await kept()).toEqual([]);
    await as(a).save({ id: mine.id, cv: awards((e) => e) });
    expect(await kept()).toEqual(["Best poster"]);
    for (const org of ["MSA-Pakistan", "msa pakistan", "MSAP"]) await expect(as(a).save({ id: mine.id, cv: awards(() => [{ ...emptyEntry("m"), title: "Member of the year", org }]) })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await as(a).save({ id: mine.id, cv: awards(() => [{ ...emptyEntry("m"), title: "Member of the year", org: "IFMSA-Pakistan" }]) });
    const copy = await as(a).create({ from: mine.id, name: "USA", preset: "residency" });
    expect(copy).toMatchObject({ name: "USA", paper: "LETTER", template: "classic", photo: false });
    await as(a).remove({ id: mine.id });
    expect((await as(a).open()).cvs.map((c) => c.id)).toEqual([copy.id]);
  });

  it("follows a position the National Office corrects or takes off", async () => {
    const a = user("a"), member = accounts.findUserById(a.id)!;
    addEntries([{ kind: "position", title: "Presidnt", issuer: "MSA-Pakistan", on: "2026-10-01", details: "", link: null, userId: a.id, file: null, addedBy: "x" }]);
    const seen = async () => (await as(a).open()).cvs[0].sections.find((s) => s.id === "positions")!.entries.map((e) => [e.title, e.org, e.from, e.to]);
    expect(await seen()).toEqual([["Presidnt", "MSA-Pakistan", "2026-10", ""]]);
    const was = (await memberRecord(member, () => false)).positions.map(({ body: _b, ...p }) => p)[0];
    changePosition(member, was, { title: "President", body: "Executive Board", term: "2026-27" });
    expect(await seen()).toEqual([["President", "MSA-Pakistan, Executive Board", "2026", "2027"]]);
    changePosition(member, { ...was, title: "President", term: "2026-27" }, null);
    expect(await seen()).toEqual([]);
  });

  it("draws every design, over several pages and with odd input", async () => {
    const a = user("a");
    const cv = body((await as(a).open()).cvs[0]);
    const many = Array.from({ length: 40 }, (_, i) => ({ ...emptyEntry(`x${i}`), title: `Elective number ${i} \u0160 \u{1F600}`, org: "A Hospital", from: "2024-01", to: "2024-02", details: "One thing\n- Another thing, with 20 patients", link: "https://example.com" }));
    cv.sections = cv.sections.map((s) => ({ ...s, entries: s.id === "clinical" ? many : [{ ...emptyEntry("z"), title: "Something", org: "Somewhere", details: "a, b" }] }));
    expect((await renderCvPdf({ ...cv, photo: true, template: "detailed" }, Buffer.from("not a picture"))).length).toBeGreaterThan(500);
    // A role that runs onto the next page leaves no gap behind it there.
    const e = (title: string, year: string, details = "") => ({ ...emptyEntry(title), title, org: title, from: year, details });
    const list = [...Array.from({ length: 10 }, (_, i) => e(`First ${i}`, "2026", "A point")), e("Long", "2025", "A point\n".repeat(8)), ...Array.from({ length: 10 }, (_, i) => e(`Last ${i}`, "2024", "A point"))];
    const long = await renderCvPdf({ ...cv, summary: "", template: "detailed", sections: [{ id: "work", hidden: false, entries: list }] }, null);
    expect(long.toString("latin1").match(/\/Type \/Page\b/g)!.length).toBe(2);
    for (const preset of ["general", "residency", "research", "europe"] as const) {
      const pdf = await renderCvPdf(applyPreset(cv, preset), Buffer.from("not a picture"));
      expect(pdf.toString("latin1").match(/\/Type \/Page\b/g)!.length).toBeGreaterThan(2);
    }
    expect((await renderCvPdf({ ...cv, photo: true, person: { ...cv.person, name: "" }, sections: [] }, Buffer.from("not a picture"))).length).toBeGreaterThan(500);
    expect(cvSchema.safeParse({ ...cv, person: { ...cv.person, links: [{ label: "x", url: "javascript:alert(1)" }] } }).success).toBe(false);
  });

  it("shows dates in order and rewards a fuller CV", async () => {
    const e = (from: string, to: string, current = false) => ({ ...emptyEntry("e"), from, to, current });
    expect([e("2020", "2021"), e("2019-02", "", true), e("2023-05", "")].sort(byDate).map((x) => showPeriod(x))).toEqual(["Feb 2019 \u2013 Present", "May 2023", "2020 \u2013 2021"]);
    const cv = body((await as(user("a")).open()).cvs[0]);
    expect(cvScore({ ...cv, summary: "word ".repeat(30) })).toBe(cvScore(cv) + 10);
  });
});
