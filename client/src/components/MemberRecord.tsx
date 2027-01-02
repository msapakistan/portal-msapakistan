import { useState } from "react";
import { Link } from "wouter";
import { ExternalLink, FileText, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import type { inferRouterOutputs } from "@trpc/server";
import { MAX_EVIDENCE_CHARS } from "@shared/councilAccess";
import { showPartialDate } from "@shared/councilProfile";
import { positionInput, RECORD_KINDS, recordInput, showTerm, type RecordKind } from "@shared/memberRecord";
import { NATIONAL_GROUPS } from "@shared/nationalOfficials";
import type { AppRouter } from "../../../server/routers";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { BodyPick, PositionPick, TermPick } from "@/components/PositionPick";
import { lcName } from "@/components/TermCouncil";
import { Section, showDate } from "@/components/MemberProfileSheet";
import { openDataUrl, readDataUrl } from "@/lib/letterFiles";
import { trpc } from "@/lib/trpc";

type Full = inferRouterOutputs<AppRouter>["member"]["record"]["get"];
export type RecordData = Omit<Full, "changes"> & { changes?: Full["changes"] };

const OUTCOME: Record<string, string> = {
  warning: "Written warning", withhold_certificates: "Certificates withheld", deny_opportunities: "Not eligible for opportunities for now", expulsion: "Membership terminated",
  no_action: "Closed, no action taken", dismissed: "Closed, complaint dismissed",
};
const CHANGE: Record<string, string> = { suspend: "Membership suspended", terminate: "Membership terminated", reinstate: "Membership reinstated" };
const ROLE: Record<string, string> = { coordinator: "Activity coordinator", committee: "Organizing committee" };
export const roleName = (role: string) => ROLE[role] ?? role.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());

function Item({ title, under, side, children }: { title: string; under?: string; side?: string; children?: React.ReactNode }) {
  return (
    <li className="flex flex-wrap items-start justify-between gap-x-3 gap-y-0.5 text-sm">
      <span className="min-w-0 flex-1 basis-48 break-words"><span className="font-semibold text-[#1B355E]">{title}</span>{under && <span className="block text-[#5D7086]">{under}</span>}{children}</span>
      {side && <span className="shrink-0 text-xs text-[#5D7086]">{side}</span>}
    </li>
  );
}

const linkClass = "mt-0.5 inline-flex items-center gap-1 font-semibold text-[#106E5B] underline-offset-2 hover:underline";

/**
 * What a member has earned and held, and any case about them. `openFile` reads
 * an attached file; `caseHref` is where a case's details are.
 */
export function RecordSections({ record, openFile, caseHref, editPositionsOf }: { record: RecordData; openFile: (entryId: number) => Promise<string>; caseHref?: (id: number) => string; /** The member whose positions this reader may change. */ editPositionsOf?: number }) {
  const open = async (id: number) => {
    try { await openDataUrl(() => openFile(id)); } catch (e) { toast.error((e as Error).message); }
  };
  const papers = (list: Array<Omit<RecordData["certificates"][number], "term">>, empty: string) => (list.length ? (
    <ul className="space-y-2.5">
      {list.map((c, i) => (
        <Item key={i} title={c.title} under={[c.issuer, c.details].filter(Boolean).join(". ")} side={c.on ? showPartialDate(c.on) : undefined}>
          {c.entryId !== null && <button type="button" className={linkClass} onClick={() => void open(c.entryId!)}><FileText className="h-3.5 w-3.5" aria-hidden /> Open</button>}
          {c.entryId === null && c.url && <a href={c.url} target="_blank" rel="noopener noreferrer" className={linkClass}><ExternalLink className="h-3.5 w-3.5" aria-hidden /> Open</a>}
        </Item>
      ))}
    </ul>
  ) : <p className="text-sm text-[#5D7086]">{empty}</p>);
  return (
    <>
      <Section title="Certificates">{papers(record.certificates, "None in the portal yet.")}</Section>
      <Section title="Achievements">{papers(record.achievements, "None recorded yet.")}</Section>
      <Section title="Positions held">
        {record.positions.length ? <ul className="space-y-2.5">{record.positions.map((p, i) => editPositionsOf
          ? <EditablePosition key={`${p.source}|${p.id}|${p.title}|${p.term}`} userId={editPositionsOf} council={record.council} position={p} />
          : <Item key={i} title={p.title} under={p.body} side={showTerm(p.term)} />)}</ul> : <p className="text-sm text-[#5D7086]">None recorded yet.</p>}
        {editPositionsOf && <AddPosition userId={editPositionsOf} council={record.council} />}
      </Section>
      <Section title="Activities">
        {record.activities.length ? <ul className="space-y-2.5">{record.activities.map((a, i) => <Item key={i} title={a.title} under={roleName(a.role)} side={a.on ? showPartialDate(a.on) : undefined} />)}</ul> : <p className="text-sm text-[#5D7086]">None recorded yet.</p>}
      </Section>
      <CaseSections record={record} caseHref={caseHref} />
    </>
  );
}

