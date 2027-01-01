import { useState } from "react";
import { toast } from "sonner";
import { Link, Redirect, useSearch } from "wouter";
import { showPartialDate } from "@shared/councilProfile";
import { DOCUMENT_STATUS, DOCUMENT_TYPE_IDS, DOCUMENT_TYPES, SERVICE_TYPES, SIGNED_BY, type DocumentInput, type DocumentStatus, type DocumentType } from "@shared/registry";
import { DocumentDialog } from "@/components/registry/DocumentDialog";
import { BulkLetters, DocumentEditor } from "@/components/registry/DocumentEditor";
import { primary, selectClass, SignatureDialog, STATUS_TONE, todayHere, type DocumentRow, type Home, type Person } from "@/components/registry/parts";
import { byCouncil, Choose, councilsOf, CouncilSelect, inTerm, termsOf, TermSelect } from "@/components/TermCouncil";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { download } from "@/lib/letterFiles";
import { trpc } from "@/lib/trpc";

type View = { at: "list" } | { at: "edit"; id: number | null; start?: DocumentInput; chosen?: Person[] } | { at: "signed" } | { at: "bulk" };

/** The register of official letters, circulars and MOUs. */
export default function AdminRegistry() {
  const home = trpc.registry.home.useQuery(undefined, { retry: false });
  const utils = trpc.useUtils();
  const params = new URLSearchParams(useSearch()), tab = params.get("tab") ?? "documents";
  const [view, setView] = useState<View>({ at: "list" }), [openId, setOpenId] = useState<number | null>(null), [pen, setPen] = useState(false);
  const d = home.data;
  const edit = async (id: number) => {
    try {
      const x = await utils.registry.open.fetch({ id });
      const { type, on, term, title, body, recipient, position, council, group, partnerId, from, until, renews, mail, noStamp, signerId } = x;
      setOpenId(null);
      setView({ at: "edit", id, start: { type, on, term, title, body, recipient, position, council, group, partnerId, from, until, renews, mail, noStamp, signerId }, chosen: x.chosen });
    } catch (e) { toast.error((e as Error).message); }
  };
  if (tab === "partners" || params.get("new")) return <Redirect to="/admin/partnerships" replace />;
  const saved = (id: number) => { setView({ at: "list" }); setOpenId(id); };
  const tabs = [["documents", "Documents"], ["permissions", "Who may issue"]];
  return (
    <div className="mx-auto max-w-6xl space-y-5 px-4 py-8 sm:px-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0"><h1 className="text-2xl font-bold text-[#1B355E]">Official letters</h1><p className="text-sm text-[#5D7086]">Every document gets a number, is signed by the right officials and is kept here with its signed PDF.</p></div>
        <Button variant="outline" onClick={() => setPen(true)}>{d?.signature ? "Your signature" : "Add your signature"}</Button>
      </div>
      {home.error && <p role="alert" className="text-sm text-red-700">{home.error.message}</p>}
      {home.isLoading && <div className="h-64 animate-pulse rounded-xl bg-white" />}
      {d && view.at === "list" && (
        <>
          <nav aria-label="Register" className="flex gap-1 overflow-x-auto border-b border-[#D9E4E1]">{tabs.map(([k, l]) => <Link key={k} href={`/admin/registry?tab=${k}`} aria-current={tab === k ? "page" : undefined} className={`whitespace-nowrap border-b-2 px-3 py-2 text-sm font-semibold ${tab === k ? "border-[#138A73] text-[#106E5B]" : "border-transparent text-[#5D7086]"}`}>{l}</Link>)}</nav>
          {tab === "permissions" ? <>{d.superAdmin && <TestPeriod on={d.testPeriod} />}<Permissions full={d.full} /></> : <Documents d={d} onOpen={setOpenId} setView={setView} />}
        </>
      )}
      {d && view.at === "edit" && <DocumentEditor key={view.id ?? "new"} home={d} id={view.id} start={view.start} chosen={view.chosen} onClose={() => setView({ at: "list" })} onSaved={saved} />}
      {d && view.at === "signed" && <DocumentEditor key="signed" home={d} id={null} signed onClose={() => setView({ at: "list" })} onSaved={saved} />}
      {d && view.at === "bulk" && <BulkLetters home={d} onClose={() => setView({ at: "list" })} />}
      {openId !== null && <DocumentDialog key={openId} id={openId} onClose={() => setOpenId(null)} onEdit={edit} />}
      <SignatureDialog open={pen} onClose={() => setPen(false)} />
    </div>
  );
}

