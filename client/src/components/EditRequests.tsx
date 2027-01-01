import { useRef, useState } from "react";
import { FileText, Paperclip, X } from "lucide-react";
import { toast } from "sonner";
import type { inferRouterOutputs } from "@trpc/server";
import { MAX_EVIDENCE_CHARS, MAX_EVIDENCE_FILES, REQUEST_FIELDS, REQUEST_STATE, TRANSFER_REASON, type RequestField, type RequestState, type TransferReason } from "@shared/councilAccess";
import type { AppRouter } from "../../../server/routers";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { FIELDS, showDate } from "@/components/MemberProfileSheet";
import { readDataUrl, shrinkImage } from "@/lib/letterFiles";
import { trpc } from "@/lib/trpc";

// Requests to change a member's record: the member's own form and answers,
// and the National Office's queue.

type MyRequest = inferRouterOutputs<AppRouter>["member"]["editRequests"]["mine"][number];
type Changes = MyRequest["changes"];
type FieldValue = string | number | null;
type Changed = Partial<Record<Exclude<RequestField, "name" | "graduationYear">, string | null> & { name: string; graduationYear: number | null }>;

const TONE: Record<RequestState, string> = {
  member: "bg-amber-100 text-amber-800", office: "bg-sky-100 text-sky-800", approved: "bg-emerald-100 text-emerald-800",
  declined: "bg-red-100 text-red-800", rejected: "bg-red-100 text-red-800", withdrawn: "bg-slate-100 text-slate-700",
};
export const StateBadge = ({ state }: { state: RequestState }) => <Badge className={`whitespace-normal ${TONE[state]}`}>{REQUEST_STATE[state]}</Badge>;
const primary = "bg-[#138A73] text-white hover:bg-[#106E5B]";
const selectClass = "h-9 w-full rounded-md border border-input bg-white px-2 text-sm";
const onError = (e: { message: string }) => toast.error(e.message);

export function ChangeList({ changes, state }: { changes: Changes; state: RequestState }) {
  return (
    <dl className="space-y-1.5 text-sm">
      {(Object.keys(changes) as RequestField[]).map((k) => (
        <div key={k} className="grid gap-x-3 sm:grid-cols-[9rem_1fr]">
          <dt className="text-[#5D7086]">{REQUEST_FIELDS[k]}</dt>
          <dd className="break-words text-[#1B355E]"><span className="font-semibold">{changes[k]!.to ?? "Empty"}</span> <span className="text-[#5D7086]">({state === "approved" ? "was" : state === "member" || state === "office" ? "now" : "stays"}: {changes[k]!.from ?? "empty"})</span></dd>
        </div>
      ))}
    </dl>
  );
}

/** Inputs for the chosen fields, and only what was really changed. */
export function useFieldDraft(current: Partial<Record<RequestField, FieldValue>>) {
  const [draft, setDraft] = useState<Record<string, string>>(() => Object.fromEntries(FIELDS.map((f) => [f.key, String(current[f.key] ?? "")])));
  const changed: Partial<Record<RequestField, FieldValue>> = {};
  for (const { key } of FIELDS) {
    const value = draft[key].trim();
    if (value !== String(current[key] ?? "")) changed[key] = value === "" ? null : key === "graduationYear" ? Number(value) : value;
  }
  return { draft, set: (key: string, value: string) => setDraft((d) => ({ ...d, [key]: value })), changed: changed as Changed };
}

