import { useMemo, useState } from "react";
import { Download, Pencil, Search } from "lucide-react";
import { toast } from "sonner";
import type { inferRouterOutputs } from "@trpc/server";
import { COUNCIL_REQUEST_FIELDS, isCouncilBoard } from "@shared/councilAccess";
import type { AppRouter } from "../../../server/routers";
import { useAuth } from "@/_core/hooks/useAuth";
import { AccessDenied } from "@/components/AccessDenied";
import { ChangeList, FieldInputs, StateBadge, useFieldDraft } from "@/components/EditRequests";
import { Rows, Section, showDate, statusTone } from "@/components/MemberProfileSheet";
import { PageHeader } from "@/components/PageHeader";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { download, downloadFrom } from "@/lib/letterFiles";
import { trpc } from "@/lib/trpc";

type Data = inferRouterOutputs<AppRouter>["admin"]["councilMembers"]["list"];
type Member = Data["members"][number];

const COLUMNS: Array<[string, (m: Member) => unknown]> = [
  ["Membership ID", (m) => m.membershipId], ["Name", (m) => m.name], ["Email", (m) => m.email], ["Phone", (m) => m.phone],
  ["Institution", (m) => m.institution], ["Local council", (m) => m.localCouncil], ["Programme", (m) => m.discipline], ["Year of study", (m) => m.yearOfStudy],
  ["Graduation year", (m) => m.graduationYear], ["Status", (m) => m.membershipStatus], ["Joined", (m) => showDate(m.joinDate)],
];
/** A leading = + - @ would run as a formula in Excel. */
const cell = (v: unknown) => `"${String(v ?? "").replace(/^(?=[=+\-@\t\r])/, "'").replace(/"/g, '""')}"`;

