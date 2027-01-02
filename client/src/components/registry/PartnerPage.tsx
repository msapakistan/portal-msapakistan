import { useEffect, useState } from "react";
import { ArrowLeft, Plus, X } from "lucide-react";
import { toast } from "sonner";
import type { inferRouterOutputs } from "@trpc/server";
import { showPartialDate } from "@shared/councilProfile";
import { DOCUMENT_STATUS, DOCUMENT_TYPES, mouStanding, PAPER_FROM, PAPER_KINDS, paperInput, PARTNER_KINDS, PROGRAM_KINDS, programKey, renewalMail, renewalText, STANDING, type Program } from "@shared/registry";
import type { AppRouter } from "../../../../server/routers";
import LetterPreview from "@/components/LetterPreview";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { download, shrinkImage } from "@/lib/letterFiles";
import { trpc } from "@/lib/trpc";
import { Field, primary, readPdf, selectClass, STANDING_TONE, STATUS_TONE, todayHere } from "./parts";
import { PartnerForm } from "./Partners";

type Page = inferRouterOutputs<AppRouter>["partner"]["page"];
type Mou = Page["documents"][number];
type Saved = { name: string; data: string };
const card = "rounded-xl border border-[#D9E4E1] bg-white p-5", soft = "text-[#5D7086]";
const bytes = (base64: string) => Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));

export type PartnerAction = { do: "write" | "signed"; renew?: Mou } | { do: "letter" };

/** Everything about one partner on one page. */
export function PartnerPage({ id, onBack, onOpen, onAction }: { id: number; onBack: () => void; onOpen: (id: number) => void; onAction: (partner: { id: number; name: string }, a: PartnerAction) => void }) {
  const query = trpc.partner.page.useQuery({ id }, { retry: false });
  const [edit, setEdit] = useState(false);
  const d = query.data;
  const back = <button className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#106E5B]" onClick={onBack}><ArrowLeft className="h-4 w-4" aria-hidden /> All partners</button>;
  if (query.error) return <div className="space-y-3">{back}<p role="alert" className="text-sm text-red-700">{query.error.message}</p></div>;
  if (!d) return <div className="h-64 animate-pulse rounded-xl bg-white" />;
  const act = (a: PartnerAction) => onAction({ id: d.id, name: d.name }, a);
  return (
    <div className="space-y-5 text-sm text-[#1B355E]">
      {back}
      <header className={`${card} flex flex-wrap items-start justify-between gap-3`}>
        <div className="min-w-0 space-y-1"><h2 className="break-words text-xl font-bold">{d.name}</h2><p className={`break-words ${soft}`}>{[PARTNER_KINDS[d.kind], d.contact, d.email].filter(Boolean).join(". ")}</p>{d.website && <a href={d.website} target="_blank" rel="noreferrer" className="break-all font-semibold text-[#106E5B] underline">{d.website}</a>}{d.notes && <p className="whitespace-pre-wrap break-words pt-1">{d.notes}</p>}</div>
        {d.mayEdit && <Button size="sm" variant="outline" onClick={() => setEdit(true)}>Edit partner</Button>}
      </header>
      <Mous d={d} onOpen={onOpen} act={act} />
      <Papers d={d} onOpen={onOpen} act={act} />
      <Together d={d} />
      {edit && <PartnerForm start={{ id: d.id, partner: { name: d.name, kind: d.kind, website: d.website, contact: d.contact, email: d.email ?? "", notes: d.notes, history: d.history } }} onClose={() => setEdit(false)} onRemoved={onBack} />}
    </div>
  );
}

const Head = ({ title, children }: { title: string; children?: React.ReactNode }) => <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="text-base font-bold">{title}</h3><div className="flex flex-wrap gap-2">{children}</div></div>;

