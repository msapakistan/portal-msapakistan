import { useMemo, useRef, useState, type ReactNode } from "react";
import { Award, CheckCircle2, Circle, ClipboardList, ExternalLink, FileText, ListChecks, Lock, PlayCircle } from "lucide-react";
import { toast } from "sonner";
import type { inferRouterOutputs } from "@trpc/server";
import { COMMITTEES } from "@shared/activities";
import { categoryLabel, LESSON_KINDS, readableOn, type CourseLook, showLength, showSeconds, SUBMISSION_FILE_MB, type LessonKind } from "@shared/training";
import type { AppRouter } from "../../../../server/routers";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { openDataUrl, readDataUrl } from "@/lib/letterFiles";
import { trpc } from "@/lib/trpc";
import { VideoPlayer } from "./VideoPlayer";

export type CourseData = inferRouterOutputs<AppRouter>["training"]["open"];
type Lesson = CourseData["modules"][number]["lessons"][number];
export const primary = "bg-[#138A73] text-white hover:bg-[#106E5B]";
export const KIND_ICON: Record<LessonKind, typeof PlayCircle> = { video: PlayCircle, reading: FileText, quiz: ListChecks, assignment: ClipboardList };
const onError = (e: { message: string }) => void toast.error(e.message);

/** What a course holds, in a few words. */
export function courseFacts(c: { videos: number; quizzes: number; assignments: number; lessons: number; seconds: number }): string[] {
  const some = (n: number, one: string, many: string) => (n ? [`${n} ${n === 1 ? one : many}`] : []);
  return [...some(c.lessons, "lesson", "lessons"), ...(c.seconds ? [`${showLength(c.seconds)} of video`] : []), ...some(c.quizzes, "quiz", "quizzes"), ...some(c.assignments, "assignment", "assignments")];
}
export const courseField = (c: { category: string; committee: string | null }) => (c.committee ? `${c.committee}, ${COMMITTEES[c.committee as keyof typeof COMMITTEES]}` : categoryLabel(c.category));

/** The name of a course, in its own colours when it has them. */
export function CourseHeader({ course: c }: { course: CourseLook & { title: string; category: string; committee: string | null } }) {
  const b = c.brand, soft = b ? undefined : "text-[#5D7086]";
  const ink = b ? { color: readableOn(b.primary) } : undefined, accent = b ? { color: readableOn(b.primary, b.accent) } : undefined;
  return (
    <header className={b ? "space-y-2 rounded-xl p-6 sm:p-8" : "space-y-1"} style={b ? { background: b.primary, ...ink } : undefined}>
      <p className={`flex flex-wrap items-center gap-2 text-sm font-semibold ${b ? "" : "text-[#106E5B]"}`} style={accent}>
        {c.code && b && <span className="rounded px-2 py-0.5 font-extrabold" style={{ background: b.secondary, color: readableOn(b.secondary) }}>{c.code}</span>}{courseField(c)}
      </p>
      <h1 className={`break-words font-extrabold tracking-tight ${b ? "text-3xl sm:text-4xl" : "text-2xl text-[#1B355E] sm:text-3xl"}`}>{c.title}</h1>
      {c.subtitle && <p className={`max-w-[70ch] break-words text-base font-semibold sm:text-lg ${b ? "" : "text-[#2B3F57]"}`}>{c.subtitle}</p>}
      {c.tagline && <p className={`max-w-[70ch] break-words text-base ${soft ?? ""}`} style={accent}>{c.tagline}</p>}
      {c.slogan && <p className={`break-words text-sm ${soft ?? ""}`}>{c.slogan}</p>}
    </header>
  );
}

export function Bar({ percent, label }: { percent: number; label: string }) {
  return <div role="progressbar" aria-label={label} aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100} className="h-2 w-full overflow-hidden rounded-full bg-[#DDE9E5]"><div className="h-full rounded-full bg-[#138A73] transition-[width]" style={{ width: `${percent}%` }} /></div>;
}

