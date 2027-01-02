import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { ArrowDown, ArrowUp, Copy, Download, Palette, Play, Plus, RotateCcw, Trash2, Undo2, Users, X } from "lucide-react";
import { toast } from "sonner";
import type { Slide } from "@shared/slideDesign";
import type { SceneItem, SceneSource } from "@shared/slideScene";
import { PlenaryBrand } from "@/components/council/PlenaryBrand";
import { PlenaryTeam } from "@/components/council/PlenaryTeam";
import { PlenaryVote } from "@/components/council/PlenaryVote";
import type { EditData, EditSlide } from "@/components/council/plenaryShow";
import { Presenter, SlideThumb, Stage, type SlideShow } from "@/components/council/SlidePlayer";
import { SlideForm } from "@/components/council/ToolkitWordsDialog";
import { primary } from "@/components/registry/parts";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { trpc } from "@/lib/trpc";

const wordsOnly = ({ key: _k, rev: _r, changed: _c, own: _o, vote: _v, ...s }: EditSlide): Slide => s;
const MOTION: Slide = { title: "Motion", lead: "To [what the assembly decides].", layout: "motion", look: "plenary", cards: [["Proposed by", "[Council]"], ["Seconded by", "[Council]"], ["Amendment", "[None]"], ["Direct negative", "[None]"], ["Result", "[Result]"], ["In favour", ""], ["Against", ""], ["Abstention", ""]], notes: "" };
const BLANK: Slide = { title: "New slide", layout: "cards", look: "white", across: 2, cards: [["", ""], ["", ""]], notes: "" };
const wordsAt = (s: Slide, f: SceneSource): string => { if (f === "title") return s.title; if (f === "lead") return s.lead ?? ""; if (f === "cards") return ""; const [t, x] = s.cards?.[f.card] ?? ["", ""]; return f.part === "title" ? t : f.part === "text" ? x : `${t}\n${x}`; };
function withWords(s: Slide, f: SceneSource, text: string): Slide {
  if (f === "title") return { ...s, title: text.replace(/\s*\n\s*/g, " ").slice(0, 200) };
  if (f === "lead") return { ...s, lead: text.slice(0, 1500) || undefined };
  if (f === "cards") return s;
  const at = text.indexOf("\n"), box = (c: [string, string]): [string, string] => (f.part === "title" ? [text.replace(/\n/g, " ").slice(0, 150), c[1]] : f.part === "text" ? [c[0], text.slice(0, 900)] : at < 0 ? [text.slice(0, 150), ""] : [text.slice(0, at).slice(0, 150), text.slice(at + 1, at + 901)]);
  return { ...s, cards: (s.cards ?? []).map((c, i) => (i === f.card ? box(c) : c)) };
}

/** The boxes of a slide that can be changed where they stand. */
function OnSlide({ items, slide, set, panel }: { items: SceneItem[]; slide: Slide; set: (s: Slide) => void; panel: () => void }) {
  const [open, setOpen] = useState<number | null>(null), i = open === null ? undefined : items[open], from = i?.kind === "box" ? i.from : undefined;
  const place = ([left, top, width, height]: SceneItem["box"]): CSSProperties => ({ position: "absolute", left, top, width, height });
  return (
    <>
      {open === null && items.map((x, n) => x.kind === "box" && x.from && (
        <button key={n} type="button" aria-label={`Change: ${x.words[0]?.text.slice(0, 60)}`} style={place(x.box)} className="cursor-text rounded-sm outline-2 outline-offset-2 outline-transparent hover:outline-dashed hover:outline-[#138A73] focus-visible:outline-solid focus-visible:outline-[#138A73]" onClick={(e) => { e.stopPropagation(); if (x.from === "cards") panel(); else setOpen(n); }} />))}
      {i?.kind === "box" && from && <textarea autoFocus aria-label="Words on the slide" value={wordsAt(slide, from)} onChange={(e) => set(withWords(slide, from, e.target.value))} onFocus={(e) => e.target.select()} onBlur={() => setOpen(null)} onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => { e.stopPropagation(); if (e.key === "Escape" || (e.key === "Enter" && (from === "title" || e.ctrlKey || e.metaKey))) { e.preventDefault(); setOpen(null); } }}
        style={{ ...place(i.box), height: Math.max(i.box[3], 60), padding: 4, fontFamily: `"Montserrat", sans-serif`, fontSize: Math.min(44, ((i.words[0]?.size ?? 18) * 4) / 3), lineHeight: 1.25, textAlign: i.words[0]?.align === "ctr" ? "center" : i.words[0]?.align === "r" ? "right" : "left", resize: "none" }} className="rounded-sm bg-white text-[#1B2A3F] outline-2 outline-[#138A73]" />}
    </>
  );
}

