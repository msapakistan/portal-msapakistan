import { useState } from "react";
import { toast } from "sonner";
import { DOCUMENT_TYPES, documentInput, GROUPS, isService, officeLine, SERVICE_TYPES, SIGNED_BY, signedInput, STARTING_TEXT, type DocumentInput, type DocumentType, type ServiceGroup, type SignerContact } from "@shared/registry";
import { OFFICIAL_POSITION_LABELS } from "@shared/officialPositions";
import LetterPreview from "@/components/LetterPreview";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { TermPick } from "@/components/PositionPick";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { trpc } from "@/lib/trpc";
import { LetterWriter } from "./LetterWriter";
import { Field, PersonPick, primary, readPdf, selectClass, SignatureDialog, todayHere, type Home, type Person } from "./parts";

const blank = (type: DocumentType, term: string, mail: boolean): DocumentInput => ({ type, on: todayHere(), term, title: STARTING_TEXT[type].title, body: STARTING_TEXT[type].body, recipient: { name: "", detail: "", userId: null, email: "" }, mail, position: "", council: "", group: isService(type) ? "council" : null, partnerId: null, from: null, until: null, signerId: null });

/** The end of the letter: who signs, with the signature and stamp when it is the person writing it. */
function SignPlace({ own, mine, contact, who, by, stamp, onStamp, onPen }: { own: { signature: string | null; stamp: string | null } | null; mine: boolean; contact: SignerContact | null; who: { name: string; position: string } | null; by: string; stamp: boolean; onStamp: (on: boolean) => void; onPen: () => void }) {
  return (
    <div className="space-y-3 text-xs text-[#5D7086]">
      <div className="w-56 max-w-full">
        <div className="flex h-16 items-end gap-2">{own?.signature && <img src={own.signature} alt="Your signature" className="max-h-16 max-w-[65%] object-contain" />}{stamp && own?.stamp && <img src={own.stamp} alt="Your stamp" className="h-14 w-14 object-contain" />}</div>
        <div className="border-t border-[#5D7086] pt-1"><strong className="block break-words text-sm text-[#23344E]">{who?.name ?? by}</strong><span className="block font-medium">{who?.position}</span>{contact && [contact.email, contact.phone].filter(Boolean).map((t) => <span key={t} className="block break-all font-light text-[#23344E]">{t}</span>)}</div>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        {mine && <Button type="button" size="sm" variant="outline" onClick={onPen}>{own ? "Change signature, stamp or contact details" : "Add your signature and contact details"}</Button>}
        <label className="flex items-center gap-2 text-sm text-[#1B355E]"><input type="checkbox" checked={stamp} onChange={(e) => onStamp(e.target.checked)} /> Print the stamp</label>
      </div>
      <p>{mine ? "Your signature is printed only after you sign." : "The signatures are printed when each person has signed."} The QR code is added then too, on the right under the date.</p>
    </div>
  );
}

/** The super admin may name the people who sign, until the test period ends. Empty means the usual rule. */
function SignersPick({ id, rule, value, onChange }: { id: string; rule: string; value: Person[]; onChange: (p: Person[]) => void }) {
  return (
    <div className="min-w-0 space-y-2 rounded-lg border border-[#B9CBC6] bg-[#F3F8F6] p-3 sm:col-span-2">
      <p className="text-sm font-semibold text-[#1B355E]">Who signs (test period)</p>
      {value.length ? <ul className="space-y-1">{value.map((p) => <li key={p.id} className="flex items-center justify-between gap-2 text-sm"><span className="min-w-0 break-words"><strong>{p.name}</strong>{p.position && `, ${p.position}`}<span className="block text-xs text-[#5D7086]">{p.lends ? "Their signature and stamp can be placed now" : "Has not allowed their signature to be placed without them"}</span></span><Button type="button" size="sm" variant="ghost" onClick={() => onChange(value.filter((x) => x.id !== p.id))}>Remove</Button></li>)}</ul> : <p className="text-xs text-[#5D7086]">Nobody chosen, so the usual rule applies: {rule}.</p>}
      {value.length < 6 && <PersonPick id={id} label={value.length ? "Add another" : "Choose who signs"} value={null} onPick={(p) => p && !value.some((x) => x.id === p.id) && onChange([...value, p])} />}
    </div>
  );
}

/** The office printed at the top, as the PDF has it. */
const officeOf = (rule: (typeof DOCUMENT_TYPES)[DocumentType]["signs"], home: Home) =>
  rule === "chair" ? "Office of the Chairperson of the Plenary" : rule === "vpm" ? officeLine(OFFICIAL_POSITION_LABELS.vpm) : rule === "mou" ? null : officeLine(home.me.position);

