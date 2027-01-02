import { useEffect, useState } from "react";
import { ArrowDown, ArrowLeft, ArrowUp, Award, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Link, useLocation, useParams } from "wouter";
import { COMMITTEES } from "@shared/activities";
import { categoryLabel, COURSE_CATEGORIES, COURSE_STATUS, courseInput, courseLook, lessonProblem, LESSON_KINDS, lessonsOf, type CourseInput, type CourseModule, type Lesson, type LessonKind } from "@shared/training";
import { canAccessModule, officialLevel } from "@/_core/access";
import { useAuth } from "@/_core/hooks/useAuth";
import { AccessDenied } from "@/components/AccessDenied";
import { CourseHeader, CourseView, KIND_ICON, primary } from "@/components/training/CourseView";
import { Learners, ToMark } from "@/components/training/Learners";
import { iconButton, LessonEditor, moved, newKey, newLesson } from "@/components/training/LessonEditor";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { openDataUrl } from "@/lib/letterFiles";
import { trpc } from "@/lib/trpc";
import { STATUS_TONE } from "./AdminTraining";

const onError = (e: { message: string }) => void toast.error(e.message);
const select = "h-9 w-full rounded-md border border-input bg-white px-2 text-sm";
const blank = (): CourseInput => ({ ...courseLook.parse({}), title: "", description: "", category: "general", committee: null, status: "draft", seats: null, ordered: true, certificate: true, modules: [{ id: newKey(), title: "Module 1", lessons: [] }] });
const TABS = { build: "Course", learners: "Learners", mark: "Assignments", preview: "Preview" } as const;

export default function AdminCourse() {
  const { id } = useParams<{ id: string }>(), courseId = id === "new" ? null : Number(id);
  const { user, loading } = useAuth();
  const allowed = canAccessModule(user, "training"), mayEdit = officialLevel(user, "training") === "edit";
  const query = trpc.admin.training.open.useQuery({ id: courseId ?? 0 }, { enabled: allowed && courseId !== null && courseId > 0, retry: false, refetchOnWindowFocus: false });
  const [tab, setTab] = useState<keyof typeof TABS>(mayEdit ? "build" : "learners");
  // The editor keeps its own copy; it starts again only for another course.
  const [started, setStarted] = useState<CourseInput | null>(() => (courseId === null ? blank() : null));
  useEffect(() => { if (query.data && !started) setStarted(query.data.course); }, [query.data, started]);
  if (loading) return null;
  if (!allowed) return <AccessDenied />;
  const back = <Link href="/admin/training" className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#106E5B] hover:underline"><ArrowLeft className="h-4 w-4" aria-hidden /> Training</Link>;
  if (query.error || (courseId !== null && !(courseId > 0))) return <div className="space-y-5 py-6">{back}<p role="alert" className="text-sm text-red-700">{query.error?.message ?? "This course was not found."}</p></div>;
  if (!started) return <div className="space-y-5 py-6">{back}<div className="h-96 animate-pulse rounded-xl bg-white" /></div>;
  const shown = !mayEdit && tab === "build" ? "learners" : tab;
  return (
    <div className="space-y-5 py-6">
      {back}
      {courseId !== null && (
        <div role="tablist" aria-label="Course pages" className="flex flex-wrap gap-1 border-b border-[#D9E4E1]">
          {(Object.keys(TABS) as Array<keyof typeof TABS>).filter((t) => t !== "build" || mayEdit).map((t) => <button key={t} type="button" role="tab" aria-selected={shown === t} onClick={() => setTab(t)} className={`-mb-px border-b-2 px-4 py-2.5 text-sm font-semibold ${shown === t ? "border-[#138A73] text-[#106E5B]" : "border-transparent text-[#5D7086] hover:text-[#1B355E]"}`}>{TABS[t]}</button>)}
        </div>
      )}
      {/* Kept in place while another tab is open, so nothing typed or uploading is lost. */}
      {mayEdit && <div hidden={shown !== "build"}><Builder id={courseId} start={started} learners={query.data?.learners ?? 0} certificateReady={query.data?.certificateReady ?? true} /></div>}
      {courseId !== null && shown === "learners" && <Learners courseId={courseId} mayEdit={mayEdit} />}
      {courseId !== null && shown === "mark" && <ToMark courseId={courseId} mayEdit={mayEdit} />}
      {courseId !== null && shown === "preview" && <Preview courseId={courseId} />}
    </div>
  );
}

