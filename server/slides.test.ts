import { beforeEach, describe, expect, it } from "vitest";
import { EMPTY_PROFILE } from "../shared/councilProfile";
import { DEFAULT_COUNCILS } from "../shared/localCouncils";
import { SLIDE_LAYOUT_IDS, type Slide } from "../shared/slideDesign";
import type { ToolWords } from "../shared/toolkitWords";
import type { TrpcContext } from "./_core/context";
import * as access from "./config/modulePermissionService";
import { appRouter } from "./routers";
import { slidesFile, slidesShow } from "./services/deckFile";
import { resetLocalCouncilsForTests, saveCouncilProfile } from "./services/localCouncilService";
import * as accounts from "./services/memberAccountService";
import { resetPlenarySlidesForTests } from "./services/plenarySlidesService";
import { resetPicturesForTests, slidePictures } from "./services/slidePictureService";
import { resetToolkitForTests } from "./services/toolkitUploadService";

type Account = ReturnType<typeof accounts.upsertUser>;
const call = (u: Account) => appRouter.createCaller({ user: u as TrpcContext["user"], req: { protocol: "https", headers: {}, socket: { remoteAddress: "127.0.0.1" } } as TrpcContext["req"], res: {} as TrpcContext["res"] });
const work = (u: Account) => call(u).councilWork, plenary = (u: Account) => call(u).plenarySlides;
const [first, second] = DEFAULT_COUNCILS, lc = (c: typeof first) => `MSA-Pakistan ${c.short} LC`;
const make = (name: string, officialPosition: string, localCouncil?: string, role = "official") => accounts.upsertUser({ openId: `t:${name}`, name, email: `${name}@example.com`, role, officialPosition, localCouncil, membershipStatus: "Active" } as never);
const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
const slidesOf = (w: ToolWords) => { if (!("slides" in w)) throw new Error("not slides"); return w.slides; };
let chair: Account, other: Account, lvpm: Account, vpi: Account, boss: Account;
beforeEach(() => {
  accounts.resetMemberStoreForTests(); access.resetAllPermissions(); access.setModuleEnabled("governance", true); resetLocalCouncilsForTests(); resetToolkitForTests(); resetPicturesForTests(); resetPlenarySlidesForTests();
  [chair, other, lvpm, vpi, boss] = [make("chair", "lc-president", lc(first)), make("other", "lc-president", lc(second)), make("lvpm", "lc-vpm", lc(first)), make("vpi", "vpi"), make("boss", "superadmin", undefined, "superadmin")];
  for (const c of [first, second]) saveCouncilProfile(c.institute, { ...EMPTY_PROFILE, status: "temporary" });
});

describe("slides", () => {
  it("draws every layout, with and without boxes", async () => {
    const slides = SLIDE_LAYOUT_IDS.flatMap((layout): Slide[] => [{ title: `A & B ${layout}`, layout, notes: "" }, { title: layout, lead: "One\n\n- two", layout, cards: [["12", "x < y"], ["Against", "3"]], picture: "none", mark: layout, notes: "Say" }]);
    const text = (await slidesFile("T", slides, { pictures: new Map(), foot: "F" })).toString("latin1");
    expect(text).toContain(`ppt/slides/slide${slides.length}.xml`);
    expect(text).not.toContain("NaN"); expect(text).not.toContain("undefined");
  });
});