export function FieldInputs({ fields, draft, set, councils = [] }: { fields: readonly RequestField[]; draft: Record<string, string>; set: (key: string, value: string) => void; councils?: string[] }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {FIELDS.filter((f) => fields.includes(f.key)).map((f) => {
        const wide = f.key === "name" || f.key === "institution" || f.key === "localCouncil";
        return (
          <div key={f.key} className={`space-y-1 ${wide ? "sm:col-span-2" : ""}`}>
            <Label htmlFor={`ask-${f.key}`}>{f.label}</Label>
            {f.key === "localCouncil" ? (
              <select id="ask-localCouncil" className={selectClass} value={draft.localCouncil} onChange={(e) => set("localCouncil", e.target.value)}>
                {!councils.includes(draft.localCouncil) && <option value={draft.localCouncil}>{draft.localCouncil || "Not set"}</option>}
                {councils.map((c) => <option key={c}>{c}</option>)}
              </select>
            ) : (
              <Input id={`ask-${f.key}`} value={draft[f.key]} maxLength={f.max} required={f.key === "name"} list={"options" in f ? `ask-list-${f.key}` : undefined}
                {...(f.key === "graduationYear" ? { type: "number", min: 1990, max: 2100 } : {})} onChange={(e) => set(f.key, e.target.value)} />
            )}
            {"options" in f && <datalist id={`ask-list-${f.key}`}>{f.options.map((o) => <option key={o} value={o} />)}</datalist>}
          </div>
        );
      })}
    </div>
  );
}

/** What the member's council asked for, waiting for the member's yes or no. */
export function ConfirmRequests() {
  const utils = trpc.useUtils();
  const mine = trpc.member.editRequests.mine.useQuery();
  const answer = trpc.member.editRequests.answer.useMutation({
    onSuccess: (_, v) => { toast.success(v.confirm ? "Confirmed. The National Office decides next." : "Declined. Nothing was changed."); void utils.member.editRequests.invalidate(); },
    onError,
  });
  return (
    <>
      {(mine.data ?? []).filter((r) => r.state === "member").map((r) => (
        <Card key={r.id} className="border-amber-300">
          <CardContent className="space-y-3">
            <h2 className="font-semibold text-[#1B355E]">Is this change to your details correct?</h2>
            <p className="text-sm text-[#5D7086]">Asked by {r.requestedBy}, {showDate(r.requestedAt)}</p>
            <ChangeList changes={r.changes} state={r.state} />
            <p className="break-words text-sm text-[#23344E]">Reason: {r.reason}</p>
            <div className="flex flex-wrap gap-2">
              <Button className={primary} disabled={answer.isPending} onClick={() => answer.mutate({ id: r.id, confirm: true })}>Yes, it is correct</Button>
              <Button variant="outline" disabled={answer.isPending} onClick={() => answer.mutate({ id: r.id, confirm: false })}>No, decline</Button>
            </div>
            <p className="text-xs text-[#5D7086]">Nothing changes until you confirm and the National Office approves.</p>
          </CardContent>
        </Card>
      ))}
    </>
  );
}

const OWN_FIELDS = (Object.keys(REQUEST_FIELDS) as RequestField[]).filter((f) => f !== "phone");

/** Settings: the member asks the National Office to change their official details. */
export function AskForChange() {
  const utils = trpc.useUtils();
  const mine = trpc.member.editRequests.mine.useQuery();
  const form = trpc.member.editRequests.form.useQuery();
  const [asking, setAsking] = useState(false);
  const withdraw = trpc.member.editRequests.withdraw.useMutation({ onSuccess: () => { toast.success("Request withdrawn."); void utils.member.editRequests.invalidate(); }, onError });
  const waiting = (mine.data ?? []).some((r) => r.state === "member" || r.state === "office");
  return (
    <>
      <ConfirmRequests />
      <Card className="msap-card">
        <CardHeader>
          <CardTitle className="text-[#1B355E]">Official details</CardTitle>
          <CardDescription>Your name, institution, local council and studies are on your card and letter. Ask the National Office to change them.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {asking && form.data ? <AskForm data={form.data} onDone={() => setAsking(false)} /> : (
            <Button variant="outline" className="msap-btn-outline" disabled={waiting || !form.data} onClick={() => setAsking(true)}>{waiting ? "You have a request waiting" : "Request a change"}</Button>
          )}
          {(mine.data ?? []).filter((r) => r.state !== "member").map((r) => (
            <div key={r.id} className="space-y-2 rounded-xl border border-[#E7EFEC] bg-[#F6F9F8] p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <StateBadge state={r.state} />
                <span className="text-xs text-[#5D7086]">{showDate(r.requestedAt)}</span>
              </div>
              <ChangeList changes={r.changes} state={r.state} />
              {r.note && <p className="break-words text-sm text-[#23344E]">National Office: {r.note}</p>}
              {r.state === "office" && r.from === "member" && <Button size="sm" variant="outline" disabled={withdraw.isPending} onClick={() => withdraw.mutate({ id: r.id })}>Withdraw request</Button>}
            </div>
          ))}
        </CardContent>
      </Card>
    </>
  );
}

