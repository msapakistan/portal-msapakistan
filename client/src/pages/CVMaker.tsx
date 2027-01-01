import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowDown, ArrowUp, BadgeCheck, Check, ChevronDown, Circle, Copy, Download, Eye, EyeOff, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import type { inferRouterOutputs } from "@trpc/server";
import {
  ACCENTS, byDate, CV_PRESETS, CV_SECTIONS, CV_TEMPLATES, cvSchema, cvScore, cvTips, emptyEntry, LANGUAGE_LEVELS, showPeriod, UNDATED,
  type Cv, type CvEntry, type CvPreset, type CvSectionId, type CvTemplate,
} from "@shared/cv";
import type { AppRouter } from "../../../server/routers";
import LetterPreview from "@/components/LetterPreview";
import { PageHeader } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { download } from "@/lib/letterFiles";
import { trpc } from "@/lib/trpc";

type Data = inferRouterOutputs<AppRouter>["cvMaker"]["open"];
type Saved = Data["cvs"][number];
const primary = "bg-[#138A73] text-white hover:bg-[#106E5B]";
const box = "rounded-xl border border-[#D9E4E1] bg-white p-5";
const selectClass = "h-9 w-full rounded-md border border-input bg-white px-2 text-sm";
const onError = (e: { message: string }) => toast.error(e.message);
const newId = () => Math.random().toString(36).slice(2, 12);
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** The member's CVs: several versions, filled from their MSA-Pakistan record, with a live PDF beside the form. */
export default function CVMaker() {
  const query = trpc.cvMaker.open.useQuery(undefined, { refetchOnWindowFocus: false, refetchOnReconnect: false, retry: false });
  const [id, setId] = useState<number | null>(null);
  const d = query.data;
  const current = d?.cvs.find((c) => c.id === id) ?? d?.cvs[0];
  return (
    <div className="mx-auto max-w-7xl space-y-5 px-4 py-8 sm:px-6">
      <PageHeader title="CV Builder" description="Keep a CV for each purpose. What you did in MSA-Pakistan comes from your record; add the rest yourself." />
      {query.error && <p role="alert" className="text-sm text-red-700">{query.error.message}</p>}
      {query.isLoading && <div className="h-96 animate-pulse rounded-xl bg-white" />}
      {d && current && <Builder key={current.id} saved={current} data={d} onOpen={setId} />}
    </div>
  );
}