function Mous({ d, onOpen, act }: { d: Page; onOpen: (id: number) => void; act: (a: PartnerAction) => void }) {
  const mous = d.documents.filter((m) => m.type === "mou").sort((a, b) => (b.from ?? b.on).localeCompare(a.from ?? a.on));
  const renewedBy = new Map(mous.filter((m) => m.renews && m.status !== "cancelled").map((m) => [m.renews!, m]));
  const [chosen, setChosen] = useState<number | null>(null), [asking, setAsking] = useState<Mou | null>(null);
  const m = mous.find((x) => x.id === chosen) ?? mous.find((x) => x.opens && x.status === "final") ?? mous.find((x) => x.opens);
  return (
    <section className={`${card} space-y-4`}>
      <Head title="MOUs">{d.mayEdit && <><Button size="sm" className={primary} onClick={() => act({ do: "signed" })}>Add a signed MOU</Button><Button size="sm" variant="outline" onClick={() => act({ do: "write" })}>Write an MOU</Button></>}</Head>
      {!mous.length && <p className={soft}>No MOU with this partner yet.</p>}
      {mous.length > 0 && (
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.7fr)]">
          <ul className="space-y-2">{mous.map((x) => {
            const s = mouStanding(x, d.today), next = renewedBy.get(x.id), old = mous.find((o) => o.id === x.renews);
            return (
              <li key={x.id} className={`rounded-lg border p-3 ${x.id === m?.id ? "border-[#138A73] bg-[#F3F8F6]" : "border-[#D9E4E1]"}`}>
                <button className="block w-full break-words text-left font-semibold text-[#106E5B] disabled:text-[#1B355E]" disabled={!x.opens} aria-pressed={x.id === m?.id} onClick={() => setChosen(x.id)}>{x.title}</button>
                <div className="mt-1 flex flex-wrap gap-1.5"><Badge className={x.status === "final" ? STANDING_TONE[s] : STATUS_TONE[x.status]}>{x.status === "final" ? STANDING[s] : DOCUMENT_STATUS[x.status]}</Badge>{next?.status === "final" && <Badge className="bg-sky-100 text-sky-900">Renewed</Badge>}</div>
                <p className={`mt-1 break-words text-xs ${soft}`}>{[x.number, x.from && `${showPartialDate(x.from)} to ${x.until ? showPartialDate(x.until) : "no end date"}`, x.contact && `Contact person: ${x.contact}`, old && `Renews ${old.number ?? old.title}`].filter(Boolean).join(". ")}</p>
                {d.mayEdit && x.status === "final" && !next && <div className="mt-2 flex flex-wrap gap-2"><Button size="sm" variant="outline" onClick={() => act({ do: "signed", renew: x })}>Add renewed MOU</Button><Button size="sm" variant="ghost" onClick={() => act({ do: "write", renew: x })}>Write the renewal</Button><Button size="sm" variant="ghost" onClick={() => setAsking(x)}>Email about renewal</Button></div>}
              </li>
            );
          })}</ul>
          {m && <MouPdf key={m.id} m={m} onOpen={onOpen} />}
        </div>
      )}
      {asking && <RenewalMail key={asking.id} d={d} m={asking} onClose={() => setAsking(null)} />}
    </section>
  );
}