function AskForm({ data, onDone }: { data: inferRouterOutputs<AppRouter>["member"]["editRequests"]["form"]; onDone: () => void }) {
  const utils = trpc.useUtils();
  const { draft, set, changed } = useFieldDraft(data.current);
  const [reason, setReason] = useState("");
  const [transfer, setTransfer] = useState<TransferReason | "">("");
  const [files, setFiles] = useState<Array<{ name: string; data: string }>>([]);
  const picker = useRef<HTMLInputElement>(null);
  const create = trpc.member.editRequests.create.useMutation({
    onSuccess: () => { toast.success("Sent to the National Office."); void utils.member.editRequests.invalidate(); onDone(); },
    onError,
  });
  const moving = "localCouncil" in changed && Boolean(data.current.localCouncil);

  const add = async (picked: FileList | null) => {
    for (const file of Array.from(picked ?? []).slice(0, MAX_EVIDENCE_FILES - files.length)) {
      try {
        const url = file.type === "application/pdf" ? await readDataUrl(file) : await shrinkImage(file, 2000, "image/jpeg");
        if (url.length > MAX_EVIDENCE_CHARS) throw new Error(`${file.name} is too large. Please use a file under 1.5 MB.`);
        setFiles((f) => [...f, { name: file.name.slice(-120), data: url }]);
      } catch (e) {
        toast.error((e as Error).message);
      }
    }
    if (picker.current) picker.current.value = "";
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!Object.keys(changed).length) return void toast.error("Change at least one detail first.");
    if (moving && !files.length) return void toast.error("Attach evidence for the change of council.");
    create.mutate({ fields: changed, reason, transfer: transfer || null, evidence: files });
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      <FieldInputs fields={OWN_FIELDS} draft={draft} set={set} councils={data.councils} />
      <div className="space-y-1">
        <Label htmlFor="ask-transfer">Are you changing college or council?</Label>
        <select id="ask-transfer" className={selectClass} value={transfer} required={moving} onChange={(e) => setTransfer(e.target.value as TransferReason | "")}>
          <option value="">{moving ? "Choose a reason" : "No"}</option>
          {(Object.keys(TRANSFER_REASON) as TransferReason[]).map((k) => <option key={k} value={k}>{TRANSFER_REASON[k]}</option>)}
        </select>
      </div>
      <div className="space-y-1">
        <Label htmlFor="ask-reason">Why should this change?</Label>
        <Textarea id="ask-reason" rows={3} value={reason} required minLength={5} maxLength={500} onChange={(e) => setReason(e.target.value)} />
      </div>
      <div className="space-y-2">
        <p className="text-sm font-medium text-[#1B355E]">Evidence{moving || transfer ? "" : " (optional)"}</p>
        <p className="text-sm text-[#5D7086]">For a change of council, attach official proof, such as your migration letter, NOC or new admission letter. Up to {MAX_EVIDENCE_FILES} files, PDF or picture. Only the National Office can open them.</p>
        {files.map((f, i) => (
          <p key={i} className="flex items-center gap-2 text-sm text-[#1B355E]"><FileText className="h-4 w-4 shrink-0" aria-hidden /><span className="min-w-0 truncate">{f.name}</span>
            <button type="button" aria-label={`Remove ${f.name}`} className="p-1 text-red-700" onClick={() => setFiles(files.filter((_, n) => n !== i))}><X className="h-4 w-4" aria-hidden /></button></p>
        ))}
        <input ref={picker} type="file" multiple hidden accept="application/pdf,image/png,image/jpeg,image/webp" onChange={(e) => void add(e.target.files)} />
        {files.length < MAX_EVIDENCE_FILES && <Button type="button" variant="outline" size="sm" onClick={() => picker.current?.click()}><Paperclip className="mr-1.5 h-4 w-4" aria-hidden /> Attach a file</Button>}
      </div>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={onDone}>Cancel</Button>
        <Button type="submit" className={primary} disabled={create.isPending}>{create.isPending ? "Sending…" : "Send to the National Office"}</Button>
      </div>
    </form>
  );
}

