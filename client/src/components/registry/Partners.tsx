import { useState } from "react";
import { toast } from "sonner";
import type { inferRouterOutputs } from "@trpc/server";
import { showPartialDate } from "@shared/councilProfile";
import { DOCUMENT_STATUS, mouStanding, PARTNER_KINDS, partnerInput, STANDING, type PartnerInput, type PartnerKind } from "@shared/registry";
import type { AppRouter } from "../../../../server/routers";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { trpc } from "@/lib/trpc";
import { Field, primary, selectClass, STANDING_TONE, STATUS_TONE, todayHere } from "./parts";

type Row = NonNullable<inferRouterOutputs<AppRouter>["registry"]["partners"]>["partners"][number];
const EMPTY: PartnerInput = { name: "", kind: "national", website: null, contact: "", notes: "", history: [] };

/** Partners with their MOUs and what has happened between us. */
export function Partners({ onOpen }: { onOpen: (id: number) => void }) {
  const query = trpc.registry.partners.useQuery(undefined, { retry: false });
  const [edit, setEdit] = useState<{ id: number | null; partner: PartnerInput } | null>(null), [text, setText] = useState("");
  const d = query.data;
  if (query.error) return <p role="alert" className="text-sm text-red-700">{query.error.message}</p>;
  if (!d) return <div className="h-48 animate-pulse rounded-xl bg-white" />;
  const shown = d.partners.filter((p) => p.name.toLowerCase().includes(text.trim().toLowerCase()));
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2"><Input aria-label="Search partners" placeholder="Search partners" className="min-w-48 flex-1 bg-white" value={text} onChange={(e) => setText(e.target.value)} />{d.mayEdit && <Button className={primary} onClick={() => setEdit({ id: null, partner: EMPTY })}>Add partner</Button>}</div>
      {!shown.length && <p className="rounded-xl border border-[#D9E4E1] bg-white p-10 text-center text-sm text-[#5D7086]">{d.partners.length ? "No partner matches." : "No partners yet. Add a partner, then write an MOU or add one that is already signed."}</p>}
      <ul className="space-y-3">{shown.map((p) => <PartnerCard key={p.id} p={p} today={d.today} onOpen={onOpen} onEdit={d.mayEdit ? () => setEdit({ id: p.id, partner: { name: p.name, kind: p.kind, website: p.website, contact: p.contact, notes: p.notes, history: p.history } }) : undefined} />)}</ul>
      {edit && <PartnerForm start={edit} onClose={() => setEdit(null)} />}
    </div>
  );
}

function PartnerCard({ p, today, onOpen, onEdit }: { p: Row; today: string; onOpen: (id: number) => void; onEdit?: () => void }) {
  const signed = p.mous.filter((m) => m.status === "final");
  const events = [...p.history, ...signed.map((m) => ({ on: m.from ?? m.on, text: `MOU started: ${m.title}` })), ...signed.flatMap((m) => (m.until && m.until < today ? [{ on: m.until, text: `MOU ended: ${m.title}` }] : []))].sort((a, b) => b.on.localeCompare(a.on));
  return (
    <li className="rounded-xl border border-[#D9E4E1] bg-white p-5 text-sm text-[#1B355E]">
      <div className="flex flex-wrap items-start justify-between gap-2"><div className="min-w-0"><h3 className="break-words text-base font-bold">{p.name}</h3><p className="break-words text-[#5D7086]">{[PARTNER_KINDS[p.kind], p.contact].filter(Boolean).join(". ")}</p>{p.website && <a href={p.website} target="_blank" rel="noreferrer" className="break-all font-semibold text-[#106E5B] underline">{p.website}</a>}</div>{onEdit && <Button size="sm" variant="outline" onClick={onEdit}>Edit partner</Button>}</div>
      {p.notes && <p className="mt-2 whitespace-pre-wrap break-words">{p.notes}</p>}
      <div className="mt-3 grid gap-4 md:grid-cols-2">
        <div><h4 className="font-bold">MOUs</h4>{p.mous.length ? <ul className="mt-1 space-y-2">{p.mous.map((m) => { const s = mouStanding(m, today); return <li key={m.id} className="break-words">{m.opens ? <button className="text-left font-semibold text-[#106E5B] underline" onClick={() => onOpen(m.id)}>{m.title}</button> : <strong>{m.title}</strong>} <Badge className={m.status === "final" ? STANDING_TONE[s] : STATUS_TONE[m.status]}>{m.status === "final" ? STANDING[s] : DOCUMENT_STATUS[m.status]}</Badge><span className="block text-xs text-[#5D7086]">{[m.number, m.from && `${showPartialDate(m.from)} to ${m.until ? showPartialDate(m.until) : "no end date"}`, m.contact && `Contact person: ${m.contact}`].filter(Boolean).join(". ")}</span></li>; })}</ul> : <p className="mt-1 text-[#5D7086]">None yet.</p>}</div>
        <div><h4 className="font-bold">History</h4>{events.length ? <ol className="mt-1 space-y-1">{events.map((e, i) => <li key={i} className="break-words"><span className="text-[#5D7086]">{showPartialDate(e.on)}:</span> {e.text}</li>)}</ol> : <p className="mt-1 text-[#5D7086]">Nothing written yet.</p>}</div>
      </div>
    </li>
  );
}