function Preview({ courseId }: { courseId: number }) {
  const query = trpc.admin.training.preview.useQuery({ id: courseId }, { retry: false, refetchOnMount: "always" });
  const [lesson, setLesson] = useState<string | null>(null);
  if (query.error) return <p role="alert" className="text-sm text-red-700">{query.error.message}</p>;
  if (!query.data) return <div className="h-96 animate-pulse rounded-xl bg-white" />;
  return <div className="space-y-4"><p className="text-sm text-[#5D7086]">This is the last saved version, as members see it. Nothing you do here is kept.</p><CourseHeader course={query.data} /><CourseView course={query.data} lessonId={lesson} onPick={setLesson} preview /></div>;
}

function Builder({ id, start, learners, certificateReady }: { id: number | null; start: CourseInput; learners: number; certificateReady: boolean }) {
  const utils = trpc.useUtils(), [, go] = useLocation();
  const [c, setC] = useState(start), [saved, setSaved] = useState(start);
  const [openId, setOpenId] = useState<string | null>(start.modules[0]?.lessons[0]?.id ?? null);
  const [sure, setSure] = useState<string | null>(null);
  const dirty = c !== saved;
  const set = (patch: Partial<CourseInput>) => setC((x) => ({ ...x, ...patch }));
  const setModule = (mid: string, change: (m: CourseModule) => CourseModule) => setC((x) => ({ ...x, modules: x.modules.map((m) => (m.id === mid ? change(m) : m)) }));
  const setLesson = (lid: string, change: (l: Lesson) => Lesson) => setC((x) => ({ ...x, modules: x.modules.map((m) => ({ ...m, lessons: m.lessons.map((l) => (l.id === lid ? change(l) : l)) })) }));
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const save = trpc.admin.training.save.useMutation({ onError });
  const remove = trpc.admin.training.remove.useMutation({ onSuccess: () => { toast.success("Deleted."); void utils.admin.training.list.invalidate(); go("/admin/training"); }, onError });
  const store = async (status: CourseInput["status"]) => {
    const now = { ...c, status }, input = courseInput.safeParse(now);
    if (!input.success) return void toast.error(input.error.issues[0].message);
    const r = await save.mutateAsync({ id, course: input.data }).catch(() => null);
    if (!r) return;
    // What was typed while saving stays unsaved.
    setC((x) => (x === c ? now : { ...x, status }));
    setSaved(now);
    toast.success(status === "published" && saved.status !== "published" ? "Published. Members can take the course now." : "Saved.");
    void utils.admin.training.list.invalidate();
    void utils.admin.training.preview.invalidate();
    void utils.admin.training.learners.invalidate();
    if (id === null) { go(`/admin/training/${r.id}`, { replace: true }); return; }
    void utils.admin.training.open.invalidate();
  };
  const open = lessonsOf(c).find((l) => l.id === openId);
  const add = (mid: string, kind: LessonKind) => { const l = newLesson(kind); setModule(mid, (m) => ({ ...m, lessons: [...m.lessons, l] })); setOpenId(l.id); setSure(null); };
  const sample = async () => { try { await openDataUrl(() => utils.admin.training.sampleCertificate.fetch({ id: id! })); } catch (e) { onError(e as Error); } };
  const busy = save.isPending;

  return (
    <div className="space-y-6">
      <div className="sticky top-16 z-20 -mx-2 flex flex-wrap items-center gap-3 rounded-lg border border-[#D9E4E1] bg-white px-4 py-3">
        <div className="min-w-0 flex-1 basis-56"><h1 className="truncate text-xl font-bold text-[#1B355E]">{c.title || "New course"}</h1><p className="flex items-center gap-2 text-sm text-[#5D7086]"><Badge className={STATUS_TONE[saved.status]}>{COURSE_STATUS[saved.status]}</Badge>{dirty ? "Changes not saved yet" : id ? "Everything is saved" : ""}</p></div>
        {saved.status === "draft" ? <><Button variant="outline" disabled={busy} onClick={() => void store("draft")}>{busy ? "Saving…" : "Save draft"}</Button><Button className={primary} disabled={busy} onClick={() => void store("published")}>Publish</Button></>
          : <>{saved.status === "published" ? <Button variant="outline" disabled={busy} onClick={() => void store("archived")}>Close course</Button> : <Button variant="outline" disabled={busy} onClick={() => void store("published")}>Open again</Button>}<Button className={primary} disabled={busy || !dirty} onClick={() => void store(saved.status)}>{busy ? "Saving…" : "Save changes"}</Button></>}
      </div>

      <section aria-label="About the course" className="space-y-4 rounded-xl border border-[#D9E4E1] bg-white p-5">
        <div className="space-y-1"><Label htmlFor="c-title">Title</Label><Input id="c-title" maxLength={255} value={c.title} onChange={(e) => set({ title: e.target.value })} placeholder="Research methods for medical students" /></div>
        <div className="space-y-1"><Label htmlFor="c-subtitle">Subtitle</Label><Input id="c-subtitle" maxLength={200} value={c.subtitle} onChange={(e) => set({ subtitle: e.target.value })} /></div>
        <div className="space-y-1"><Label htmlFor="c-tagline">Tagline</Label><Input id="c-tagline" maxLength={160} value={c.tagline} onChange={(e) => set({ tagline: e.target.value })} placeholder="From a question to a published paper" aria-describedby="c-tagline-help" /><p id="c-tagline-help" className="text-xs text-[#5D7086]">One short line under the title. You can leave it empty.</p></div>
        <div className="space-y-1"><Label htmlFor="c-about">What members will learn</Label><Textarea id="c-about" rows={4} maxLength={10_000} value={c.description} onChange={(e) => set({ description: e.target.value })} /></div>
        <div className="grid gap-4 sm:grid-cols-3">
          <div className="space-y-1"><Label htmlFor="c-cat">Subject</Label><select id="c-cat" className={select} value={c.category} onChange={(e) => set({ category: e.target.value })}>{!Object.hasOwn(COURSE_CATEGORIES, c.category) && <option value={c.category}>{categoryLabel(c.category)}</option>}{Object.entries(COURSE_CATEGORIES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></div>
          <div className="space-y-1"><Label htmlFor="c-com">Standing committee</Label><select id="c-com" className={select} value={c.committee ?? ""} onChange={(e) => set({ committee: (e.target.value || null) as CourseInput["committee"] })}><option value="">None</option>{Object.entries(COMMITTEES).map(([k, l]) => <option key={k} value={k}>{k}, {l}</option>)}</select></div>
          <div className="space-y-1"><Label htmlFor="c-seats">Seats</Label><Input id="c-seats" type="number" min={1} max={100_000} placeholder="No limit" value={c.seats ?? ""} onChange={(e) => set({ seats: Math.round(Number(e.target.value)) || null })} /></div>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1"><Label htmlFor="c-org">Organiser</Label><Input id="c-org" maxLength={150} placeholder="MSA-Pakistan" value={c.organiser} onChange={(e) => set({ organiser: e.target.value })} /></div>
          <div className="space-y-1"><Label htmlFor="c-lcs">Collaborating Local Councils</Label><Input id="c-lcs" maxLength={200} placeholder="FMU-LC, RMU-LC and SMC-LC" value={c.councils} onChange={(e) => set({ councils: e.target.value })} /></div>
          <div className="space-y-1"><Label htmlFor="c-level">Difficulty</Label><Input id="c-level" maxLength={60} placeholder="Beginner" value={c.level} onChange={(e) => set({ level: e.target.value })} /></div>
          <div className="space-y-1"><Label htmlFor="c-hours">Time needed</Label><Input id="c-hours" maxLength={60} placeholder="10 learning hours" value={c.hours} onChange={(e) => set({ hours: e.target.value })} /></div>
        </div>
        <fieldset className="space-y-4 border-t border-[#E7EFEC] pt-4">
          <legend className="sr-only">Branding</legend>
          <label className="flex items-center gap-2 text-sm text-[#1B355E]"><Checkbox checked={c.brand !== null} onCheckedChange={(v) => set({ brand: v === true ? { primary: "#102B46", secondary: "#138A73", accent: "#7FE0CB" } : null })} /> Give this course its own colours</label>
          {c.brand && <div className="flex flex-wrap gap-5 pl-6">{([["primary", "Background"], ["secondary", "Button and code"], ["accent", "Small text"]] as const).map(([k, l]) => <label key={k} className="flex items-center gap-2 text-sm text-[#2B3F57]"><input type="color" className="h-9 w-12 cursor-pointer rounded border border-input bg-white p-1" value={c.brand![k]} onChange={(e) => set({ brand: { ...c.brand!, [k]: e.target.value } })} />{l} <span className="tabular-nums text-[#5D7086]">{c.brand![k].toUpperCase()}</span></label>)}</div>}
          <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_12rem]">
            <div className="space-y-1"><Label htmlFor="c-slogan">Slogan</Label><Input id="c-slogan" maxLength={160} value={c.slogan} onChange={(e) => set({ slogan: e.target.value })} /></div>
            <div className="space-y-1"><Label htmlFor="c-code">Short code</Label><Input id="c-code" maxLength={5} placeholder="MM" value={c.code} onChange={(e) => set({ code: e.target.value.toUpperCase().replace(/[^A-Z]/g, "") })} aria-describedby="c-code-help" /><p id="c-code-help" className="text-xs text-[#5D7086]">Printed in certificate numbers</p></div>
          </div>
        </fieldset>
        <div className="space-y-2 text-sm text-[#1B355E]">
          <label className="flex items-center gap-2"><Checkbox checked={c.ordered} onCheckedChange={(v) => set({ ordered: v === true })} /> Lessons open one after another</label>
          <label className="flex items-center gap-2"><Checkbox checked={c.certificate} onCheckedChange={(v) => set({ certificate: v === true })} /> Give a certificate of completion</label>
          {c.certificate && <div className="flex flex-wrap items-center gap-3 pl-6 text-[#5D7086]">{id !== null && <Button type="button" size="sm" variant="outline" onClick={() => void sample()}><Award className="mr-1.5 h-4 w-4" aria-hidden /> See a sample</Button>}{!certificateReady && <span>This term's signatures are missing. Certificates wait until they are added at <Link href="/admin/certificate-design" className="font-semibold text-[#106E5B] underline">Certificate design</Link>.</span>}</div>}
        </div>
      </section>

      <section aria-label="Lessons" className="grid items-start gap-5 lg:grid-cols-[22rem_minmax(0,1fr)]">
        <div className="space-y-4">
          {c.modules.map((m, n) => (
            <div key={m.id} className="rounded-xl border border-[#D9E4E1] bg-white p-3">
              <div className="flex items-center gap-1"><Input aria-label={`Title of module ${n + 1}`} className="font-semibold" maxLength={200} value={m.title} onChange={(e) => setModule(m.id, (x) => ({ ...x, title: e.target.value }))} />
                <Button type="button" variant="ghost" className={iconButton} disabled={n === 0} aria-label="Move module up" onClick={() => set({ modules: moved(c.modules, n, -1) })}><ArrowUp className="h-4 w-4" /></Button>
                <Button type="button" variant="ghost" className={iconButton} disabled={n === c.modules.length - 1} aria-label="Move module down" onClick={() => set({ modules: moved(c.modules, n, 1) })}><ArrowDown className="h-4 w-4" /></Button>
                <Button type="button" variant="ghost" className={sure === m.id ? "h-8 px-2 text-red-700" : iconButton} aria-label={sure === m.id ? undefined : "Remove module"} onClick={() => { if (m.lessons.length && sure !== m.id) return setSure(m.id); set({ modules: c.modules.filter((x) => x.id !== m.id) }); setSure(null); }}>{sure === m.id ? "Remove?" : <Trash2 className="h-4 w-4" />}</Button></div>
              <ol className="py-2">
                {m.lessons.map((l, i) => {
                  const Icon = KIND_ICON[l.kind];
                  return (
                    <li key={l.id} className={`flex items-center rounded-md ${l.id === openId ? "bg-[#E7F4F0]" : "hover:bg-[#F3FAF7]"}`}>
                      <button type="button" aria-current={l.id === openId ? "true" : undefined} onClick={() => { setOpenId(l.id); setSure(null); }} className="flex min-w-0 flex-1 items-center gap-2 px-2 py-2 text-left text-sm text-[#1B355E]"><Icon className="h-4 w-4 shrink-0 text-[#5D7086]" aria-hidden /><span className="truncate">{l.title || `${LESSON_KINDS[l.kind]} without a title`}</span>{lessonProblem(l) && <span className="ml-auto h-2 w-2 shrink-0 rounded-full bg-[#D98E04]" role="img" aria-label="Not complete" />}</button>
                      <Button type="button" variant="ghost" className={iconButton} disabled={i === 0} aria-label={`Move ${l.title || "lesson"} up`} onClick={() => setModule(m.id, (x) => ({ ...x, lessons: moved(x.lessons, i, -1) }))}><ArrowUp className="h-4 w-4" /></Button>
                      <Button type="button" variant="ghost" className={iconButton} disabled={i === m.lessons.length - 1} aria-label={`Move ${l.title || "lesson"} down`} onClick={() => setModule(m.id, (x) => ({ ...x, lessons: moved(x.lessons, i, 1) }))}><ArrowDown className="h-4 w-4" /></Button>
                    </li>
                  );
                })}
              </ol>
              <div className="flex flex-wrap items-center gap-1 border-t border-[#E7EFEC] pt-2 text-sm text-[#5D7086]">Add{(Object.keys(LESSON_KINDS) as LessonKind[]).map((k) => <Button key={k} type="button" size="sm" variant="ghost" className="px-2 text-[#106E5B]" aria-label={`Add ${LESSON_KINDS[k].toLowerCase()} to ${m.title || `module ${n + 1}`}`} onClick={() => add(m.id, k)}>{LESSON_KINDS[k]}</Button>)}</div>
            </div>
          ))}
          <Button type="button" variant="outline" className="w-full" disabled={c.modules.length >= 40} onClick={() => set({ modules: [...c.modules, { id: newKey(), title: `Module ${c.modules.length + 1}`, lessons: [] }] })}>Add a module</Button>
        </div>
        <div className="min-w-0 rounded-xl border border-[#D9E4E1] bg-white p-5">
          {open ? <LessonEditor key={open.id} lesson={open} onChange={(change) => setLesson(open.id, change)} onRemove={() => { if (sure !== open.id) { setSure(open.id); return; } setSure(null); setOpenId(null); setC((x) => ({ ...x, modules: x.modules.map((m) => ({ ...m, lessons: m.lessons.filter((l) => l.id !== open.id) })) })); }} /> : <p className="py-16 text-center text-sm text-[#5D7086]">Add a video, reading, quiz or assignment on the left, then fill it in here.</p>}
          {open && sure === open.id && <p role="alert" className="mt-3 text-sm font-semibold text-red-700">Press "Remove lesson" again to remove it{learners > 0 ? ". What members did in it will no longer count" : ""}.</p>}
        </div>
      </section>
      {id !== null && learners === 0 && <Button type="button" variant="ghost" className="text-red-700" disabled={remove.isPending} onClick={() => (sure === "course" ? remove.mutate({ id }) : setSure("course"))}>{sure === "course" ? "Delete the whole course?" : "Delete course"}</Button>}
    </div>
  );
}