/** Text with its paragraphs, "## " headings, and links that can be opened. */
function Prose({ text }: { text: string }) {
  const linked = (part: string) => part.split(/(https:\/\/[^\s<>"']+[^\s<>"'.,;:!?)])/g).map((t, i) => (i % 2 ? <a key={i} href={t} target="_blank" rel="noopener noreferrer" className="font-semibold text-[#106E5B] underline">{t}</a> : t));
  return (
    <div className="max-w-[70ch] break-words text-[15px] leading-7 text-[#2B3F57]">
      {text.split(/^(## .+)$/m).map((part, i) => (i % 2 ? <h3 key={i} className="mb-1 mt-7 text-lg font-bold leading-snug text-[#1B355E] first:mt-0">{part.slice(3)}</h3> : part.trim() && <div key={i} className="whitespace-pre-line">{linked(part.trim())}</div>))}
    </div>
  );
}

/** The lessons of a course, and the one being taken. `preview` shows an official the same pages without keeping anything. */
export function CourseView({ course, lessonId, onPick, preview = false }: { course: CourseData; lessonId: string | null; onPick: (id: string) => void; preview?: boolean }) {
  const all = course.modules.flatMap((m) => m.lessons);
  // Where the learner left off, kept while the page is open: finishing a lesson must not jump to the next.
  const [first] = useState(() => (all.find((l) => l.open && !l.done) ?? all[0])?.id);
  const now = all.find((l) => l.id === (lessonId ?? first)) ?? all[0];
  const next = now && all[all.indexOf(now) + 1];
  const top = useRef<HTMLDivElement>(null);
  const pick = (id: string) => { onPick(id); top.current?.scrollIntoView({ block: "start" }); };
  if (!now) return <p className="rounded-xl border border-[#D9E4E1] bg-white p-10 text-center text-sm text-[#5D7086]">This course has no lessons yet.</p>;
  return (
    <div ref={top} className="grid scroll-mt-20 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <article className="min-w-0 space-y-5">
        {now.open ? <LessonBody key={now.id} lesson={now} courseId={course.id} preview={preview} /> : (
          <div className="rounded-xl border border-[#D9E4E1] bg-white p-10 text-center"><Lock className="mx-auto h-8 w-8 text-[#5D7086]" aria-hidden /><h2 className="mt-3 font-bold text-[#1B355E]">{now.title}</h2><p className="mt-1 text-sm text-[#5D7086]">This opens when you have finished the lessons before it.</p></div>
        )}
        {next && <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#D9E4E1] pt-4"><p className="min-w-0 text-sm text-[#5D7086]">Next: <span className="break-words font-semibold text-[#1B355E]">{next.title}</span></p><Button variant={next.open ? "default" : "outline"} className={next.open ? primary : ""} disabled={!next.open} onClick={() => pick(next.id)}>Next lesson</Button></div>}
      </article>
      <nav aria-label="Lessons" className="rounded-xl border border-[#D9E4E1] bg-white lg:sticky lg:top-20 lg:max-h-[calc(100dvh-6rem)] lg:overflow-y-auto">
        {!preview && <div className="space-y-2 border-b border-[#E7EFEC] p-4"><p className="text-sm font-semibold text-[#1B355E]">{course.progress.done} of {course.progress.total} lessons finished</p><Bar percent={course.progress.percent} label="Your progress" /></div>}
        <Outline course={course} current={now.id} onPick={pick} />
      </nav>
    </div>
  );
}

export function Outline({ course, current, onPick }: { course: Pick<CourseData, "modules" | "joined">; current?: string; onPick?: (id: string) => void }) {
  const length = (m: CourseData["modules"][number]) => m.lessons.reduce((t, l) => t + l.seconds, 0);
  return (
    <ol>
      {course.modules.map((m, n) => (
        <li key={m.id} className="border-b border-[#E7EFEC] last:border-0">
          <h3 className="break-words px-4 pb-1 pt-4 text-sm font-bold text-[#1B355E]">{n + 1}. {m.title}{length(m) > 0 && <span className="block text-xs font-normal text-[#5D7086]">{showLength(length(m))} of video</span>}</h3>
          <ol className="pb-2">
            {m.lessons.map((l) => {
              const Icon = onPick && !l.open ? Lock : KIND_ICON[l.kind];
              const inside = (
                <>
                  <Icon className="mt-0.5 h-4 w-4 shrink-0 text-[#5D7086]" aria-hidden />
                  <span className="min-w-0 flex-1 break-words">{l.title}<span className="block text-xs text-[#5D7086]">{l.kind === "video" && l.seconds ? `Video, ${showSeconds(l.seconds)}` : l.kind === "quiz" && l.questions ? `Quiz, ${l.questions} ${l.questions === 1 ? "question" : "questions"}` : LESSON_KINDS[l.kind]}{l.assignment?.sent?.status === "waiting" ? ", being marked" : l.assignment?.sent?.status === "returned" ? ", needs changes" : ""}</span></span>
                  {onPick && (l.done ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#138A73]" aria-label="Finished" /> : l.open && <Circle className="mt-0.5 h-4 w-4 shrink-0 text-[#B6C6C1]" aria-hidden />)}
                </>
              );
              return <li key={l.id}>{onPick ? <button type="button" aria-current={l.id === current ? "step" : undefined} onClick={() => onPick(l.id)} className={`flex w-full items-start gap-3 px-4 py-2.5 text-left text-sm text-[#1B355E] hover:bg-[#F3FAF7] ${l.id === current ? "bg-[#E7F4F0] font-semibold" : ""}`}>{inside}</button> : <div className="flex items-start gap-3 px-4 py-2.5 text-sm text-[#1B355E]">{inside}</div>}</li>;
            })}
          </ol>
        </li>
      ))}
    </ol>
  );
}

function LessonBody({ lesson: l, courseId, preview }: { lesson: Lesson; courseId: number; preview: boolean }) {
  const title = <h2 className="break-words text-xl font-extrabold tracking-tight text-[#1B355E] sm:text-2xl">{l.title}</h2>;
  if (l.kind === "video") return <VideoLesson lesson={l} courseId={courseId} preview={preview} title={title} />;
  return (
    <div className="space-y-5 rounded-xl border border-[#D9E4E1] bg-white p-5 sm:p-7">
      {title}
      {l.body && <Prose text={l.body} />}
      {l.kind === "reading" && <Reading lesson={l} courseId={courseId} preview={preview} />}
      {l.quiz && <Quiz lesson={l} quiz={l.quiz} courseId={courseId} preview={preview} />}
      {l.assignment && <Assignment lesson={l} task={l.assignment} courseId={courseId} preview={preview} />}
    </div>
  );
}

function VideoLesson({ lesson: l, courseId, preview, title }: { lesson: Lesson; courseId: number; preview: boolean; title: ReactNode }) {
  const utils = trpc.useUtils();
  const v = l.video;
  const [seen, setSeen] = useState(() => (v?.watched ?? []).reduce((t, [a, b]) => t + b - a, 0));
  // The course as it was when this lesson opened decides where the video starts.
  const start = useRef(l.done || !v || v.position > v.seconds - 10 ? 0 : v.position);
  const watch = trpc.training.watch.useMutation({
    onSuccess: (r) => { setSeen(r.result.watched); if (r.done && !l.done) { toast.success(r.completed ? "You have finished the course." : "Lesson finished."); void utils.training.invalidate(); } },
    onError,
  });
  if (!v) return <div className="space-y-3 rounded-xl border border-[#D9E4E1] bg-white p-7">{title}<p className="text-sm text-[#5D7086]">This lesson has no video yet.</p></div>;
  const percent = Math.min(100, Math.round((seen / Math.max(1, v.seconds)) * 100));
  return (
    <>
      <VideoPlayer source={v.source} title={l.title} start={start.current} seconds={v.seconds} onPlayed={preview ? undefined : (played, position) => watch.mutate({ courseId, lessonId: l.id, played: played.slice(0, 200), position })} />
      <div className="space-y-3">
        {title}
        {!preview && <p className="text-sm text-[#5D7086]" role="status">{l.done ? <span className="inline-flex items-center gap-1.5 font-semibold text-[#106E5B]"><CheckCircle2 className="h-4 w-4" aria-hidden /> You have watched this video</span> : `${percent}% watched. The lesson is finished at 90%.`}</p>}
        {l.body && <Prose text={l.body} />}
      </div>
    </>
  );
}

function Reading({ lesson: l, courseId, preview }: { lesson: Lesson; courseId: number; preview: boolean }) {
  const utils = trpc.useUtils();
  const read = trpc.training.read.useMutation({ onSuccess: () => void utils.training.invalidate(), onError });
  return (
    <div className="flex flex-wrap items-center gap-3">
      {l.link && <Button asChild variant="outline"><a href={l.link} target="_blank" rel="noopener noreferrer"><ExternalLink className="mr-1.5 h-4 w-4" aria-hidden /> Open the reading</a></Button>}
      {l.done ? <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#106E5B]"><CheckCircle2 className="h-4 w-4" aria-hidden /> Read</span> : <Button className={primary} disabled={preview || read.isPending} onClick={() => read.mutate({ courseId, lessonId: l.id })}>I have read this</Button>}
    </div>
  );
}

/** The same order for as long as the page is open, another one next time. */
function shuffled<T>(list: T[]): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; }
  return out;
}

function Quiz({ lesson: l, quiz: q, courseId, preview }: { lesson: Lesson; quiz: NonNullable<Lesson["quiz"]>; courseId: number; preview: boolean }) {
  const utils = trpc.useUtils();
  const [given, setGiven] = useState<Record<string, string[]>>({});
  const [trying, setTrying] = useState(!q.last);
  const top = useRef<HTMLDivElement>(null);
  const order = useMemo(() => { const ids = q.questions.map((x) => x.id); return q.shuffle ? shuffled(ids) : ids; }, [q.tries, l.id]);
  const questions = trying ? order.flatMap((id) => q.questions.filter((x) => x.id === id)) : q.questions;
  const answer = trpc.training.answer.useMutation({
    onSuccess: async (r) => {
      await utils.training.invalidate();
      setTrying(false);
      top.current?.scrollIntoView({ block: "center" });
      if (r.completed) toast.success("You have finished the course.");
    },
    onError,
  });
  const choose = (question: string, option: string, several: boolean, on: boolean) => setGiven((g) => ({ ...g, [question]: several ? (on ? [...(g[question] ?? []), option] : (g[question] ?? []).filter((o) => o !== option)) : [option] }));
  const left = q.questions.filter((x) => !given[x.id]?.length).length;
  return (
    <div className="space-y-6" ref={top}>
      {!trying && q.last ? (
        <div role="status" className={`flex flex-wrap items-center justify-between gap-4 rounded-lg p-5 ${q.last.passed ? "bg-[#E7F4F0]" : "bg-[#FFF4E5]"}`}>
          <div><p className="text-2xl font-extrabold text-[#1B355E]">{q.last.score}%</p><p className="text-sm text-[#2B3F57]">{q.last.passed ? "You passed." : `You need ${q.passMark}% to pass.`} {!q.last.passed && (q.left === 0 ? "You have no attempts left. Ask the National Office for another one." : q.left !== null ? `${q.left} ${q.left === 1 ? "attempt" : "attempts"} left.` : "")}</p></div>
          {!q.last.passed && q.left !== 0 && <Button className={primary} onClick={() => { setGiven({}); setTrying(true); }}>Try again</Button>}
        </div>
      ) : <p className="text-sm text-[#5D7086]">{[`${q.questions.length} ${q.questions.length === 1 ? "question" : "questions"}`, `${q.passMark}% to pass`, q.left === null ? "as many attempts as you need" : `${q.left} ${q.left === 1 ? "attempt" : "attempts"} left`].join(", ")}.</p>}
      <form className="space-y-7" onSubmit={(e) => { e.preventDefault(); answer.mutate({ courseId, lessonId: l.id, answers: given }); }}>
        {questions.map((x, n) => {
          const chosen = trying ? given[x.id] ?? [] : q.last?.answers[x.id] ?? [], wrong = !trying && q.last?.wrong.includes(x.id);
          return (
            <fieldset key={x.id} disabled={!trying} className="min-w-0 space-y-2">
              <legend className="mb-2 max-w-[70ch] whitespace-pre-line break-words font-semibold text-[#1B355E]">{n + 1}. {x.text}{x.several && <span className="font-normal text-[#5D7086]"> (choose all that apply)</span>}{!trying && <span className={`ml-2 text-sm font-bold ${wrong ? "text-red-700" : "text-[#106E5B]"}`}>{wrong ? "Wrong" : "Correct"}</span>}</legend>
              {x.options.map((o) => {
                const on = chosen.includes(o.id), right = x.correct?.includes(o.id);
                return (
                  <label key={o.id} className={`flex items-start gap-3 rounded-lg border p-3 text-sm text-[#1B355E] ${right ? "border-[#138A73] bg-[#E7F4F0]" : on ? (trying ? "border-[#138A73] bg-[#F3FAF7]" : "border-[#9FB3C2] bg-[#F4F7F9]") : "border-[#D9E4E1]"} ${trying ? "cursor-pointer hover:border-[#138A73]" : ""}`}>
                    <input type={x.several ? "checkbox" : "radio"} name={x.id} checked={on} onChange={(e) => choose(x.id, o.id, x.several, e.target.checked)} className="mt-0.5 h-4 w-4 shrink-0 accent-[#138A73]" />
                    <span className="min-w-0 break-words">{o.text}{right && <span className="ml-2 font-semibold text-[#106E5B]">Right answer</span>}</span>
                  </label>
                );
              })}
              {x.explanation && <p className="max-w-[70ch] whitespace-pre-line break-words rounded-lg bg-[#F4F7F9] p-3 text-sm text-[#2B3F57]">{x.explanation}</p>}
            </fieldset>
          );
        })}
        {trying && <div className="flex flex-wrap items-center gap-3"><Button type="submit" className={primary} disabled={preview || answer.isPending || left > 0}>{answer.isPending ? "Checking…" : "Send my answers"}</Button><span className="text-sm text-[#5D7086]">{preview ? "Answers can't be sent from the preview." : left ? `${left} still to answer` : ""}</span></div>}
      </form>
    </div>
  );
}

function Assignment({ lesson: l, task, courseId, preview }: { lesson: Lesson; task: NonNullable<Lesson["assignment"]>; courseId: number; preview: boolean }) {
  const utils = trpc.useUtils(), sent = task.sent;
  const [editing, setEditing] = useState(!sent || sent.status === "returned");
  const [text, setText] = useState(sent?.text ?? ""), [link, setLink] = useState(sent?.link ?? ""), [file, setFile] = useState<File | null>(null);
  const handIn = trpc.training.handIn.useMutation({ onSuccess: async () => { toast.success("Handed in. You will get a notice when it is marked."); await utils.training.invalidate(); setFile(null); setEditing(false); }, onError });
  const openMine = async () => { try { await openDataUrl(() => utils.training.myFile.fetch({ courseId, lessonId: l.id })); } catch (e) { onError(e as Error); } };
  const send = async () => {
    if (file && file.size > SUBMISSION_FILE_MB * 1024 ** 2) return void toast.error(`The file must be under ${SUBMISSION_FILE_MB} MB.`);
    try { handIn.mutate({ courseId, lessonId: l.id, text, link: link.trim(), file: file && { name: file.name, data: await readDataUrl(file) }, keepFile: !file }); } catch (e) { onError(e as Error); }
  };
  return (
    <div className="space-y-4 border-t border-[#E7EFEC] pt-5">
      {sent && (
        <div role="status" className={`space-y-1 rounded-lg p-4 text-sm text-[#2B3F57] ${sent.status === "passed" ? "bg-[#E7F4F0]" : sent.status === "returned" ? "bg-[#FFF4E5]" : "bg-[#F0F5FA]"}`}>
          <p className="font-bold text-[#1B355E]">{sent.status === "passed" ? `Passed with ${sent.score}%` : sent.status === "returned" ? `Needs changes (${sent.score}%, ${task.passMark}% to pass)` : "Handed in, waiting to be marked"}</p>
          {sent.feedback && <p className="whitespace-pre-line break-words">{sent.feedback}</p>}
          {sent.status === "waiting" && <p>You can go on with the next lesson meanwhile.</p>}
        </div>
      )}
      {editing ? (
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void send(); }}>
          <div className="space-y-1"><Label htmlFor="a-text">Your answer</Label><Textarea id="a-text" rows={9} maxLength={20_000} value={text} onChange={(e) => setText(e.target.value)} /></div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1"><Label htmlFor="a-link">Link (optional)</Label><Input id="a-link" type="url" placeholder="https://" maxLength={500} value={link} onChange={(e) => setLink(e.target.value)} /></div>
            {task.file && <div className="space-y-1"><Label htmlFor="a-file">File (optional)</Label><Input id="a-file" type="file" accept="application/pdf,image/png,image/jpeg" onChange={(e) => setFile(e.target.files?.[0] ?? null)} /><p className="text-xs text-[#5D7086]">PDF, PNG or JPEG, up to {SUBMISSION_FILE_MB} MB.{sent?.fileName && !file && ` "${sent.fileName}" stays attached.`}</p></div>}
          </div>
          <Button type="submit" className={primary} disabled={preview || handIn.isPending}>{handIn.isPending ? "Sending…" : sent ? "Hand in again" : "Hand in"}</Button>
          {preview && <span className="ml-3 text-sm text-[#5D7086]">Nothing can be handed in from the preview.</span>}
        </form>
      ) : sent && (
        <div className="space-y-3 text-sm text-[#2B3F57]">
          {sent.text && <p className="whitespace-pre-line break-words">{sent.text}</p>}
          {sent.link && <a href={sent.link} target="_blank" rel="noopener noreferrer" className="block break-all font-semibold text-[#106E5B] underline">{sent.link}</a>}
          <div className="flex flex-wrap gap-2">{sent.fileName && <Button size="sm" variant="outline" onClick={() => void openMine()}><FileText className="mr-1.5 h-4 w-4" aria-hidden /> {sent.fileName}</Button>}{sent.status !== "passed" && <Button size="sm" variant="ghost" onClick={() => setEditing(true)}>Change my answer</Button>}</div>
        </div>
      )}
    </div>
  );
}

export function Finished({ course }: { course: CourseData }) {
  // An official can give the certificate before the end.
  if (!course.completedAt && !course.certificateUrl) return null;
  return (
    <div className="flex flex-wrap items-center gap-4 rounded-xl bg-[#1B355E] p-5 text-white">
      <Award className="h-9 w-9 shrink-0 text-[#7FE0CB]" aria-hidden />
      <div className="min-w-0 flex-1 basis-56"><p className="font-bold">{course.completedAt ? "You have finished this course" : "Your certificate is ready"}</p><p className="text-sm text-white/80">{!course.certificate ? "Well done." : course.certificateUrl ? `Certificate ${course.certificateNumber}. You also find it under My achievements.` : "Your certificate appears here as soon as the National Office has added this term's signatures."}</p></div>
      {course.certificateUrl && <div className="flex flex-wrap gap-2"><Button asChild className="bg-white text-[#1B355E] hover:bg-[#E7F4F0]"><a href={course.certificateUrl} target="_blank" rel="noopener noreferrer">Open certificate</a></Button><Button asChild variant="outline" className="border-white/40 bg-transparent text-white hover:bg-white/10 hover:text-white"><a href={course.certificateUrl.replace("&inline=1", "")}>Download</a></Button></div>}
    </div>
  );
}
