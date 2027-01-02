import { useEffect, useState } from "react";
import { ArrowDown, ArrowUp, Eye, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { toolOf, type ToolId } from "@shared/councilToolkit";
import { KIND_FACTS, type WorkType } from "@shared/councilWork";
import { PLACES, type Place, type ToolWords, type WordsBlock, type WordsSlide } from "@shared/toolkitWords";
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

/** Changes the words of one file, for the kinds of council that are ticked. The portal still fills in names and dates. */
export function ToolkitWordsDialog({ tool, term, kinds, close }: { tool: ToolId; term: string; kinds: WorkType[]; close: () => void }) {
  const [type, setType] = useState<WorkType>(kinds[0]), [words, setWords] = useState<ToolWords | null>(null), [types, setTypes] = useState<WorkType[]>([]), [changed, setChanged] = useState(false);
  const query = trpc.councilWork.words.useQuery({ term, tool, type }, { refetchOnWindowFocus: false, gcTime: 0, staleTime: Infinity }), d = query.data, utils = trpc.useUtils();
  useEffect(() => { if (d) { setWords(d.words); setTypes(d.same); setChanged(false); } }, [d]);
  const save = trpc.councilWork.saveWords.useMutation({ onSuccess: () => { void utils.councilWork.manage.invalidate(); void utils.councilWork.home.invalidate(); toast.success("Saved. The toolkit now has your words."); close(); }, onError: (e) => { toast.error(e.message); } });
  const preview = trpc.councilWork.previewWords.useMutation({ onSuccess: ({ name, mime, data }) => download(Uint8Array.from(atob(data), (c) => c.charCodeAt(0)), mime, name), onError: (e) => { toast.error(e.message); } });
  const change = (w: ToolWords) => { setWords(w); setChanged(true); };
  const leave = (then: () => void) => { if (!changed || window.confirm("Leave without saving your changes?")) then(); };
  return (
    <Dialog open onOpenChange={(o) => !o && leave(close)}>
      <DialogContent className="flex max-h-[92vh] flex-col sm:max-w-4xl">
        <DialogHeader><DialogTitle>Edit "{toolOf(tool).title}"</DialogTitle><DialogDescription>For the term {term}. The logo, colours and layout stay as they are.</DialogDescription></DialogHeader>
        <div className="-mx-1 min-h-0 flex-1 space-y-4 overflow-y-auto px-1 text-sm text-[#1B355E]">
          {kinds.length > 1 && <div className="sm:max-w-xs"><label htmlFor="words-type" className="font-semibold">Start from the words for</label><select id="words-type" className={`${selectClass} mt-1`} value={type} onChange={(e) => { const t = e.target.value as WorkType; leave(() => { setWords(null); setType(t); }); }}>{kinds.map((t) => <option key={t} value={t}>{KIND_FACTS[t].name}</option>)}</select></div>}
          <div className={`rounded-lg bg-[#F3F8F6] px-3 py-2 ${soft}`}><p>The portal fills these in for each council: {(Object.keys(PLACES) as Place[]).map((p, i) => <span key={p}>{i > 0 && ", "}<code className="font-semibold text-[#106E5B]">{`{${p}}`}</code> {PLACES[p]}</span>)}.</p><p>What stands in [brackets] is marked in yellow for the council to fill in.</p></div>
          {d?.replaces && <p className="rounded-lg bg-amber-50 px-3 py-2 text-amber-900">Councils now get your uploaded file "{d.replaces}". These are the portal's own words; if you save them, they take its place.</p>}
          {query.error && <p role="alert" className="text-red-700">{query.error.message}</p>}
          {!words && query.isLoading && <div className="h-64 animate-pulse rounded-xl bg-[#F3F8F6]" />}
          {words && ("slides" in words ? <Slides list={words.slides} set={(slides) => change({ slides })} /> : <Word w={words.word} set={(word) => change({ word })} />)}
          {words && kinds.length > 1 && <fieldset><legend className="font-semibold">Save for</legend><div className="mt-1 grid gap-1 sm:grid-cols-2">{kinds.map((t) => <label key={t} className="flex items-center gap-2"><input type="checkbox" checked={types.includes(t)} onChange={(e) => setTypes(e.target.checked ? [...types, t] : types.filter((x) => x !== t))} />{KIND_FACTS[t].name}</label>)}</div></fieldset>}
        </div>
        <DialogFooter className="flex-wrap gap-2">
          {d && words && <Button variant="ghost" onClick={() => { if (window.confirm("Put the portal's own words back here? Nothing is saved until you press Save.")) change(d.portal); }}>Start again from the portal's words</Button>}
          <Button variant="outline" disabled={!words || preview.isPending} onClick={() => words && preview.mutate({ term, tool, type, words: tidy(words) })}><Eye aria-hidden />{preview.isPending ? "Preparing" : "Download a preview"}</Button>
          <Button className={primary} disabled={!words || !changed || !types.length || save.isPending} onClick={() => words && save.mutate({ term, tool, types, words: tidy(words) })}>{save.isPending ? "Saving" : "Save"}</Button>
        </DialogFooter>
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

function Slides({ list, set }: { list: WordsSlide[]; set: (s: WordsSlide[]) => void }) {
  return (
    <div className="space-y-3">
      <ol className="space-y-3">{list.map((s, i) => { const cards = s.cards ?? [], put = (v: Partial<WordsSlide>) => set(replaced(list, i, { ...s, ...v })), what = `slide ${i + 1}`; return (
        <li key={i} className="space-y-2 rounded-lg border border-[#D9E4E1] p-3">
          <div className="flex items-center justify-between gap-2"><span className="font-bold">Slide {i + 1}{s.cover ? " (full colour)" : ""}</span><Tools what={what} i={i} last={list.length - 1} move={(by) => set(moved(list, i, by))} remove={() => set(without(list, i))} /></div>
          <label className="block font-semibold">Title<Input className="mt-1 bg-white" value={s.title} maxLength={200} onChange={(e) => put({ title: e.target.value })} /></label>
          <label className="block font-semibold">Under the title<Textarea className={`mt-1 font-normal ${area}`} value={s.lead ?? ""} maxLength={600} onChange={(e) => put({ lead: e.target.value || undefined })} /></label>
          {!s.cover && <div className="space-y-2"><p className="font-semibold">Boxes</p>{cards.map(([t, x], c) => (
            <div key={c} className="flex items-start gap-2"><div className="grid min-w-0 flex-1 gap-2 sm:grid-cols-[1fr_2fr]"><Input aria-label={`Title of box ${c + 1} on ${what}`} className="bg-white font-semibold" value={t} maxLength={150} onChange={(e) => put({ cards: replaced(cards, c, [e.target.value, x]) })} /><Textarea aria-label={`Text of box ${c + 1} on ${what}`} rows={1} className={area} value={x} maxLength={400} onChange={(e) => put({ cards: replaced(cards, c, [t, e.target.value]) })} /></div><Button size="icon" variant="ghost" className="h-7 w-7 shrink-0 text-red-700" aria-label={`Delete box ${c + 1} on ${what}`} onClick={() => put({ cards: without(cards, c) })}><Trash2 aria-hidden /></Button></div>))}
            {cards.length < 8 && <Button size="sm" variant="outline" aria-label={`Add a box to ${what}`} onClick={() => put({ cards: [...cards, ["", ""]] })}><Plus aria-hidden />Add a box</Button>}</div>}
          <label className="block font-semibold">What the speaker says<Textarea className={`mt-1 font-normal ${area}`} value={s.notes} maxLength={3000} onChange={(e) => put({ notes: e.target.value })} /></label>
        </li>); })}</ol>
      {list.length < 40 && <Button variant="outline" onClick={() => set([...list, { title: "New slide", across: 2, cards: [["", ""], ["", ""]], notes: "" }])}><Plus aria-hidden />Add a slide</Button>}
    </div>
  );
}