function PartnerForm({ start, onClose }: { start: { id: number | null; partner: PartnerInput }; onClose: () => void }) {
  const utils = trpc.useUtils();
  const [p, setP] = useState(start.partner), [error, setError] = useState("");
  const set = (x: Partial<PartnerInput>) => setP((v) => ({ ...v, ...x }));
  const ok = { onSuccess: () => { toast.success("Saved."); void utils.registry.invalidate(); onClose(); }, onError: (e: { message: string }) => setError(e.message) };
  const save = trpc.registry.savePartner.useMutation(ok), remove = trpc.registry.removePartner.useMutation(ok);
  const event = (i: number, x: object) => set({ history: p.history.map((h, n) => (n === i ? { ...h, ...x } : h)) });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader><DialogTitle>{start.id ? "Edit partner" : "Add partner"}</DialogTitle><DialogDescription>MOUs appear in the history by themselves. Add other events here, like meetings or joint projects.</DialogDescription></DialogHeader>
        <form className="grid gap-4 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); const r = partnerInput.safeParse(p); if (!r.success) return setError(r.error.issues[0].message); save.mutate({ id: start.id, partner: r.data }); }}>
          <Field id="p-name" label="Name"><Input id="p-name" value={p.name} maxLength={190} onChange={(e) => set({ name: e.target.value })} /></Field>
          <Field id="p-kind" label="Kind"><select id="p-kind" className={selectClass} value={p.kind} onChange={(e) => set({ kind: e.target.value as PartnerKind })}>{Object.entries(PARTNER_KINDS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
          <Field id="p-web" label="Website"><Input id="p-web" type="url" placeholder="https://" value={p.website ?? ""} onChange={(e) => set({ website: e.target.value || null })} /></Field>
          <Field id="p-contact" label="Their contact"><Input id="p-contact" value={p.contact} maxLength={300} onChange={(e) => set({ contact: e.target.value })} /></Field>
          <Field id="p-notes" label="Notes" wide><Textarea id="p-notes" value={p.notes} maxLength={3000} onChange={(e) => set({ notes: e.target.value })} /></Field>
          <div className="space-y-2 sm:col-span-2"><h3 className="text-sm font-bold text-[#1B355E]">History</h3>
            {p.history.map((h, i) => <div key={i} className="flex flex-wrap gap-2"><Input aria-label="Date" type="date" className="w-40" value={h.on} onChange={(e) => event(i, { on: e.target.value })} /><Input aria-label="What happened" className="min-w-40 flex-1" maxLength={500} value={h.text} onChange={(e) => event(i, { text: e.target.value })} /><Button type="button" variant="ghost" onClick={() => set({ history: p.history.filter((_, n) => n !== i) })}>Remove</Button></div>)}
            <Button type="button" size="sm" variant="outline" onClick={() => set({ history: [...p.history, { on: todayHere(), text: "" }] })}>Add an event</Button></div>
          {error && <p role="alert" className="text-sm text-red-700 sm:col-span-2">{error}</p>}
          <div className="flex flex-wrap gap-2 sm:col-span-2"><Button type="submit" className={primary} disabled={save.isPending}>Save</Button>{start.id && <Button type="button" variant="ghost" className="text-red-700" disabled={remove.isPending} onClick={() => remove.mutate({ id: start.id! })}>Remove partner</Button>}</div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
