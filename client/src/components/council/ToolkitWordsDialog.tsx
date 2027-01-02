import { useId, useMemo, useState, type ReactNode } from "react";
import { ArrowDown, ArrowUp, Copy, Eye, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { toolOf, type ToolId } from "@shared/councilToolkit";
import { KIND_FACTS, type WorkType } from "@shared/councilWork";
import { COUNCIL_POST_IDS } from "@shared/councilPosts";
import { BOX_PICTURES, SHOWS_PICTURE, SLIDE_LAYOUT_IDS, SLIDE_LAYOUTS, SLIDE_LOOK_IDS, SLIDE_LOOKS, type SlideLayout } from "@shared/slideDesign";
import { PLACES, type ToolWords, type WordsBlock, type WordsSlide } from "@shared/toolkitWords";
import { primary, selectClass } from "@/components/registry/parts";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { download } from "@/lib/letterFiles";
import { trpc } from "@/lib/trpc";

const soft = "text-[#5D7086]";
const KIND: Record<WordsBlock["kind"], string> = { text: "Text", head: "Heading", note: "Small note", list: "List, one point per line", check: "List to tick, one point per line", steps: "Numbered steps, one per line", table: "Table", fill: "Lines to fill in, one per line", space: "Empty space", page: "New page" };
const fresh = (kind: WordsBlock["kind"]): WordsBlock => {
  switch (kind) {
    case "text": case "head": case "note": return { kind, text: "" };
    case "list": case "check": case "steps": return { kind, items: [""] };
    case "table": return { kind, columns: [["", 1], ["", 1]], rows: [["", ""]] };
    case "fill": return { kind, fields: [""] };
    case "space": return { kind, lines: 1 };
    case "page": return { kind };
  }
};
const replaced = <T,>(all: T[], i: number, v: T) => all.map((x, n) => (n === i ? v : x));
const without = <T,>(all: T[], i: number) => all.filter((_, n) => n !== i);
const moved = <T,>(all: T[], i: number, by: 1 | -1) => { const out = [...all]; [out[i], out[i + by]] = [out[i + by], out[i]]; return out; };
/** Empty lines at the end of a list are only there while someone types. */
const tidy = (w: ToolWords): ToolWords => {
  const full = (l: string[]) => l.filter((x) => x.trim());
  return "slides" in w ? w : { word: { ...w.word, blocks: w.word.blocks.map((b) => ("items" in b ? { ...b, items: full(b.items) } : "fields" in b ? { ...b, fields: full(b.fields) } : b)) } };
};
const area = "min-h-0 bg-white [field-sizing:content]";

type Source = { words: ToolWords; portal: ToolWords; pictures: string[] };
const saveFile = ({ name, mime, data }: { name: string; mime: string; data: string }) => download(Uint8Array.from(atob(data), (c) => c.charCodeAt(0)), mime, name);
const failed = (e: { message: string }) => { toast.error(e.message); };

/** The window in which words are changed: for the toolkit, for one council's own copy, and for the plenary slides. */
function WordsWindow({ title, about, places = true, source, error, top, note, below, ready = true, resetLabel, preview, save, close }: {
  title: string; about: string; places?: boolean; source: Source | undefined; error?: string; top?: (leave: (then: () => void) => void) => ReactNode; note?: ReactNode; below?: ReactNode; ready?: boolean; resetLabel: string;
  preview: { busy: boolean; run: (w: ToolWords) => void }; save: { busy: boolean; run: (w: ToolWords) => void }; close: () => void;
}) {
  const [draft, setDraft] = useState<ToolWords | null>(null), words = draft ?? source?.words;
  const leave = (then: () => void) => { if (!draft || window.confirm("Leave without saving your changes?")) then(); };
  const slides = words && "slides" in words;
  return (
    <Dialog open onOpenChange={(o) => !o && leave(close)}>
      <DialogContent className="flex max-h-[92vh] flex-col sm:max-w-4xl">
        <DialogHeader><DialogTitle>{title}</DialogTitle><DialogDescription>{about}</DialogDescription></DialogHeader>
        <div className="-mx-1 min-h-0 flex-1 space-y-4 overflow-y-auto px-1 text-sm text-[#1B355E]">
          {top?.(leave)}
          <div className={`space-y-1 rounded-lg bg-[#F3F8F6] px-3 py-2 ${soft}`}>
            {places && <p>The portal fills these in for each council: {(Object.keys(PLACES) as Array<keyof typeof PLACES>).map((p, i) => <span key={p}>{i > 0 && ", "}<code className="font-semibold text-[#106E5B]">{`{${p}}`}</code> {PLACES[p]}</span>)}. Names of its officials: {COUNCIL_POST_IDS.map((p) => `{${p}}`).join(" ")}.</p>}
            <p>What stands in [brackets] is marked in yellow, for someone to fill in.{slides && " Put two stars around words to make them **bold**. Start a line with a hyphen and a space for a list."}</p>
          </div>
          {note}
          {error && <p role="alert" className="text-red-700">{error}</p>}
          {!words && !error && <div className="h-64 animate-pulse rounded-xl bg-[#F3F8F6]" />}
          {words && ("slides" in words ? <Slides list={words.slides} pictures={source!.pictures} set={(slides) => setDraft({ slides })} /> : <Word w={words.word} set={(word) => setDraft({ word })} />)}
          {words && below}
        </div>
        <DialogFooter className="flex-wrap gap-2">
          {source && <Button variant="ghost" onClick={() => { if (window.confirm("Put those words back here? Nothing is saved until you press Save.")) setDraft(source.portal); }}>{resetLabel}</Button>}
          <Button variant="outline" disabled={!words || preview.busy} onClick={() => words && preview.run(tidy(words))}><Eye aria-hidden />{preview.busy ? "Preparing" : "Download a preview"}</Button>
          <Button className={primary} disabled={!draft || !ready || save.busy} onClick={() => draft && save.run(tidy(draft))}>{save.busy ? "Saving" : "Save"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
const still = { refetchOnWindowFocus: false, gcTime: 0, staleTime: Infinity } as const;

/** Changes the words of one file, for the kinds of council that are ticked. The portal still fills in names and dates. */
export function ToolkitWordsDialog({ tool, term, kinds, close }: { tool: ToolId; term: string; kinds: WorkType[]; close: () => void }) {
  const [type, setType] = useState<WorkType>(kinds[0]), [picked, setTypes] = useState<WorkType[] | null>(null);
  const query = trpc.councilWork.words.useQuery({ term, tool, type }, still), d = query.data, utils = trpc.useUtils(), types = picked ?? d?.same ?? [];
  const save = trpc.councilWork.saveWords.useMutation({ onSuccess: () => { void utils.councilWork.manage.invalidate(); void utils.councilWork.home.invalidate(); toast.success("Saved. The toolkit now has your words."); close(); }, onError: failed });
  const preview = trpc.councilWork.previewWords.useMutation({ onSuccess: saveFile, onError: failed });
  return <WordsWindow key={type} title={`Edit "${toolOf(tool).title}"`} about={`For the term ${term}. The logo, colours and fonts stay as they are.`} source={d} error={query.error?.message} close={close} ready={types.length > 0} resetLabel="Start again from the portal's words"
    preview={{ busy: preview.isPending, run: (words) => preview.mutate({ term, tool, type, words }) }} save={{ busy: save.isPending, run: (words) => save.mutate({ term, tool, types, words }) }}
    top={(leave) => kinds.length > 1 && <div className="sm:max-w-xs"><label htmlFor="words-type" className="font-semibold">Start from the words for</label><select id="words-type" className={`${selectClass} mt-1`} value={type} onChange={(e) => { const t = e.target.value as WorkType; leave(() => { setTypes(null); setType(t); }); }}>{kinds.map((t) => <option key={t} value={t}>{KIND_FACTS[t].name}</option>)}</select></div>}
    note={d?.replaces && <p className="rounded-lg bg-amber-50 px-3 py-2 text-amber-900">Councils now get your uploaded file "{d.replaces}". These are the portal's own words; if you save them, they take its place.</p>}
    below={kinds.length > 1 && <fieldset><legend className="font-semibold">Save for</legend><div className="mt-1 grid gap-1 sm:grid-cols-2">{kinds.map((t) => <label key={t} className="flex items-center gap-2"><input type="checkbox" checked={types.includes(t)} onChange={(e) => setTypes(e.target.checked ? [...types, t] : types.filter((x) => x !== t))} />{KIND_FACTS[t].name}</label>)}</div></fieldset>} />;
}

/** A council's own version of a file. */
export function OwnWordsDialog({ tool, council, close }: { tool: ToolId; council: string; close: () => void }) {
  const query = trpc.councilWork.own.words.useQuery({ council, tool }, still), d = query.data, utils = trpc.useUtils();
  const save = trpc.councilWork.own.save.useMutation({ onSuccess: () => { void utils.councilWork.home.invalidate(); toast.success("Saved. Your toolkit now has this version."); close(); }, onError: failed });
  const preview = trpc.councilWork.own.preview.useMutation({ onSuccess: saveFile, onError: failed });
  return <WordsWindow title={`Edit "${toolOf(tool).title}"`} about={d ? `Only for ${d.council}, for the term ${d.term}. Other councils keep their files.` : "Only for this council."} source={d} error={query.error?.message} close={close} resetLabel="Start again from the national version"
    preview={{ busy: preview.isPending, run: (words) => preview.mutate({ council, tool, words }) }} save={{ busy: save.isPending, run: (words) => save.mutate({ council, tool, words }) }} />;
}

/** The plenary presentation of an assembly. */
export function PlenarySlidesDialog({ assembly, close }: { assembly: number; close: () => void }) {
  const query = trpc.plenarySlides.words.useQuery({ assembly }, still), d = query.data, utils = trpc.useUtils();
  const source = useMemo(() => d && { words: { slides: d.slides }, portal: { slides: d.portal }, pictures: d.pictures }, [d]);
  const save = trpc.plenarySlides.save.useMutation({ onSuccess: () => { void utils.plenarySlides.invalidate(); toast.success("Saved. Everyone in the plenary team now gets this version."); close(); }, onError: failed });
  const preview = trpc.plenarySlides.preview.useMutation({ onSuccess: saveFile, onError: failed });
  const only = (w: ToolWords) => ("slides" in w ? w.slides : []);
  return <WordsWindow title="Edit the plenary slides" about={d?.title ?? "For this assembly"} places={false} source={source} error={query.error?.message} close={close} resetLabel="Start again from the portal's slides"
    preview={{ busy: preview.isPending, run: (w) => preview.mutate({ assembly, slides: only(w) }) }} save={{ busy: save.isPending, run: (w) => d && save.mutate({ assembly, slides: only(w), version: d.version }) }} />;
}

/** One slide of the plenary presentation, such as the votes of a motion, while others work on other slides. */
export function PlenarySlideDialog({ assembly, index, close }: { assembly: number; index: number; close: () => void }) {
  const query = trpc.plenarySlides.words.useQuery({ assembly }, still), d = query.data, before = d?.slides[index], utils = trpc.useUtils(), [draft, setDraft] = useState<WordsSlide | null>(null), slide = draft ?? before;
  const save = trpc.plenarySlides.saveSlide.useMutation({ onSuccess: () => { void utils.plenarySlides.invalidate(); toast.success("Saved. Open screens follow in a few seconds."); close(); }, onError: failed });
  return (
    <Dialog open onOpenChange={(o) => { if (!o && (!draft || window.confirm("Leave without saving your changes?"))) close(); }}>
      <DialogContent className="flex max-h-[92vh] flex-col sm:max-w-3xl">
        <DialogHeader><DialogTitle>Edit slide {index + 1}</DialogTitle><DialogDescription>What stands in [brackets] is marked in yellow, for someone to fill in.</DialogDescription></DialogHeader>
        <div className="-mx-1 min-h-0 flex-1 overflow-y-auto px-1 text-sm text-[#1B355E]">
          {query.error && <p role="alert" className="text-red-700">{query.error.message}</p>}
          {!d && !query.error && <div className="h-64 animate-pulse rounded-xl bg-[#F3F8F6]" />}
          {d && !before && <p>This slide is no longer there.</p>}
          {slide && <SlideForm s={slide} what={`slide ${index + 1}`} pictures={d!.pictures} put={(v) => setDraft({ ...slide, ...v })} />}
        </div>
        <DialogFooter><Button className={primary} disabled={!draft || !before || save.isPending} onClick={() => draft && before && save.mutate({ assembly, index, before, slide: draft })}>{save.isPending ? "Saving" : "Save"}</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Tools({ what, i, last, move, remove }: { what: string; i: number; last: number; move: (by: 1 | -1) => void; remove: () => void }) {
  return (
    <span className="flex shrink-0">
      <Button size="icon" variant="ghost" className="h-7 w-7" disabled={i === 0} aria-label={`Move ${what} up`} onClick={() => move(-1)}><ArrowUp aria-hidden /></Button>
      <Button size="icon" variant="ghost" className="h-7 w-7" disabled={i === last} aria-label={`Move ${what} down`} onClick={() => move(1)}><ArrowDown aria-hidden /></Button>
      <Button size="icon" variant="ghost" className="h-7 w-7 text-red-700" aria-label={`Delete ${what}`} onClick={remove}><Trash2 aria-hidden /></Button>
    </span>
  );
}

type WordFile = Extract<ToolWords, { word: unknown }>["word"];
function Word({ w, set }: { w: WordFile; set: (w: WordFile) => void }) {
  const blocks = (b: WordsBlock[]) => set({ ...w, blocks: b }), [kind, setKind] = useState<WordsBlock["kind"]>("text");
  return (
    <div className="space-y-3">
      {w.heading !== false && <label className="block font-semibold">Title<Input className="mt-1 bg-white" value={w.title} maxLength={200} onChange={(e) => set({ ...w, title: e.target.value })} /></label>}
      {w.heading !== false && <label className="block font-semibold">Under the title<Textarea className={`mt-1 font-normal ${area}`} value={w.intro ?? ""} maxLength={1000} onChange={(e) => set({ ...w, intro: e.target.value })} /></label>}
      <ol className="space-y-2">{w.blocks.map((b, i) => { const what = `part ${i + 1}, ${KIND[b.kind].split(",")[0].toLowerCase()}`; return (
        <li key={i} className="rounded-lg border border-[#D9E4E1] p-2">
          <div className="mb-1 flex items-center justify-between gap-2"><span className={`text-xs font-semibold ${soft}`}>{KIND[b.kind]}</span><Tools what={what} i={i} last={w.blocks.length - 1} move={(by) => blocks(moved(w.blocks, i, by))} remove={() => blocks(without(w.blocks, i))} /></div>
          <Block b={b} label={`Words of ${what}`} set={(v) => blocks(replaced(w.blocks, i, v))} />
        </li>); })}</ol>
      <div className="flex flex-wrap items-center gap-2"><select aria-label="What to add" className={`${selectClass} sm:w-64`} value={kind} onChange={(e) => setKind(e.target.value as WordsBlock["kind"])}>{(Object.keys(KIND) as Array<WordsBlock["kind"]>).map((k) => <option key={k} value={k}>{KIND[k].split(",")[0]}</option>)}</select><Button variant="outline" onClick={() => blocks([...w.blocks, fresh(kind)])}><Plus aria-hidden />Add at the end</Button></div>
    </div>
  );
}

function Block({ b, label, set }: { b: WordsBlock; label: string; set: (b: WordsBlock) => void }) {
  switch (b.kind) {
    case "head": return <Input aria-label={label} className="bg-white font-semibold" value={b.text} onChange={(e) => set({ ...b, text: e.target.value })} />;
    case "text": case "note": return <Textarea aria-label={label} className={area} value={b.text} maxLength={6000} onChange={(e) => set({ ...b, text: e.target.value })} />;
    case "list": case "check": case "steps": return <Textarea aria-label={label} className={area} value={b.items.join("\n")} onChange={(e) => set({ ...b, items: e.target.value.split("\n") })} />;
    case "fill": return <Textarea aria-label={label} className={area} value={b.fields.join("\n")} onChange={(e) => set({ ...b, fields: e.target.value.split("\n") })} />;
    case "space": case "page": return null;
    case "table": {
      const rows = b.rows ?? [], cols = b.columns.length, put = (r: number, c: number, v: string) => set({ ...b, rows: replaced(rows, r, Array.from({ length: Math.max(cols, rows[r].length) }, (_, n) => (n === c ? v : rows[r][n] ?? ""))) });
      return (
        <div className="space-y-2">
          <div className="overflow-x-auto"><table className="w-full min-w-[36rem] border-separate border-spacing-1">
            <thead><tr>{b.columns.map(([l, w], c) => <th key={c} style={{ width: `${(w / b.columns.reduce((s, [, x]) => s + x, 0)) * 100}%` }}><Input aria-label={`${label}, name of column ${c + 1}`} className="bg-[#E7F4F0] font-semibold" value={l} maxLength={300} onChange={(e) => set({ ...b, columns: replaced(b.columns, c, [e.target.value, w]) })} /></th>)}<th className="w-8"><span className="sr-only">Delete</span></th></tr></thead>
            <tbody>{rows.map((row, r) => <tr key={r} className="align-top">{b.columns.map((_, c) => <td key={c}><Textarea aria-label={`${label}, row ${r + 1}, column ${c + 1}`} rows={1} className={`px-2 py-1 ${area}`} value={row[c] ?? ""} maxLength={2000} onChange={(e) => put(r, c, e.target.value)} /></td>)}<td><Button size="icon" variant="ghost" className="h-7 w-7 text-red-700" aria-label={`Delete row ${r + 1} of ${label}`} onClick={() => set({ ...b, rows: without(rows, r) })}><Trash2 aria-hidden /></Button></td></tr>)}</tbody>
          </table></div>
          <div className="flex flex-wrap items-center gap-3"><Button size="sm" variant="outline" onClick={() => set({ ...b, rows: [...rows, b.columns.map(() => "")] })}><Plus aria-hidden />Add a row</Button>
            <label className="flex items-center gap-2">Empty rows to write in<Input type="number" min={0} max={100} className="h-8 w-20 bg-white" value={b.empty ?? 0} onChange={(e) => set({ ...b, empty: Math.min(100, Math.max(0, Math.trunc(Number(e.target.value)) || 0)) })} /></label></div>
        </div>
      );
    }
  }
}

const MAX_SLIDES = 300;
const layoutOf = (s: WordsSlide): SlideLayout => s.layout ?? "cards";
function Slides({ list, pictures, set }: { list: WordsSlide[]; pictures: string[]; set: (s: WordsSlide[]) => void }) {
  const [open, setOpen] = useState<number | null>(null);
  const insert = (at: number, s: WordsSlide) => { set([...list.slice(0, at), s, ...list.slice(at)]); setOpen(at); }, full = list.length >= MAX_SLIDES;
  return (
    <div className="space-y-3">
      <p className={soft}>{list.length} slides. Press a slide to change it.</p>
      <ol className="space-y-2">{list.map((s, i) => { const what = `slide ${i + 1}`, shown = open === i; return (
        <li key={i} className={`rounded-lg border p-2 ${shown ? "border-[#138A73]" : "border-[#D9E4E1]"}`}>
          <div className="flex items-center justify-between gap-2"><button type="button" aria-expanded={shown} className="min-w-0 flex-1 truncate py-1 text-left" onClick={() => setOpen(shown ? null : i)}><strong>{i + 1}. {s.title}</strong> <span className={soft}>{[s.lead?.split("\n")[0].replaceAll("**", ""), SLIDE_LAYOUTS[layoutOf(s)].name].filter(Boolean).join(", ")}</span></button>
            <span className="flex shrink-0"><Button size="icon" variant="ghost" className="h-7 w-7" disabled={full} aria-label={`Copy ${what}`} title="Copy" onClick={() => insert(i + 1, s)}><Copy aria-hidden /></Button><Tools what={what} i={i} last={list.length - 1} move={(by) => { set(moved(list, i, by)); setOpen(shown ? i + by : null); }} remove={() => { set(without(list, i)); setOpen(null); }} /></span></div>
          {shown && <SlideForm s={s} what={what} pictures={pictures} put={(v) => set(replaced(list, i, { ...s, ...v }))} />}
          {shown && !full && <Button size="sm" variant="ghost" onClick={() => insert(i + 1, { title: "New slide", across: 2, cards: [["", ""], ["", ""]], look: s.look === "plenary" ? "white" : s.look, notes: "" })}><Plus aria-hidden />Add a slide after this one</Button>}
        </li>); })}</ol>
      {!full && <Button variant="outline" onClick={() => insert(list.length, { title: "New slide", across: 2, cards: [["", ""], ["", ""]], notes: "" })}><Plus aria-hidden />Add a slide at the end</Button>}
    </div>
  );
}

function SlideForm({ s, what, pictures, put }: { s: WordsSlide; what: string; pictures: string[]; put: (v: Partial<WordsSlide>) => void }) {
  const layout = layoutOf(s), { boxes, hint } = SLIDE_LAYOUTS[layout], cards = s.cards ?? [], id = useId(), names = ["qr", "map-pakistan", ...pictures], starts = BOX_PICTURES[layout];
  return (
    <div className="mt-2 space-y-3 border-t border-[#E7EFEC] pt-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <div><label htmlFor={`${id}l`} className="font-semibold">Layout</label><select id={`${id}l`} className={`${selectClass} mt-1`} value={layout} onChange={(e) => put({ layout: e.target.value as SlideLayout })}>{SLIDE_LAYOUT_IDS.map((l) => <option key={l} value={l}>{SLIDE_LAYOUTS[l].name}</option>)}</select></div>
        <div><label htmlFor={`${id}b`} className="font-semibold">Background</label><select id={`${id}b`} className={`${selectClass} mt-1`} value={s.look ?? ""} onChange={(e) => put({ look: (e.target.value || undefined) as WordsSlide["look"] })}><option value="">As usual for this layout</option>{SLIDE_LOOK_IDS.map((l) => <option key={l} value={l}>{SLIDE_LOOKS[l]}</option>)}</select></div>
        {SHOWS_PICTURE.includes(layout) && <div><label htmlFor={`${id}p`} className="font-semibold">Picture</label><select id={`${id}p`} className={`${selectClass} mt-1`} value={s.picture ?? ""} onChange={(e) => put({ picture: e.target.value || undefined })}><option value="">No picture</option>{s.picture && !names.includes(s.picture) && <option value={s.picture}>{s.picture} (not uploaded yet)</option>}{names.map((n) => <option key={n} value={n}>{n === "qr" ? "QR code of the membership form" : n === "map-pakistan" ? "Map of Pakistan" : n}</option>)}</select></div>}
        <label className="block font-semibold">Name in the contents (optional)<Input className="mt-1 bg-white font-normal" value={s.mark ?? ""} maxLength={60} onChange={(e) => put({ mark: e.target.value || undefined })} /></label>
      </div>
      <label className="block font-semibold">Title<Input className="mt-1 bg-white" value={s.title} maxLength={200} onChange={(e) => put({ title: e.target.value })} /></label>
      <label className="block font-semibold">Under the title<Textarea className={`mt-1 font-normal ${area}`} value={s.lead ?? ""} maxLength={1500} onChange={(e) => put({ lead: e.target.value || undefined })} /></label>
      {hint && <p className={soft}>{hint}{starts && ` Name the picture "${starts}-" and then the title of the box.`}</p>}
      {(boxes > 0 || cards.length > 0) && <div className="space-y-2"><p className="font-semibold">Boxes</p>{cards.map(([t, x], c) => (
        <div key={c} className="flex items-start gap-2"><div className="grid min-w-0 flex-1 gap-2 sm:grid-cols-[1fr_2fr]"><Input aria-label={`Title of box ${c + 1} on ${what}`} className="bg-white font-semibold" value={t} maxLength={150} onChange={(e) => put({ cards: replaced(cards, c, [e.target.value, x]) })} /><Textarea aria-label={`Text of box ${c + 1} on ${what}`} rows={1} className={area} value={x} maxLength={900} onChange={(e) => put({ cards: replaced(cards, c, [t, e.target.value]) })} /></div><Button size="icon" variant="ghost" className="h-7 w-7 shrink-0 text-red-700" aria-label={`Delete box ${c + 1} on ${what}`} onClick={() => put({ cards: without(cards, c) })}><Trash2 aria-hidden /></Button></div>))}
        {cards.length > boxes && <p className="text-amber-800">{boxes ? `This layout has room for ${boxes} boxes. Delete some or choose another layout.` : "This layout shows no boxes."}</p>}
        {cards.length < boxes && <Button size="sm" variant="outline" aria-label={`Add a box to ${what}`} onClick={() => put({ cards: [...cards, ["", ""]] })}><Plus aria-hidden />Add a box</Button>}</div>}
      {layout === "cards" && <div className="flex flex-wrap items-center gap-4"><label className="flex items-center gap-2">Boxes side by side<select className={`${selectClass} w-20`} value={s.across ?? 2} onChange={(e) => put({ across: Number(e.target.value) as 1 | 2 | 3 | 4 })}>{[1, 2, 3, 4].map((n) => <option key={n}>{n}</option>)}</select></label><label className="flex items-center gap-2"><input type="checkbox" checked={Boolean(s.numbered)} onChange={(e) => put({ numbered: e.target.checked || undefined })} />Number the boxes</label></div>}
      <label className="block font-semibold">What the speaker says<Textarea className={`mt-1 font-normal ${area}`} value={s.notes} maxLength={3000} onChange={(e) => put({ notes: e.target.value })} /></label>
    </div>
  );
}