describe("a council's own version", () => {
  const input = { council: null, tool: "manual" as const };
  it("is only for that council, goes before the national one, and can be taken back", async () => {
    const slides = slidesOf((await work(chair).own.words(input)).words); slides[0] = { ...slides[0], title: "Our own start" };
    await work(chair).own.save({ ...input, words: { slides } });
    expect(slidesOf((await work(chair).own.words(input)).words)[0].title).toBe("Our own start");
    expect(slidesOf((await work(other).own.words(input)).words)[0].title).not.toBe("Our own start");
    const entry = async (u: Account) => (await work(u).home({ council: null })).files.find((f) => f.id === "manual")?.council;
    expect(await entry(chair)).toMatchObject({ by: "chair" }); expect(await entry(other)).toBeNull();
    const national = slidesOf((await work(vpi).words({ term: (await work(chair).own.words(input)).term, tool: "manual", type: "temporary" })).words);
    expect(national[0].title).not.toBe("Our own start");
    expect(slidesOf((await work(vpi).own.words({ ...input, council: first.short })).words)[0].title).toBe("Our own start");
    await work(chair).own.save({ ...input, words: null });
    expect(await entry(chair)).toBeNull();
  });
  it("is changed by the President or Coordinator and the managers only", async () => {
    await expect(work(lvpm).own.words(input)).rejects.toThrow("President or Coordinator");
    await expect(work(chair).own.words({ ...input, council: second.short })).rejects.toThrow("not open to you");
    await expect(work(chair).own.words({ ...input, tool: "members" })).rejects.toThrow("Only Word files and slides");
    await expect(work(chair).own.save({ council: null, tool: "noc", words: { slides: [{ title: "x", notes: "" }] } })).rejects.toThrow();
  });
});

describe("pictures for slides", () => {
  it("keeps a council's pictures for itself", async () => {
    await work(vpi).pictures.add({ council: null, name: "Photo SCOME", data: PNG });
    const { name } = await work(chair).pictures.add({ council: first.short, name: "Our team", data: PNG });
    const slide: Slide[] = [{ title: "x", layout: "split", picture: name, notes: "" }, { title: "y", layout: "split", picture: "photo-scome", notes: "" }];
    expect([...Array.from((await slidePictures(slide, first.institute)).keys())].sort()).toEqual([name, "photo-scome"].sort());
    expect(Array.from((await slidePictures(slide, second.institute)).keys())).toEqual(["photo-scome"]);
    expect((await work(other).own.words({ council: null, tool: "manual" })).pictures).toEqual(["photo-scome"]);
    await expect(work(other).pictures.show({ council: second.short, name })).rejects.toThrow("removed");
    await expect(work(other).pictures.remove({ council: second.short, name })).rejects.toThrow("already removed");
  });
  it("is closed to others and refuses other files", async () => {
    await expect(work(chair).pictures.add({ council: null, name: "a", data: PNG })).rejects.toThrow("can't change");
    await expect(work(lvpm).pictures.add({ council: first.short, name: "a", data: PNG })).rejects.toThrow("can't change");
    await expect(work(vpi).pictures.add({ council: null, name: "a", data: Buffer.from("<svg/>").toString("base64") })).rejects.toThrow("PNG or JPEG");
  });
});