const PAGE = 100;
function Documents({ d, onOpen, setView }: { d: Home; onOpen: (id: number) => void; setView: (v: View) => void }) {
  const utils = trpc.useUtils();
  const [text, setText] = useState(""), [type, setType] = useState<DocumentType | "">(""), [status, setStatus] = useState<DocumentStatus | "mine" | "">(d.documents.some((x) => x.toSign) ? "mine" : ""), [term, setTerm] = useState(""), [council, setCouncil] = useState(""), [sort, setSort] = useState(""), [ticked, setTicked] = useState<Set<number>>(new Set()), [most, setMost] = useState(PAGE);
  const found = d.documents.filter((x) => inTerm(x.term, term) && (!council || x.council === council) && (!type || x.type === type) && (!status || (status === "mine" ? x.toSign : x.status === status)) && `${x.number ?? ""} ${x.title} ${x.recipient} ${x.council}`.toLowerCase().includes(text.trim().toLowerCase()));
  const shown = sort === "council" ? byCouncil(found, (x) => x.council) : found;
  const chosen = shown.filter((x) => ticked.has(x.id)), drafts = chosen.filter((x) => x.status === "draft"), mine = chosen.filter((x) => x.toSign);
  const ok = (words: string) => ({ onSuccess: () => { toast.success(words); setTicked(new Set()); void utils.registry.invalidate(); }, onError: (e: { message: string }) => { toast.error(e.message); void utils.registry.invalidate(); } });
  const send = trpc.registry.send.useMutation(ok("Sent for signing.")), sign = trpc.registry.sign.useMutation(ok("Signed."));
  const website = async () => { try { const r = await utils.registry.websiteList.fetch(undefined, { staleTime: 0 }); if (!r.count) return toast.info("No signed appointment, completion or circular is in the register yet."); download(r.csv, "text/csv;charset=utf-8", `msap-letters-for-website-${todayHere()}.csv`); } catch (e) { toast.error((e as Error).message); } };
  const tick = (x: DocumentRow, on: boolean) => setTicked((s) => { const n = new Set(s); if (on) n.add(x.id); else n.delete(x.id); return n; });
  const can = (x: DocumentRow) => x.status === "draft" || x.toSign || x.mayDelete;
  const remove = trpc.registry.remove.useMutation(ok("Deleted.")), gone = chosen.filter((x) => x.mayDelete);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        {d.types.length > 0 && <Button className={primary} onClick={() => setView({ at: "edit", id: null })}>Write a letter</Button>}
        {d.types.some((t) => SERVICE_TYPES.includes(t)) && <Button variant="outline" onClick={() => setView({ at: "bulk" })}>Letters for many officials</Button>}
        {d.types.length > 0 && <Button variant="outline" onClick={() => setView({ at: "signed" })}>Upload a signed PDF</Button>}
        {d.all && <Button variant="outline" onClick={website}>List for the website</Button>}
      </div>
      {!d.types.length && <p className="text-sm text-[#5D7086]">Your position can&apos;t issue documents. The President can allow it under Who may issue. Documents you have to sign appear here.</p>}
      <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_14rem_12rem] sm:[&>*]:w-full">
        <Input aria-label="Search documents" placeholder="Search by number, subject or name" className="bg-white" value={text} onChange={(e) => setText(e.target.value)} />
        <select aria-label="Kind" className={selectClass} value={type} onChange={(e) => setType(e.target.value as DocumentType | "")}><option value="">All kinds</option>{DOCUMENT_TYPE_IDS.map((t) => <option key={t} value={t}>{DOCUMENT_TYPES[t].label}</option>)}</select>
        <select aria-label="Status" className={selectClass} value={status} onChange={(e) => setStatus(e.target.value as DocumentStatus | "mine" | "")}><option value="">Any status</option><option value="mine">Waiting for you</option>{Object.entries(DOCUMENT_STATUS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
      </div>
      <div className="flex flex-wrap gap-2">
        <TermSelect terms={termsOf(d.documents.map((x) => x.term))} value={term} onChange={setTerm} />
        <CouncilSelect councils={councilsOf(d.documents.map((x) => x.council))} value={council} onChange={setCouncil} />
        <Choose label="Sort by" all={null} value={sort} onChange={setSort} options={[["", "Newest first"], ["council", "Sort by council"]]} />
      </div>
      {shown.some(can) && (
        <div className="flex flex-wrap items-center gap-2 text-sm text-[#1B355E]">
          <label className="flex items-center gap-2"><input type="checkbox" checked={chosen.length > 0 && chosen.length === Math.min(50, shown.filter(can).length)} onChange={(e) => setTicked(new Set(e.target.checked ? shown.filter(can).slice(0, 50).map((x) => x.id) : []))} />{chosen.length ? `${chosen.length} chosen` : "Choose up to 50"}</label>
          {drafts.length > 0 && <Button size="sm" className={primary} disabled={send.isPending || drafts.length > 50} onClick={() => send.mutate({ ids: drafts.map((x) => x.id) })}>Send {drafts.length} for signing</Button>}
          {mine.length > 0 && <Button size="sm" className={primary} disabled={sign.isPending || !d.signature || mine.length > 50} onClick={() => { if (window.confirm(`Put your signature on ${mine.length} documents?`)) sign.mutate({ ids: mine.map((x) => x.id) }); }}>{d.signature ? `Sign ${mine.length}` : "Add your signature first"}</Button>}
          {gone.length > 0 && <Button size="sm" variant="outline" className="text-red-700" disabled={remove.isPending || gone.length > 50} onClick={() => { const signed = gone.filter((x) => x.status === "final").length; if (window.confirm(`Delete ${gone.length} document${gone.length === 1 ? "" : "s"}${signed ? `, ${signed} of them signed` : ""}? This can't be undone.`)) remove.mutate({ ids: gone.map((x) => x.id) }); }}>Delete {gone.length}</Button>}
        </div>
      )}
      {!shown.length && <p className="rounded-xl border border-[#D9E4E1] bg-white p-10 text-center text-sm text-[#5D7086]">{d.documents.length ? "No document matches." : "The register is empty."}</p>}
      {shown.length > 0 && <ul className="divide-y divide-[#E7EFEC] rounded-xl border border-[#D9E4E1] bg-white">{shown.slice(0, most).map((x) => (
        <li key={x.id} className="flex items-start gap-3 p-4 text-sm text-[#1B355E]">
          <input type="checkbox" aria-label={`Choose ${x.title}`} className={`mt-1 ${can(x) ? "" : "invisible"}`} disabled={!can(x)} checked={ticked.has(x.id)} onChange={(e) => tick(x, e.target.checked)} />
          <button className="min-w-0 flex-1 text-left" onClick={() => onOpen(x.id)}><span className="block break-words font-bold text-[#106E5B] underline">{x.title}</span><span className="block break-words text-[#5D7086]">{[DOCUMENT_TYPES[x.type].label, x.number, x.recipient, showPartialDate(x.on)].filter(Boolean).join(" · ")}</span></button>
          <span className="shrink-0 text-right"><Badge className={STATUS_TONE[x.status]}>{x.toSign ? "Waiting for you" : DOCUMENT_STATUS[x.status]}</Badge>{x.status === "signing" && <span className="mt-1 block text-xs text-[#5D7086]">{x.signed} of {x.signers} signed</span>}</span>
        </li>))}</ul>}
      {shown.length > most && <Button variant="outline" onClick={() => setMost(most + PAGE)}>Show more</Button>}
    </div>
  );
}

