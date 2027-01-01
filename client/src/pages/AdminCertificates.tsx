import { useState } from "react";
import { Link, useParams } from "wouter";
import { ArrowLeft, Award, Download, Eye, Mail, Plus, Search, Trash2 } from "lucide-react";
import { toast } from "sonner";
import type { inferRouterOutputs } from "@trpc/server";
import { CERTIFICATE_ROLE_IDS, CERTIFICATE_ROLES, signatorySchema, type CertificateRole, type Signatory } from "@shared/certificates";
import type { AppRouter } from "../../../server/routers";
import { ExportLinks } from "@/components/CertificateExport";
import LetterPreview from "@/components/LetterPreview";
import { showDate } from "@/components/MemberProfileSheet";
import { EMPTY_SIGNATORY, SignatoryFields } from "@/components/SignatoryFields";
import { SpreadsheetInput } from "@/components/SpreadsheetInput";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useModuleAccess } from "@/hooks/useModuleAccess";
import { downloadFrom } from "@/lib/letterFiles";
import { trpc } from "@/lib/trpc";

type Data = inferRouterOutputs<AppRouter>["admin"]["activities"]["certificates"]["open"];
type Person = Data["people"][number];
const primary = "bg-[#138A73] text-white hover:bg-[#106E5B]";
const selectClass = "h-9 rounded-md border border-input bg-white px-2 text-sm";
const SAMPLE = [
  ["Name", "Email", "Membership ID", "Role", "Institution"],
  ["Ayesha Example", "ayesha@example.com", "", "Participant", "Example Medical College"],
  ["Bilal Example", "", "MSAP-F2-0000/2026", "Organizing Committee", ""],
  ["Sara Example", "sara@example.com", "", "Activity Coordinator", "Example Dental College"],
];
const inForce = (p: Person) => Boolean(p.certificate && !p.certificate.cancelledAt);
const onError = (e: { message: string }) => toast.error(e.message);

const RoleSelect = ({ value, onChange, label, disabled }: { value: CertificateRole; onChange: (r: CertificateRole) => void; label: string; disabled?: boolean }) => (
  <select aria-label={label} className={selectClass} value={value} disabled={disabled} onChange={(e) => onChange(e.target.value as CertificateRole)}>
    {CERTIFICATE_ROLE_IDS.map((r) => <option key={r} value={r}>{CERTIFICATE_ROLES[r]}</option>)}
  </select>
);

const emailNote = (r: { sent: number; waiting: number; noAddress: number }) =>
  [`${r.sent} emailed.`, r.waiting ? `${r.waiting} not sent: today's email limit is reached. Select them and email again tomorrow.` : "", r.noAddress ? `No email address for ${r.noAddress}; download ${r.noAddress === 1 ? "that one" : "those"} instead.` : ""].filter(Boolean).join(" ");

/** The people of one activity and their certificates. */
export default function AdminCertificates() {
  const activityId = Number(useParams<{ id: string }>().id);
  const mayEdit = useModuleAccess().hasAccess("activities", "edit");
  const query = trpc.admin.activities.certificates.open.useQuery({ activityId }, { enabled: activityId > 0, retry: false });
  const d = query.data;
  return (
    <div className="space-y-5 py-6">
      <Link href="/admin/certificates" className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#106E5B] hover:underline"><ArrowLeft className="h-4 w-4" aria-hidden /> Certificates</Link>
      {query.error && <p role="alert" className="text-sm text-red-700">{query.error.message}</p>}
      {query.isLoading && <div className="h-64 animate-pulse rounded-xl bg-white" />}
      {d && <Page data={d} mayEdit={mayEdit} />}
    </div>
  );
}