function Builder({ saved, data, onOpen }: { saved: Saved; data: Data; onOpen: (id: number) => void }) {
  const utils = trpc.useUtils();
  const [cv, setCv] = useState<Cv>(() => { const { id: _id, updatedAt: _at, ...rest } = saved; return rest; });
  const [pdf, setPdf] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const [creating, setCreating] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [side, setSide] = useState<"edit" | "preview">("edit");
  const change = useCallback((fn: (cv: Cv) => Cv) => { setCv(fn); setDirty(true); }, []);

  const keep = (next: Cv) => utils.cvMaker.open.setData(undefined, (old) => old && { ...old, cvs: old.cvs.map((c) => (c.id === saved.id ? { ...c, ...next } : c)) });
  const latest = useRef(cv);
  latest.current = cv;
  const save = trpc.cvMaker.save.useMutation({ onSuccess: (_r, v) => { keep(v.cv); if (v.cv === latest.current) setDirty(false); } });
  const draw = trpc.cvMaker.draw.useMutation({ onSuccess: setPdf });
  const remove = trpc.cvMaker.remove.useMutation({ onSuccess: async () => { toast.success("CV deleted."); const rest = data.cvs.find((c) => c.id !== saved.id)!; utils.cvMaker.open.setData(undefined, (old) => old && { ...old, cvs: old.cvs.filter((c) => c.id !== saved.id) }); onOpen(rest.id); }, onError });
  const problem = useMemo(() => cvSchema.safeParse(cv).error?.issues[0]?.message ?? null, [cv]);

  // Saved and drawn a moment after the last change.
  useEffect(() => {
    if (problem) return;
    const timer = setTimeout(() => { draw.mutate({ cv }); if (dirty) save.mutate({ id: saved.id, cv }); }, pdf ? 900 : 0);
    return () => clearTimeout(timer);
  }, [cv, problem]);
  const pending = useRef(false);
  pending.current = dirty && !problem;
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => { if (pending.current) e.preventDefault(); };
    window.addEventListener("beforeunload", warn);
    return () => { window.removeEventListener("beforeunload", warn); if (pending.current) { keep(latest.current); save.mutate({ id: saved.id, cv: latest.current }); } };
  }, []);

  const setSection = (id: CvSectionId, fn: (s: Cv["sections"][number]) => Cv["sections"][number]) => change((c) => ({ ...c, sections: c.sections.map((s) => (s.id === id ? fn(s) : s)) }));
  const move = (i: number, by: number) => change((c) => { const s = [...c.sections]; [s[i], s[i + by]] = [s[i + by], s[i]]; return { ...c, sections: s }; });
  const have = new Set(cv.sections.flatMap((s) => s.entries.map((e) => e.record)).filter(Boolean));
  const missing = data.fromRecord.filter((l) => !have.has(l.entry.record));
  const addLines = (lines: typeof missing) => change((c) => ({ ...c, sections: c.sections.map((s) => ({ ...s, entries: [...s.entries, ...lines.filter((l) => l.section === s.id).map((l) => ({ ...l.entry, id: newId() }))].slice(0, 80) })) }));
  const getPdf = async () => {
    try {
      const file = await draw.mutateAsync({ cv });
      download(Uint8Array.from(atob(file), (ch) => ch.charCodeAt(0)), "application/pdf", `${cv.person.name.replace(/[\\/:*?"<>|]/g, "").trim() || "My"} CV.pdf`);
    } catch (e) { toast.error((e as Error).message); }
  };
  const score = cvScore(cv);

  return (
    <>
      <div className={`${box} flex flex-wrap items-center gap-3`}>
        <label className="min-w-52 flex-1 text-sm sm:max-w-xs"><span className="sr-only">Which CV</span>
          <select className={selectClass} value={saved.id} onChange={(e) => onOpen(Number(e.target.value))}>{data.cvs.map((c) => <option key={c.id} value={c.id}>{c.id === saved.id ? cv.name : c.name}</option>)}</select>
        </label>
        <Button variant="outline" size="sm" onClick={() => setCreating(true)}><Copy className="mr-1.5 h-4 w-4" aria-hidden /> New version</Button>
        {data.cvs.length > 1 && <Button variant="ghost" size="sm" className="text-red-700" disabled={remove.isPending} onClick={() => (deleting ? remove.mutate({ id: saved.id }) : setDeleting(true))} onBlur={() => setDeleting(false)}>{deleting ? "Delete this CV?" : "Delete"}</Button>}
        <p role="status" className={`text-sm ${problem || save.error ? "text-red-700" : "text-[#5D7086]"}`}>{problem ? `Not saved: ${problem}` : save.error ? `Not saved: ${save.error.message}` : dirty || save.isPending ? "Saving…" : "Saved"}</p>
        <Button className={`${primary} ml-auto`} disabled={Boolean(problem)} onClick={getPdf}><Download className="mr-1.5 h-4 w-4" aria-hidden /> Download PDF</Button>
      </div>

      <div className="grid grid-cols-2 gap-2 lg:hidden" role="group" aria-label="View">
        {(["edit", "preview"] as const).map((s) => <Button key={s} variant="outline" aria-pressed={side === s} className={side === s ? "border-[#138A73] bg-[#E7F4F0]" : ""} onClick={() => setSide(s)}>{s === "edit" ? "Edit" : "Preview"}</Button>)}
      </div>

      <div className="grid grid-cols-[minmax(0,1fr)] gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:items-start">
        <div className={`space-y-4 ${side === "edit" ? "" : "hidden lg:block"}`}>
          {missing.length > 0 && <FromRecord lines={missing} onAdd={addLines} />}
          <Design cv={cv} change={change} hasPhoto={data.hasPhoto} />
          <Person cv={cv} change={change} />
          <section className={box}>
            <Label htmlFor="cv-summary" className="text-base font-bold text-[#1B355E]">Summary</Label>
            <p className="mb-2 text-sm text-[#5D7086]">Two to four sentences about you and what you are applying for.</p>
            <Textarea id="cv-summary" rows={4} maxLength={1500} value={cv.summary} onChange={(e) => change((c) => ({ ...c, summary: e.target.value }))} placeholder="Final-year medical student with a strong interest in public health. Led a team of 12 in a screening campaign for 900 people. Applying for an elective in internal medicine." />
          </section>
          {cv.sections.map((s, i) => (
            <Section key={s.id} section={s} first={i === 0} last={i === cv.sections.length - 1} onMove={(by) => move(i, by)} onChange={(fn) => setSection(s.id, fn)} />
          ))}
        </div>
        <div className={`space-y-4 lg:sticky lg:top-6 ${side === "preview" ? "" : "hidden lg:block"}`}>
          <details className={box} >
            <summary className="flex cursor-pointer items-center gap-3">
              <span className="font-bold text-[#1B355E]">{score}% complete</span>
              <span className="h-2 flex-1 overflow-hidden rounded-full bg-[#E7EFEC]"><span className="block h-full rounded-full bg-[#138A73]" style={{ width: `${score}%` }} /></span>
              <span className="text-sm font-semibold text-[#106E5B] underline">Advice</span>
            </summary>
            <ul className="mt-3 space-y-2 text-sm">
              {cvTips(cv).map((t) => <li key={t.text} className={`flex gap-2 ${t.done ? "text-[#5D7086]" : "text-[#1B355E]"}`}>{t.done ? <Check className="mt-0.5 h-4 w-4 shrink-0 text-[#138A73]" aria-label="Done" /> : <Circle className="mt-0.5 h-4 w-4 shrink-0 text-[#9AA5B1]" aria-label="To do" />}{t.text}</li>)}
            </ul>
          </details>
          <div className="lg:max-h-[calc(100vh-9rem)] lg:overflow-y-auto"><LetterPreview pdf={pdf} busy={draw.isPending} label="CV" allPages /></div>
          {draw.error && <p role="alert" className="text-sm text-red-700">{draw.error.message}</p>}
        </div>
      </div>
      {creating && <NewVersion from={saved.id} onClose={() => setCreating(false)} before={() => (pending.current ? save.mutateAsync({ id: saved.id, cv }) : Promise.resolve())} onCreated={(row) => { utils.cvMaker.open.setData(undefined, (old) => old && { ...old, cvs: [...old.cvs, row] }); setCreating(false); onOpen(row.id); }} />}
    </>
  );
}