/** Cases about the member, only when there are any. */
export function CaseSections({ record, caseHref }: { record: RecordData; caseHref?: (id: number) => string }) {
  const { investigations, actions, changes = [] } = record;
  const cases = (list: RecordData["investigations"]) => list.map((c) => (
    <Item key={c.id} title={c.outcome ? OUTCOME[c.outcome] ?? c.outcome : `Open: ${c.stage}`} under={`Case ${c.number}, notice sent ${showDate(c.issuedAt)}`}>
      {caseHref && <Link href={caseHref(c.id)} className={linkClass}>See details</Link>}
    </Item>
  ));
  return (
    <>
      {investigations.length > 0 && (
        <Section title="Investigations">{investigations.length ? <ul className="space-y-2.5">{cases(investigations)}</ul> : <p className="text-sm text-[#5D7086]">None.</p>}</Section>
      )}
      {actions.length + changes.length > 0 && (
        <Section title="Disciplinary action and membership changes">
          {actions.length + changes.length ? (
            <ul className="space-y-2.5">{cases(actions)}{changes.map((c) => <Item key={`m${c.id}`} title={CHANGE[c.action] ?? c.action} side={showDate(c.on)} />)}</ul>
          ) : <p className="text-sm text-[#5D7086]">None.</p>}
        </Section>
      )}
    </>
  );
}

type Position = RecordData["positions"][number];

function usePositionSaved(onDone: () => void) {
  const utils = trpc.useUtils();
  return { onSuccess: () => { toast.success("Saved."); void utils.admin.members.record.invalidate(); void utils.admin.councils.invalidate(); void utils.admin.nationalOfficials.invalidate(); onDone(); }, onError: (e: { message: string }) => toast.error(e.message) };
}

function EditablePosition({ userId, council, position: p }: { userId: number; council: string; position: Position }) {
  const [mode, setMode] = useState<"show" | "edit" | "remove">("show");
  const remove = trpc.admin.members.record.removePosition.useMutation(usePositionSaved(() => setMode("show")));
  if (mode === "edit") return <li><PositionForm userId={userId} council={council} position={p} onDone={() => setMode("show")} /></li>;
  return (
    <li className="text-sm">
      <div className="flex items-start gap-2">
        <span className="min-w-0 flex-1 break-words"><span className="font-semibold text-[#1B355E]">{p.title}</span><span className="block text-[#5D7086]">{[p.body, showTerm(p.term)].filter(Boolean).join(", ")}</span></span>
        <Button size="icon" variant="ghost" className="h-8 w-8" aria-label={`Edit ${p.title}, ${p.term}`} onClick={() => setMode("edit")}><Pencil className="h-4 w-4" /></Button>
        <Button size="icon" variant="ghost" className="h-8 w-8" aria-label={`Remove ${p.title}, ${p.term}`} onClick={() => setMode("remove")}><Trash2 className="h-4 w-4 text-red-700" /></Button>
      </div>
      {mode === "remove" && (
        <div className="mt-1 flex flex-wrap items-center gap-2 rounded-lg bg-red-50 p-2 text-red-900">
          <span className="flex-1 basis-40">Remove this position?{KEPT_IN[p.source] && ` It also leaves ${KEPT_IN[p.source]}.`}</span>
          <Button size="sm" variant="outline" onClick={() => setMode("show")}>Keep</Button>
          <Button size="sm" variant="destructive" disabled={remove.isPending} onClick={() => remove.mutate({ userId, was: ref(p) })}>Remove</Button>
        </div>
      )}
    </li>
  );
}
const KEPT_IN = { national: "the national officials list", council: "the council's list of officials", added: "" };
const ref = (p: Position) => ({ source: p.source, id: p.id, title: p.title, term: p.term });

