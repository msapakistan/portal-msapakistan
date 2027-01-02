import { beforeEach, describe, expect, it } from "vitest";
import { EMPTY_PROFILE } from "../shared/councilProfile";
import { DEFAULT_COUNCILS } from "../shared/localCouncils";
import { SLIDE_LAYOUT_IDS, type Slide } from "../shared/slideDesign";
import type { ToolWords } from "../shared/toolkitWords";
import type { TrpcContext } from "./_core/context";
import * as ccc from "./config/cccEngine";
import * as access from "./config/modulePermissionService";
import { appRouter } from "./routers";
import { slidesFile, slidesShow } from "./services/deckFile";
import { resetLocalCouncilsForTests, saveCouncilProfile } from "./services/localCouncilService";
import * as accounts from "./services/memberAccountService";
import * as elections from "./services/electionService";
import type { Election, Round, VoteItem } from "./services/electionService";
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
  accounts.resetMemberStoreForTests(); access.resetAllPermissions(); access.setModuleEnabled("governance", true); resetLocalCouncilsForTests(); resetToolkitForTests(); resetPicturesForTests(); resetPlenarySlidesForTests(); ccc.resetCccStoreForTests(); elections.resetElectionsForTests();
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
  const open = async (title = "NGA 2027") => { const s = ccc.scheduleSession({ title, scheduledFor: "2027-06-10" }); ccc.startSession(s.id); await plenary(boss).list(); return { assembly: s.id }; };
  const deck = async (at: { assembly: number }, u = boss) => (await plenary(u).show(at)).edit!.slides;
  const motionOf = async (at: { assembly: number }, key: string) => (await deck(at)).find((s) => s.key === key)!;

  it("holds all agenda points in order, with the officials' names", async () => {
    make("Ayesha Khan", "vpf");
    const slides = await deck({ assembly: (await plenary(boss).list()).chosen });
    expect(slides.flatMap((s) => s.title.match(/^Agenda point (\d+)$/)?.[1] ?? []).map(Number)).toEqual(Array.from({ length: 28 }, (_, i) => i + 1));
    expect(slides.some((s) => s.layout === "person" && s.lead === "Ayesha Khan")).toBe(true);
    const motions = slides.flatMap((s) => s.title.match(/^Motion (\d+)$/)?.[1] ?? []).map(Number);
    expect(motions).toEqual(motions.map((_, i) => i + 1));
    expect(new Set(slides.map((s) => s.key)).size).toBe(slides.length);
    slides.forEach((s) => expect(s.key).toMatch(/^[a-zA-Z0-9:.-]{1,120}$/));
  });
  it("keeps the team's work while new things still come in", async () => {
    const at = await open(), slides = await deck(at), [a, b, c] = slides.slice(3, 6), words = ({ key: _k, rev: _r, changed: _c, own: _o, vote: _v, ...s }: (typeof slides)[number]) => s, me = plenary(boss);
    await me.edit({ ...at, key: b.key, rev: 0, slide: { ...words(b), lead: "Our words" } });
    await expect(me.edit({ ...at, key: b.key, rev: 0, slide: words(b) })).rejects.toThrow("Someone else just changed");
    const { key } = await me.add({ ...at, after: b.key, slide: { title: "Ours", notes: "" } });
    await me.move({ ...at, keys: [a.key], after: c.key });
    await me.remove({ ...at, keys: [c.key] });
    expect((await deck(at)).slice(3, 6).map((s) => s.key)).toEqual([b.key, key, a.key]);
    await me.restore({ ...at, keys: [c.key] });
    expect((await deck(at)).slice(3, 7).map((s) => s.key)).toEqual([b.key, key, c.key, a.key]);
    await expect(me.remove({ ...at, keys: (await deck(at)).map((s) => s.key) })).rejects.toThrow("at least one");

    const { key: point } = await me.agendaPoint({ ...at, after: b.key, title: "Our new point" }), now = await deck(at), n = now.findIndex((s) => s.key === point);
    expect(now[n]).toMatchObject({ title: "Agenda point 2", lead: "Our new point", mark: "2. Our new point" });
    expect(now.find((s) => s.key === b.key)!.lead).toBe("Our words");
    expect(ccc.listAgenda(at.assembly)).toHaveLength(29);
    await me.edit({ ...at, key: point, rev: 0, slide: { ...words(now[n]), lead: "Another name" } });
    expect(ccc.listAgenda(at.assembly)[1].title).toBe("Another name");
    ccc.addAgendaItem({ sessionId: at.assembly, title: "Added under NGA" });
    expect((await plenary(boss).show(at)).scenes.length).toBeGreaterThan(0);
    await new Promise((r) => setTimeout(r, 1050));
    expect((await deck(at)).some((s) => s.lead === "Added under NGA")).toBe(true);
    await me.edit({ ...at, key: b.key, rev: 1, slide: null });
    expect((await motionOf(at, b.key)).lead).toBe(b.lead);
    await me.reset(at);
    expect((await deck(at)).some((s) => s.key === key)).toBe(false);
    expect((await me.file(at)).name).toBe("Plenary slides, NGA 2027.pptx");
  });
  it("shows the votes of councils on the slide of the motion, in one record with CCC Review", async () => {
    const at = await open(), me = plenary(boss), key = "roll-call:motion-open", votes = (s: { cards?: Array<[string, string]> }) => s.cards!.slice(4).map(([, x]) => x);
    await expect(me.voteOpen({ ...at, key, majority: "simple" })).rejects.toThrow("voting link");
    const links = ["Alpha", "Beta", "Gamma"].map((lcName) => ccc.addCouncilAccess({ sessionId: at.assembly, lcName, lcEmail: "" }));
    await me.voteOpen({ ...at, key, majority: "simple" });
    expect(ccc.getBallotContext(links[0].token)).toMatchObject({ motion: { text: expect.stringContaining("To open the NGA 2027") } });
    ccc.castBallot(links[0].token, "for");
    const before = await me.pulse(at), { vote } = await motionOf(at, key);
    await me.voteEnter({ ...at, id: vote!.id, council: "Beta", vote: "for" });
    await expect(me.voteEnter({ ...at, id: vote!.id, council: "Beta", vote: "against" })).rejects.toThrow("already voted");
    expect((await me.pulse(at)).version).not.toBe(before.version);
    expect(votes(await motionOf(at, key))).toEqual(["Voting is open. 2 of 3 councils have voted.", "", "", ""]);
    await me.voteClose({ ...at, id: vote!.id });
    expect(votes(await motionOf(at, key))).toEqual(["Carried", "2", "0", "0"]);
    await expect(me.voteCount({ ...at, key, majority: "two_thirds", votesFor: 3, votesAgainst: 1, abstentions: 0, present: 3, totalRights: 3 })).rejects.toThrow("more votes than councils present");
    await me.voteCount({ ...at, key, majority: "two_thirds", votesFor: 1, votesAgainst: 2, abstentions: 0, present: 3, totalRights: 3 });
    expect(votes(await motionOf(at, key))).toEqual(["Not carried", "1", "2", "0"]);
    // A motion put to the house in CCC Review gets a slide of its own.
    const m = ccc.openMotion({ sessionId: at.assembly, title: "From the floor", majorityType: "simple" });
    await new Promise((r) => setTimeout(r, 1050));
    expect(await motionOf(at, `motion:${m.id}`)).toMatchObject({ lead: "From the floor", vote: { open: true } });
    expect(await me.motions(at)).toHaveLength(3);
    expect(ccc.templateMinutes(at.assembly)).toContain("Counted in the hall");
  });
  it("shows election results once they are announced, also on a slide that the team changed", async () => {
    const at = await open(), me = plenary(boss), item = { ...elections.itemFrom({ section: "Executive Board", title: "President", kind: "people", position: "president", seats: 1, majority: "absolute", electorate: "election", open: false, proxies: false, candidatures: false, text: "" }), candidates: [1, 2].map((id) => ({ id, userId: null, name: `Person ${id}`, council: "FMU", state: "valid", remarks: "", at: "", motivation: "", plan: "", files: [] })) } as VoteItem;
    elections.add({ id: 900, title: "E", on: "2027-06-10", sessionId: at.assembly, items: [item], stage: "voting" } as unknown as Election);
    await new Promise((r) => setTimeout(r, 1050));
    const key = "results:result-president-1", slide = await motionOf(at, key), { key: _k, rev: _r, changed: _c, own: _o, vote: _v, ...words } = slide;
    expect(slide.cards).toEqual([["Person 1 (FMU)", ""], ["Person 2 (FMU)", ""]]);
    await me.edit({ ...at, key, rev: 0, slide: { ...words, notes: "Read slowly" } });
    const round: Round = { n: 1, openedAt: "", closedAt: "x", candidates: [1, 2], units: {}, voted: [], tally: { 1: 7, 2: 2, abstain: 1 }, open: null, voided: null, announced: false };
    item.rounds.push(round);
    await new Promise((r) => setTimeout(r, 1050));
    expect((await motionOf(at, key)).cards![0][1]).toBe("");
    round.announced = true;
    await new Promise((r) => setTimeout(r, 1050));
    expect(await motionOf(at, key)).toMatchObject({ notes: "Read slowly", cards: [["Person 1 (FMU): elected", "7"], ["Person 2 (FMU)", "2"]] });
  });
  it("gives an assembly its own logo and colours", async () => {
    const at = await open(), me = plenary(boss);
    await expect(me.brand({ ...at, brand: { main: "AA0000", second: "00AA00", logo: "bm90IGEgcGljdHVyZQ==" } })).rejects.toThrow("PNG or JPG");
    await me.brand({ ...at, brand: { main: "AA0000", second: "FFEE00", logo: PNG } });
    const { scenes, pictures, edit } = await me.show(at), agenda = scenes[3], colours = JSON.stringify(agenda.items);
    expect(edit!.brand).toEqual({ main: "AA0000", second: "FFEE00", logo: true, back: false });
    expect(colours).toContain("AA0000");
    expect(colours).not.toMatch(/1F4788|FFEE00/);
    expect(pictures.some((p) => p.includes("brand-logo"))).toBe(true);
    expect(await me.picture({ ...at, name: pictures[0] })).toMatch(/^data:image/);
    await me.brand({ ...at, brand: null });
    expect((await me.show(at)).pictures.some((p) => p.includes("brand"))).toBe(false);
  });
  it("lets the Chair and Vice Chair decide who opens and changes the slides, whatever modules are closed", async () => {
    access.setModuleEnabled("governance", false);
    const president = make("President", "president"), person = (name: string) => make(name, "", lc(first), "user"), [head, vice, clerk] = ["Head", "Vice", "Clerk"].map(person), at = { assembly: (await plenary(boss).list()).chosen };
    expect(await plenary(clerk).mine()).toBe(false);
    await expect(plenary(chair).show(at)).rejects.toThrow("for the plenary team");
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
    const seen = await plenary(clerk).show(at), key = "end:speakers", add = () => plenary(clerk).add({ ...at, after: key, slide: { title: "Ours", notes: "" } });
    expect(seen.edit).toBeNull();
    await expect(add()).rejects.toThrow("not change them");
    await expect(plenary(clerk).seat({ ...at, userId: clerk.id, role: "secretary", level: "edit" })).rejects.toThrow("Only the Chair");
    await plenary(head).seat({ ...at, userId: clerk.id, role: "secretary", level: "edit" });
    await add();
    expect((await plenary(head).show(at)).scenes).toHaveLength(seen.scenes.length + 1);
    await plenary(clerk).pulse({ ...at, slide: key });
    expect((await plenary(head).pulse(at)).others).toEqual([{ name: "Clerk", slide: key }]);
    await plenary(head).seat({ ...at, userId: clerk.id, role: "secretary", level: "none" });
    await expect(plenary(clerk).file(at)).rejects.toThrow("for the plenary team");

    // What was prepared before the assembly was set up goes along.
    const next = ccc.scheduleSession({ title: "NGA 2027", scheduledFor: "2027-06-10" });
    expect(await plenary(head).list()).toMatchObject({ chosen: next.id, assemblies: [{ level: "edit", leads: true }] });
    expect((await deck({ assembly: next.id }, head)).some((s) => s.title === "Ours")).toBe(true);
  });
  it("draws every layout for the screen, and knows which words each box shows", () => {
    const { scenes, files } = slidesShow(SLIDE_LAYOUT_IDS.map((layout): Slide => ({ title: `The ${layout}`, layout, lead: "Lead", cards: [["One", "first"], ["Two", "second"]], notes: "" })), { foot: "NGA" });
    expect(scenes).toHaveLength(SLIDE_LAYOUT_IDS.length);
    scenes.forEach((s, n) => {
      for (const file of [s.back, ...s.items.flatMap((i) => (i.kind === "picture" ? [i.file] : []))]) expect(files.has(file)).toBe(true);
      expect(s.items.filter((i) => i.kind === "box" && i.from === "title"), SLIDE_LAYOUT_IDS[n]).toHaveLength(1);
    });
    const cards = scenes[SLIDE_LAYOUT_IDS.indexOf("cards")].items.flatMap((i) => (i.kind === "box" && i.from ? [i.from] : []));
    expect(cards).toEqual(["title", "lead", { card: 0, part: "both" }, { card: 1, part: "both" }]);
  });
});
