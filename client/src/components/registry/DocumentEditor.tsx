import { useState } from "react";
import { toast } from "sonner";
import { DOCUMENT_TYPES, documentInput, GROUPS, isService, SERVICE_TYPES, SIGNED_BY, signedInput, STARTING_TEXT, type DocumentInput, type DocumentType, type ServiceGroup } from "@shared/registry";
import LetterPreview from "@/components/LetterPreview";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { trpc } from "@/lib/trpc";
import { LetterWriter } from "./LetterWriter";
import { Field, PersonPick, primary, readPdf, selectClass, todayHere, type Home, type Person } from "./parts";

const blank = (type: DocumentType, term: string): DocumentInput => ({ type, on: todayHere(), term, title: STARTING_TEXT[type].title, body: STARTING_TEXT[type].body, recipient: { name: "", detail: "", userId: null, email: "" }, mail: true, position: "", council: "", group: isService(type) ? "council" : null, partnerId: null, from: null, until: null, signerId: null });

/** Writes one document. With `signed`, adds one that already has its signatures, as a PDF. */
export function DocumentEditor({ home, id, type, start, signed = false, mouOnly = false, partner, onClose, onSaved }: { home: Home; id: number | null; /** The kind a new document starts as. */ type?: DocumentInput["type"]; start?: DocumentInput; signed?: boolean; /** Opened from Partnerships. */ mouOnly?: boolean; /** Opened from this partner's page. */ partner?: { id: number; name: string }; onClose: () => void; onSaved: (id: number) => void }) {
  const utils = trpc.useUtils();
  const [d, setD] = useState<DocumentInput>(() => { const b = start ?? blank(type && home.types.includes(type) ? type : home.types[0], home.term); return start || !partner ? b : { ...b, partnerId: partner.id, recipient: { ...b.recipient, name: partner.name } }; });
  const [who, setWho] = useState<Person | null>(start?.recipient.userId ? { id: start.recipient.userId, name: start.recipient.name, position: "" } : null);
  const [signer, setSigner] = useState<Person | null>(start?.signerId ? { id: start.signerId, name: "The person chosen before", position: "" } : null);
  const [number, setNumber] = useState(""), [signers, setSigners] = useState(""), [file, setFile] = useState<{ name: string; data: string } | null>(null);
  const [error, setError] = useState("");
  const set = (p: Partial<DocumentInput>) => setD((x) => ({ ...x, ...p }));
  const preview = trpc.registry.preview.useMutation({ onError: (e) => toast.error(e.message) });
  const ok = { onSuccess: (r: { id: number }) => { toast.success(signed ? "Added to the register." : "Draft saved."); void utils.registry.invalidate(); onSaved(r.id); }, onError: (e: { message: string }) => setError(e.message) };
  const save = trpc.registry.save.useMutation(ok), register = trpc.registry.register.useMutation(ok);
  const service = isService(d.type), mou = d.type === "mou", rule = DOCUMENT_TYPES[d.type].signs;
  const ready = (): DocumentInput => {
    const fill = (t: string) => t.replaceAll("{name}", d.recipient.name || "{name}").replaceAll("{position}", d.position || "{position}").replaceAll("{council}", d.council || "MSA-Pakistan").replaceAll("{term}", d.term);
    const partner = home.partners.find((p) => p.id === d.partnerId);
    return { ...d, title: fill(d.title), body: fill(d.body), recipient: mou ? { name: partner?.name ?? "", detail: "", userId: null, email: d.recipient.email } : d.recipient, signerId: signer?.id ?? null };
  };
  const check = () => { const r = documentInput.safeParse(ready()); setError(r.success ? "" : r.error.issues[0].message); return r.success ? r.data : null; };
  const submit = () => {
    if (!signed) { const doc = check(); if (doc) save.mutate({ id, document: doc }); return; }
    const { signerId: _s, body: _b, ...rest } = ready();
    const r = signedInput.safeParse({ ...rest, number, signers: signers.split("\n").map((l) => l.trim()).filter(Boolean).map((l) => { const [name, ...position] = l.split(","); return { name: name.trim(), position: position.join(",").trim() }; }) });
    setError(!r.success ? r.error.issues[0].message : !file ? "Choose the signed PDF." : "");
    if (r.success && file) register.mutate({ document: r.data, file });
  };
  const changeType = (type: DocumentType) => set({ type, group: isService(type) ? d.group ?? "council" : null, partnerId: partner?.id ?? null, renews: null, ...((type === "completion") !== (d.type === "completion") && { term: type === "completion" ? home.pastTerm : home.term }), ...(d.title === STARTING_TEXT[d.type].title && { title: STARTING_TEXT[type].title }), ...(d.body === STARTING_TEXT[d.type].body && { body: STARTING_TEXT[type].body }) });
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-lg font-bold text-[#1B355E]">{mouOnly ? (d.renews ? "Renewed MOU" : signed ? "Add a signed MOU" : id ? "Edit MOU" : "New MOU") : signed ? "Upload a signed PDF" : id ? "Edit draft" : "Write a letter"}</h2><Button variant="outline" onClick={onClose}>{partner ? `Back to ${partner.name}` : mouOnly ? "Back to partnerships" : "Back to the register"}</Button></div>
      <div className={`grid gap-5 ${signed ? "" : "xl:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)]"}`}>
        <form className="grid min-w-0 content-start gap-4 rounded-xl border border-[#D9E4E1] bg-white p-5 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); submit(); }}>
          {mouOnly ? !signed && <p className="text-xs text-[#5D7086] sm:col-span-2">Signed by: {SIGNED_BY[rule]}</p> : <Field id="d-type" label="Kind of document" wide><select id="d-type" className={selectClass} value={d.type} onChange={(e) => changeType(e.target.value as DocumentType)}>{home.types.filter((t) => !partner || t !== "mou").map((t) => <option key={t} value={t}>{DOCUMENT_TYPES[t].label}</option>)}</select>{!signed && <p className="text-xs text-[#5D7086]">Signed by: {SIGNED_BY[rule]}{d.type === "completion" && `. For the officials of ${home.pastTerm}, whose term has ended`}</p>}</Field>}
          <Field id="d-on" label="Date on the document"><Input id="d-on" type="date" value={d.on} onChange={(e) => set({ on: e.target.value })} /></Field>
          <Field id="d-term" label="Term"><Input id="d-term" value={d.term} maxLength={7} onChange={(e) => set({ term: e.target.value })} placeholder="2026-27" /></Field>
          {mou ? (
            <>
              <Field id="d-partner" label="Partner" wide><select id="d-partner" className={selectClass} value={d.partnerId ?? ""} onChange={(e) => set({ partnerId: Number(e.target.value) || null })}><option value="">Choose</option>{home.partners.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>{!home.partners.length && <p className="text-xs text-[#5D7086]">{mouOnly ? "Go back and press Add partner first." : "Add the partner first, under Partnerships."}</p>}</Field>
              <Field id="d-from" label="In force from"><Input id="d-from" type="date" value={d.from ?? ""} onChange={(e) => set({ from: e.target.value || null })} /></Field>
              <Field id="d-until" label="Until (empty if there is no end)"><Input id="d-until" type="date" value={d.until ?? ""} onChange={(e) => set({ until: e.target.value || null })} /></Field>
            </>
          ) : (
            <>
              <div className="sm:col-span-2"><PersonPick id="d-account" label="Member or official it is for (optional)" value={who} onPick={(p) => { setWho(p); set({ recipient: { ...d.recipient, userId: p?.id ?? null, ...(p && { name: p.name }) } }); }} hint="They get the signed document in their portal." /></div>
              <Field id="d-name" label="Addressed to"><Input id="d-name" value={d.recipient.name} maxLength={190} onChange={(e) => set({ recipient: { ...d.recipient, name: e.target.value } })} /></Field>
              <Field id="d-detail" label="Position, organization or address"><Input id="d-detail" value={d.recipient.detail} maxLength={300} onChange={(e) => set({ recipient: { ...d.recipient, detail: e.target.value } })} /></Field>
            </>
          )}
          {!signed && <div className="min-w-0 space-y-2 sm:col-span-2"><Field id="d-email" label={mou ? "Partner's email" : "Email"}><Input id="d-email" type="email" value={d.recipient.email ?? ""} maxLength={320} placeholder={who ? "Empty: the email of their portal account" : "name@example.org"} onChange={(e) => set({ recipient: { ...d.recipient, email: e.target.value.trim() } })} /></Field><label className="flex items-start gap-2 text-sm text-[#1B355E]"><input type="checkbox" className="mt-1" checked={Boolean(d.mail)} onChange={(e) => set({ mail: e.target.checked })} /><span>Email the signed PDF when everyone has signed. It goes out in the name of the official who signs, and replies go to them.</span></label></div>}
          {service && (
            <>
              <Field id="d-position" label="Position served"><Input id="d-position" value={d.position} maxLength={150} onChange={(e) => set({ position: e.target.value })} /></Field>
              <Field id="d-group" label="Kind of official"><select id="d-group" className={selectClass} value={d.group ?? "council"} onChange={(e) => set({ group: e.target.value as ServiceGroup })}>{Object.entries(GROUPS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
              {d.group === "council" && <Field id="d-council" label="Local council" wide><Input id="d-council" value={d.council} maxLength={120} placeholder="MSA-Pakistan RMU LC" onChange={(e) => set({ council: e.target.value })} /></Field>}
            </>
          )}
          <Field id="d-title" label={mou ? "What the MOU is about" : "Subject"} wide><Input id="d-title" value={d.title} maxLength={200} onChange={(e) => set({ title: e.target.value })} /></Field>
          {signed ? (
            <>
              <Field id="d-number" label="Number on it (empty to get a new one)"><Input id="d-number" value={number} maxLength={64} onChange={(e) => setNumber(e.target.value)} /></Field>
              <Field id="d-file" label="Signed PDF, under 4 MB"><Input id="d-file" type="file" accept="application/pdf" onChange={async (e) => { const f = e.target.files?.[0]; try { setFile(f ? await readPdf(f) : null); } catch (err) { setFile(null); setError((err as Error).message); } }} /></Field>
              <Field id="d-signers" label="Who signed it, one person per line: name, position" wide><Textarea id="d-signers" rows={3} value={signers} onChange={(e) => setSigners(e.target.value)} /></Field>
            </>
          ) : (
            <>
              {(rule === "chair" || rule === "own") && <div className="sm:col-span-2"><PersonPick id="d-signer" label={rule === "chair" ? "Chairperson of the Plenary, who signs" : "Signed by (empty if you sign it yourself)"} value={signer} onPick={setSigner} /></div>}
            </>
          )}
          {error && <p role="alert" className="text-sm text-red-700 sm:col-span-2">{error}</p>}
          <div className="flex flex-wrap gap-2 sm:col-span-2"><Button type="submit" className={primary} disabled={save.isPending || register.isPending}>{signed ? "Add to the register" : "Save draft"}</Button>{!signed && <Button type="button" variant="outline" disabled={preview.isPending} onClick={() => { const doc = check(); if (doc) preview.mutate(doc); }}>Show the PDF</Button>}</div>
        </form>
        {!signed && <div className="min-w-0 space-y-2">
          <LetterWriter value={d.body} onChange={(body) => set({ body })} title={d.title} to={d.recipient.name} detail={d.recipient.detail} on={d.on} heading={mou ? <div className="mb-4 mt-2 space-y-1 text-center"><p className="text-xl font-bold text-[#1B355E]">MEMORANDUM OF UNDERSTANDING</p><p className="text-sm text-[#5D7086]">between</p><p className="font-bold">Medical Students&apos; Association of Pakistan (MSA-Pakistan)</p><p className="text-sm text-[#5D7086]">and</p><p className="break-words font-bold">{home.partners.find((p) => p.id === d.partnerId)?.name ?? "Partner"}</p><p className="break-words pt-2 text-sm font-bold text-[#106E5B]">{d.title}</p></div> : undefined} />
          {service && <p className="text-xs text-[#5D7086]">{"{name}, {position}, {council} and {term}"} are filled in by themselves.</p>}
        </div>}
      </div>
      <Dialog open={Boolean(preview.data) && !preview.isPending} onOpenChange={(o) => !o && preview.reset()}><DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-3xl"><DialogHeader><DialogTitle>The page as it will be printed</DialogTitle><DialogDescription>Signatures and the number are added when it is signed.</DialogDescription></DialogHeader><LetterPreview pdf={preview.data ?? null} busy={false} label="document" allPages /></DialogContent></Dialog>
    </div>
  );
}

/** Appointment or term completion letters for everyone on a term's lists of officials. */
export function BulkLetters({ home, onClose }: { home: Home; onClose: () => void }) {
  const utils = trpc.useUtils();
  const types = SERVICE_TYPES.filter((t) => home.types.includes(t));
  const [type, setType] = useState<DocumentType>(types[0]), [term, setTerm] = useState(home.term), [on, setOn] = useState(todayHere);
  const [title, setTitle] = useState<string>(STARTING_TEXT[types[0]].title), [body, setBody] = useState<string>(STARTING_TEXT[types[0]].body);
  const [mail, setMail] = useState(true), [signer, setSigner] = useState<Person | null>(null), [text, setText] = useState(""), [off, setOff] = useState<Set<string>>(new Set());
  const list = trpc.registry.candidates.useQuery({ type, term }, { enabled: /^20\d{2}(-\d{2})?$/.test(term), retry: false });
  const make = trpc.registry.prepareMany.useMutation({ onSuccess: (r) => { toast.success(`${r.made} drafts prepared. Tick them in the register to send them for signing.`); void utils.registry.invalidate(); onClose(); }, onError: (e) => toast.error(e.message) });
  const all = (list.data ?? []).filter((p) => `${p.name} ${p.position} ${p.council}`.toLowerCase().includes(text.trim().toLowerCase())), chosen = all.filter((p) => !p.done && !off.has(p.key));
  const flip = (keys: string[], on: boolean) => setOff((s) => { const n = new Set(s); keys.forEach((k) => (on ? n.delete(k) : n.add(k))); return n; });
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-lg font-bold text-[#1B355E]">Letters for many officials</h2><Button variant="outline" onClick={onClose}>Back to the register</Button></div>
      <div className="grid gap-5 lg:grid-cols-2">
        <div className="grid content-start gap-4 rounded-xl border border-[#D9E4E1] bg-white p-5 sm:grid-cols-2">
          <Field id="b-type" label="Kind of letter" wide><select id="b-type" className={selectClass} value={type} onChange={(e) => { const t = e.target.value as DocumentType; setType(t); setTerm(t === "completion" ? home.pastTerm : home.term); setTitle(STARTING_TEXT[t].title); setBody(STARTING_TEXT[t].body); setOff(new Set()); }}>{types.map((t) => <option key={t} value={t}>{DOCUMENT_TYPES[t].label}</option>)}</select><p className="text-xs text-[#5D7086]">Signed by: {SIGNED_BY[DOCUMENT_TYPES[type].signs]}{type === "completion" && `. For the officials of ${home.pastTerm}, whose term has ended`}</p></Field>
          <Field id="b-term" label="Term"><Input id="b-term" value={term} maxLength={7} onChange={(e) => setTerm(e.target.value)} /></Field>
          <Field id="b-on" label="Date on the letters"><Input id="b-on" type="date" value={on} onChange={(e) => setOn(e.target.value)} /></Field>
          <Field id="b-title" label="Subject" wide><Input id="b-title" value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} /></Field>
<div className="space-y-1 sm:col-span-2"><label className="flex items-start gap-2 pb-2 text-sm text-[#1B355E]"><input type="checkbox" className="mt-1" checked={mail} onChange={(e) => setMail(e.target.checked)} /><span>Email each signed letter to the address of the person&apos;s portal account.</span></label><LetterWriter value={body} onChange={setBody} title={title} to="{name}" detail="{position}, {council}" on={on} /><p className="text-xs text-[#5D7086]">{"{name}, {position}, {council} and {term}"} are filled in for each person.</p></div>
          {DOCUMENT_TYPES[type].signs === "chair" && <div className="sm:col-span-2"><PersonPick id="b-signer" label="Chairperson of the Plenary, who signs" value={signer} onPick={setSigner} /></div>}
        </div>
        <div className="min-w-0 space-y-3 rounded-xl border border-[#D9E4E1] bg-white p-5 text-sm text-[#1B355E]">
          <Input aria-label="Search officials" placeholder="Search by name, position or council" value={text} onChange={(e) => setText(e.target.value)} />
          <label className="flex items-center gap-2 font-semibold"><input type="checkbox" checked={chosen.length > 0 && chosen.length === all.filter((p) => !p.done).length} onChange={(e) => flip(all.map((p) => p.key), e.target.checked)} />{chosen.length} chosen of {all.length}</label>
          {list.error && <p role="alert" className="text-red-700">{list.error.message}</p>}
          {list.data && !list.data.length && <p className="text-[#5D7086]">No officials of {term} are on the lists. Add them at National Officials or on each council&apos;s page.</p>}
          <ul className="max-h-[32rem] divide-y divide-[#E7EFEC] overflow-y-auto">{all.map((p) => <li key={p.key}><label className="flex items-start gap-2 py-2"><input type="checkbox" className="mt-1" disabled={p.done} checked={!p.done && !off.has(p.key)} onChange={(e) => flip([p.key], e.target.checked)} /><span className="min-w-0 break-words"><strong>{p.name}</strong>, {[p.position, p.council].filter(Boolean).join(", ")}{p.done ? <span className="block text-xs text-[#106E5B]">Already has this letter</span> : !p.userId && <span className="block text-xs text-[#5D7086]">No portal account found, so download the letter for them</span>}</span></label></li>)}</ul>
          <Button className={primary} disabled={!chosen.length || make.isPending} onClick={() => make.mutate({ type, term, on, title, body, signerId: signer?.id ?? null, mail, keys: chosen.map((p) => p.key) })}>Prepare {chosen.length} letters</Button>
        </div>
      </div>
    </div>
  );
}