/** The National Office's queue, waiting ones first. */
export function RequestQueue() {
  const list = trpc.admin.editRequests.list.useQuery();
  if (list.isLoading) return <p className="py-10 text-center text-sm text-[#5D7086]">Loading…</p>;
  if (list.error) return <p className="py-10 text-center text-sm text-red-700">{list.error.message}</p>;
  const rows = [...(list.data ?? [])].sort((a, b) => Number(b.state === "office") - Number(a.state === "office"));
  if (!rows.length) return <p className="py-10 text-center text-sm text-[#5D7086]">No change requests yet.</p>;
  return <div className="space-y-3">{rows.map((r) => <QueueItem key={r.id} r={r} />)}</div>;
}

function QueueItem({ r }: { r: inferRouterOutputs<AppRouter>["admin"]["editRequests"]["list"][number] }) {
  const utils = trpc.useUtils();
  const [note, setNote] = useState("");
  const decide = trpc.admin.editRequests.decide.useMutation({
    onSuccess: (res, v) => {
      toast.success(v.approve ? "Approved. The record is updated." : "Not approved. The member was told.");
      if (res.reissue) toast.message("The issued card shows the old details until the re-issue is approved in the Card Queue.");
      void utils.admin.editRequests.invalidate();
      void utils.admin.members.invalidate();
    },
    onError,
  });
  const open = async (key: string) => {
    const tab = window.open("", "_blank");
    try {
      const blob = await (await fetch(await utils.admin.editRequests.evidence.fetch({ id: r.id, key }))).blob();
      const url = URL.createObjectURL(blob);
      if (tab) tab.location.href = url;
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (e) {
      tab?.close();
      toast.error((e as Error).message);
    }
  };
  return (
    <Card>
      <CardContent className="space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <p className="font-semibold text-[#1B355E]">{r.member.name}</p>
            <p className="text-sm text-[#5D7086]">{r.member.membershipId ?? "No membership ID"}. Asked by {r.from === "member" ? "the member" : r.requestedBy}, {showDate(r.requestedAt)}</p>
          </div>
          <StateBadge state={r.state} />
        </div>
        <ChangeList changes={r.changes} state={r.state} />
        <p className="break-words text-sm text-[#23344E]">{r.transfer && <span className="font-semibold">{TRANSFER_REASON[r.transfer]}. </span>}Reason: {r.reason}</p>
        {r.evidence.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {r.evidence.map((f) => <Button key={f.key} size="sm" variant="outline" className="max-w-full" onClick={() => void open(f.key)}><FileText className="mr-1.5 h-4 w-4 shrink-0" aria-hidden /><span className="truncate">{f.name}</span></Button>)}
          </div>
        )}
        {r.state === "office" ? (
          <>
            {r.changes.localCouncil && r.member.membershipId && <p className="text-sm text-[#5D7086]">The membership ID stays {r.member.membershipId}. You can change it in the member&apos;s record if the new council needs its own code.</p>}
            <Input aria-label="Note to the member" placeholder="Note to the member (optional)" maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
            <div className="flex flex-wrap gap-2">
              <Button className={primary} disabled={decide.isPending} onClick={() => decide.mutate({ id: r.id, approve: true, note })}>Approve</Button>
              <Button variant="outline" disabled={decide.isPending} onClick={() => decide.mutate({ id: r.id, approve: false, note })}>Do not approve</Button>
            </div>
          </>
        ) : r.decidedBy && <p className="text-xs text-[#5D7086]">{showDate(r.decidedAt)}, by {r.decidedBy}{r.note && `: ${r.note}`}</p>}
      </CardContent>
    </Card>
  );
}