type Undo = { back: () => Promise<unknown>; key?: string; at: number };
type Props = { assembly: number; title: string; show: SlideShow; data: EditData; others: Array<{ name: string; slide: string }>; at: number; setAt: (n: number) => void; refetch: () => Promise<unknown>; team: { leads: boolean; names: boolean }; download: () => void; close: () => void };
/** The editor of the plenary presentation: slides on the left, the slide in the middle, its details on the right. Everything is saved while someone works. */
export function PlenaryEditor({ assembly, title, show, data, others, at, setAt, refetch, team, download, close }: Props) {
  const now = Math.min(at, data.slides.length - 1), current = data.slides[now], scene = show.scenes[now], utils = trpc.useUtils().client.plenarySlides;
  const [picked, setPicked] = useState<string[]>([]), [window_, setWindow] = useState<"brand" | "team" | "point" | "deleted" | null>(null), [playing, setPlaying] = useState(false), [busy, setBusy] = useState(0), [drop, setDrop] = useState<number | null>(null), [point, setPoint] = useState(""), [goTo, setGoTo] = useState<string | null>(null);
  const undos = useRef<Undo[]>([]), [canUndo, setCanUndo] = useState(false), panel = useRef<HTMLDivElement>(null), strip = useRef<HTMLOListElement>(null);
  const chosen = picked.length > 1 && picked.includes(current.key) ? data.slides.filter((s) => picked.includes(s.key)).map((s) => s.key) : [current.key];
  const select = (n: number) => { setAt(Math.max(0, Math.min(data.slides.length - 1, n))); };

  // ---- Saving what someone types: half a second after the last letter, and at once when they go to another slide.
  const [draft, setDraft] = useState<{ key: string; slide: Slide } | null>(null), pending = useRef<{ key: string; slide: Slide } | null>(null), timer = useRef(0), revs = useRef(new Map<string, number>()), chain = useRef<Promise<unknown>>(Promise.resolve());
  const latest = useRef(data); latest.current = data;
  const words = useMemo(() => wordsOnly(current), [current]), slide = draft?.key === current.key ? draft.slide : words;
  const remember = (u: Undo) => { undos.current = [...undos.current.slice(-49), u]; setCanUndo(true); };
  const run = useCallback(<T,>(work: () => Promise<T>): Promise<T | undefined> => {
    setBusy((n) => n + 1);
    const next = chain.current.then(work).then(async (r) => { await refetch(); return r; }).catch(async (e: Error) => { toast.error(e.message); await refetch(); return undefined; }).finally(() => setBusy((n) => n - 1));
    chain.current = next;
    return next;
  }, [refetch]);
  const write = useCallback((key: string, s: Slide | null) => {
    const rev = Math.max(revs.current.get(key) ?? 0, latest.current.slides.find((x) => x.key === key)?.rev ?? 0);
    return utils.edit.mutate({ assembly, key, rev, slide: s }).then(() => { revs.current.set(key, rev + 1); });
  }, [assembly, utils]);
  const flush = useCallback(() => {
    window.clearTimeout(timer.current);
    const p = pending.current;
    if (!p) return chain.current;
    pending.current = null;
    return run(() => write(p.key, p.slide)).then(() => { if (!pending.current) setDraft((d) => (d?.key === p.key ? null : d)); });
  }, [run, write]);
  const put = (s: Slide) => {
    const key = current.key, last = undos.current.at(-1);
    if (pending.current && pending.current.key !== key) void flush();
    if (!last || last.key !== key || Date.now() - last.at > 5000) { const before = current.changed || current.own ? slide : null; remember({ key, at: Date.now(), back: () => write(key, before) }); } else last.at = Date.now();
    setDraft({ key, slide: s }); pending.current = { key, slide: s };
    window.clearTimeout(timer.current); timer.current = window.setTimeout(() => void flush(), 500);
  };
  useEffect(() => { void flush(); }, [current.key, flush]);
  useEffect(() => { const stay = (e: BeforeUnloadEvent) => { if (pending.current) { void flush(); e.preventDefault(); } }; window.addEventListener("beforeunload", stay); return () => window.removeEventListener("beforeunload", stay); }, [flush]);

  // The page behind the editor can't be reached with the keyboard.
  useEffect(() => { const page = document.getElementById("root"); if (!page) return; page.inert = true; return () => { page.inert = false; }; }, []);

  // ---- Slides as a whole
  // Whoever adds or moves slides: the editor stays at the slide where someone works, not at its number.
  const staying = useRef(current.key);
  useLayoutEffect(() => { const n = data.slides.findIndex((s) => s.key === staying.current); if (n >= 0) setAt(n); }, [data.slides, setAt]);
  useLayoutEffect(() => { staying.current = current.key; }, [now]);
  useEffect(() => { if (!goTo) return; const n = data.slides.findIndex((s) => s.key === goTo); if (n >= 0) { setAt(n); setPicked([]); setGoTo(null); } }, [goTo, data.slides, setAt]);
  useEffect(() => { strip.current?.querySelector(`[data-n="${now}"]`)?.scrollIntoView({ block: "nearest", inline: "nearest" }); }, [now]);
  const before = (key: string) => { const n = data.slides.findIndex((s) => s.key === key); return n > 0 ? data.slides[n - 1].key : null; };
  const add = (s: Slide, after: string | null) => void flush().then(() => run(async () => { const { key } = await utils.add.mutate({ assembly, after, slide: s }); remember({ at: 0, back: () => utils.remove.mutate({ assembly, keys: [key] }) }); setGoTo(key); }));
  const remove = (keys: string[]) => {
    if (keys.length >= data.slides.length) { toast.error("Keep at least one slide."); return; }
    const rest = data.slides.slice(now).find((s) => !keys.includes(s.key)) ?? data.slides.slice(0, now).reverse().find((s) => !keys.includes(s.key));
    void flush().then(() => run(async () => { await utils.remove.mutate({ assembly, keys }); remember({ at: 0, back: () => utils.restore.mutate({ assembly, keys }) }); setGoTo(rest?.key ?? null); }));
  };
  const move = (keys: string[], after: string | null) => {
    if (after && keys.includes(after)) return;
    const old = keys.map((k) => [k, before(k)] as const);
    void flush().then(() => run(async () => { await utils.move.mutate({ assembly, keys, after }); remember({ at: 0, back: async () => { for (const [k, a] of old) await utils.move.mutate({ assembly, keys: [k], after: a }); } }); }));
  };
  const step = (by: 1 | -1) => { const at = data.slides.flatMap((s, n) => (chosen.includes(s.key) ? [n] : [])), to = by < 0 ? at[0] - 2 : at.at(-1)! + 1; if (by < 0 ? at[0] > 0 : to < data.slides.length) move(chosen, to < 0 ? null : data.slides[to].key); };
  const undo = () => { const u = undos.current.pop(); setCanUndo(undos.current.length > 0); if (u) void flush().then(() => { setDraft(null); return run(u.back); }); };
  const leave = () => void flush().then(close);
  const addPoint = () => void flush().then(() => run(async () => { const { key } = await utils.agendaPoint.mutate({ assembly, after: current.key, title: point.trim() }); setGoTo(key); setPoint(""); setWindow(null); }));

  const keys = (e: React.KeyboardEvent) => {
    const el = e.target as HTMLElement, mod = e.ctrlKey || e.metaKey;
    if (/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || playing || window_) return;
    if (mod && e.key.toLowerCase() === "z") { e.preventDefault(); undo(); return; }
    if (!strip.current?.contains(el)) return;
    if (e.key === "Delete" || e.key === "Backspace") { e.preventDefault(); remove(chosen); }
    else if (mod && e.key.toLowerCase() === "d") { e.preventDefault(); add(slide, current.key); }
    else if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); const by = e.key === "ArrowDown" ? 1 : -1; if (mod) step(by); else { setPicked([]); select(now + by); } }
  };
  const click = (e: React.MouseEvent, n: number) => {
    const key = data.slides[n].key;
    if (e.shiftKey) setPicked(data.slides.slice(Math.min(now, n), Math.max(now, n) + 1).map((s) => s.key));
    else if (e.ctrlKey || e.metaKey) setPicked((p) => { const all = p.length ? p : [current.key]; return all.includes(key) ? all.filter((k) => k !== key) : [...all, key]; });
    else setPicked([]);
    if (!e.shiftKey) select(n);
  };
  const people = Array.from(new Set(others.map((o) => o.name))), sameSlide = others.filter((o) => o.slide === current.key).map((o) => o.name), THUMB = 168;
  return createPortal(
    <div role="dialog" aria-modal="true" aria-label={`Slides of ${title}`} className="fixed inset-0 z-50 flex flex-col bg-[#F3F8F6] text-sm text-[#1B355E]" onKeyDown={keys}>
      <header className="flex flex-wrap items-center gap-2 border-b border-[#D9E4E1] bg-white px-3 py-2">
        <div className="mr-auto min-w-0"><p className="truncate font-bold">{title}</p><p role="status" className="text-xs text-[#5D7086]">{busy || draft ? "Saving" : "Everything is saved"}{people.length > 0 && `. Also here: ${people.join(", ")}`}</p></div>
        <Button variant="ghost" size="sm" disabled={!canUndo} onClick={undo}><Undo2 aria-hidden />Undo</Button>
        <DropdownMenu>
          <DropdownMenuTrigger asChild><Button variant="outline" size="sm"><Plus aria-hidden />Insert</Button></DropdownMenuTrigger>
          <DropdownMenuContent>
            <DropdownMenuItem onSelect={() => add(BLANK, current.key)}>New slide</DropdownMenuItem>
            <DropdownMenuItem onSelect={() => add(slide, current.key)}>Copy of this slide</DropdownMenuItem>
            <DropdownMenuItem onSelect={() => add(MOTION, current.key)}>Motion with a vote</DropdownMenuItem>
            <DropdownMenuItem onSelect={() => setWindow("point")}>Agenda point</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        <Button variant="outline" size="sm" onClick={() => setWindow("brand")}><Palette aria-hidden />Logo and colours</Button>
        <Button variant="outline" size="sm" onClick={() => setWindow("team")}><Users aria-hidden />Team</Button>
        <Button variant="outline" size="sm" onClick={() => void flush().then(download)}><Download aria-hidden />PowerPoint</Button>
        <Button size="sm" className={primary} onClick={() => void flush().then(() => setPlaying(true))}><Play aria-hidden />Present</Button>
        <Button variant="ghost" size="icon" aria-label="Close the editor" onClick={leave}><X aria-hidden /></Button>
      </header>
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto lg:flex-row lg:overflow-hidden">
        <nav aria-label="Slides" className="shrink-0 border-[#D9E4E1] bg-white max-lg:border-b lg:flex lg:w-56 lg:flex-col lg:border-r">
          <ol ref={strip} className="flex gap-2 overflow-auto p-2 lg:min-h-0 lg:flex-1 lg:flex-col lg:gap-1" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); if (drop !== null) move(chosen, drop ? data.slides[drop - 1].key : null); setDrop(null); }}>
            {data.slides.map((s, n) => { const on = n === now || picked.includes(s.key), who = others.filter((o) => o.slide === s.key); return (
              <li key={s.key} data-n={n} className={`shrink-0 border-t-2 ${drop === n ? "border-[#138A73]" : "border-transparent"}`} style={{ contentVisibility: "auto", containIntrinsicSize: "200px 104px" }} draggable onDragStart={(e) => { e.dataTransfer.effectAllowed = "move"; if (!on) { setPicked([]); select(n); } }} onDragOver={(e) => { const r = e.currentTarget.getBoundingClientRect(); setDrop(e.clientY > r.top + r.height / 2 ? n + 1 : n); }} onDragEnd={() => setDrop(null)}>
                <button type="button" aria-current={n === now} aria-label={`Slide ${n + 1}: ${s.title}`} className="flex items-start gap-1.5 text-left outline-none" onClick={(e) => click(e, n)}>
                  <span className="w-6 shrink-0 pt-1 text-right text-xs tabular-nums">{n + 1}</span>
                  <span className={`block overflow-hidden rounded ring-2 ${on ? "ring-[#138A73]" : who.length ? "ring-amber-400" : "ring-[#D9E4E1]"}`}><SlideThumb scene={show.scenes[n]} pictures={show.pictures} width={THUMB} /></span>
                </button>
              </li>); })}
          </ol>
          <div className="flex items-center gap-1 border-t border-[#E7EFEC] p-1.5">
            <Button size="icon" variant="ghost" className="h-8 w-8" aria-label="Move up" disabled={busy > 0} onClick={() => step(-1)}><ArrowUp aria-hidden /></Button><Button size="icon" variant="ghost" className="h-8 w-8" aria-label="Move down" disabled={busy > 0} onClick={() => step(1)}><ArrowDown aria-hidden /></Button>
            <Button size="icon" variant="ghost" className="h-8 w-8" aria-label="Copy this slide" onClick={() => add(slide, current.key)}><Copy aria-hidden /></Button><Button size="icon" variant="ghost" className="h-8 w-8 text-red-700" aria-label={chosen.length > 1 ? `Delete ${chosen.length} slides` : "Delete this slide"} onClick={() => remove(chosen)}><Trash2 aria-hidden /></Button>
            {data.deleted.length > 0 && <button type="button" className="ml-auto pr-1 text-xs font-semibold text-[#106E5B] underline underline-offset-2" onClick={() => setWindow("deleted")}>Deleted ({data.deleted.length})</button>}
          </div>
        </nav>
        <main className="min-w-0 flex-1 space-y-3 p-3 lg:overflow-y-auto lg:p-5">
          <div className="mx-auto max-w-5xl space-y-3">
            {sameSlide.length > 0 && <p className="rounded-lg bg-amber-50 px-3 py-2 text-amber-900">{sameSlide.join(" and ")} {sameSlide.length > 1 ? "are" : "is"} on this slide too.</p>}
            <div className="overflow-hidden rounded-lg border border-[#D9E4E1] bg-white shadow-sm"><Stage scene={scene} pictures={show.pictures} moving={false} go={select}><OnSlide key={current.key} items={scene.items} slide={slide} set={put} panel={() => { panel.current?.scrollIntoView({ block: "start" }); panel.current?.querySelector<HTMLElement>("input[aria-label^='Title of box']")?.focus(); }} /></Stage></div>
            <p className="text-[#5D7086]">Press the words on the slide to change them.</p>
            {current.layout === "motion" && <PlenaryVote key={`${current.key}:${current.vote?.id ?? 0}`} assembly={assembly} slide={current} voting={data.voting} />}
          </div>
        </main>
        <aside ref={panel} aria-label="This slide" className="shrink-0 border-[#D9E4E1] bg-white p-3 max-lg:border-t lg:w-96 lg:overflow-y-auto lg:border-l">
          <div className="flex items-center justify-between gap-2"><h2 className="font-bold">Slide {now + 1}</h2>{current.changed && <Button size="sm" variant="ghost" onClick={() => void flush().then(() => run(async () => { const old = slide, key = current.key; await write(key, null); remember({ at: 0, back: () => write(key, old) }); }))}><RotateCcw aria-hidden />Portal's words</Button>}</div>
          {current.vote && <p className="mt-1 rounded bg-[#F3F8F6] px-2 py-1 text-[#5D7086]">Result and votes come from the vote, whatever stands in those boxes.</p>}
          {current.key.endsWith(":point") && <p className="mt-1 rounded bg-[#F3F8F6] px-2 py-1 text-[#5D7086]">The first line is also the name of this point in the agenda of the assembly.</p>}
          <SlideForm s={slide} what={`slide ${now + 1}`} pictures={data.pictures} put={(v) => put({ ...slide, ...v })} />
        </aside>
      </div>
      {playing && <Presenter show={show} at={now} setAt={setAt} close={() => setPlaying(false)} />}
      {window_ === "brand" && <PlenaryBrand assembly={assembly} title={title} brand={data.brand} close={() => setWindow(null)} />}
      {window_ === "team" && <Dialog open onOpenChange={(o) => !o && setWindow(null)}><DialogContent className="max-h-[92vh] overflow-y-auto text-sm text-[#1B355E] sm:max-w-2xl"><DialogHeader><DialogTitle>Team</DialogTitle><DialogDescription>Who works on the slides of {title}.</DialogDescription></DialogHeader><PlenaryTeam assembly={assembly} leads={team.leads} names={team.names} /></DialogContent></Dialog>}
      {window_ === "point" && <Dialog open onOpenChange={(o) => !o && setWindow(null)}><DialogContent className="text-sm text-[#1B355E]"><DialogHeader><DialogTitle>New agenda point</DialogTitle><DialogDescription>It goes into the agenda of the assembly, after the point of this slide. The numbers of the other points follow.</DialogDescription></DialogHeader><form className="space-y-3" onSubmit={(e) => { e.preventDefault(); addPoint(); }}><label className="font-semibold">Point<Input autoFocus className="mt-1" value={point} maxLength={300} onChange={(e) => setPoint(e.target.value)} /></label><DialogFooter><Button type="submit" className={primary} disabled={point.trim().length < 3 || busy > 0}>Add</Button></DialogFooter></form></DialogContent></Dialog>}
      {window_ === "deleted" && <Dialog open onOpenChange={(o) => !o && setWindow(null)}><DialogContent className="max-h-[92vh] overflow-y-auto text-sm text-[#1B355E]"><DialogHeader><DialogTitle>Deleted slides</DialogTitle><DialogDescription>A slide that you put back stands where it was.</DialogDescription></DialogHeader><ul className="divide-y divide-[#E7EFEC]">{data.deleted.map((s) => <li key={s.key} className="flex items-center justify-between gap-2 py-2"><span className="min-w-0"><strong className="block">{s.title}</strong><span className="block truncate text-[#5D7086]">{s.lead}</span></span><Button size="sm" variant="outline" disabled={busy > 0} onClick={() => void run(async () => { await utils.restore.mutate({ assembly, keys: [s.key] }); setGoTo(s.key); })}>Put back</Button></li>)}</ul></DialogContent></Dialog>}
    </div>, document.body);
}
