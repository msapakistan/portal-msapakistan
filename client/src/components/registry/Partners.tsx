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
import { Field, primary, selectClass, STANDING_TONE, STATUS_TONE } from "./parts";

type Row = NonNullable<inferRouterOutputs<AppRouter>["registry"]["partners"]>["partners"][number];
const EMPTY: PartnerInput = { name: "", kind: "national", website: null, contact: "", email: "", notes: "", history: [] };

/** The list of partners and where their MOUs stand. */
export function Partners({ onOpen }: { onOpen: (id: number) => void }) {
  const query = trpc.registry.partners.useQuery(undefined, { retry: false });
  const [edit, setEdit] = useState(false), [text, setText] = useState("");
  const d = query.data;
  if (query.error) return <p role="alert" className="text-sm text-red-700">{query.error.message}</p>;
  if (!d) return <div className="h-48 animate-pulse rounded-xl bg-white" />;
  const shown = d.partners.filter((p) => p.name.toLowerCase().includes(text.trim().toLowerCase()));
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2"><Input aria-label="Search partners" placeholder="Search partners" className="min-w-48 flex-1 bg-white" value={text} onChange={(e) => setText(e.target.value)} />{d.mayEdit && <Button className={primary} onClick={() => setEdit(true)}>Add partner</Button>}</div>
      {!shown.length && <p className="rounded-xl border border-[#D9E4E1] bg-white p-10 text-center text-sm text-[#5D7086]">{d.partners.length ? "No partner matches." : "No partners yet. Add a partner, then write an MOU or add one that is already signed."}</p>}
      <ul className="space-y-3">{shown.map((p) => <PartnerCard key={p.id} p={p} today={d.today} onOpen={() => onOpen(p.id)} />)}</ul>
      {edit && <PartnerForm start={{ id: null, partner: EMPTY }} onClose={() => setEdit(false)} onSaved={onOpen} />}
    </div>
  );
}

function PartnerCard({ p, today, onOpen }: { p: Row; today: string; onOpen: () => void }) {
  const mous = p.mous.filter((m) => m.status !== "cancelled");
  return (
    <li><button className="block w-full rounded-xl border border-[#D9E4E1] bg-white p-4 text-left text-sm text-[#1B355E] hover:border-[#138A73] focus-visible:outline-2 focus-visible:outline-[#138A73]" onClick={onOpen}>
      <span className="flex flex-wrap items-start justify-between gap-2"><strong className="min-w-0 break-words text-base">{p.name}</strong><span className="text-xs text-[#5D7086]">{PARTNER_KINDS[p.kind]}</span></span>
      {mous.length ? mous.map((m) => { const s = mouStanding(m, today); return <span key={m.id} className="mt-1.5 flex flex-wrap items-center gap-2"><Badge className={m.status === "final" ? STANDING_TONE[s] : STATUS_TONE[m.status]}>{m.status === "final" ? STANDING[s] : DOCUMENT_STATUS[m.status]}</Badge><span className="min-w-0 break-words">{m.title}{m.until && <span className="text-[#5D7086]">, until {showPartialDate(m.until)}</span>}</span></span>; }) : <span className="mt-1.5 block text-[#5D7086]">No MOU yet</span>}
    </button></li>
  );
}

export function PartnerForm({ start, onClose, onSaved, onRemoved }: { start: { id: number | null; partner: PartnerInput }; onClose: () => void; onSaved?: (id: number) => void; onRemoved?: () => void }) {
  const utils = trpc.useUtils();
  const [p, setP] = useState(start.partner), [error, setError] = useState("");
  const set = (x: Partial<PartnerInput>) => setP((v) => ({ ...v, ...x }));
  const done = () => { toast.success("Saved."); void utils.registry.invalidate(); void utils.partner.invalidate(); onClose(); }, onError = (e: { message: string }) => setError(e.message);
  const save = trpc.registry.savePartner.useMutation({ onSuccess: (r) => { done(); onSaved?.(r.id); }, onError }), remove = trpc.registry.removePartner.useMutation({ onSuccess: () => { onRemoved?.(); done(); }, onError });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader><DialogTitle>{start.id ? "Edit partner" : "Add partner"}</DialogTitle><DialogDescription>MOUs, letters and events are added on the partner&apos;s own page.</DialogDescription></DialogHeader>
        <form className="grid gap-4 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); const r = partnerInput.safeParse(p); if (!r.success) return setError(r.error.issues[0].message); save.mutate({ id: start.id, partner: r.data }); }}>
          <Field id="p-name" label="Name"><Input id="p-name" value={p.name} maxLength={190} onChange={(e) => set({ name: e.target.value })} /></Field>
          <Field id="p-kind" label="Kind"><select id="p-kind" className={selectClass} value={p.kind} onChange={(e) => set({ kind: e.target.value as PartnerKind })}>{Object.entries(PARTNER_KINDS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
          <Field id="p-web" label="Website"><Input id="p-web" type="url" placeholder="https://" value={p.website ?? ""} onChange={(e) => set({ website: e.target.value || null })} /></Field>
          <Field id="p-contact" label="Their contact"><Input id="p-contact" value={p.contact} maxLength={300} onChange={(e) => set({ contact: e.target.value })} /></Field>
          <Field id="p-email" label="Email address" wide><Input id="p-email" type="email" value={p.email ?? ""} maxLength={320} placeholder="name@example.org" onChange={(e) => set({ email: e.target.value.trim() })} /></Field>
          <Field id="p-notes" label="Notes" wide><Textarea id="p-notes" value={p.notes} maxLength={3000} onChange={(e) => set({ notes: e.target.value })} /></Field>
          {error && <p role="alert" className="text-sm text-red-700 sm:col-span-2">{error}</p>}
          <div className="flex flex-wrap gap-2 sm:col-span-2"><Button type="submit" className={primary} disabled={save.isPending}>Save</Button>{start.id && <Button type="button" variant="ghost" className="text-red-700" disabled={remove.isPending} onClick={() => remove.mutate({ id: start.id! })}>Remove partner</Button>}</div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