/** Asks the partner whether they want to renew, by email, with the old MOU attached. */
function RenewalMail({ d, m, onClose }: { d: Page; m: Mou; onClose: () => void }) {
  const utils = trpc.useUtils();
  const [v, setV] = useState(() => ({ to: d.email ?? "", attach: true, ...renewalText(m, d.name, d.today, d.me) })), [error, setError] = useState("");
  const send = trpc.partner.askRenewal.useMutation({ onSuccess: ({ from }) => { toast.success(`Email sent from ${from}. A copy is under Letters and emails.`); void utils.partner.invalidate(); onClose(); }, onError: (e) => setError(e.message) });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader><DialogTitle>Email about renewal</DialogTitle><DialogDescription className="break-words">It goes to the partner in your name, and their reply comes to your email address.</DialogDescription></DialogHeader>
        <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); setError(""); const r = renewalMail.safeParse(v); if (!r.success) return setError(r.error.issues[0].message); send.mutate({ id: d.id, mouId: m.id, mail: r.data }); }}>
          <Field id="rn-to" label="Partner's email address"><Input id="rn-to" type="email" value={v.to} maxLength={320} placeholder="name@example.org" onChange={(e) => setV({ ...v, to: e.target.value.trim() })} /></Field>
          <Field id="rn-subject" label="Subject"><Input id="rn-subject" value={v.subject} maxLength={200} onChange={(e) => setV({ ...v, subject: e.target.value })} /></Field>
          <Field id="rn-body" label="Email"><Textarea id="rn-body" rows={14} value={v.body} maxLength={6000} onChange={(e) => setV({ ...v, body: e.target.value })} /></Field>
          <label className="flex items-start gap-2 text-sm text-[#1B355E]"><input type="checkbox" className="mt-1" checked={v.attach} onChange={(e) => setV({ ...v, attach: e.target.checked })} /><span>Attach the PDF of the current MOU</span></label>
          {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
          <div className="flex flex-wrap gap-2"><Button type="submit" className={primary} disabled={send.isPending}>{send.isPending ? "Sending…" : "Send email"}</Button><Button type="button" variant="ghost" onClick={onClose}>Cancel</Button></div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function MouPdf({ m, onOpen }: { m: Mou; onOpen: (id: number) => void }) {
  const [copy, setCopy] = useState(m.hasCopy), pdf = trpc.registry.pdf.useMutation();
  useEffect(() => { pdf.mutate({ id: m.id, copy }); }, [m.id, m.status, copy]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="min-w-0 space-y-2">
      <div className="flex flex-wrap gap-2">
        {m.hasCopy && <Button size="sm" variant="outline" onClick={() => setCopy(!copy)}>{copy ? "Show our copy" : "Show the copy signed by the partner"}</Button>}
        {pdf.data && m.status === "final" && <Button size="sm" variant="outline" onClick={() => download(bytes(pdf.data.data), "application/pdf", pdf.data.name)}>Download PDF</Button>}
        <Button size="sm" variant="ghost" onClick={() => onOpen(m.id)}>Signatures and history</Button>
      </div>
      {pdf.error ? <p role="alert" className="text-red-700">{pdf.error.message}</p> : <div className="max-h-[80vh] overflow-y-auto rounded-lg"><LetterPreview pdf={pdf.data?.data ?? null} busy={pdf.isPending} label={`MOU ${m.title}`} allPages /></div>}
    </div>
  );
}

function Papers({ d, onOpen, act }: { d: Page; onOpen: (id: number) => void; act: (a: PartnerAction) => void }) {
  const utils = trpc.useUtils();
  const [add, setAdd] = useState(false), [show, setShow] = useState<number | null>(null);
  const remove = trpc.partner.removePaper.useMutation({ onSuccess: () => { toast.success("Removed."); void utils.partner.invalidate(); }, onError: (e) => toast.error(e.message) });
  const rows = [
    ...d.documents.filter((x) => x.type !== "mou").map((x) => ({ key: `d${x.id}`, on: x.on, title: x.title, about: [DOCUMENT_TYPES[x.type].label, x.number, x.status !== "final" && DOCUMENT_STATUS[x.status]], open: x.opens ? () => onOpen(x.id) : null, paper: null as number | null })),
    ...d.papers.map((x) => ({ key: `p${x.id}`, on: x.on, title: x.title, about: [PAPER_KINDS[x.kind], PAPER_FROM[x.from], `Added by ${x.by}`], open: () => setShow(x.id), paper: x.id })),
  ].sort((a, b) => b.on.localeCompare(a.on));
  const opened = d.papers.find((x) => x.id === show);
  return (
    <section className={`${card} space-y-3`}>
      <Head title="Letters and emails">{d.mayEdit && <><Button size="sm" className={primary} onClick={() => setAdd(true)}>Add a letter or email</Button><Button size="sm" variant="outline" onClick={() => act({ do: "letter" })}>Write a letter</Button></>}</Head>
      {!rows.length && <p className={soft}>Nothing kept yet. Add signed letters, emails saved as PDF, reports and annexes here.</p>}
      <ul className="divide-y divide-[#E7EFEC]">{rows.map((r) => (
        <li key={r.key} className="flex items-start justify-between gap-2 py-2.5"><div className="min-w-0">{r.open ? <button className="break-words text-left font-semibold text-[#106E5B]" onClick={r.open}>{r.title}</button> : <strong className="break-words">{r.title}</strong>}<p className={`break-words text-xs ${soft}`}>{[showPartialDate(r.on), ...r.about].filter(Boolean).join(". ")}</p></div>
          {d.mayEdit && r.paper !== null && <RemoveButton label={`Remove ${r.title}`} busy={remove.isPending} onConfirm={() => remove.mutate({ id: d.id, paperId: r.paper! })} />}</li>
      ))}</ul>
      {add && <AddPaper id={d.id} onClose={() => setAdd(false)} />}
      {opened && <PaperDialog id={d.id} paper={opened} onClose={() => setShow(null)} />}
    </section>
  );
}

/** Asks once more in place, so nothing goes with one wrong press. */
function RemoveButton({ label, busy, onConfirm }: { label: string; busy: boolean; onConfirm: () => void }) {
  const [sure, setSure] = useState(false);
  return sure ? <span className="flex shrink-0 gap-1"><Button size="sm" variant="ghost" className="text-red-700" disabled={busy} onClick={onConfirm}>Remove</Button><Button size="sm" variant="ghost" onClick={() => setSure(false)}>Keep</Button></span>
    : <Button size="icon" variant="ghost" className="shrink-0" aria-label={label} onClick={() => setSure(true)}><X className="h-4 w-4" aria-hidden /></Button>;
}

function PaperDialog({ id, paper, onClose }: { id: number; paper: Page["papers"][number]; onClose: () => void }) {
  const file = trpc.partner.paper.useQuery({ id, paperId: paper.id }, { retry: false, staleTime: Infinity });
  const data = file.data?.data ?? "", type = /^data:([^;]+)/.exec(data)?.[1] ?? "", body = data.slice(data.indexOf(",") + 1);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader><DialogTitle className="break-words pr-6">{paper.title}</DialogTitle><DialogDescription>{`${PAPER_KINDS[paper.kind]}, ${showPartialDate(paper.on)}. ${PAPER_FROM[paper.from]}.`}</DialogDescription></DialogHeader>
        {file.error && <p role="alert" className="text-sm text-red-700">{file.error.message}</p>}
        {file.data && <div><Button size="sm" variant="outline" onClick={() => download(bytes(body), type, file.data.name)}>Download</Button></div>}
        {type.startsWith("image/") ? <img src={data} alt={paper.title} className="max-w-full rounded-lg border border-[#D9E4E1]" /> : !file.error && <LetterPreview pdf={data ? body : null} busy={file.isPending} label={paper.title} allPages />}
      </DialogContent>
    </Dialog>
  );
}