function AddPosition({ userId, council }: { userId: number; council: string }) {
  const [open, setOpen] = useState(false);
  return <div className="mt-3">{open ? <PositionForm userId={userId} council={council} position={null} onDone={() => setOpen(false)} /> : <Button size="sm" variant="outline" onClick={() => setOpen(true)}><Plus className="mr-1.5 h-4 w-4" aria-hidden /> Add a position</Button>}</div>;
}

function PositionForm({ userId, council, position: p, onDone }: { userId: number; council: string; position: Position | null; onDone: () => void }) {
  const [draft, setDraft] = useState({ title: p?.title ?? "", body: p?.body ?? "", term: p?.term ?? "" });
  const councils = trpc.admin.councils.list.useQuery();
  const save = trpc.admin.members.record.savePosition.useMutation(usePositionSaved(onDone));
  const id = `pos-${p ? `${p.source}-${p.id ?? p.title}-${p.term}` : "new"}`.replace(/\W/g, "-");
  const set = (patch: Partial<typeof draft>) => setDraft((d) => ({ ...d, ...patch }));
  return (
    <form className="space-y-3 rounded-lg border border-[#138A73] bg-[#FBFDFC] p-3" onSubmit={(e) => {
      e.preventDefault();
      const checked = positionInput.safeParse(draft);
      if (!checked.success) return void toast.error(checked.error.issues[0].message);
      save.mutate({ userId, was: p && ref(p), position: checked.data });
    }}>
      <div className="space-y-1"><Label htmlFor={`${id}-t`}>Position</Label><PositionPick id={`${id}-t`} scope={p && p.source !== "added" ? p.source : undefined} value={draft.title} onPick={(title, body) => set({ title, ...(p?.source === "council" || !body ? {} : { body: body === "council" ? council : body }) })} /></div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1"><Label htmlFor={`${id}-b`}>Body</Label>
          {p?.source === "national" ? <select id={`${id}-b`} className="h-9 w-full rounded-md border border-input bg-white px-2 text-sm" value={draft.body} onChange={(e) => set({ body: e.target.value })}>{NATIONAL_GROUPS.map((g) => (g === "Other" ? "National" : g)).map((g) => <option key={g}>{g}</option>)}</select>
            : <BodyPick id={`${id}-b`} disabled={p?.source === "council"} councils={councils.data?.map((c) => lcName(c.name)) ?? []} value={draft.body} onPick={(body) => set({ body })} />}</div>
        <div className="space-y-1"><Label htmlFor={`${id}-y`}>Term</Label><TermPick id={`${id}-y`} value={draft.term} onPick={(term) => set({ term })} /></div>
      </div>
      {p && KEPT_IN[p.source] && <p className="text-xs text-[#5D7086]">This also changes {KEPT_IN[p.source]}.</p>}
      <div className="flex justify-end gap-2"><Button type="button" size="sm" variant="outline" onClick={onDone}>Cancel</Button><Button type="submit" size="sm" disabled={save.isPending} className="bg-[#138A73] text-white hover:bg-[#106E5B]">{save.isPending ? "Saving…" : "Save"}</Button></div>
    </form>
  );
}

/** One PDF or picture under 1.5 MB, as a data URL. */
export function FilePick({ id, file, onPick, maxMb = 1.5 }: { id: string; file: { name: string; data: string } | null; onPick: (f: { name: string; data: string } | null) => void; maxMb?: number }) {
  return (
    <div className="space-y-1">
      <Input id={id} type="file" accept="application/pdf,image/png,image/jpeg" className="bg-white" onChange={async (e) => {
        const picked = e.target.files?.[0];
        if (!picked) return onPick(null);
        try {
          const data = await readDataUrl(picked);
          if (maxMb === 1.5 ? data.length > MAX_EVIDENCE_CHARS : picked.size > maxMb * 1024 * 1024) throw new Error(`This file is too large. Use one under ${maxMb} MB.`);
          onPick({ name: picked.name.slice(-120), data });
        } catch (err) {
          e.target.value = "";
          onPick(null);
          toast.error((err as Error).message);
        }
      }} />
      <p className="text-xs text-[#5D7086]">{file ? "Ready to save." : `PDF, PNG or JPEG, under ${maxMb} MB.`}</p>
    </div>
  );
}