function NewVersion({ from, before, onClose, onCreated }: { from: number; before: () => Promise<unknown>; onClose: () => void; onCreated: (row: Saved) => void }) {
  const [preset, setPreset] = useState<CvPreset>("residency");
  const [name, setName] = useState("");
  const create = trpc.cvMaker.create.useMutation({ onSuccess: onCreated, onError });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader><DialogTitle>New version</DialogTitle><DialogDescription>It starts as a copy of this CV, arranged for its purpose. You can change everything afterwards.</DialogDescription></DialogHeader>
        <form className="space-y-4" onSubmit={async (e) => { e.preventDefault(); try { await before(); } catch { return; } create.mutate({ from, preset, name: name.trim() || CV_PRESETS[preset].label }); }}>
          <fieldset className="space-y-2"><legend className="sr-only">Purpose</legend>
            {(Object.keys(CV_PRESETS) as CvPreset[]).map((p) => (
              <label key={p} className={`flex cursor-pointer gap-3 rounded-lg border p-3 text-sm ${p === preset ? "border-[#138A73] bg-[#E7F4F0]" : "border-[#D9E4E1]"}`}>
                <input type="radio" name="preset" checked={p === preset} onChange={() => setPreset(p)} className="mt-0.5 accent-[#138A73]" />
                <span><span className="block font-semibold text-[#1B355E]">{CV_PRESETS[p].label}</span><span className="text-[#5D7086]">{CV_PRESETS[p].about}</span></span>
              </label>
            ))}
          </fieldset>
          <div className="space-y-1"><Label htmlFor="cv-new-name">Name, only for you</Label><Input id="cv-new-name" value={name} maxLength={80} placeholder={CV_PRESETS[preset].label} onChange={(e) => setName(e.target.value)} /></div>
          <div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={onClose}>Cancel</Button><Button type="submit" className={primary} disabled={create.isPending}>{create.isPending ? "Creating…" : "Create"}</Button></div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function FromRecord({ lines, onAdd }: { lines: Data["fromRecord"]; onAdd: (lines: Data["fromRecord"]) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <section className="rounded-xl border border-[#BFE3D7] bg-[#F1FAF7] p-4">
      <div className="flex flex-wrap items-center gap-3">
        <p className="min-w-0 flex-1 basis-60 text-sm text-[#1B355E]"><strong>{lines.length} {lines.length === 1 ? "line" : "lines"}</strong> of your MSA-Pakistan record {lines.length === 1 ? "is" : "are"} not in this CV.</p>
        <Button size="sm" variant="outline" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? "Hide" : "Choose"}</Button>
        <Button size="sm" className={primary} onClick={() => onAdd(lines)}>Add all</Button>
      </div>
      {open && <ul className="mt-3 max-h-64 divide-y divide-[#D7EBE4] overflow-y-auto">{lines.map((l) => <li key={l.entry.record} className="flex items-center justify-between gap-3 py-2 text-sm"><span className="min-w-0"><span className="font-semibold text-[#1B355E]">{l.entry.title}</span><span className="block text-xs text-[#5D7086]">{[CV_SECTIONS[l.section].label, l.entry.org, showPeriod(l.entry)].filter(Boolean).join(", ")}</span></span><Button size="sm" variant="outline" onClick={() => onAdd([l])}>Add</Button></li>)}</ul>}
    </section>
  );
}

