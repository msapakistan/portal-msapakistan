import { mkdtempSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import express from "express";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { courseInput, markQuiz, mergeRanges, openLessons, readableOn, readYoutubeId, type CourseInput, type Lesson, type LessonOf } from "@shared/training";
import { DEFAULT_WORDING } from "@shared/certificates";
import { sdk } from "./_core/sdk";
import type { TrpcContext } from "./_core/context";
import { setModuleEnabled } from "./config/modulePermissionService";
import { appRouter } from "./routers";
import { resetCertificatesForTests, saveCertificateDesign } from "./services/certificateService";
import { letterTermFor } from "./services/letterDesignService";
import { resetMemberStoreForTests, upsertUser } from "./services/memberAccountService";
import { memberRecord } from "./services/memberRecordService";
import { noticesFor, resetMemberNoticesForTests } from "./services/memberNoticeService";
import { resetTrainingForTests } from "./services/trainingService";
import { findVideo, registerTrainingVideo, sweepVideos } from "./services/trainingVideo";
import { mayWatch } from "./trainingRouter";

const as = (user: unknown) => appRouter.createCaller({ user, req: { protocol: "https", headers: {}, socket: { remoteAddress: "10.1.1.1" } }, res: { cookie: () => undefined } } as unknown as TrpcContext);
const person = (email: string, role = "user") => upsertUser({ openId: `t:${email}`, email, name: `Person ${email[0].toUpperCase()}`, role: role as "user", membershipStatus: "Active" });
const PDF = `data:application/pdf;base64,${Buffer.from("%PDF-1.4 a small file").toString("base64")}`;

const video: Lesson = { id: "vid1", kind: "video", title: "Watch", body: "", source: { type: "youtube", id: "aaaaaaaaaaa" }, seconds: 100 };
const reading: Lesson = { id: "read", kind: "reading", title: "Read", body: "Text", link: "" };
const quiz: LessonOf<"quiz"> = {
  id: "quiz", kind: "quiz", title: "Quiz", body: "", passMark: 50, attempts: 2, shuffle: false,
  questions: [
    { id: "qone", text: "One?", options: [{ id: "aaaa", text: "A" }, { id: "bbbb", text: "B" }], correct: ["aaaa"], explanation: "SECRET" },
    { id: "qtwo", text: "Two?", options: [{ id: "cccc", text: "C" }, { id: "dddd", text: "D" }, { id: "eeee", text: "E" }], correct: ["cccc", "dddd"], explanation: "" },
  ],
};
const task: Lesson = { id: "task", kind: "assignment", title: "Task", body: "Do it", passMark: 50, file: true };
const course = (lessons: Lesson[], more: Partial<CourseInput> = {}): CourseInput => ({ title: "First aid", tagline: "Be ready to help", subtitle: "", slogan: "", organiser: "", councils: "", level: "", hours: "", code: "", brand: null, description: "", category: "medical", committee: "SCOPH", status: "published", seats: null, ordered: true, certificate: true, modules: [{ id: "mod1", title: "Module", lessons }], ...more });
const sign = () => saveCertificateDesign(letterTermFor(new Date()).id, { signatories: [{ name: "A Signer", title: "Vice President for Members", signature: null, stamp: null }], nga: null, background: null, wording: DEFAULT_WORDING });

let member: ReturnType<typeof person>, boss: ReturnType<typeof person>;
beforeEach(() => {
  resetMemberStoreForTests(); resetTrainingForTests(); resetCertificatesForTests(); resetMemberNoticesForTests();
  setModuleEnabled("training", true);
  member = person("member@example.com"); boss = person("boss@example.com", "superadmin");
});
const publish = async (lessons: Lesson[], more?: Partial<CourseInput>) => {
  const { id } = await as(boss).admin.training.save({ id: null, course: course(lessons, more) });
  await as(member).training.join({ id });
  return id;
};

describe("rules of a course", () => {
  it("keeps a course's own identity, and prints its short code in certificate numbers", async () => {
    const look = { subtitle: "A crash course", slogan: "Discover.", organiser: "MSA-Pakistan", councils: "FMU-LC & SMC-LC", level: "Beginner", hours: "10 hours", code: "MM", brand: { primary: "#102B46", secondary: "#8B1538", accent: "#D4AF37" } };
    await sign();
    const id = await publish([reading], look);
    expect(await as(member).training.open({ id })).toMatchObject(look);
    await as(member).training.read({ courseId: id, lessonId: reading.id });
    const { certificateNumber } = await as(member).training.open({ id });
    expect(certificateNumber).toMatch(/^MSAP-T-MM-[B-DF-HJ-NP-TV-Z]{3}-[2-9]{3}-[B-DF-HJ-NP-TV-Z]{3}$/);
    expect(courseInput.safeParse(course([reading], { code: "M1" })).success).toBe(false);
    expect([readableOn("#102B46", "#D4AF37"), readableOn("#102B46", "#8B1538"), readableOn("#FFFFFF")]).toEqual(["#D4AF37", "#FFFFFF", "#12263F"]);
  });
  it("shows the tagline to members, and leaves it empty for a course saved without one", async () => {
    await publish([reading]);
    expect((await as(member).training.list())[0]).toMatchObject({ tagline: "Be ready to help" });
    const { tagline: _, ...old } = course([reading]);
    const { id } = await as(boss).admin.training.save({ id: null, course: old });
    expect((await as(boss).admin.training.open({ id })).course.tagline).toBe("");
  });
  it("reads every kind of YouTube link, and nothing else", () => {
    for (const l of ["https://youtu.be/dQw4w9WgXcQ?si=x", "https://www.youtube.com/watch?app=desktop&v=dQw4w9WgXcQ&t=3", "https://www.youtube.com/shorts/dQw4w9WgXcQ", '<iframe src="https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?rel=0">', "dQw4w9WgXcQ"]) expect(readYoutubeId(l)).toBe("dQw4w9WgXcQ");
    for (const l of ["https://vimeo.com/123", "https://youtu.be/short", "https://youtu.be/dQw4w9WgXcQQQ"]) expect(readYoutubeId(l)).toBeNull();
  });
  it("adds up what was watched without counting anything twice", () => {
    expect(mergeRanges([[0, 10]], [[5, 20], [30, 40]], 35)).toEqual([[0, 20], [30, 35]]);
    expect(mergeRanges([], [[20, 10], [0, 5.5], [6, 8]], 100)).toEqual([[0, 8]]);
  });
  it("gives no part marks for a question with several answers", () => {
    expect(markQuiz(quiz, { qone: ["aaaa"], qtwo: ["cccc"] })).toMatchObject({ score: 50, passed: true, wrong: ["qtwo"] });
    expect(markQuiz(quiz, { qone: ["bbbb"], qtwo: ["cccc", "dddd", "eeee"] })).toMatchObject({ score: 0, passed: false });
  });
  it("saves an unfinished draft but doesn't publish it", () => {
    const unfinished = [{ ...video, source: null }] as Lesson[];
    expect(courseInput.safeParse(course(unfinished, { status: "draft" })).success).toBe(true);
    expect(courseInput.safeParse(course(unfinished)).error?.issues[0].message).toMatch(/no video/);
    expect(courseInput.safeParse(course([])).success).toBe(false);
    expect(courseInput.safeParse(course([{ ...quiz, questions: [{ ...quiz.questions[0], correct: [] }] }])).error?.issues[0].message).toMatch(/no correct answer/);
  });
  it("lets a learner go on while an assignment is being marked", () => {
    const c = course([reading, task, video]), now = new Date().toISOString();
    expect(Array.from(openLessons(c, {}))).toEqual(["read"]);
    expect(Array.from(openLessons(c, { read: { doneAt: now }, task: { submission: { text: "", link: "", file: null, at: now, status: "waiting", score: null, feedback: "", by: null, markedAt: null } } }))).toEqual(["read", "task", "vid1"]);
  });
});

describe("taking a course", () => {
  it("hides drafts, and shows no lesson content or quiz answer before its time", async () => {
    const { id: draft } = await as(boss).admin.training.save({ id: null, course: course([reading], { status: "draft" }) });
    await expect(as(member).training.open({ id: draft })).rejects.toThrow(/no longer available/);
    expect(await as(member).training.list()).toEqual([]);
    const { id } = await as(boss).admin.training.save({ id: null, course: course([quiz, video]) });
    expect(JSON.stringify(await as(member).training.open({ id }))).not.toMatch(/SECRET|aaaaaaaaaaa|One\?/);
    await as(member).training.join({ id });
    const open = JSON.stringify(await as(member).training.open({ id }));
    expect(open).toMatch(/One\?/);
    expect(open).not.toMatch(/SECRET|aaaaaaaaaaa|"correct":\[/);
  });

  it("finishes a video only when it was really watched", async () => {
    const id = await publish([video, reading]), at = { courseId: id, lessonId: "vid1" };
    const far = await as(member).training.watch({ ...at, played: [[0, 100]], position: 100 });
    expect(far).toMatchObject({ done: false, result: { watched: 0 } });
    await expect(as(member).training.read({ courseId: id, lessonId: "read" })).rejects.toThrow(/before this one/);
    vi.useFakeTimers({ now: Date.now() + 60_000 });
    try { expect(await as(member).training.watch({ ...at, played: [[0, 95]], position: 95 })).toMatchObject({ done: true, completed: false }); } finally { vi.useRealTimers(); }
    expect(await as(member).training.read({ courseId: id, lessonId: "read" })).toMatchObject({ completed: true });
  });

  it("limits attempts, and shows the answers once they are used up", async () => {
    const id = await publish([quiz]), at = { courseId: id, lessonId: "quiz" }, bad = { qone: ["bbbb"], qtwo: ["eeee"] };
    await expect(as(member).training.answer({ ...at, answers: { qone: ["aaaa"] } })).rejects.toThrow(/One question/);
    expect((await as(member).training.answer({ ...at, answers: bad })).result).toEqual({ score: 0, passed: false });
    expect(JSON.stringify(await as(member).training.open({ id }))).not.toMatch(/SECRET/);
    await as(member).training.answer({ ...at, answers: bad });
    expect(JSON.stringify(await as(member).training.open({ id }))).toMatch(/SECRET/);
    await expect(as(member).training.answer({ ...at, answers: bad })).rejects.toThrow(/all your attempts/);
    await as(boss).admin.training.moreAttempts({ courseId: id, userId: member.id, lessonId: "quiz" });
    expect(await as(member).training.answer({ ...at, answers: { qone: ["aaaa"], qtwo: ["dddd", "cccc"] } })).toMatchObject({ completed: true, result: { score: 100 } });
  });

  it("sends an assignment back, then passes it and gives a certificate anyone can check", async () => {
    await sign();
    const id = await publish([task]), at = { courseId: id, lessonId: "task" }, mark = { ...at, userId: member.id };
    await expect(as(member).training.handIn({ ...at, text: "", link: "", file: null })).rejects.toThrow(/Write your answer/);
    await expect(as(member).training.handIn({ ...at, text: "", link: "", file: { name: "a.pdf", data: "data:application/pdf;base64,aGVsbG8gd29ybGQ=" } })).rejects.toThrow(/do not match/);
    await as(member).training.handIn({ ...at, text: "Mine", link: "", file: { name: "a.pdf", data: PDF } });
    expect(await as(boss).admin.training.file(mark)).toBe(PDF);
    expect((await as(boss).admin.training.list())[0]).toMatchObject({ learners: 1, completed: 0, waiting: 1 });
    const sentAt = async () => (await as(boss).admin.training.learners({ id })).handedIn[0].at;
    await expect(as(boss).admin.training.mark({ ...mark, score: 20, feedback: "", sentAt: await sentAt() })).rejects.toThrow(/Say what/);
    await as(boss).admin.training.mark({ ...mark, score: 20, feedback: "Add sources", sentAt: await sentAt() });
    await expect(as(boss).admin.training.mark({ ...mark, score: 90, feedback: "", sentAt: "2020" })).rejects.toThrow(/newer version/);
    await as(member).training.handIn({ ...at, text: "Better", link: "", file: null, keepFile: true });
    expect(await as(member).training.myFile(at)).toBe(PDF);
    await as(boss).admin.training.mark({ ...mark, score: 80, feedback: "", sentAt: await sentAt() });
    expect(noticesFor(member.id)).toHaveLength(2);

    const mine = await as(member).training.open({ id });
    expect(mine.certificateNumber).toMatch(/^MSAP-T-PH-[B-DF-HJ-NP-TV-Z]{3}-[2-9]{3}-[B-DF-HJ-NP-TV-Z]{3}$/);
    const [start, last] = [mine.certificateNumber!.slice(0, -1), mine.certificateNumber!.slice(-1)];
    expect((await as(null).certificate.verify({ number: start + (last === "B" ? "C" : "B") })).valid).toBe(false);
    expect(await as(null).certificate.verify({ number: mine.certificateNumber! })).toMatchObject({ valid: true, cancelled: false, name: "Person M", activity: "First aid", url: null });
    expect((await as(null).certificate.verify({ number: mine.certificateNumber!, token: "wrong" })).valid).toBe(false);
    expect((await memberRecord(member as never, () => false)).certificates[0]).toMatchObject({ title: "First aid", url: mine.certificateUrl });
    await as(boss).admin.training.setCertificate({ courseId: id, userId: member.id, cancelled: true });
    expect(await as(null).certificate.verify({ number: mine.certificateNumber! })).toMatchObject({ valid: true, cancelled: true });
    expect((await as(member).training.open({ id })).certificateUrl).toBeNull();
  });

  it("never gives two certificates the same number", async () => {
    await sign();
    const ids = [await publish([reading]), await publish([reading])], other = person("other@example.com");
    const numbers: string[] = [];
    for (const id of ids) {
      await as(other).training.join({ id });
      for (const who of [member, other]) { await as(who).training.read({ courseId: id, lessonId: "read" }); numbers.push((await as(who).training.open({ id })).certificateNumber!); }
    }
    expect(new Set(numbers).size).toBe(4);
    // Visiting the course again keeps the number.
    expect((await as(member).training.open({ id: ids[0] })).certificateNumber).toBe(numbers[0]);
  });

  it("gives the certificate later when the term had no signatures yet", async () => {
    const id = await publish([reading]);
    await as(member).training.read({ courseId: id, lessonId: "read" });
    expect(await as(member).training.open({ id })).toMatchObject({ completedAt: expect.any(String), certificateUrl: null });
    await sign();
    expect((await as(member).training.open({ id })).certificateUrl).toContain("/api/certificate-pdf");
    expect((await as(boss).admin.training.sampleCertificate({ id })).slice(0, 28)).toBe("data:application/pdf;base64,");
  });

  it("lets an official give the certificate before the course is finished", async () => {
    const id = await publish([reading, task]), give = () => as(boss).admin.training.giveCertificate({ courseId: id, userId: member.id });
    await expect(give()).rejects.toThrow(/no signatures/);
    await sign();
    await expect(as(member).admin.training.giveCertificate({ courseId: id, userId: member.id })).rejects.toThrow();
    await expect(as(boss).admin.training.giveCertificate({ courseId: id, userId: boss.id })).rejects.toThrow(/Join the course/);
    await give();
    await expect(give()).rejects.toThrow(/already has/);
    const mine = await as(member).training.open({ id });
    expect(mine).toMatchObject({ completedAt: null, progress: { done: 0 }, certificateUrl: expect.stringContaining("/api/certificate-pdf") });
    expect(noticesFor(member.id)).toHaveLength(1);
    expect(await as(null).certificate.verify({ number: mine.certificateNumber! })).toMatchObject({ valid: true, cancelled: false, name: "Person M" });
    expect((await memberRecord(member as never, () => false)).certificates[0]).toMatchObject({ title: "First aid", url: mine.certificateUrl });
    expect((await as(boss).admin.training.learners({ id })).learners[0].certificate).toMatchObject({ given: { by: "Person B", done: 0, total: 2 } });
    // Learning goes on: work can still be sent back, and finishing keeps the certificate.
    await as(member).training.read({ courseId: id, lessonId: "read" });
    for (const score of [20, 80]) {
      await as(member).training.handIn({ courseId: id, lessonId: "task", text: "Mine", link: "", file: null });
      const [{ at: sentAt }] = (await as(boss).admin.training.learners({ id })).handedIn;
      await as(boss).admin.training.mark({ courseId: id, userId: member.id, lessonId: "task", score, feedback: "More", sentAt });
    }
    expect(await as(member).training.open({ id })).toMatchObject({ completedAt: expect.any(String), certificateNumber: mine.certificateNumber });
    await as(boss).admin.training.setCertificate({ courseId: id, userId: member.id, cancelled: true });
    await expect(give()).rejects.toThrow(/was cancelled/);
  });

  it("keeps seats, learners and the officials' pages protected", async () => {
    const id = await publish([reading], { seats: 1 });
    await expect(as(person("second@example.com")).training.join({ id })).rejects.toThrow(/seats/);
    await as(member).training.join({ id });
    expect((await as(boss).admin.training.list())[0].learners).toBe(1);
    await expect(as(boss).admin.training.remove({ id })).rejects.toThrow(/Close it/);
    await expect(as(boss).admin.training.save({ id, course: course([reading], { status: "draft" }) })).rejects.toThrow(/draft/);
    await expect(as(member).admin.training.open({ id })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(as(member).admin.training.learners({ id })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(as(null).training.list()).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    setModuleEnabled("training", false);
    await expect(as(member).training.open({ id })).rejects.toThrow(/not available yet/);
  });
});

describe("videos kept by the portal", () => {
  const folder = mkdtempSync(path.join(tmpdir(), "videos-"));
  let server: Server, base = "", who: unknown = null;
  beforeAll(async () => {
    process.env.TRAINING_VIDEO_DIR = folder;
    vi.spyOn(sdk, "authenticateRequest").mockImplementation(async () => { if (!who) throw new Error("no"); return who as never; });
    const app = express();
    registerTrainingVideo(app, mayWatch);
    server = createServer(app);
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    base = `http://127.0.0.1:${(server.address() as { port: number }).port}/api/training-video/`;
  });
  afterAll(() => { server.close(); delete process.env.TRAINING_VIDEO_DIR; rmSync(folder, { recursive: true, force: true }); vi.restoreAllMocks(); });
  const put = (id: string, from: number, body: Buffer) => fetch(`${base}${id}?from=${from}`, { method: "PUT", headers: { "Content-Type": "application/octet-stream" }, body: new Uint8Array(body) });
  const MP4 = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from("ftypmp42"), Buffer.alloc(3_000, 7)]);

  it("takes a video in parts, and plays it only to those who may see the lesson", async () => {
    const { id } = await as(boss).admin.training.startVideo({ size: MP4.length });
    who = member;
    expect((await put(id, 0, MP4)).status).toBe(403);
    who = boss;
    expect((await put(id, 0, MP4.subarray(0, 1_000))).status).toBe(200);
    await expect(as(boss).admin.training.finishVideo({ id, size: MP4.length })).rejects.toThrow(/not complete/);
    const lost = await put(id, 2_000, MP4.subarray(2_000));
    expect([lost.status, await lost.json()]).toEqual([409, { size: 1_000 }]);
    expect((await put(id, 1_000, MP4.subarray(1_000))).status).toBe(200);
    await as(boss).admin.training.finishVideo({ id, size: MP4.length });

    const file: Lesson = { ...video, id: "filed", source: { type: "file", id, name: "a.mp4", size: MP4.length } } as Lesson;
    const courseId = await publish([reading, file]), url = `${base}${id}?course=${courseId}`;
    who = null;
    expect((await fetch(url)).status).toBe(401);
    who = member;
    expect((await fetch(url)).status).toBe(403);
    await as(member).training.read({ courseId, lessonId: "read" });
    const part = await fetch(url, { headers: { Range: "bytes=4-11" } });
    expect([part.status, part.headers.get("content-type"), await part.text()]).toEqual([206, "video/mp4", "ftypmp42"]);
    expect((await fetch(`${base}${id}?course=999`)).status).toBe(403);
    who = person("other@example.com");
    expect((await fetch(url)).status).toBe(403);
  });

  it("refuses what is not a video, and courses whose upload never finished", async () => {
    who = boss;
    const { id } = await as(boss).admin.training.startVideo({ size: 20 });
    await put(id, 0, Buffer.from("<html>not a video</h"));
    const source = { type: "file" as const, id, name: "a.mp4", size: 20 };
    await expect(as(boss).admin.training.save({ id: null, course: course([{ ...video, source } as Lesson]) })).rejects.toThrow(/did not finish uploading/);
    await expect(as(boss).admin.training.finishVideo({ id, size: 20 })).rejects.toThrow(/not an MP4/);
    expect((await put("../../etc/passwd", 0, MP4)).status).toBe(404);
    expect((await put("nope", 0, MP4)).status).toBe(400);
  });

  it("clears away only old files that no course uses", async () => {
    const [used, old, fresh] = [1, 2, 3].map((n) => `0000000${n}-0000-4000-8000-000000000000`), past = new Date(Date.now() - 30 * 86_400_000);
    for (const id of [used, old, fresh]) writeFileSync(path.join(folder, `${id}.mp4`), "x");
    writeFileSync(path.join(folder, "notes.txt"), "x");
    for (const name of [`${used}.mp4`, `${old}.mp4`, "notes.txt"]) utimesSync(path.join(folder, name), past, past);
    expect(await sweepVideos(new Set([used]))).toBe(1);
    expect([Boolean(await findVideo(used)), Boolean(await findVideo(old)), Boolean(await findVideo(fresh))]).toEqual([true, false, true]);
  });
});