function Page({ data: d, mayEdit }: { data: Data; mayEdit: boolean }) {
  const utils = trpc.useUtils();
  const activityId = d.activity.id;
  const refresh = () => void utils.admin.activities.invalidate();
  const [adding, setAdding] = useState(false);
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const [filter, setFilter] = useState<CertificateRole | "">("");
  const [send, setSend] = useState(true);
  const [preview, setPreview] = useState<Person | null>(null);
  const [sure, setSure] = useState<number | null>(null);
  const clear = () => { setPicked(new Set()); refresh(); };

  const issue = trpc.admin.activities.certificates.issue.useMutation({ onSuccess: (r) => { toast.success(`${r.issued} certificate${r.issued === 1 ? "" : "s"} issued.${r.email ? ` ${emailNote(r.email)}` : ""}`, { duration: 9000 }); clear(); }, onError });
  const email = trpc.admin.activities.certificates.email.useMutation({ onSuccess: (r) => { toast.success(emailNote(r), { duration: 9000 }); clear(); }, onError });
  const remove = trpc.admin.activities.certificates.remove.useMutation({ onSuccess: (r) => { toast.success(`${r.removed} removed.${r.kept ? ` ${r.kept} kept, because a certificate was issued to them.` : ""}`); clear(); }, onError });
  const cancel = trpc.admin.activities.certificates.cancel.useMutation({ onSuccess: () => { toast.success("Certificate cancelled. Its QR code now says so."); setSure(null); refresh(); }, onError });
  const setRole = trpc.admin.activities.certificates.setRole.useMutation({ onSuccess: refresh, onError });
  const busy = issue.isPending || email.isPending || remove.isPending;

  const shown = d.people.filter((p) => !filter || p.role === filter);
  const chosen = shown.filter((p) => picked.has(p.id));
  const toIssue = (chosen.length ? chosen : shown).filter((p) => !inForce(p));
  const done = chosen.filter(inForce);
  const ready = d.term.ready && d.activity.status === "completed";
  const all = shown.length > 0 && chosen.length === shown.length;
  const toggle = (id: number) => setPicked((s) => { const n = new Set(s); if (!n.delete(id)) n.add(id); return n; });

  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#1B355E]">{d.activity.title}</h1>
          <p className="text-sm text-[#5D7086]">People and certificates{d.activity.when ? `, held ${d.activity.when}` : ""}. Signed by the {d.term.name} officials.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {mayEdit && d.people.some(inForce) && <ExportLinks query={`activity=${activityId}`} files={d.term.ready ? d.people.filter(inForce).length : 0} />}
          {d.mayDesign && <Button variant="outline" asChild><Link href="/admin/certificate-design">Design and signatures</Link></Button>}
          {mayEdit && <Button className={primary} onClick={() => setAdding(true)}><Plus className="mr-1 h-4 w-4" aria-hidden /> Add people</Button>}
        </div>
      </div>

      {!d.term.ready && <p className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">The {d.term.name} certificate has no signatures yet. {d.mayDesign ? "Add them under Design and signatures." : "The super admin or the National President adds them."} You can already list the people.</p>}
      {d.activity.status !== "completed" && <p className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">Mark this activity as completed before you issue certificates.</p>}

      {mayEdit && d.lead && <Lead key={JSON.stringify(d.lead)} activityId={activityId} lead={d.lead} onSaved={refresh} />}

      <div className="flex flex-wrap items-center gap-3">
        <select aria-label="Show" className={selectClass} value={filter} onChange={(e) => { setFilter(e.target.value as CertificateRole | ""); setPicked(new Set()); }}>
          <option value="">Everyone ({d.people.length})</option>
          {CERTIFICATE_ROLE_IDS.map((r) => <option key={r} value={r}>{CERTIFICATE_ROLES[r]} ({d.people.filter((p) => p.role === r).length})</option>)}
        </select>
        {mayEdit && (
          <>
            <Button className={primary} disabled={!ready || !toIssue.length || busy} onClick={() => issue.mutate({ activityId, ids: toIssue.map((p) => p.id), email: send })}><Award className="mr-1.5 h-4 w-4" aria-hidden /> {issue.isPending ? "Issuing…" : shown.length && !toIssue.length ? "All issued" : `Issue ${toIssue.length} certificate${toIssue.length === 1 ? "" : "s"}`}</Button>
            <label className="flex items-center gap-2 text-sm text-[#1B355E]"><Checkbox checked={send} onCheckedChange={(v) => setSend(v === true)} /> Email each person the link</label>
            {done.length > 0 && <Button variant="outline" disabled={busy} onClick={() => email.mutate({ activityId, ids: done.map((p) => p.id) })}><Mail className="mr-1.5 h-4 w-4" aria-hidden /> Email {done.length} again</Button>}
            {chosen.length > 0 && <Button variant="ghost" className="text-red-700" disabled={busy} onClick={() => remove.mutate({ activityId, ids: chosen.map((p) => p.id) })}><Trash2 className="mr-1.5 h-4 w-4" aria-hidden /> Take {chosen.length} off the list</Button>}
          </>
        )}
      </div>

      <div className="overflow-x-auto rounded-xl border border-[#D9E4E1] bg-white">
        <Table>
          <TableHeader><TableRow>{mayEdit && <TableHead className="w-10"><Checkbox aria-label="Select everyone shown" checked={all} onCheckedChange={() => setPicked(all ? new Set() : new Set(shown.map((p) => p.id)))} /></TableHead>}<TableHead>Name</TableHead><TableHead>Role</TableHead><TableHead>Certificate</TableHead><TableHead className="text-right">Actions</TableHead></TableRow></TableHeader>
          <TableBody>
            {shown.map((p) => (
              <TableRow key={p.id}>
                {mayEdit && <TableCell><Checkbox aria-label={`Select ${p.name}`} checked={picked.has(p.id)} onCheckedChange={() => toggle(p.id)} /></TableCell>}
                <TableCell className="min-w-52 whitespace-normal"><span className="font-semibold text-[#1B355E]">{p.name}</span><span className="block text-xs text-[#5D7086]">{[p.member ? p.membershipId ?? "Has an account" : "Not a member", p.from, p.hasEmail ? "" : "no email"].filter(Boolean).join(", ")}</span></TableCell>
                <TableCell>{mayEdit && !inForce(p) ? <RoleSelect label={`Role of ${p.name}`} value={p.role} disabled={setRole.isPending} onChange={(role) => setRole.mutate({ activityId, id: p.id, role })} /> : CERTIFICATE_ROLES[p.role]}</TableCell>
                <TableCell className="whitespace-normal text-sm">{!p.certificate ? "Not issued" : p.certificate.cancelledAt ? <span className="text-red-700">Cancelled {showDate(p.certificate.cancelledAt)}</span> : <><span className="font-mono text-xs font-semibold text-[#1B355E]">{p.certificate.number}</span><span className="block text-xs text-[#5D7086]">Issued {showDate(p.certificate.issuedAt)}{p.certificate.emailedAt ? ", emailed" : ""}</span></>}</TableCell>
                <TableCell className="whitespace-nowrap text-right">
                  {inForce(p) ? (
                    <>
                      <Button size="sm" variant="ghost" onClick={() => void downloadFrom(p.certificate!.url, `${p.certificate!.number} ${p.name.replace(/[^\w ]+/g, "")}.pdf`).catch(onError)}><Download className="mr-1 h-4 w-4" aria-hidden /> Download</Button>
                      {mayEdit && <Button size="sm" variant="ghost" className="text-red-700" disabled={cancel.isPending} onClick={() => (sure === p.id ? cancel.mutate({ activityId, id: p.id }) : setSure(p.id))}>{sure === p.id ? "Cancel it?" : "Cancel"}</Button>}
                    </>
                  ) : d.term.ready && <Button size="sm" variant="ghost" onClick={() => setPreview(p)}><Eye className="mr-1 h-4 w-4" aria-hidden /> Preview</Button>}
                </TableCell>
              </TableRow>
            ))}
            {!shown.length && <TableRow><TableCell colSpan={5} className="py-10 text-center text-[#5D7086]">{d.people.length ? "Nobody has this role." : "Nobody is on the list yet. Add the coordinators, the organizing committee and the participants."}</TableCell></TableRow>}
          </TableBody>
        </Table>
      </div>

      {adding && <AddPeople activityId={activityId} listed={d.people} onClose={() => setAdding(false)} onAdded={refresh} />}
      {preview && <Preview activityId={activityId} person={preview} onClose={() => setPreview(null)} />}
    </>
  );
}

function Preview({ activityId, person, onClose }: { activityId: number; person: Person; onClose: () => void }) {
  const query = trpc.admin.activities.certificates.preview.useQuery({ activityId, id: person.id }, { retry: false, gcTime: 0 });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-3xl">
        <DialogHeader><DialogTitle>Preview for {person.name}</DialogTitle><DialogDescription>Nothing is issued yet. The number and the QR code appear when you issue it.</DialogDescription></DialogHeader>
        {query.error ? <p role="alert" className="text-sm text-red-700">{query.error.message}</p> : <LetterPreview pdf={query.data ?? null} busy={query.isLoading} label="certificate" landscape />}
      </DialogContent>
    </Dialog>
  );
}