/** The record inside the National Office's member sheet, with adding and removing. */
export function OfficialRecord({ userId, mayEdit }: { userId: number; mayEdit: boolean }) {
  const utils = trpc.useUtils();
  const query = trpc.admin.members.record.get.useQuery({ userId }, { retry: false });
  const [adding, setAdding] = useState(false);
  const remove = trpc.admin.members.record.remove.useMutation({ onSuccess: () => { toast.success("Removed."); void utils.admin.members.record.invalidate(); }, onError: (e) => toast.error(e.message) });
  if (query.error) return <p className="text-sm text-red-700">{query.error.message}</p>;
  if (!query.data) return <div className="h-32 animate-pulse rounded-lg bg-[#EEF3F2]" />;
  const added = query.data.added.filter((e) => e.kind !== "position");
  return (
    <>
      {/* The sheet lists status changes itself. */}
      <RecordSections record={{ ...query.data, changes: [] }} openFile={(entryId) => utils.admin.members.record.file.fetch({ userId, entryId })} caseHref={() => "/admin/disciplinary"} editPositionsOf={mayEdit ? userId : undefined} />
      {mayEdit && (
        <Section title="Add to this record">
          {added.length > 0 && !adding && (
            <ul className="mb-3 space-y-1 text-sm">
              {added.map((e) => (
                <li key={e.id} className="flex items-center justify-between gap-2"><span className="min-w-0 break-words text-[#1B355E]">{RECORD_KINDS[e.kind]}: {e.title}</span>
                  <Button size="icon" variant="ghost" aria-label={`Remove ${e.title}`} disabled={remove.isPending} onClick={() => remove.mutate({ userId, entryId: e.id })}><Trash2 className="h-4 w-4 text-red-700" /></Button></li>
              ))}
            </ul>
          )}
          {adding ? <AddEntry userId={userId} onDone={() => setAdding(false)} /> : <Button size="sm" variant="outline" onClick={() => setAdding(true)}><Plus className="mr-1.5 h-4 w-4" aria-hidden /> Add a certificate or achievement</Button>}
        </Section>
      )}
    </>
  );
}

function AddEntry({ userId, onDone }: { userId: number; onDone: () => void }) {
  const utils = trpc.useUtils();
  const [draft, setDraft] = useState({ kind: "certificate" as RecordKind, title: "", issuer: "MSA-Pakistan", on: "", details: "", link: "" });
  const [file, setFile] = useState<{ name: string; data: string } | null>(null);
  const add = trpc.admin.members.record.add.useMutation({ onSuccess: () => { toast.success("Added to the record."); void utils.admin.members.record.invalidate(); onDone(); }, onError: (e) => toast.error(e.message) });
  const set = (patch: Partial<typeof draft>) => setDraft((d) => ({ ...d, ...patch }));
  const field = (key: "title" | "issuer" | "on" | "details" | "link", label: string, placeholder = "") => (
    <div className="space-y-1"><Label htmlFor={`rec-${key}`}>{label}</Label><Input id={`rec-${key}`} value={draft[key]} placeholder={placeholder} onChange={(e) => set({ [key]: e.target.value })} /></div>
  );
  return (
    <form className="space-y-3" onSubmit={(e) => {
      e.preventDefault();
      const checked = recordInput.safeParse({ ...draft, on: draft.on.trim() || null, link: draft.link.trim() || null });
      if (!checked.success) return void toast.error(checked.error.issues[0].message);
      add.mutate({ userId, entry: checked.data, file });
    }}>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1"><Label htmlFor="rec-kind">Kind</Label>
          <select id="rec-kind" className="h-9 w-full rounded-md border border-input bg-white px-2 text-sm" value={draft.kind} onChange={(e) => set({ kind: e.target.value as RecordKind })}>{(["certificate", "achievement"] as RecordKind[]).map((k) => <option key={k} value={k}>{RECORD_KINDS[k]}</option>)}</select></div>
        {field("on", "Date", "2026-05-12 or 2026-05")}
      </div>
      {field("title", "Title")}
      {field("issuer", "Issued by")}
      {field("details", "Details")}
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1"><Label htmlFor="rec-file">File</Label><FilePick id="rec-file" file={file} onPick={setFile} /></div>
        {field("link", "Or a link", "https://")}
      </div>
      <div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={onDone}>Cancel</Button><Button type="submit" disabled={add.isPending} className="bg-[#138A73] text-white hover:bg-[#106E5B]">{add.isPending ? "Saving…" : "Add"}</Button></div>
    </form>
  );
}