type Change = (fn: (cv: Cv) => Cv) => void;

function Design({ cv, change, hasPhoto }: { cv: Cv; change: Change; hasPhoto: boolean }) {
  return (
    <section className={`${box} space-y-4`}>
      <h2 className="font-bold text-[#1B355E]">Design</h2>
      <div className="grid gap-2 sm:grid-cols-2" role="group" aria-label="Template">
        {(Object.keys(CV_TEMPLATES) as CvTemplate[]).map((t) => (
          <button key={t} type="button" aria-pressed={cv.template === t} onClick={() => change((c) => ({ ...c, template: t }))} className={`rounded-lg border p-3 text-left text-sm ${cv.template === t ? "border-[#138A73] bg-[#E7F4F0]" : "border-[#D9E4E1] hover:bg-[#F6F9F8]"}`}>
            <span className="block font-semibold text-[#1B355E]">{CV_TEMPLATES[t].label}</span><span className="text-xs text-[#5D7086]">{CV_TEMPLATES[t].about}</span>
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-end gap-x-6 gap-y-3">
        {cv.template !== "classic" && (
          <div role="group" aria-label="Colour"><span className="mb-1 block text-sm font-medium">Colour</span>
            <div className="flex gap-2">{ACCENTS.map((a) => <button key={a} type="button" aria-label={`Colour ${a}`} aria-pressed={cv.accent === a} className={`h-8 w-8 rounded-full border-2 ${cv.accent === a ? "border-[#1B355E] ring-2 ring-[#BFE3D7]" : "border-white shadow"}`} style={{ background: a }} onClick={() => change((c) => ({ ...c, accent: a }))} />)}</div>
          </div>
        )}
        <div className="space-y-1"><Label htmlFor="cv-paper">Paper</Label><select id="cv-paper" className={selectClass} value={cv.paper} onChange={(e) => change((c) => ({ ...c, paper: e.target.value as Cv["paper"] }))}><option value="A4">A4</option><option value="LETTER">US Letter</option></select></div>
        <div className="min-w-44 flex-1 space-y-1"><Label htmlFor="cv-name">Name of this CV, only for you</Label><Input id="cv-name" value={cv.name} maxLength={80} onChange={(e) => change((c) => ({ ...c, name: e.target.value }))} /></div>
      </div>
      <div>
        <label className="flex items-center gap-2 text-sm text-[#1B355E]"><Checkbox checked={cv.photo} disabled={!hasPhoto} onCheckedChange={(v) => change((c) => ({ ...c, photo: v === true }))} /> Show my profile photo</label>
        <p className="mt-1 text-xs text-[#5D7086]">{hasPhoto ? "Leave it off for the USA, Canada and the UK. Some European countries expect one." : "Add a photo on your dashboard first."}</p>
      </div>
    </section>
  );
}

function Person({ cv, change }: { cv: Cv; change: Change }) {
  const set = (patch: Partial<Cv["person"]>) => change((c) => ({ ...c, person: { ...c.person, ...patch } }));
  const field = (key: "name" | "headline" | "email" | "phone" | "place", label: string, max: number, placeholder = "", wide = false) => (
    <div className={`space-y-1 ${wide ? "sm:col-span-2" : ""}`}><Label htmlFor={`cv-p-${key}`}>{label}</Label><Input id={`cv-p-${key}`} value={cv.person[key]} maxLength={max} placeholder={placeholder} onChange={(e) => set({ [key]: e.target.value })} /></div>
  );
  const links = cv.person.links;
  return (
    <section className={`${box} space-y-3`}>
      <h2 className="font-bold text-[#1B355E]">Personal details</h2>
      <div className="grid gap-3 sm:grid-cols-2">
        {field("name", "Full name", 120, "", true)}
        {field("headline", "Headline", 160, "Final-year medical student", true)}
        {field("email", "Email", 200)}
        {field("phone", "Phone", 40, "+92 300 1234567")}
        {field("place", "City and country", 120, "Lahore, Pakistan", true)}
      </div>
      {links.map((l, i) => (
        <div key={i} className="flex items-center gap-2">
          <Input aria-label={`Link ${i + 1} text`} className="w-36" placeholder="LinkedIn" maxLength={60} value={l.label} onChange={(e) => set({ links: links.map((x, n) => (n === i ? { ...x, label: e.target.value } : x)) })} />
          <Input aria-label={`Link ${i + 1} address`} type="url" placeholder="https://" maxLength={500} value={l.url} onChange={(e) => set({ links: links.map((x, n) => (n === i ? { ...x, url: e.target.value } : x)) })} />
          <Button type="button" size="icon" variant="ghost" aria-label={`Remove link ${i + 1}`} onClick={() => set({ links: links.filter((_, n) => n !== i) })}><Trash2 className="h-4 w-4 text-red-700" /></Button>
        </div>
      ))}
      {links.length < 6 && <Button type="button" size="sm" variant="outline" onClick={() => set({ links: [...links, { label: "", url: "" }] })}><Plus className="mr-1 h-4 w-4" aria-hidden /> Add a link, such as LinkedIn or ORCID</Button>}
    </section>
  );
}

type SectionData = Cv["sections"][number];

function Section({ section: s, first, last, onMove, onChange }: { section: SectionData; first: boolean; last: boolean; onMove: (by: number) => void; onChange: (fn: (s: SectionData) => SectionData) => void }) {
  const info = CV_SECTIONS[s.id];
  const [open, setOpen] = useState<string | null>(null);
  const [show, setShow] = useState(false);
  const shown = UNDATED.includes(s.id) ? s.entries : [...s.entries].sort(byDate);
  // While one is being written it stays where it is.
  const rows = open ? s.entries : shown;
  const add = () => { const e = emptyEntry(newId()); onChange((x) => ({ ...x, entries: [...x.entries, e] })); setOpen(e.id); setShow(true); };
  const icon = "h-8 w-8";
  return (
    <section className={`${box} ${s.hidden ? "opacity-70" : ""}`}>
      <div className="flex items-center gap-1">
        <h2 className="min-w-0 flex-1"><button type="button" aria-expanded={show} className="flex w-full items-center gap-2 text-left font-bold text-[#1B355E]" onClick={() => setShow(!show)}><ChevronDown className={`h-4 w-4 shrink-0 transition-transform ${show ? "" : "-rotate-90"}`} aria-hidden />{info.label}<span className="text-sm font-normal text-[#5D7086]">{s.hidden ? "hidden" : s.entries.length || "empty"}</span></button></h2>
        <Button size="icon" variant="ghost" className={icon} disabled={first} aria-label={`Move ${info.label} up`} onClick={() => onMove(-1)}><ArrowUp className="h-4 w-4" /></Button>
        <Button size="icon" variant="ghost" className={icon} disabled={last} aria-label={`Move ${info.label} down`} onClick={() => onMove(1)}><ArrowDown className="h-4 w-4" /></Button>
        <Button size="icon" variant="ghost" className={icon} aria-label={s.hidden ? `Show ${info.label} in the CV` : `Hide ${info.label} from the CV`} onClick={() => onChange((x) => ({ ...x, hidden: !x.hidden }))}>{s.hidden ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}</Button>
        <Button size="icon" variant="ghost" className={icon} disabled={s.entries.length >= 80} aria-label={`Add to ${info.label}`} onClick={add}><Plus className="h-4 w-4 text-[#106E5B]" /></Button>
      </div>
      {show && (
        <div className="mt-3 space-y-2">
          {rows.map((e) => open === e.id
            ? <EntryForm key={e.id} section={s.id} entry={e} onChange={(next) => onChange((x) => ({ ...x, entries: x.entries.map((o) => (o.id === e.id ? next : o)) }))} onDone={() => { if (!e.title.trim()) onChange((x) => ({ ...x, entries: x.entries.filter((o) => o.id !== e.id) })); setOpen(null); }} onRemove={() => { onChange((x) => ({ ...x, entries: x.entries.filter((o) => o.id !== e.id) })); setOpen(null); }} />
            : e.record ? (
              <div key={e.id} className="flex items-start gap-3 rounded-lg border border-[#BFE3D7] bg-[#F1FAF7] px-3 py-2 text-sm">
                <span className="min-w-0 flex-1"><span className="font-semibold text-[#1B355E]">{e.title}</span><BadgeCheck className="ml-1 inline h-4 w-4 text-[#138A73]" aria-label="From your MSA-Pakistan record" /><span className="block break-words text-xs text-[#5D7086]">{[e.org, showPeriod(e)].filter(Boolean).join(", ")}</span></span>
                <Button type="button" size="sm" variant="ghost" className="h-7 text-red-700" aria-label={`Remove ${e.title} from this CV`} onClick={() => onChange((x) => ({ ...x, entries: x.entries.filter((o) => o.id !== e.id) }))}>Remove</Button>
              </div>
            ) : (
              <button key={e.id} type="button" onClick={() => setOpen(e.id)} className="flex w-full items-start justify-between gap-3 rounded-lg border border-[#E7EFEC] px-3 py-2 text-left text-sm hover:bg-[#F6F9F8]">
                <span className="min-w-0"><span className="font-semibold text-[#1B355E]">{e.title || "Untitled"}</span><span className="block break-words text-xs text-[#5D7086]">{[e.org, e.place].filter(Boolean).join(", ") || (UNDATED.includes(s.id) ? e.details.slice(0, 100) : "")}</span></span>
                <span className="shrink-0 text-xs text-[#5D7086]">{showPeriod(e)}</span>
              </button>
            ))}
          {s.entries.some((e) => e.record) && <p className="text-xs text-[#5D7086]">Lines with a tick come from your MSA-Pakistan record. You can remove them and add them again. To correct one, ask the National Office.</p>}
          {!s.entries.length && <Button size="sm" variant="outline" onClick={add}><Plus className="mr-1 h-4 w-4" aria-hidden /> Add</Button>}
        </div>
      )}
    </section>
  );
}

function When({ id, label, value, disabled, onChange }: { id: string; label: string; value: string; disabled?: boolean; onChange: (v: string) => void }) {
  const [year, setYear] = useState(value.slice(0, 4)), [month, setMonth] = useState(value.slice(5));
  const set = (y: string, m: string) => { setYear(y); setMonth(m); if (!y || /^(19|20)\d{2}$/.test(y)) onChange(y ? (m ? `${y}-${m}` : y) : ""); };
  return (
    <div className="space-y-1"><Label htmlFor={id}>{label}</Label>
      <div className="flex gap-2">
        <select aria-label={`${label}, month`} className={selectClass} disabled={disabled} value={month} onChange={(e) => set(year, e.target.value)}><option value="">Month</option>{MONTHS.map((m, i) => <option key={m} value={String(i + 1).padStart(2, "0")}>{m}</option>)}</select>
        <Input id={id} inputMode="numeric" placeholder="Year" maxLength={4} className="h-9 w-20" disabled={disabled} value={year} onChange={(e) => set(e.target.value.replace(/\D/g, ""), month)} />
      </div>
    </div>
  );
}

function EntryForm({ section, entry: e, onChange, onDone, onRemove }: { section: CvSectionId; entry: CvEntry; onChange: (e: CvEntry) => void; onDone: () => void; onRemove: () => void }) {
  const info = CV_SECTIONS[section];
  const set = (patch: Partial<CvEntry>) => onChange({ ...e, ...patch });
  const dated = !UNDATED.includes(section);
  const key = `cv-e-${e.id}`;
  return (
    <div className="space-y-3 rounded-lg border border-[#138A73] bg-[#FBFDFC] p-4">
      <div className="space-y-1"><Label htmlFor={`${key}-t`}>{info.title}</Label>{section === "publications" ? <Textarea id={`${key}-t`} autoFocus rows={2} maxLength={600} value={e.title} onChange={(x) => set({ title: x.target.value.replace(/\n/g, " ") })} /> : <Input id={`${key}-t`} autoFocus maxLength={600} value={e.title} onChange={(x) => set({ title: x.target.value })} />}</div>
      {section === "languages" ? (
        <div className="space-y-1"><Label htmlFor={`${key}-o`}>Level</Label><select id={`${key}-o`} className={selectClass} value={e.org} onChange={(x) => set({ org: x.target.value })}><option value="">Choose a level</option>{LANGUAGE_LEVELS.map((l) => <option key={l}>{l}</option>)}</select></div>
      ) : info.org && (
        <div className="grid gap-3 sm:grid-cols-[2fr_1fr]">
          <div className="space-y-1"><Label htmlFor={`${key}-o`}>{info.org}</Label><Input id={`${key}-o`} maxLength={300} value={e.org} onChange={(x) => set({ org: x.target.value })} /></div>
          <div className="space-y-1"><Label htmlFor={`${key}-p`}>City, country</Label><Input id={`${key}-p`} maxLength={120} value={e.place} onChange={(x) => set({ place: x.target.value })} /></div>
        </div>
      )}
      {dated && (
        <>
          <div className="grid gap-3 sm:grid-cols-2"><When id={`${key}-f`} label="From" value={e.from} onChange={(from) => set({ from })} /><When id={`${key}-u`} label="To" value={e.to} disabled={e.current} onChange={(to) => set({ to })} /></div>
          <label className="flex items-center gap-2 text-sm text-[#1B355E]"><Checkbox checked={e.current} onCheckedChange={(v) => set({ current: v === true })} /> Still going on</label>
        </>
      )}
      {info.details && <div className="space-y-1"><Label htmlFor={`${key}-d`}>{info.details}</Label><Textarea id={`${key}-d`} rows={section === "skills" ? 2 : 4} maxLength={3000} value={e.details} onChange={(x) => set({ details: x.target.value })} /></div>}
      {dated && <div className="space-y-1"><Label htmlFor={`${key}-l`}>Link, such as a DOI or certificate</Label><Input id={`${key}-l`} type="url" placeholder="https://" maxLength={500} value={e.link} onChange={(x) => set({ link: x.target.value })} /></div>}
      <div className="flex justify-between"><Button type="button" size="sm" variant="ghost" className="text-red-700" onClick={onRemove}>Remove</Button><Button type="button" size="sm" className={primary} onClick={onDone}>Done</Button></div>
    </div>
  );
}