/** One more signature, such as the activity's lead. */
function Lead({ activityId, lead, onSaved }: { activityId: number; lead: Signatory | null; onSaved: () => void }) {
  const [draft, setDraft] = useState<Signatory | null>(null);
  const save = trpc.admin.activities.certificates.setLead.useMutation({ onSuccess: () => { toast.success("Saved."); setDraft(null); onSaved(); }, onError });
  if (!draft) {
    return (
      <p className="text-sm text-[#5D7086]">{lead ? <>Also signed by <span className="font-semibold text-[#1B355E]">{lead.name}</span>, {lead.title}. </> : "The activity's lead can sign as well. "}
        <button type="button" className="font-semibold text-[#106E5B] underline" onClick={() => setDraft(lead ?? EMPTY_SIGNATORY)}>{lead ? "Change" : "Add a signature for this activity"}</button>
        {lead && <> or <button type="button" className="font-semibold text-red-700 underline" disabled={save.isPending} onClick={() => save.mutate({ activityId, lead: null })}>remove</button></>}
      </p>
    );
  }
  return (
    <form className="max-w-2xl space-y-3 rounded-xl border border-[#D9E4E1] bg-white p-5" onSubmit={(e) => { e.preventDefault(); const c = signatorySchema.safeParse(draft); if (!c.success) return void toast.error(c.error.issues[0].message); save.mutate({ activityId, lead: c.data }); }}>
      <SignatoryFields prefix="lead" value={draft} onChange={setDraft} />
      <div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={() => setDraft(null)}>Cancel</Button><Button type="submit" className={primary} disabled={save.isPending}>{save.isPending ? "Saving…" : "Save"}</Button></div>
    </form>
  );
}