/** A local council's Executive Board: its own members, their documents, and requests to correct a record. */
export default function AdminCouncilMembers() {
  const { user, loading } = useAuth();
  const allowed = isCouncilBoard(user);
  const list = trpc.admin.councilMembers.list.useQuery(undefined, { enabled: allowed, retry: false });
  const utils = trpc.useUtils();
  const withdraw = trpc.admin.councilMembers.withdraw.useMutation({
    onSuccess: () => { toast.success("Request withdrawn."); void utils.admin.councilMembers.invalidate(); },
    onError: (e) => toast.error(e.message),
  });
  const [query, setQuery] = useState("");
  const [openId, setOpenId] = useState<number | null>(null);
  const d = list.data;
  const rows = useMemo(() => [...(d?.members ?? [])].sort((a, b) => (a.name ?? "").localeCompare(b.name ?? "")), [d]);
  const q = query.trim().toLowerCase();
  const shown = q ? rows.filter((m) => [m.name, m.membershipId, m.email, m.phone].some((v) => String(v ?? "").toLowerCase().includes(q))) : rows;

  if (loading) return null;
  if (!allowed) return <AccessDenied />;
  if (list.error) return <p role="alert" className="py-10 text-center text-sm text-red-700">{list.error.message}</p>;
  const waiting = (d?.requests ?? []).filter((r) => r.state === "member" || r.state === "office").length;

  return (
    <div className="space-y-6 py-6">
      <PageHeader
        title="Our Members"
        description={d ? `Members of ${d.council.name}. ${d.mayRequest ? "You can ask for a change; the member confirms it, then the National Office decides." : "Only the LC President or Coordinator can ask for a change to a record."}` : "Your council's members."}
        action={<Button variant="outline" disabled={!shown.length} onClick={() => download("\ufeff" + [COLUMNS.map(([h]) => cell(h)), ...shown.map((m) => COLUMNS.map(([, get]) => cell(get(m))))].map((r) => r.join(",")).join("\r\n"), "text/csv", `${d!.council.code}-members.csv`)}><Download className="mr-1.5 h-4 w-4" aria-hidden /> Download list</Button>}
      />
      <Tabs defaultValue="members">
        <TabsList>
          <TabsTrigger value="members">Members</TabsTrigger>
          <TabsTrigger value="requests">Change requests{waiting ? ` (${waiting})` : ""}</TabsTrigger>
        </TabsList>
        <TabsContent value="members" className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative w-full sm:w-80">
              <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-[#5D7086]" aria-hidden />
              <Input aria-label="Search members" placeholder="Name, ID, email or phone" value={query} onChange={(e) => setQuery(e.target.value)} className="h-9 bg-white pl-8" />
            </div>
            <span className="text-sm text-[#5D7086]" role="status">{shown.length} of {rows.length} members</span>
          </div>
          <Card className="overflow-hidden py-0">
            <Table>
              <TableHeader><TableRow className="bg-[#F6F9F8]">{["Member", "Programme", "Joined", "Status"].map((h) => <TableHead key={h} className="font-semibold text-[#1B355E]">{h}</TableHead>)}</TableRow></TableHeader>
              <TableBody>
                {!shown.length && <TableRow><TableCell colSpan={4} className="py-12 text-center text-[#5D7086]">{list.isLoading ? "Loading members…" : rows.length ? "No members match your search." : "No members of your council are in the portal yet."}</TableCell></TableRow>}
                {shown.map((m) => (
                  <TableRow key={m.id} className="cursor-pointer" onClick={() => setOpenId(m.id)}>
                    <TableCell className="min-w-48 whitespace-normal">
                      <button type="button" className="text-left font-semibold text-[#1B355E] hover:underline">{m.name || "Unnamed member"}</button>
                      <span className="block break-all text-xs text-[#5D7086]">{m.membershipId ?? "No membership ID"}</span>
                    </TableCell>
                    <TableCell className="text-[#23344E]">{[m.discipline, m.yearOfStudy].filter(Boolean).join(", ") || "—"}</TableCell>
                    <TableCell className="text-[#23344E]">{showDate(m.joinDate)}</TableCell>
                    <TableCell><Badge className={statusTone(m.membershipStatus)}>{m.membershipStatus ?? "Unknown"}</Badge></TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Card>
        </TabsContent>
        <TabsContent value="requests" className="space-y-3">
          {!d?.requests.length && <p className="py-10 text-center text-sm text-[#5D7086]">No change requests yet.</p>}
          {d?.requests.map((r) => (
            <Card key={r.id}>
              <CardContent className="space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div><p className="font-semibold text-[#1B355E]">{r.member.name}</p><p className="text-sm text-[#5D7086]">Asked by {r.requestedBy}, {showDate(r.requestedAt)}</p></div>
                  <StateBadge state={r.state} />
                </div>
                <ChangeList changes={r.changes} state={r.state} />
                {r.note && <p className="break-words text-sm text-[#23344E]">National Office: {r.note}</p>}
                {r.state === "member" && !r.member.joinedPortal && <p className="text-sm text-amber-800">This member has not joined the portal yet, so they can&apos;t confirm until they do.</p>}
                {d.mayRequest && (r.state === "member" || r.state === "office") && <Button size="sm" variant="outline" disabled={withdraw.isPending} onClick={() => withdraw.mutate({ id: r.id })}>Withdraw request</Button>}
              </CardContent>
            </Card>
          ))}
        </TabsContent>
      </Tabs>
      <Sheet open={openId !== null} onOpenChange={(o) => !o && setOpenId(null)}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-xl">
          {rows.filter((m) => m.id === openId).map((m) => <Profile key={m.id} member={m} mayRequest={d!.mayRequest} />)}
        </SheetContent>
      </Sheet>
    </div>
  );
}

function Profile({ member, mayRequest }: { member: Member; mayRequest: boolean }) {
  const details = trpc.admin.councilMembers.get.useQuery({ userId: member.id }, { retry: false });
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState("");
  const d = details.data;
  const file = `${(member.name ?? "member").replace(/[^\w ]+/g, "").trim() || "member"}.pdf`;
  const get = (label: string, url: string) => (
    <Button key={label} size="sm" variant="outline" disabled={Boolean(busy)} onClick={async () => {
      setBusy(label);
      try { await downloadFrom(url, `${label} - ${file}`); } catch (e) { toast.error((e as Error).message); } finally { setBusy(""); }
    }}><Download className="mr-1.5 h-4 w-4" aria-hidden /> {busy === label ? "Preparing…" : label}</Button>
  );
  return (
    <div className="space-y-5 p-5">
      <SheetHeader className="p-0 pr-8">
        <div className="flex items-center gap-4">
          <div className="flex h-[90px] w-[72px] shrink-0 items-center justify-center overflow-hidden rounded-lg border border-[#D9E4E1] bg-[#EEF3F2] text-xs text-[#5D7086]">
            {d?.photoUrl ? <img src={d.photoUrl} alt={`Photo of ${member.name ?? "member"}`} className="h-full w-full object-cover" /> : "No photo"}
          </div>
          <div className="min-w-0">
            <SheetTitle className="break-words text-xl text-[#1B355E]">{member.name || "Unnamed member"}</SheetTitle>
            <SheetDescription>{member.membershipId || "No membership ID"}</SheetDescription>
            <Badge className={`mt-2 ${statusTone(member.membershipStatus)}`}>{member.membershipStatus ?? "Unknown"}</Badge>
          </div>
        </div>
      </SheetHeader>
      <div className="flex flex-wrap gap-2">
        {get("Membership card", `/api/card-pdf?member=${member.id}`)}
        {get("Membership letter", `/api/letter-pdf?member=${member.id}`)}
        {mayRequest && !asking && <Button size="sm" variant="outline" onClick={() => setAsking(true)}><Pencil className="mr-1.5 h-4 w-4" aria-hidden /> Request a change</Button>}
      </div>
      {asking ? <AskForm member={member} onDone={() => setAsking(false)} /> : (
        <Section title="Details">
          <Rows items={[
            ["Email", member.email], ["Phone", member.phone], ["Institution", member.institution], ["Local council", member.localCouncil],
            ["Programme", member.discipline], ["Year of study", member.yearOfStudy], ["Graduation year", member.graduationYear], ["Joined MSAP", showDate(member.joinDate)],
            ...(d ? [["Portal account", d.joinedPortal ? "Joined" : "Not joined yet"], ["Card", d.card?.issued ? `Issued ${showDate(d.card.issuedAt)}, valid until ${showDate(d.card.expiresAt)}` : "Not issued yet"]] as [string, string][] : []),
          ]} />
        </Section>
      )}
      {details.error && <p className="text-sm text-red-700">{details.error.message}</p>}
      {d && (
        <>
          <Section title="Certificates">
            {d.certificates.length ? (
              <ul className="space-y-1.5 text-sm">{d.certificates.map((c) => <li key={c.viewUrl} className="flex justify-between gap-3"><a href={c.downloadUrl ?? c.viewUrl} target="_blank" rel="noopener noreferrer" className="break-words text-[#106E5B] underline">{c.fileName}</a><span className="shrink-0 text-xs text-[#5D7086]">{c.type}</span></li>)}</ul>
            ) : <p className="text-sm text-[#5D7086]">None in the portal yet.</p>}
          </Section>
          <Section title="Activity history">
            {d.activities.length ? (
              <ul className="space-y-1.5 text-sm text-[#1B355E]">{d.activities.map((a, i) => <li key={i} className="flex justify-between gap-3"><span className="break-words">{a.title}{a.certificate ? " (certificate issued)" : ""}</span><span className="shrink-0 text-xs text-[#5D7086]">{showDate(a.date)}</span></li>)}</ul>
            ) : <p className="text-sm text-[#5D7086]">None recorded yet.</p>}
          </Section>
          {d.statusHistory.length > 0 && (
            <Section title="Membership history">
              <ul className="space-y-1 text-sm text-[#1B355E]">{d.statusHistory.map((c) => <li key={c.id}><span className="capitalize">{c.action}</span>: {c.status.replace(/_/g, " ")}, {showDate(c.requestedAt)}</li>)}</ul>
            </Section>
          )}
        </>
      )}
    </div>
  );
}

function AskForm({ member, onDone }: { member: Member; onDone: () => void }) {
  const utils = trpc.useUtils();
  const { draft, set, changed } = useFieldDraft(member);
  const [reason, setReason] = useState("");
  const send = trpc.admin.councilMembers.requestEdit.useMutation({
    onSuccess: () => { toast.success("Sent to the member to confirm."); void utils.admin.councilMembers.invalidate(); onDone(); },
    onError: (e) => toast.error(e.message),
  });
  return (
    <form className="space-y-3 border-t border-[#E3ECE9] pt-4" onSubmit={(e) => { e.preventDefault(); send.mutate({ userId: member.id, fields: changed, reason }); }}>
      <FieldInputs fields={COUNCIL_REQUEST_FIELDS} draft={draft} set={set} />
      <div className="space-y-1"><Label htmlFor="ask-reason">Why should this change?</Label><Textarea id="ask-reason" rows={3} value={reason} required minLength={5} maxLength={500} onChange={(e) => setReason(e.target.value)} /></div>
      <p className="text-xs text-[#5D7086]">The member confirms first, then the National Office decides. A move to another council is asked for by the member, with evidence.</p>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={onDone}>Cancel</Button>
        <Button type="submit" className="bg-[#138A73] text-white hover:bg-[#106E5B]" disabled={send.isPending || !Object.keys(changed).length}>{send.isPending ? "Sending…" : "Send to the member"}</Button>
      </div>
    </form>
  );
}
