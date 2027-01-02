import { useState } from "react";
import { ArrowRight, BookOpen, Check, CircleHelp, Download, FolderDown, Images, Pencil, X } from "lucide-react";
import { toast } from "sonner";
import { Link, useLocation, useSearch } from "wouter";
import type { inferRouterOutputs } from "@trpc/server";
import { KIND_FACTS, WORK_GROUPS, WORK_STATE, WORK_TYPES, type WorkGroup, type WorkState, type WorkType } from "@shared/councilWork";
import { TOOL_GROUPS, TOOL_IDS, toolkitTitle, hasWords, UPLOAD_NAMES, type ToolGroup, type ToolId } from "@shared/councilToolkit";
import { showPartialDate } from "@shared/councilProfile";
import type { AppRouter } from "../../../server/routers";
import { AllPapers, CollegePapers } from "@/components/council/CollegePapers";
import { SlidePictures } from "@/components/council/SlidePictures";
import { OwnWordsDialog } from "@/components/council/ToolkitWordsDialog";
import { ToolkitManager } from "@/components/council/ToolkitManager";
import { PageHeader } from "@/components/PageHeader";
import { primary, selectClass } from "@/components/registry/parts";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { download } from "@/lib/letterFiles";
import { trpc } from "@/lib/trpc";

type Home = inferRouterOutputs<AppRouter>["councilWork"]["home"];
type Task = Home["work"][number];
const soft = "text-[#5D7086]", card = "rounded-xl border border-[#D9E4E1] bg-white p-5";
const TONE: Record<WorkState, string> = { done: "bg-emerald-100 text-emerald-900", late: "bg-red-100 text-red-900", soon: "bg-amber-100 text-amber-900", open: "bg-sky-100 text-sky-900" };

/** A council's work to do, its way to the next status, and its toolkit. National officials look at any council. */
export default function CouncilWork() {
  const [council, setCouncil] = useState<string | null>(null);
  const query = trpc.councilWork.home.useQuery({ council }, { retry: false }), d = query.data;
  return (
    <div className="mx-auto max-w-5xl space-y-5 px-4 py-8 text-sm text-[#1B355E] sm:px-6">
      <PageHeader title={d?.national ? "Council work" : "Work and toolkit"} description={d?.national ? "What each council still has to do under the bylaws, and the toolkits for their Presidents and Coordinators." : "What your council has to do under the bylaws, and by when, with the files that help you do it."} />
      {query.error && <p role="alert" className="text-red-700">{query.error.message}</p>}
      {query.isLoading && <div className="h-64 animate-pulse rounded-xl bg-white" />}
      {d?.manages && <ToolkitManager />}
      {d?.national && <Toolkits sizes={d.sizes!} />}
      {d?.national && <AllPapers />}
      {d?.national && (
        <section className={card}>
          <label htmlFor="work-council" className="block font-semibold">Council</label>
          <select id="work-council" className={`${selectClass} mt-1 sm:max-w-md`} value={council ?? ""} onChange={(e) => setCouncil(e.target.value || null)}>
            <option value="">Choose a council</option>
            {d.councils.map((c) => <option key={c.short} value={c.short}>{c.name}</option>)}
          </select>
        </section>
      )}
      {d?.council && <Council key={d.council.short} d={d} />}
    </div>
  );
}

function useFile() {
  const open = trpc.councilWork.file.useMutation({
    onSuccess: ({ name, mime, data }) => download(Uint8Array.from(atob(data), (c) => c.charCodeAt(0)), mime, name),
    onError: (e) => toast.error(e.message),
  });
  return { get: (v: { council: string | null; type: WorkType | null; tool: string }) => open.mutate(v), busy: open.isPending ? open.variables : null };
}