/** Writes one document. With `signed`, adds one that already has its signatures, as a PDF. */
export function DocumentEditor({ home, id, type, start, chosen, signed = false, mouOnly = false, partner, onClose, onSaved }: { home: Home; id: number | null; /** The kind a new document starts as. */ type?: DocumentInput["type"]; start?: DocumentInput; /** Signatories the super admin chose before. */ chosen?: Person[]; signed?: boolean; /** Opened from Partnerships. */ mouOnly?: boolean; /** Opened from this partner's page. */ partner?: { id: number; name: string }; onClose: () => void; onSaved: (id: number) => void }) {
  const utils = trpc.useUtils();
  const [d, setD] = useState<DocumentInput>(() => { const b = start ?? blank(type && home.types.includes(type) ? type : home.types[0], home.term, !home.testPeriod); return start || !partner ? b : { ...b, partnerId: partner.id, recipient: { ...b.recipient, name: partner.name, email: home.partners.find((p) => p.id === partner.id)?.email ?? "" } }; });
  const [who, setWho] = useState<Person | null>(start?.recipient.userId ? { id: start.recipient.userId, name: start.recipient.name, position: "" } : null);
  const [signer, setSigner] = useState<Person | null>(start?.signerId ? { id: start.signerId, name: "The person chosen before", position: "" } : null);
  const [picked, setPicked] = useState<Person[]>(chosen ?? []), choosing = home.superAdmin && home.testPeriod && !signed;
  const [number, setNumber] = useState(""), [signers, setSigners] = useState(""), [file, setFile] = useState<{ name: string; data: string } | null>(null);
  const [error, setError] = useState("");
  const set = (p: Partial<DocumentInput>) => setD((x) => ({ ...x, ...p }));
  const preview = trpc.registry.preview.useMutation({ onError: (e) => toast.error(e.message) });
  const ok = { onSuccess: (r: { id: number }) => { toast.success(signed ? "Added to the register." : "Draft saved."); void utils.registry.invalidate(); onSaved(r.id); }, onError: (e: { message: string }) => setError(e.message) };
  const save = trpc.registry.save.useMutation(ok), register = trpc.registry.register.useMutation(ok);
  const service = isService(d.type), mou = d.type === "mou", rule = DOCUMENT_TYPES[d.type].signs;
  const office = picked.length ? officeLine(picked[0].position) : mou ? null : rule === "own" && signer ? officeLine(signer.position) ?? (signer.position ? null : "Office of the signing official") : officeOf(rule, home);
  const ready = (): DocumentInput => {
    const fill = (t: string) => t.replaceAll("{name}", d.recipient.name || "{name}").replaceAll("{position}", d.position || "{position}").replaceAll("{council}", d.council || "MSA-Pakistan").replaceAll("{term}", d.term);
    const partner = home.partners.find((p) => p.id === d.partnerId);
    return { ...d, title: fill(d.title), body: fill(d.body), recipient: mou ? { name: partner?.name ?? "", detail: "", userId: null, email: d.recipient.email } : d.recipient, signerId: signer?.id ?? null, signerIds: picked.map((p) => p.id) };
  };
  const check = () => { const r = documentInput.safeParse(ready()); setError(r.success ? "" : r.error.issues[0].message); return r.success ? r.data : null; };
  const iSign = picked.length ? picked.some((p) => p.id === home.me.id) : rule === "own" ? !signer || signer.id === home.me.id : rule === "vpm" && home.me.vpm;
  const [pen, setPen] = useState(false), [sure, setSure] = useState(false), signature = trpc.registry.signature.useQuery(undefined, { enabled: iSign && !signed, retry: false });
  const send = trpc.registry.send.useMutation(), sign = trpc.registry.sign.useMutation(), signing = save.isPending || send.isPending || sign.isPending;
  /** Saves, gives it its number and signs it, all with the signature of the person who pressed the button. */
  const signNow = async () => {
    const doc = check();
    setSure(false);
    if (!doc) return;
    let made: number | null = null;
    try {
      made = (await utils.client.registry.save.mutate({ id, document: doc })).id;
      await send.mutateAsync({ ids: [made] });
      await sign.mutateAsync({ ids: [made] });
      toast.success("Signed.");
    } catch (e) { setError((e as Error).message); if (made) toast.error(`The draft was saved, but not signed: ${(e as Error).message}`); }
    void utils.registry.invalidate();
    if (made) onSaved(made);
  };
  /** Super admin, test period: sends it, and either leaves it with the officials or signs in their place at once. */
  const [place, setPlace] = useState(false), signFor = trpc.registry.signFor.useMutation(), working = signing || signFor.isPending;
  const sendNow = async (placing: boolean) => {
    const doc = check();
    setPlace(false);
    if (!doc) return;
    let made: number | null = null;
    try {
      made = (await utils.client.registry.save.mutate({ id, document: doc })).id;
      await send.mutateAsync({ ids: [made] });
      if (placing) {
        const sent = await utils.client.registry.open.query({ id: made });
        for (const s of sent.signers.filter((s) => s.signFor)) await signFor.mutateAsync({ id: made, userId: s.userId! });
        if (sent.may.sign && signature.data) await sign.mutateAsync({ ids: [made] });
      }
      toast.success(placing ? "The signatures were placed." : "Sent to the officials for approval.");
    } catch (e) { setError((e as Error).message); if (made) toast.error(`The document was saved, but this step failed: ${(e as Error).message}`); }
    void utils.registry.invalidate();
    if (made) onSaved(made);
  };
  const submit = () => {
    if (!signed) { const doc = check(); if (doc) save.mutate({ id, document: doc }); return; }
    const { signerId: _s, signerIds: _i, body: _b, ...rest } = ready();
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
          <Field id="d-term" label="Term"><TermPick id="d-term" value={d.term} onPick={(t) => set({ term: t })} /></Field>
          {mou ? (
            <>
              <Field id="d-partner" label="Partner" wide><select id="d-partner" className={selectClass} value={d.partnerId ?? ""} onChange={(e) => { const p = home.partners.find((x) => x.id === Number(e.target.value)); set({ partnerId: p?.id ?? null, recipient: { ...d.recipient, email: p?.email || d.recipient.email } }); }}><option value="">Choose</option>{home.partners.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>{!home.partners.length && <p className="text-xs text-[#5D7086]">{mouOnly ? "Go back and press Add partner first." : "Add the partner first, under Partnerships."}</p>}</Field>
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
              {choosing && <SignersPick id="d-signers-pick" rule={SIGNED_BY[rule]} value={picked} onChange={setPicked} />}
              {!picked.length && (rule === "chair" || rule === "own") && <div className="sm:col-span-2"><PersonPick id="d-signer" label={rule === "chair" ? "Chairperson of the Plenary, who signs" : "Signed by (empty if you sign it yourself)"} value={signer} onPick={setSigner} /></div>}
            </>
          )}
          {error && <p role="alert" className="text-sm text-red-700 sm:col-span-2">{error}</p>}
          {place && <div className="space-y-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-[#1B355E] sm:col-span-2"><p>Place the signatures now, without waiting for the officials? The signature and stamp of each official who allowed it are printed. For the others, the page only says that you signed on their behalf. The text can&apos;t be changed after that.{d.mail && d.recipient.email ? ` It will be emailed to ${d.recipient.email}.` : ""}</p>{picked.some((p) => !p.lends && p.id !== home.me.id) && <p><strong>Not allowed yet:</strong> {picked.filter((p) => !p.lends && p.id !== home.me.id).map((p) => p.name).join(", ")}</p>}<div className="flex gap-2"><Button type="button" size="sm" className={primary} disabled={working} onClick={() => void sendNow(true)}>Place signatures</Button><Button type="button" size="sm" variant="ghost" onClick={() => setPlace(false)}>Not yet</Button></div></div>}
          {sure && <div className="space-y-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-[#1B355E] sm:col-span-2"><p>Sign it now? The text can&apos;t be changed after that.{d.mail && d.recipient.email ? ` It will be emailed to ${d.recipient.email}.` : ""}</p><div className="flex gap-2"><Button type="button" size="sm" className={primary} disabled={signing} onClick={() => void signNow()}>Sign</Button><Button type="button" size="sm" variant="ghost" onClick={() => setSure(false)}>Not yet</Button></div></div>}
          <div className="flex flex-wrap gap-2 sm:col-span-2"><Button type="submit" className={primary} disabled={save.isPending || register.isPending}>{signed ? "Add to the register" : "Save draft"}</Button>{choosing && <><Button type="button" variant="outline" disabled={working} onClick={() => check() && setPlace(true)}>Place signatures now</Button><Button type="button" variant="outline" disabled={working} onClick={() => void sendNow(false)}>Send to officials for approval</Button></>}{!signed && !choosing && iSign && <Button type="button" variant="outline" disabled={signing || signature.isLoading} onClick={() => { if (!signature.data) setPen(true); else if (check()) setSure(true); }}>Save and sign</Button>}{!signed && <Button type="button" variant="outline" disabled={preview.isPending} onClick={() => { const doc = check(); if (doc) preview.mutate(doc); }}>Show the PDF</Button>}</div>
        </form>
        {!signed && <div className="min-w-0 space-y-2">
          <LetterWriter office={office} term={d.type === "completion" ? home.term : d.term} signing={<SignPlace own={iSign ? signature.data ?? null : null} mine={iSign} contact={iSign ? home.me.contact : null} who={picked[0] ?? (iSign ? home.me : rule === "own" ? signer : null)} by={SIGNED_BY[rule]} stamp={!d.noStamp} onStamp={(on) => set({ noStamp: !on })} onPen={() => setPen(true)} />} value={d.body} onChange={(body) => set({ body })} title={d.title} to={d.recipient.name} detail={d.recipient.detail} on={d.on} heading={mou ? <div className="mb-4 mt-2 space-y-1 text-center"><p className="text-xl font-bold text-[#1B355E]">MEMORANDUM OF UNDERSTANDING</p><p className="text-sm text-[#5D7086]">between</p><p className="font-bold">Medical Students&apos; Association of Pakistan (MSA-Pakistan)</p><p className="text-sm text-[#5D7086]">and</p><p className="break-words font-bold">{home.partners.find((p) => p.id === d.partnerId)?.name ?? "Partner"}</p><p className="break-words pt-2 text-sm font-bold text-[#106E5B]">{d.title}</p></div> : undefined} />
          {service && <p className="text-xs text-[#5D7086]">{"{name}, {position}, {council} and {term}"} are filled in by themselves.</p>}
        </div>}
      </div>
      <SignatureDialog open={pen} onClose={() => setPen(false)} />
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
  const [picked, setPicked] = useState<Person[]>([]), [mail, setMail] = useState(!home.testPeriod), [signer, setSigner] = useState<Person | null>(null), [text, setText] = useState(""), [off, setOff] = useState<Set<string>>(new Set());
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
          <Field id="b-term" label="Term"><TermPick id="b-term" value={term} onPick={setTerm} /></Field>
          <Field id="b-on" label="Date on the letters"><Input id="b-on" type="date" value={on} onChange={(e) => setOn(e.target.value)} /></Field>
          <Field id="b-title" label="Subject" wide><Input id="b-title" value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} /></Field>
<div className="space-y-1 sm:col-span-2"><label className="flex items-start gap-2 pb-2 text-sm text-[#1B355E]"><input type="checkbox" className="mt-1" checked={mail} onChange={(e) => setMail(e.target.checked)} /><span>Email each signed letter to the address of the person&apos;s portal account.</span></label><LetterWriter office={picked.length ? officeLine(picked[0].position) : officeOf(DOCUMENT_TYPES[type].signs, home)} term={home.term} value={body} onChange={setBody} title={title} to="{name}" detail="{position}, {council}" on={on} /><p className="text-xs text-[#5D7086]">{"{name}, {position}, {council} and {term}"} are filled in for each person.</p></div>
          {home.superAdmin && home.testPeriod && <SignersPick id="b-signers" rule={SIGNED_BY[DOCUMENT_TYPES[type].signs]} value={picked} onChange={setPicked} />}
          {!picked.length && DOCUMENT_TYPES[type].signs === "chair" && <div className="sm:col-span-2"><PersonPick id="b-signer" label="Chairperson of the Plenary, who signs" value={signer} onPick={setSigner} /></div>}
        </div>
        <div className="min-w-0 space-y-3 rounded-xl border border-[#D9E4E1] bg-white p-5 text-sm text-[#1B355E]">
          <Input aria-label="Search officials" placeholder="Search by name, position or council" value={text} onChange={(e) => setText(e.target.value)} />
          <label className="flex items-center gap-2 font-semibold"><input type="checkbox" checked={chosen.length > 0 && chosen.length === all.filter((p) => !p.done).length} onChange={(e) => flip(all.map((p) => p.key), e.target.checked)} />{chosen.length} chosen of {all.length}</label>
          {list.error && <p role="alert" className="text-red-700">{list.error.message}</p>}
          {list.data && !list.data.length && <p className="text-[#5D7086]">No officials of {term} are on the lists. Add them at National Officials or on each council&apos;s page.</p>}
          <ul className="max-h-[32rem] divide-y divide-[#E7EFEC] overflow-y-auto">{all.map((p) => <li key={p.key}><label className="flex items-start gap-2 py-2"><input type="checkbox" className="mt-1" disabled={p.done} checked={!p.done && !off.has(p.key)} onChange={(e) => flip([p.key], e.target.checked)} /><span className="min-w-0 break-words"><strong>{p.name}</strong>, {[p.position, p.council].filter(Boolean).join(", ")}{p.done ? <span className="block text-xs text-[#106E5B]">Already has this letter</span> : !p.userId && <span className="block text-xs text-[#5D7086]">No portal account found, so download the letter for them</span>}</span></label></li>)}</ul>
          <Button className={primary} disabled={!chosen.length || make.isPending} onClick={() => make.mutate({ type, term, on, title, body, signerId: signer?.id ?? null, signerIds: picked.map((p) => p.id), mail, keys: chosen.map((p) => p.key) })}>Prepare {chosen.length} letters</Button>
        </div>
      </div>
    </div>
  );
}