function AddPeople({ activityId, listed, onClose, onAdded }: { activityId: number; listed: Person[]; onClose: () => void; onAdded: () => void }) {
  const [role, setRole] = useState<CertificateRole>("participant");
  const [query, setQuery] = useState("");
  const [text, setText] = useState("");
  const found = trpc.admin.activities.certificates.findMembers.useQuery({ text: query.trim() }, { enabled: query.trim().length > 1 });
  const addMembers = trpc.admin.activities.certificates.addMembers.useMutation({ onSuccess: (r) => { toast.success(r.added ? "Added." : "Already on the list."); onAdded(); }, onError });
  const check = trpc.admin.activities.certificates.checkList.useMutation({ onError });
  const addList = trpc.admin.activities.certificates.addList.useMutation({ onSuccess: (r) => { toast.success(`${r.added} people added.`); onAdded(); onClose(); }, onError });
  const lines = check.data ?? [];
  const good = lines.filter((l) => !l.problem);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader><DialogTitle>Add people</DialogTitle><DialogDescription>Members and non-members can both receive a certificate.</DialogDescription></DialogHeader>
        <label className="flex flex-wrap items-center gap-2 text-sm text-[#1B355E]">Add them as <RoleSelect label="Role" value={role} onChange={(r) => { setRole(r); check.reset(); }} /></label>
        <Tabs defaultValue="members">
          <TabsList><TabsTrigger value="members">Find members</TabsTrigger><TabsTrigger value="list">Paste or upload a list</TabsTrigger></TabsList>
          <TabsContent value="members" className="space-y-3">
            <div className="relative"><Search className="absolute left-2.5 top-2.5 h-4 w-4 text-[#5D7086]" aria-hidden /><Input aria-label="Search members" placeholder="Name, membership ID or email" value={query} onChange={(e) => setQuery(e.target.value)} className="pl-8" /></div>
            <ul className="divide-y divide-[#E7EFEC]">
              {(found.data ?? []).map((m) => {
                const there = listed.some((p) => p.userId === m.id && p.role === role);
                return <li key={m.id} className="flex items-center justify-between gap-3 py-2 text-sm"><span className="min-w-0"><span className="font-semibold text-[#1B355E]">{m.name}</span><span className="block text-xs text-[#5D7086]">{[m.membershipId, m.council].filter(Boolean).join(", ")}</span></span><Button size="sm" variant="outline" disabled={there || addMembers.isPending} onClick={() => addMembers.mutate({ activityId, role, userIds: [m.id] })}>{there ? "On the list" : "Add"}</Button></li>;
              })}
            </ul>
            {query.trim().length > 1 && found.data?.length === 0 && <p className="text-sm text-[#5D7086]">No member matches. Someone who isn&apos;t a member goes in a list: paste their name and email.</p>}
          </TabsContent>
          <TabsContent value="list" className="space-y-3">
            <p className="text-sm text-[#5D7086]">Columns: Name, Email, Membership ID, Role, Institution. Only the name is needed. A row without a role is added as {CERTIFICATE_ROLES[role].toLowerCase()}. A membership ID or a member&apos;s email puts the certificate on their record.</p>
            <SpreadsheetInput text={text} onText={(t) => { setText(t); check.reset(); }} onCheck={(t) => check.mutate({ activityId, role, text: t })} checking={check.isPending} label="List of people" sample={{ name: "sample-certificate-list", rows: SAMPLE }} />
            {lines.length > 0 && (
              <>
                <p className="text-sm font-semibold text-[#1B355E]" role="status">{good.length} ready, {good.filter((l) => l.member).length} of them members. {lines.length - good.length ? `${lines.length - good.length} will be skipped.` : ""}</p>
                <ul className="max-h-64 divide-y divide-[#E7EFEC] overflow-y-auto rounded-lg border border-[#D9E4E1] text-sm">
                  {[...lines.filter((l) => l.problem), ...good].slice(0, 300).map((l) => <li key={l.row} className="flex justify-between gap-3 px-3 py-1.5"><span className="min-w-0 break-words text-[#1B355E]">{l.name || `Row ${l.row}`}</span><span className={`text-right text-xs ${l.problem ? "text-red-700" : "text-[#5D7086]"}`}>{l.problem || `${CERTIFICATE_ROLES[l.role!]}, ${l.member ? "member" : "not a member"}`}</span></li>)}
                </ul>
                <div className="flex justify-end"><Button className={primary} disabled={!good.length || addList.isPending} onClick={() => addList.mutate({ activityId, role, text })}>{addList.isPending ? "Adding…" : `Add ${good.length} people`}</Button></div>
              </>
            )}
          </TabsContent>
        </Tabs>
      </DialogContent>
    </Dialog>
  );
}