function Toolkits({ sizes }: { sizes: NonNullable<Home["sizes"]> }) {
  const { get, busy } = useFile();
  return (
    <section className={card}>
      <h2 className="text-base font-bold">Toolkits</h2>
      <p className={soft}>One for each kind of council: the work book, letters, forms, sheets and slides in one ZIP. Choose a council below to get its own, with its name and dates filled in.</p>
      <ul className="mt-3 grid gap-2 sm:grid-cols-2">{WORK_TYPES.map((t) => (
        <li key={t} className="flex items-center justify-between gap-3 rounded-lg bg-[#F3F8F6] px-3 py-2"><span className="min-w-0"><strong className="block">{KIND_FACTS[t].name}</strong><span className={soft}>{toolkitTitle(t)}, {sizes[t]} files</span></span>
          <span className="flex shrink-0 flex-wrap justify-end gap-2"><Button size="sm" variant="outline" disabled={Boolean(busy)} aria-label={`Download the work book for a ${KIND_FACTS[t].name}`} onClick={() => get({ council: null, type: t, tool: "book" })}>{busy?.type === t && busy.tool === "book" ? "Preparing" : "Work book"}</Button>
          <Button size="sm" className={primary} disabled={Boolean(busy)} aria-label={`Download the whole toolkit for a ${KIND_FACTS[t].name}`} onClick={() => get({ council: null, type: t, tool: "all" })}>{busy?.type === t && busy.tool === "all" ? "Preparing" : "All files"}</Button></span></li>
      ))}</ul>
    </section>
  );
}