function AddPaper({ id, onClose }: { id: number; onClose: () => void }) {
  const utils = trpc.useUtils();
  const [p, setP] = useState({ kind: "letter" as keyof typeof PAPER_KINDS, title: "", on: todayHere(), from: "them" as keyof typeof PAPER_FROM }), [file, setFile] = useState<Saved | null>(null), [error, setError] = useState("");
  const save = trpc.partner.addPaper.useMutation({ onSuccess: () => { toast.success("Added."); void utils.partner.invalidate(); onClose(); }, onError: (e) => setError(e.message) });
  const pick = async (f?: File) => { setError(""); setFile(null); if (!f) return; try { setFile(f.type === "application/pdf" ? await readPdf(f) : { name: f.name.slice(0, 120), data: await shrinkImage(f, 2000, "image/jpeg") }); if (!p.title) setP((v) => ({ ...v, title: f.name.replace(/\.\w+$/, "").slice(0, 200) })); } catch (e) { setError((e as Error).message); } };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader><DialogTitle>Add a letter or email</DialogTitle><DialogDescription>A PDF under 4 MB, or a picture. To keep an email, print it and choose &quot;Save as PDF&quot;.</DialogDescription></DialogHeader>
        <form className="grid gap-4 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); const r = paperInput.safeParse(p); if (!r.success) return setError(r.error.issues[0].message); if (!file) return setError("Choose the file."); save.mutate({ id, paper: r.data, file }); }}>
          <Field id="pp-file" label="File" wide><Input id="pp-file" type="file" accept="application/pdf,image/png,image/jpeg" onChange={(e) => void pick(e.target.files?.[0])} /></Field>
          <Field id="pp-title" label="What it is about" wide><Input id="pp-title" value={p.title} maxLength={200} onChange={(e) => setP({ ...p, title: e.target.value })} /></Field>
          <Field id="pp-kind" label="Kind"><select id="pp-kind" className={selectClass} value={p.kind} onChange={(e) => setP({ ...p, kind: e.target.value as typeof p.kind })}>{Object.entries(PAPER_KINDS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
          <Field id="pp-from" label="Who sent it"><select id="pp-from" className={selectClass} value={p.from} onChange={(e) => setP({ ...p, from: e.target.value as typeof p.from })}>{Object.entries(PAPER_FROM).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
          <Field id="pp-on" label="Date"><Input id="pp-on" type="date" value={p.on} onChange={(e) => setP({ ...p, on: e.target.value })} /></Field>
          {error && <p role="alert" className="text-sm text-red-700 sm:col-span-2">{error}</p>}
          <div className="sm:col-span-2"><Button type="submit" className={primary} disabled={save.isPending}>{save.isPending ? "Adding…" : "Add"}</Button></div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

const named = (x: Program) => `${PROGRAM_KINDS[x.kind]}: ${x.title}`;
/** What was done together: programs from the portal, events written by hand, and the MOUs' own dates. */
function Together({ d }: { d: Page }) {
  const utils = trpc.useUtils(), ok = { onSuccess: () => void utils.partner.invalidate(), onError: (e: { message: string }) => { toast.error(e.message); } };
  const addPrograms = trpc.partner.addPrograms.useMutation(ok), drop = trpc.partner.dropProgram.useMutation(ok), removeEvent = trpc.partner.removeEvent.useMutation(ok);
  const addEvent = trpc.partner.addEvent.useMutation({ ...ok, onSuccess: () => { setText(""); void utils.partner.invalidate(); } });
  const [open, setOpen] = useState(false), [on, setOn] = useState(todayHere), [text, setText] = useState(""), [find, setFind] = useState(""), [asked, setAsked] = useState("");
  useEffect(() => { const t = setTimeout(() => setAsked(find.trim()), 300); return () => clearTimeout(t); }, [find]);
  const search = trpc.partner.search.useQuery({ id: d.id, text: asked }, { enabled: open && asked.length >= 3, retry: false });
  const refs = (list: Program[]) => list.map(({ kind, id }) => ({ kind, id })), busy = addPrograms.isPending || drop.isPending;
  const signed = d.documents.filter((m) => m.type === "mou" && m.status === "final");
  const rows: Array<{ key: string; on: string | null; text: string; remove?: () => void }> = [
    ...d.programs.map((x) => ({ key: programKey(x), on: x.on, text: named(x), remove: () => drop.mutate({ id: d.id, program: { kind: x.kind, id: x.id } }) })),
    ...d.history.map((h, i) => ({ key: `h${i}${h.on}${h.text}`, on: h.on, text: h.text, remove: () => removeEvent.mutate({ id: d.id, event: h }) })),
    ...signed.map((m) => ({ key: `m${m.id}`, on: m.from ?? m.on, text: `MOU ${m.renews ? "renewed" : "started"}: ${m.title}` })),
    ...signed.flatMap((m) => (m.until && m.until < d.today ? [{ key: `e${m.id}`, on: m.until, text: `MOU ended: ${m.title}` }] : [])),
  ].sort((a, b) => (b.on ?? "").localeCompare(a.on ?? ""));
  const line = (x: Program, second?: React.ReactNode) => <li key={programKey(x)} className="flex items-center justify-between gap-2 py-2"><span className="min-w-0 break-words">{named(x)}{x.on && <span className={`block text-xs ${soft}`}>{showPartialDate(x.on)}</span>}</span><span className="flex shrink-0 gap-1"><Button size="sm" variant="outline" disabled={busy} onClick={() => addPrograms.mutate({ id: d.id, programs: refs([x]) })}>Add</Button>{second}</span></li>;
  return (
    <section className={`${card} space-y-4`}>
      <Head title="Events and history">{d.mayEdit && <Button size="sm" className={primary} aria-expanded={open} onClick={() => setOpen(!open)}><Plus className="mr-1 h-4 w-4" aria-hidden /> Add events</Button>}</Head>
      {d.found.length > 0 && (
        <div className="rounded-lg border border-[#B9D8CF] bg-[#F3F8F6] p-3">
          <div className="flex flex-wrap items-center justify-between gap-2"><p><strong>Found in the portal.</strong> {d.found.length === 1 ? "This names the partner." : `These ${d.found.length} name the partner.`}</p>{d.found.length > 1 && <Button size="sm" className={primary} disabled={busy} onClick={() => addPrograms.mutate({ id: d.id, programs: refs(d.found) })}>Add all</Button>}</div>
          <ul className="mt-1 max-h-72 divide-y divide-[#DCE9E5] overflow-y-auto">{d.found.map((x) => line(x, <Button size="sm" variant="ghost" disabled={busy} onClick={() => drop.mutate({ id: d.id, program: { kind: x.kind, id: x.id } })}>Not ours</Button>))}</ul>
        </div>
      )}
      {open && (
        <div className="grid gap-4 rounded-lg border border-[#D9E4E1] p-4 md:grid-cols-2">
          <div className="min-w-0 space-y-2"><Field id="pg-find" label="From activities, events, projects and trainings"><Input id="pg-find" value={find} maxLength={100} placeholder="Type at least three letters" onChange={(e) => setFind(e.target.value)} /></Field>
            {search.error && <p role="alert" className="text-red-700">{search.error.message}</p>}
            {asked.length >= 3 && search.data && (search.data.length ? <ul className="max-h-72 divide-y divide-[#E7EFEC] overflow-y-auto">{search.data.map((x) => line(x))}</ul> : <p className={soft}>Nothing found.</p>)}</div>
          <form className="min-w-0 space-y-2" onSubmit={(e) => { e.preventDefault(); addEvent.mutate({ id: d.id, event: { on, text } }); }}>
            <Field id="ev-text" label="Or write an event yourself"><Input id="ev-text" value={text} maxLength={500} placeholder="Meeting, joint project, visit" onChange={(e) => setText(e.target.value)} /></Field>
            <Field id="ev-on" label="Date"><Input id="ev-on" type="date" value={on} onChange={(e) => setOn(e.target.value)} /></Field>
            <Button type="submit" size="sm" className={primary} disabled={addEvent.isPending || text.trim().length < 3}>Add event</Button></form>
        </div>
      )}
      {rows.length ? <ol className="divide-y divide-[#E7EFEC]">{rows.map((r) => <li key={r.key} className="flex items-start justify-between gap-2 py-2"><span className="min-w-0 break-words"><span className={`block text-xs ${soft}`}>{r.on ? showPartialDate(r.on) : "No date"}</span>{r.text}</span>{d.mayEdit && r.remove && <RemoveButton label={`Remove ${r.text}`} busy={busy || removeEvent.isPending} onConfirm={r.remove} />}</li>)}</ol> : <p className={soft}>Nothing here yet.</p>}
    </section>
  );
}