describe("plenary slides", () => {
  it("holds all agenda points in order, with the officials' names", async () => {
    make("Ayesha Khan", "vpf");
    const { assemblies, chosen } = await plenary(boss).list(), { slides } = await plenary(boss).words({ assembly: chosen });
    expect(assemblies.length).toBeGreaterThan(0);
    const points = slides.flatMap((s) => s.title.match(/^Agenda point (\d+)$/)?.[1] ?? []).map(Number);
    expect(points).toEqual(Array.from({ length: 28 }, (_, i) => i + 1).filter((n) => n !== 10));
    expect(slides.some((s) => s.layout === "person" && s.lead === "Ayesha Khan")).toBe(true);
    const motions = slides.flatMap((s) => s.title.match(/^Motion (\d+)$/)?.[1] ?? []).map(Number);
    expect(motions).toEqual(motions.map((_, i) => i + 1));
  });
  it("keeps the team's changes until they are taken back, and is closed to councils", async () => {
    const { chosen } = await plenary(boss).list(), { slides } = await plenary(boss).words({ assembly: chosen });
    await plenary(boss).save({ assembly: chosen, slides: [{ ...slides[0], title: "Changed" }], version: 0 });
    expect((await plenary(boss).words({ assembly: chosen })).slides).toHaveLength(1);
    expect((await plenary(boss).file({ assembly: chosen })).name).toMatch(/^Plenary slides, .*\.pptx$/);
    expect(await plenary(boss).version({ assembly: chosen })).toBe(1);
    await expect(plenary(boss).save({ assembly: chosen, slides: null, version: 0 })).rejects.toThrow("changed the slides");
    await plenary(boss).save({ assembly: chosen, slides: null, version: 1 });
    expect((await plenary(boss).words({ assembly: chosen })).slides).toHaveLength(slides.length);
    await expect(plenary(chair).words({ assembly: chosen })).rejects.toThrow();
    await expect(plenary(boss).words({ assembly: 999_999 })).rejects.toThrow("removed");
  });  it("lets the Chair and Vice Chair decide who opens and changes the slides, whatever modules are closed", async () => {
    access.setModuleEnabled("governance", false);
    const president = make("President", "president"), person = (name: string) => make(name, "", lc(first), "user"), [head, vice, clerk] = ["Head", "Vice", "Clerk"].map(person), at = { assembly: (await plenary(boss).list()).chosen };
    expect(await plenary(clerk).mine()).toBe(false);
    await expect(plenary(clerk).show(at)).rejects.toThrow("for the plenary team");
    await expect(plenary(clerk).team(at)).rejects.toThrow("for the plenary team");
    await expect(plenary(president).seat({ ...at, userId: clerk.id, role: "secretary", level: "view" })).rejects.toThrow("Only the Chair");
    expect((await plenary(president).people({ ...at, text: "Head" })).map((p) => p.userId)).toEqual([head.id]);
    await plenary(president).seat({ ...at, userId: head.id, role: "chair", level: "view" });
    await expect(plenary(president).seat({ ...at, userId: vice.id, role: "chair", level: "edit" })).rejects.toThrow("already a Chairperson");
    await plenary(president).seat({ ...at, userId: vice.id, role: "vice", level: "view" });
    expect((await plenary(president).list()).assemblies[0].level).toBe("view");
    await expect(plenary(head).seat({ ...at, userId: vice.id, role: null, level: "none" })).rejects.toThrow("enters the Chair");
    await expect(plenary(head).seat({ ...at, userId: vice.id, role: "other", level: "none" })).rejects.toThrow("enters the Chair");

    await plenary(vice).seat({ ...at, userId: clerk.id, role: "secretary", level: "view" });
    expect(await plenary(clerk).mine()).toBe(true);
    const { scenes } = await plenary(clerk).show(at), { slides } = await plenary(head).words(at);
    expect(scenes).toHaveLength(slides.length);
    await expect(plenary(clerk).words(at)).rejects.toThrow("not change them");
    await expect(plenary(clerk).seat({ ...at, userId: clerk.id, role: "secretary", level: "edit" })).rejects.toThrow("Only the Chair");
    await plenary(head).seat({ ...at, userId: clerk.id, role: "secretary", level: "edit" });
    await plenary(clerk).saveSlide({ ...at, index: 1, before: slides[1], slide: { ...slides[1], title: "Ours" } });
    await plenary(head).saveSlide({ ...at, index: 2, before: slides[2], slide: { ...slides[2], title: "Theirs" } });
    expect((await plenary(head).words(at)).slides.slice(1, 3).map((s) => s.title)).toEqual(["Ours", "Theirs"]);
    await expect(plenary(head).saveSlide({ ...at, index: 1, before: slides[1], slide: slides[1] })).rejects.toThrow("Someone else changed");
    await plenary(head).seat({ ...at, userId: clerk.id, role: "secretary", level: "none" });
    await expect(plenary(clerk).file(at)).rejects.toThrow("for the plenary team");
  });
  it("draws every layout for the screen with the pictures it names", () => {
    const { scenes, pictures } = slidesShow(SLIDE_LAYOUT_IDS.map((layout): Slide => ({ title: layout, layout, lead: "Lead", cards: [["One", "first"], ["Two", "second"]], notes: "" })), { foot: "NGA" });
    expect(scenes).toHaveLength(SLIDE_LAYOUT_IDS.length);
    for (const s of scenes) { expect(s.items.length).toBeGreaterThan(0); for (const file of [s.back, ...s.items.flatMap((i) => (i.kind === "picture" ? [i.file] : []))]) expect(pictures[file]).toMatch(/^data:image\/(png|jpeg);base64,/); }
  });
});