function Toolkit({ type, council, tools, mayChange }: { type: WorkType; council: string; tools: Home["files"]; mayChange: boolean }) {
  const { get, busy } = useFile(), [editing, setEditing] = useState<ToolId | null>(null), [pictures, setPictures] = useState(false), utils = trpc.useUtils();
  const reset = trpc.councilWork.own.save.useMutation({ onSuccess: () => { void utils.councilWork.home.invalidate(); toast.success("This file is the national version again."); }, onError: (e) => { toast.error(e.message); } });
  return (
    <>
      <section className={`${card} flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between`}>
        <div className="min-w-0"><h2 className="text-base font-bold">{toolkitTitle(type)}</h2><p className={soft}>{tools.length} files for a {KIND_FACTS[type].name}, with the name of your council filled in where the portal makes them. What you still have to write is marked in yellow. {mayChange ? "Press Edit to change a letter or slides for your council only." : "You can change every Word, Excel and PowerPoint file after you download it."}</p></div>
        <div className="flex shrink-0 flex-wrap gap-2">{mayChange && <Button variant="outline" onClick={() => setPictures(true)}><Images aria-hidden />Pictures for slides</Button>}<Button className={primary} disabled={Boolean(busy)} onClick={() => get({ council, type: null, tool: "all" })}><FolderDown aria-hidden />{busy?.tool === "all" ? "Preparing the files" : "Download all"}</Button></div>
      </section>
      {editing && <OwnWordsDialog tool={editing} council={council} close={() => setEditing(null)} />}
      {pictures && <SlidePictures council={council} close={() => setPictures(false)} />}
      {(Object.keys(TOOL_GROUPS) as ToolGroup[]).map((g) => { const list = tools.filter((t) => t.group === g); return list.length > 0 && (
        <section key={g} className={card}><h2 className="text-base font-bold">{TOOL_GROUPS[g]}</h2><ul className="divide-y divide-[#E7EFEC]">{list.map((t) => (
          <li key={t.id} className="flex items-center justify-between gap-3 py-3"><div className="min-w-0"><p className="break-words font-semibold">{t.title}</p><p className={`break-words ${soft}`}>{t.text}{!t.council && t.own && ` From the National Office, ${showPartialDate(t.own.on)}.`}</p>{t.council && <p className="break-words text-emerald-800">Your council's own version, {showPartialDate(t.council.on)}, {t.council.by}.{mayChange && <> <button type="button" className="font-semibold underline underline-offset-2 disabled:opacity-50" disabled={reset.isPending} onClick={() => { if (window.confirm(`Go back to the national version of "${t.title}"? Your council's changes are deleted.`)) reset.mutate({ council, tool: t.id as ToolId, words: null }); }}>Use the national version</button></>}</p>}</div>
            <div className="flex shrink-0 flex-wrap justify-end gap-2">{mayChange && (TOOL_IDS as string[]).includes(t.id) && hasWords(t.id as ToolId) && <Button size="sm" variant="outline" aria-label={`Edit ${t.title} for your council`} onClick={() => setEditing(t.id as ToolId)}><Pencil aria-hidden />Edit</Button>}<Button size="sm" variant="outline" disabled={Boolean(busy)} aria-label={`Download ${t.title} (${UPLOAD_NAMES[t.format]})`} onClick={() => get({ council, type: null, tool: t.id })}><Download aria-hidden />{busy?.tool === t.id ? "Preparing" : UPLOAD_NAMES[t.format]}</Button></div></li>))}</ul></section>); })}
    </>
  );
}

function Council({ d }: { d: Home }) {
  const c = d.council!, { get, busy } = useFile(), [, go] = useLocation(), asked = new URLSearchParams(useSearch()).get("tab"), tab = asked === "toolkit" || asked === "papers" ? asked : "work";
  const papers = <section className={card}><h2 className="text-base font-bold">Letters and papers of your college</h2><p className={`mb-4 ${soft}`}>Upload the NOC, Letter of Support, letters of appreciation and other letters from your college's administration. {d.mayUpload ? "National officials see them on your council's page." : "The President or Coordinator adds them."}</p><CollegePapers council={c.short} list={d.papers} mayAdd={d.mayUpload} mayChange={(p) => d.mayUpload && (d.national || Boolean(p.byCouncil))} /></section>;
  if (!c.type) return <><section className={card}><h2 className="text-base font-bold">{c.name}</h2><p className={soft}>{c.status === "Observer Institute" ? "An Observer Institute joins activities and has no vote (bylaws 5.33). The bylaws set no deadlines for it, so there is no work or toolkit here." : `This council is recorded as ${c.status?.toLowerCase()}, so it has no work here.`}</p></section>{papers}</>;
  const open = d.work.filter((t) => t.state !== "done"), count = (s: WorkState) => d.work.filter((t) => t.state === s).length;
  return (
    <>
      <section className="rounded-xl bg-[linear-gradient(120deg,#12294D_0%,#1B355E_55%,#106E5B_100%)] p-5 text-white">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0"><h2 className="break-words text-lg font-bold">{c.name}</h2><p className="text-white/85">{KIND_FACTS[c.type].name}, term {d.term}. {d.nga ? `NGA on ${showPartialDate(d.nga)}.` : "The date of the NGA is not set yet."}</p>
            <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 font-semibold"><span>{count("late")} overdue</span><span>{count("soon")} due soon</span><span>{count("open")} to do</span><span>{count("done")} done</span></p></div>
          <Button className="shrink-0 bg-white text-[#1B355E] hover:bg-emerald-50" disabled={Boolean(busy)} onClick={() => get({ council: c.short, type: null, tool: "book" })}><BookOpen aria-hidden />{busy?.tool === "book" ? "Preparing the book" : "Download the work book"}</Button>
        </div>
      </section>
      <div role="group" aria-label="Show" className="flex flex-wrap gap-2">{([["work", "Work to do"], ["papers", "College papers"], ["toolkit", "Toolkit"]] as const).map(([id, label]) => <Button key={id} aria-pressed={tab === id} variant={tab === id ? "default" : "outline"} className={tab === id ? primary : ""} onClick={() => go(`/admin/council-work${id === "work" ? "" : `?tab=${id}`}`, { replace: true })}>{label}</Button>)}</div>
      {tab === "papers" ? papers : tab === "toolkit" ? <Toolkit type={c.type} council={c.short} tools={d.files} mayChange={d.mayChangeWords} /> : <>
      {d.conditions && <Conditions c={d.conditions} />}
      {!d.mayTick && !d.national && <p className={soft}>The council's President or Coordinator marks work as done.</p>}
      {(Object.keys(WORK_GROUPS) as WorkGroup[]).map((g) => { const list = open.filter((t) => t.group === g); return list.length > 0 && <section key={g} className={card}><h2 className="text-base font-bold">{WORK_GROUPS[g]}</h2><ul className="divide-y divide-[#E7EFEC]">{list.map((t) => <Row key={t.id} t={t} mayTick={d.mayTick} />)}</ul></section>; })}
      <Done list={d.work.filter((t) => t.state === "done")} mayTick={d.mayTick} />
      </>}
    </>
  );
}

function Conditions({ c }: { c: NonNullable<Home["conditions"]> }) {
  const sign = { yes: <Check className="h-4 w-4 text-emerald-700" aria-hidden />, no: <X className="h-4 w-4 text-red-700" aria-hidden />, ask: <CircleHelp className="h-4 w-4 text-[#5D7086]" aria-hidden /> };
  return (
    <section className={card}>
      <h2 className="text-base font-bold">{c.title}</h2>
      <p className={soft}>{c.note}</p>
      <ul className="mt-3 grid gap-2 sm:grid-cols-2">{c.list.map((x) => { const at = x.met === null ? "ask" : x.met ? "yes" : "no"; return (
        <li key={x.label} className="flex gap-2 rounded-lg bg-[#F3F8F6] px-3 py-2"><span className="mt-0.5 shrink-0">{sign[at]}<span className="sr-only">{{ yes: "Met", no: "Not met yet", ask: "Check this yourself" }[at]}</span></span><span className="min-w-0 break-words"><strong className="block">{x.label}</strong><span className={soft}>{x.now}. {x.rule}.</span></span></li>); })}</ul>
    </section>
  );
}

function useTick() {
  const utils = trpc.useUtils();
  return trpc.councilWork.tick.useMutation({ onSuccess: () => { void utils.councilWork.home.invalidate(); void utils.admin.attention.invalidate(); }, onError: (e) => { toast.error(e.message); } });
}

function Row({ t, mayTick }: { t: Task; mayTick: boolean }) {
  const tick = useTick(), when = t.due ? `Due ${showPartialDate(t.due)}` : t.when;
  return (
    <li className="flex flex-col gap-3 py-3 sm:flex-row sm:items-start sm:justify-between">
      <div className="min-w-0"><p className="break-words font-semibold">{t.title}</p><p className={`break-words ${soft}`}>{t.how}</p><p className="break-words">{when && <span className={t.state === "late" ? "font-semibold text-red-800" : "font-semibold"}>{when}. </span>}<span className={soft}>{t.rule}{t.optional ? ". Optional" : ""}</span></p></div>
      <div className="flex shrink-0 flex-wrap items-center gap-2">
        {t.state !== "open" && <Badge className={TONE[t.state]}>{WORK_STATE[t.state]}</Badge>}
        {t.path && <Link href={t.path} aria-label={`Open the page for: ${t.title}`} className="inline-flex h-8 items-center gap-1 rounded-md border border-[#B9CBC6] px-3 font-semibold hover:bg-[#F3FAF7]">Open<ArrowRight className="h-3.5 w-3.5" aria-hidden /></Link>}
        {mayTick && !t.auto && <Button size="sm" className={primary} disabled={tick.isPending} aria-label={`Mark as done: ${t.title}`} onClick={() => tick.mutate({ id: t.id, done: true })}>Mark as done</Button>}
      </div>
    </li>
  );
}

function Done({ list, mayTick }: { list: Task[]; mayTick: boolean }) {
  const tick = useTick();
  if (!list.length) return null;
  return (
    <section className={card}>
      <h2 className="text-base font-bold">Done</h2>
      <ul className="divide-y divide-[#E7EFEC]">{list.map((t) => (
        <li key={t.id} className="flex flex-wrap items-center justify-between gap-2 py-2"><span className="min-w-0 break-words"><Check className="mr-1 inline h-4 w-4 text-emerald-700" aria-hidden />{t.title}{t.doneOn && <span className={soft}>. {showPartialDate(t.doneOn)}, {t.by}</span>}</span>{mayTick && !t.auto && <Button size="sm" variant="ghost" disabled={tick.isPending} aria-label={`Not done yet: ${t.title}`} onClick={() => tick.mutate({ id: t.id, done: false })}>Undo</Button>}</li>))}</ul>
    </section>
  );
}
