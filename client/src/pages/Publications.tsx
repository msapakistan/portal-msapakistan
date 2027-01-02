import { useState } from "react";
import { Eye, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import type { inferRouterOutputs } from "@trpc/server";
import { DOCUMENT_KINDS, KIND_IDS, MAX_MESSAGES, ownDocument, PAGE_SETS, publicationSettings, termPages, type DocumentKind, type PageSet } from "@shared/publications";
import type { AppRouter } from "../../../server/routers";
import { PageHeader } from "@/components/PageHeader";
import { Field, primary, selectClass } from "@/components/registry/parts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { openDataUrl } from "@/lib/letterFiles";
import { trpc } from "@/lib/trpc";

type Home = inferRouterOutputs<AppRouter>["publications"]["home"];
const card = "rounded-xl border border-[#D9E4E1] bg-white p-5 space-y-4", soft = "text-[#5D7086]";
const failed = (e: unknown) => { toast.error((e as Error).message); };

/** What is printed before and after the bylaws, reports and other publications. */
export default function Publications() {
  const [term, setTerm] = useState<string | null>(null), q = trpc.publications.home.useQuery({ term }, { retry: false }), d = q.data;
  return (
    <div className="space-y-5 py-6 text-sm text-[#1B355E]">
      <PageHeader title="Title Pages and Publications" description="The title page, team, messages, publication details, disclaimer and back page of our documents." />
      {q.error && <p role="alert" className="text-red-700">{q.error.message}</p>}
      {!d && !q.error && <div className="h-96 animate-pulse rounded-xl bg-white" />}
      {d && <><TermPart key={`t${d.term}`} d={d} onTerm={setTerm} /><Settings d={d} /><Own d={d} /></>}
    </div>
  );
}

function TermPart({ d, onTerm }: { d: Home; onTerm: (t: string) => void }) {
  const utils = trpc.useUtils(), [f, setF] = useState(d.pages);
  const save = trpc.publications.saveTerm.useMutation({ onSuccess: () => { toast.success("Saved."); void utils.publications.invalidate(); }, onError: failed });
  const change = (i: number, part: Partial<Home["pages"]["messages"][number]>) => setF({ ...f, messages: f.messages.map((m, n) => (n === i ? { ...m, ...part, ...(part.text !== undefined && part.text !== m.text ? { agreed: false } : {}) } : m)) });
  return (
    <form className={card} onSubmit={(e) => { e.preventDefault(); const ready = termPages.safeParse(f); if (!ready.success) return void toast.error(ready.error.issues[0].message); save.mutate({ ...ready.data, term: d.term }); }}>
      <div className="flex flex-wrap items-end justify-between gap-3"><div><h2 className="text-base font-bold">Team and messages</h2><p className={soft}>{d.team.length ? `The team page takes its names from the National Officials list: ${d.team.map((g) => `${g.title} ${g.count}`).join(", ")}.` : "No national officials are on the list for this term, so the team page is left out. Import them under National Officials."}</p></div><div className="w-36"><Field id="pb-term" label="Term"><select id="pb-term" className={selectClass} value={d.term} onChange={(e) => onTerm(e.target.value)}>{d.terms.map((t) => <option key={t}>{t}</option>)}</select></Field></div></div>
      <Field id="pb-credits" label="Credits, one line for each, such as Editor: Name"><Textarea id="pb-credits" rows={3} maxLength={2000} value={f.credits} onChange={(e) => setF({ ...f, credits: e.target.value })} /></Field>
      <p className={soft}>The messages of the President and the VPA in activity reports are written on the Activity Report page. Write messages for the other documents here.</p>
      {f.messages.map((m, i) => (
        <fieldset key={i} className="grid gap-3 rounded-lg border border-[#D9E4E1] p-4 sm:grid-cols-2">
          <legend className="px-1 font-bold">Message {i + 1}</legend>
          <Field id={`pm-n${i}`} label="Name"><Input id={`pm-n${i}`} required value={m.name} onChange={(e) => change(i, { name: e.target.value })} /></Field>
          <Field id={`pm-p${i}`} label="Position"><Input id={`pm-p${i}`} required value={m.position} onChange={(e) => change(i, { position: e.target.value })} /></Field>
          <Field id={`pm-t${i}`} label="Message" wide><Textarea id={`pm-t${i}`} required rows={6} maxLength={4000} value={m.text} onChange={(e) => change(i, { text: e.target.value })} /></Field>
          <div className="flex flex-wrap gap-x-5 gap-y-2 sm:col-span-2"><span className="font-semibold">Printed in</span>{KIND_IDS.filter((k) => k !== "regular").map((k) => <label key={k} className="flex items-center gap-2"><input type="checkbox" className="h-4 w-4 accent-[#138A73]" checked={m.kinds.includes(k)} onChange={(e) => change(i, { kinds: e.target.checked ? [...m.kinds, k] : m.kinds.filter((x) => x !== k) })} /> {DOCUMENT_KINDS[k]}</label>)}</div>
          <label className="flex items-center gap-2"><input type="checkbox" className="h-4 w-4 accent-[#138A73]" checked={m.agreed} onChange={(e) => change(i, { agreed: e.target.checked })} /> {m.name || "This person"} has agreed to these words</label>
          <div className="sm:text-right"><Button type="button" size="sm" variant="ghost" className="text-red-700" onClick={() => setF({ ...f, messages: f.messages.filter((_, n) => n !== i) })}><Trash2 className="h-4 w-4" aria-hidden /> Remove message</Button></div>
        </fieldset>
      ))}
      <div className="flex flex-wrap gap-2"><Button className={primary} disabled={save.isPending}>Save for {d.term}</Button>{f.messages.length < MAX_MESSAGES && <Button type="button" variant="outline" onClick={() => setF({ ...f, messages: [...f.messages, { name: "", position: "", text: "", kinds: ["bylaws", "annual", "other"], agreed: false }] })}><Plus className="h-4 w-4" aria-hidden /> Add message</Button>}</div>
    </form>
  );
}

function Settings({ d }: { d: Home }) {
  const utils = trpc.useUtils(), [f, setF] = useState(d.settings), preview = trpc.publications.preview.useMutation();
  const save = trpc.publications.save.useMutation({ onSuccess: () => { toast.success("Saved."); void utils.publications.invalidate(); }, onError: failed });
  return (
    <form className={card} onSubmit={(e) => { e.preventDefault(); const ready = publicationSettings.safeParse(f); if (!ready.success) return void toast.error(ready.error.issues[0].message); save.mutate(ready.data); }}>
      <div><h2 className="text-base font-bold">Pages and notices</h2><p className={soft}>The same for every term. The look button shows what is saved.</p></div>
      <ul className="divide-y divide-[#E7EFEC]">{KIND_IDS.map((k) => (
        <li key={k} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-2"><label htmlFor={`ps-${k}`} className="w-full font-semibold sm:w-56">{DOCUMENT_KINDS[k]}</label><select id={`ps-${k}`} className={`${selectClass} min-w-0 flex-1`} value={f.pages[k]} onChange={(e) => setF({ ...f, pages: { ...f.pages, [k as DocumentKind]: e.target.value as PageSet } })}>{Object.entries(PAGE_SETS).map(([s, label]) => <option key={s} value={s}>{label}</option>)}</select><Button type="button" size="sm" variant="outline" disabled={preview.isPending || d.settings.pages[k] === "none"} aria-label={`Look at the pages of ${DOCUMENT_KINDS[k]}`} onClick={() => void openDataUrl(() => preview.mutateAsync({ kind: k, term: d.term })).catch(failed)}><Eye className="h-4 w-4" aria-hidden /> Look</Button></li>
      ))}</ul>
      <Field id="pb-disc" label="Disclaimer of the Public Relations and Communication Division"><Textarea id="pb-disc" required rows={7} value={f.disclaimer} onChange={(e) => setF({ ...f, disclaimer: e.target.value })} /></Field>
      <Field id="pb-copy" label="Copyright notice"><Textarea id="pb-copy" required rows={4} value={f.copyright} onChange={(e) => setF({ ...f, copyright: e.target.value })} /></Field>
      <Field id="pb-contact" label="Contact, printed on the details page and the back page"><Textarea id="pb-contact" rows={2} value={f.contact} onChange={(e) => setF({ ...f, contact: e.target.value })} /></Field>
      <Button className={primary} disabled={save.isPending}>Save</Button>
    </form>
  );
}

function Own({ d }: { d: Home }) {
  const [f, setF] = useState({ title: "", subtitle: "", kind: "", preparedBy: "", on: d.today, pages: "full" as "full" | "short" }), make = trpc.publications.own.useMutation();
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  return (
    <form className={card} onSubmit={(e) => { e.preventDefault(); const ready = ownDocument.safeParse({ ...f, term: d.term }); if (!ready.success) return void toast.error(ready.error.issues[0].message); void openDataUrl(() => make.mutateAsync(ready.data)).catch(failed); }}>
      <div><h2 className="text-base font-bold">Pages for a document made elsewhere</h2><p className={soft}>For a guide, toolkit or magazine made in Word or Canva. You get a PDF with its title pages and, as the last page, its back page. Put them around your document.</p></div>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field id="ow-title" label="Title"><Input id="ow-title" required maxLength={120} value={f.title} onChange={set("title")} /></Field>
        <Field id="ow-sub" label="Subtitle or edition"><Input id="ow-sub" maxLength={160} value={f.subtitle} onChange={set("subtitle")} /></Field>
        <Field id="ow-kind" label="What it is"><Input id="ow-kind" required maxLength={60} placeholder="Guide" value={f.kind} onChange={set("kind")} /></Field>
        <Field id="ow-by" label="Prepared by"><Input id="ow-by" maxLength={200} value={f.preparedBy} onChange={set("preparedBy")} /></Field>
        <Field id="ow-on" label="Date"><Input id="ow-on" type="date" required value={f.on} onChange={set("on")} /></Field>
        <Field id="ow-pages" label="Pages"><select id="ow-pages" className={selectClass} value={f.pages} onChange={(e) => setF({ ...f, pages: e.target.value as typeof f.pages })}><option value="full">{PAGE_SETS.full}</option><option value="short">{PAGE_SETS.short}</option></select></Field>
      </div>
      <Button className={primary} disabled={make.isPending}>{make.isPending ? "Preparing" : "Make the pages"}</Button>
    </form>
  );
}