/** The super admin can sign on behalf of officials until this is switched off. */
function TestPeriod({ on }: { on: boolean }) {
  const utils = trpc.useUtils();
  const set = trpc.registry.setTestPeriod.useMutation({ onSuccess: () => { toast.success("Saved."); void utils.registry.invalidate(); }, onError: (e) => toast.error(e.message) });
  return <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#D9E4E1] bg-white p-4 text-sm text-[#1B355E]"><div className="min-w-0"><h2 className="font-bold">{on ? "Test period is on" : "Test period has ended"}</h2><p className="text-[#5D7086]">{on ? "The super admin chooses who signs and can sign on behalf of officials, always marked and recorded. The portal sends no emails by itself, only those that someone asks it to send." : "Every official signs for themselves, and the portal sends its usual emails."}</p></div><Button variant="outline" disabled={set.isPending} onClick={() => { if (!on || window.confirm("End the test period? The super admin can then no longer sign on behalf of officials, and the portal starts to send its usual emails.")) set.mutate({ on: !on }); }}>{on ? "End the test period" : "Start a test period"}</Button></div>;
}

function Permissions({ full }: { full: boolean }) {
  const utils = trpc.useUtils();
  const table = trpc.registry.table.useQuery(undefined, { retry: false });
  const save = trpc.registry.setTable.useMutation({ onSettled: () => void utils.registry.invalidate(), onError: (e) => toast.error(e.message) });
  return (
    <div className="space-y-4 text-sm text-[#1B355E]">
      <p className="text-[#5D7086]">{full ? "Tick which kinds of document each position may issue. Changes are saved at once." : "Only the National President and the super admin can change this."} Who signs is fixed:</p>
      <ul className="grid gap-x-6 gap-y-1 sm:grid-cols-2">{DOCUMENT_TYPE_IDS.map((t) => <li key={t}><strong>{DOCUMENT_TYPES[t].label}:</strong> {SIGNED_BY[DOCUMENT_TYPES[t].signs]}</li>)}</ul>
      {table.data && <ul className="divide-y divide-[#E7EFEC] rounded-xl border border-[#D9E4E1] bg-white">{table.data.map((r) => (
        <li key={r.position}><details><summary className="cursor-pointer p-4"><strong>{r.label}</strong> <span className="text-[#5D7086]">{r.types.length === DOCUMENT_TYPE_IDS.length ? "All kinds" : r.types.length ? r.types.map((t) => DOCUMENT_TYPES[t].label).join("; ") : "None"}</span></summary>
          <div className="grid gap-2 px-4 pb-4 sm:grid-cols-2">{DOCUMENT_TYPE_IDS.map((t) => <label key={t} className="flex items-center gap-2"><input type="checkbox" disabled={!full || r.position === "president" || save.isPending || table.isFetching} checked={r.types.includes(t)} onChange={(e) => save.mutate({ position: r.position, types: e.target.checked ? [...r.types, t] : r.types.filter((x) => x !== t) })} />{DOCUMENT_TYPES[t].label}</label>)}</div></details></li>))}</ul>}
    </div>
  );
}
