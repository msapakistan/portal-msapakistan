import { useEffect, useMemo, useState } from "react";
import { Link } from "wouter";
import { trpc } from "@/lib/trpc";
import { toast } from "sonner";
import { isNationalOfficial } from "@shared/councilProfile";
import { useAuth } from "@/_core/hooks/useAuth";
import { canAccessModule } from "@/_core/access";
import { AccessDenied } from "@/components/AccessDenied";
import { byCouncil, councilsOf, inTerm, lcName, termsOf } from "@/components/TermCouncil";
import { PageHeader } from "@/components/PageHeader";
import MemberProfileSheet, { ACCESS, showDate, statusTone, type DirectoryRow } from "@/components/MemberProfileSheet";
import { RequestQueue } from "@/components/EditRequests";
import SendNoticeDialog, { type NoticeRecipient } from "@/components/SendNoticeDialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { hasFullAccess } from "@shared/officialPositions";
import { Search, Send, UserPlus } from "lucide-react";

// Members directory for the National Office: find a member, open and edit the
// record, and send notices to one, several or everyone matching the filters.

const PAGE_SIZE = 50;
const uniq = (values: (string | null)[]) => Array.from(new Set(values.filter(Boolean) as string[])).sort((a, b) => a.localeCompare(b));

export default function AdminMembers() {
  const { user, loading } = useAuth();
  const allowed = Boolean(user && canAccessModule(user, "members"));
  const list = trpc.admin.members.directory.list.useQuery(undefined, { enabled: allowed });
  const waiting = trpc.admin.editRequests.list.useQuery(undefined, { enabled: allowed }).data?.filter((r) => r.state === "office").length;
  const [query, setQuery] = useState("");
  const [council, setCouncil] = useState("all");
  const [term, setTerm] = useState("all");
  const [sort, setSort] = useState("name");
  const [programme, setProgramme] = useState("all");
  const [status, setStatus] = useState("all");
  const [access, setAccess] = useState("all");
  const [testing, setTesting] = useState("all");
  const [page, setPage] = useState(0);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  // The council page links to ?member=ID.
  const [openId, setOpenId] = useState<number | null>(() => Number(new URLSearchParams(window.location.search).get("member")) || null);
  const [recipients, setRecipients] = useState<NoticeRecipient[] | null>(null);

  const rows = useMemo(() => {
    const named = [...(list.data ?? [])].sort((a, b) => (a.name ?? "").localeCompare(b.name ?? ""));
    return sort === "council" ? byCouncil(named, (r) => r.localCouncil) : sort === "term" ? named.sort((a, b) => (b.term ?? "").localeCompare(a.term ?? "")) : named;
  }, [list.data, sort]);
  const councils = useMemo(() => uniq(rows.map((r) => r.localCouncil)), [rows]);
  const councilList = trpc.admin.councils.list.useQuery(undefined, { enabled: allowed });
  const councilNames = useMemo(() => uniq([...councils, ...(councilList.data ?? []).map((c) => c.name)]), [councils, councilList.data]);
  const programmes = useMemo(() => uniq(rows.map((r) => r.discipline)), [rows]);
  const statuses = useMemo(() => uniq(rows.map((r) => r.membershipStatus)), [rows]);
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return rows.filter((r) =>
      (term === "all" || inTerm(r.term, term)) &&
      (council === "all" || r.localCouncil === council) &&
      (programme === "all" || r.discipline === programme) &&
      (status === "all" || r.membershipStatus === status) &&
      (access === "all" || r.access === access) &&
      (testing === "all" || r.tester === (testing === "yes")) &&
      (!q || [r.name, r.membershipId, r.email, r.phone, r.institution, r.localCouncil].some((v) => String(v ?? "").toLowerCase().includes(q)))
    );
  }, [rows, query, term, council, programme, status, access, testing]);
  // A selection never includes members the filters hide, so nobody gets a notice unseen.
  useEffect(() => { setPage(0); setSelected(new Set()); }, [query, term, council, programme, status, access, testing]);
  const utils = trpc.useUtils(), phase = trpc.memberInvites.overview.useQuery(undefined, { enabled: allowed }).data?.settings.testPhase;
  const setTesters = trpc.memberInvites.setTesters.useMutation({
    onSuccess: (r, v) => { toast.success(v.on ? `${r.changed} added to the test members. No emails were sent.` : `${r.changed} removed from the test members.`); setSelected(new Set()); void utils.admin.members.directory.invalidate(); void utils.memberInvites.invalidate(); },
    onError: (e) => toast.error(e.message),
  });

  if (loading) return null;
  if (!allowed) return <AccessDenied />;

  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const current = Math.min(page, pages - 1);
  const shown = filtered.slice(current * PAGE_SIZE, (current + 1) * PAGE_SIZE);
  const chosen = selected.size ? filtered.filter((r) => selected.has(r.id)) : filtered;
  const allSelected = filtered.length > 0 && filtered.every((r) => selected.has(r.id));
  const toggle = (id: number) => setSelected((prev) => {
    const next = new Set(prev);
    if (!next.delete(id)) next.add(id);
    return next;
  });
  const filters: [string, string, (v: string) => void, string, [string, string][]][] = [
    ["Term they joined in", term, setTerm, "All terms", termsOf(rows.map((r) => r.term)).map((t) => [t, `Joined in ${t}`])],
    ["Local council", council, setCouncil, "All local councils", councilsOf(councils).map((c) => [c, lcName(c)])],
    ["Programme", programme, setProgramme, "All programmes", programmes.map((c) => [c, c])],
    ["Status", status, setStatus, "Any status", statuses.map((c) => [c, c])],
    ["Portal access", access, setAccess, "Any portal access", Object.entries(ACCESS).map(([k, v]) => [k, v.label])],
    ...(phase ? [["Test phase", testing, setTesting, "Everyone", [["yes", "Test members only"], ["no", "Not test members"]]] as (typeof filters)[number]] : []),
  ];

  return (
    <div className="space-y-6 py-6">
      <PageHeader
        title="All Members"
        description={phase ? "Every member, for officials only. In the test phase the members' directory shows only the test members." : "Find a member, see and edit their record, or send notices."}
        action={
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" asChild><Link href="/admin/member-invites"><UserPlus className="mr-1.5 h-4 w-4" aria-hidden /> Import and invite</Link></Button>
            <Button className="bg-[#138A73] text-white hover:bg-[#106E5B]" disabled={!chosen.length} onClick={() => setRecipients(chosen)}>
              <Send className="mr-1.5 h-4 w-4" aria-hidden />
              {selected.size ? `Send notice to ${chosen.length} selected` : `Send notice to all ${chosen.length} listed`}
            </Button>
          </div>
        }
      />
      <Tabs defaultValue="members">
        <TabsList>
          <TabsTrigger value="members">Members</TabsTrigger>
          <TabsTrigger value="requests">Change requests{waiting ? ` (${waiting})` : ""}</TabsTrigger>
          <TabsTrigger value="notices">Sent notices</TabsTrigger>
        </TabsList>
        <TabsContent value="members" className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative w-full sm:w-80">
              <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-[#5D7086]" aria-hidden />
              <Input aria-label="Search members" placeholder="Name, ID, email, phone or institution" value={query} onChange={(e) => setQuery(e.target.value)} className="h-9 bg-white pl-8" />
            </div>
            {filters.map(([label, value, set, all, options]) => (
              <Select key={label} value={value} onValueChange={set}>
                <SelectTrigger className="h-9 w-full bg-white sm:w-44" aria-label={label}><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">{all}</SelectItem>
                  {options.map(([v, text]) => <SelectItem key={v} value={v}>{text}</SelectItem>)}
                </SelectContent>
              </Select>
            ))}
            <Select value={sort} onValueChange={setSort}>
              <SelectTrigger className="h-9 w-full bg-white sm:w-44" aria-label="Sort by"><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="name">Sort by name</SelectItem><SelectItem value="council">Sort by council</SelectItem><SelectItem value="term">Sort by term</SelectItem></SelectContent>
            </Select>
            <span className="text-sm text-[#5D7086]" role="status">{filtered.length} of {rows.length} members</span>
          </div>
          {phase && hasFullAccess(user) && (
            <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[#D9E4E1] bg-white p-3 text-sm text-[#1B355E]">
              <span className="mr-auto"><strong>{rows.filter((r) => r.tester).length} test members.</strong> {selected.size ? `${chosen.length} selected.` : "Tick members in the list to add or remove them."}</span>
              <Button size="sm" className="bg-[#138A73] text-white hover:bg-[#106E5B]" disabled={!selected.size || setTesters.isPending} onClick={() => setTesters.mutate({ userIds: chosen.map((r) => r.id), on: true })}>Add to test members</Button>
              <Button size="sm" variant="outline" disabled={!selected.size || setTesters.isPending} onClick={() => setTesters.mutate({ userIds: chosen.map((r) => r.id), on: false })}>Remove from test members</Button>
              <Button size="sm" variant="ghost" asChild><Link href="/admin/member-invites">Give them their sign-in links</Link></Button>
            </div>
          )}
          <Card className="overflow-hidden py-0">
            <Table>
              <TableHeader>
                <TableRow className="bg-[#F6F9F8]">
                  <TableHead className="w-10"><Checkbox aria-label="Select all listed members" checked={allSelected ? true : selected.size ? "indeterminate" : false} onCheckedChange={() => setSelected(allSelected ? new Set() : new Set(filtered.map((r) => r.id)))} /></TableHead>
                  {["Member", "Local council", "Term", "Programme", "Status", "Portal access"].map((h) => <TableHead key={h} className="font-semibold text-[#1B355E]">{h}</TableHead>)}
                </TableRow>
              </TableHeader>
              <TableBody>
                {shown.length === 0 && (
                  <TableRow><TableCell colSpan={7} className="py-12 text-center text-[#5D7086]">
                    {list.isLoading ? "Loading members…" : list.error ? <span className="text-red-700">{list.error.message}</span> : rows.length ? "No members match these filters." : "No members yet. Import your list, or approve an application, and they appear here."}
                  </TableCell></TableRow>
                )}
                {shown.map((r) => (
                  <TableRow key={r.id} className="cursor-pointer" onClick={() => setOpenId(r.id)}>
                    <TableCell onClick={(e) => e.stopPropagation()}><Checkbox aria-label={`Select ${r.name ?? r.membershipId}`} checked={selected.has(r.id)} onCheckedChange={() => toggle(r.id)} /></TableCell>
                    <TableCell className="min-w-52 max-w-72 whitespace-normal">
                      <button type="button" className="text-left font-semibold text-[#1B355E] hover:underline" onClick={(e) => { e.stopPropagation(); setOpenId(r.id); }}>{r.name || "Unnamed member"}</button>
                      <span className="block break-all text-xs text-[#5D7086]">{[r.membershipId, r.email].filter(Boolean).join(", ")}</span>
                    </TableCell>
                    <TableCell className="max-w-64 whitespace-normal text-[#23344E]">{r.localCouncil && isNationalOfficial(user) ? <Link href={`/admin/councils/${encodeURIComponent(r.localCouncil)}`} className="hover:underline" onClick={(e) => e.stopPropagation()}>{r.localCouncil}</Link> : r.localCouncil ?? "—"}</TableCell>
                    <TableCell className="whitespace-nowrap text-[#23344E]">{r.term ?? "—"}</TableCell>
                    <TableCell className="text-[#23344E]">{r.discipline ?? "—"}</TableCell>
                    <TableCell><Badge className={statusTone(r.membershipStatus)}>{r.membershipStatus ?? "Unknown"}</Badge></TableCell>
                    <TableCell><Badge className={ACCESS[r.access].tone}>{ACCESS[r.access].label}</Badge>{phase && r.tester && <Badge className="ml-1 bg-violet-100 text-violet-900">Test member</Badge>}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            {pages > 1 && (
              <div className="flex items-center justify-end gap-2 border-t border-[#E7F4F0] p-3 text-sm text-[#5D7086]">
                <Button variant="outline" size="sm" disabled={current === 0} onClick={() => setPage(current - 1)}>Previous</Button>
                <span>Page {current + 1} of {pages}</span>
                <Button variant="outline" size="sm" disabled={current >= pages - 1} onClick={() => setPage(current + 1)}>Next</Button>
              </div>
            )}
          </Card>
        </TabsContent>
        <TabsContent value="requests"><RequestQueue /></TabsContent>
        <TabsContent value="notices"><SentNotices /></TabsContent>
      </Tabs>
      <MemberProfileSheet member={rows.find((r) => r.id === openId) ?? null} councils={councilNames} onClose={() => setOpenId(null)} onNotice={(m: DirectoryRow) => setRecipients([m])} />
      <SendNoticeDialog recipients={recipients} onClose={() => setRecipients(null)} onSent={() => setSelected(new Set())} />
    </div>
  );
}

function SentNotices() {
  const utils = trpc.useUtils();
  const sent = trpc.admin.members.directory.sentNotices.useQuery();
  const [removing, setRemoving] = useState<number | null>(null);
  const withdraw = trpc.admin.members.directory.withdrawNotice.useMutation({
    onSuccess: () => { toast.success("Notice withdrawn."); void utils.admin.members.directory.invalidate(); },
    onError: (e) => toast.error(e.message),
  });
  if (sent.isLoading) return <p className="py-10 text-center text-sm text-[#5D7086]">Loading…</p>;
  if (sent.error) return <p className="py-10 text-center text-sm text-red-700">{sent.error.message}</p>;
  if (!sent.data?.length) return <p className="py-10 text-center text-sm text-[#5D7086]">No notices sent yet.</p>;
  return (
    <div className="space-y-3">
      {sent.data.map((n) => (
        <Card key={n.id}>
          <CardContent className="space-y-2">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <p className="font-semibold text-[#1B355E]">{n.title}</p>
              <Button variant="outline" size="sm" onClick={() => setRemoving(n.id)}>Withdraw</Button>
            </div>
            <p className="whitespace-pre-wrap break-words text-sm text-[#23344E]">{n.body}</p>
            <p className="text-xs text-[#5D7086]">
              {showDate(n.sentAt)}, by {n.sentBy}, to {n.recipientName ?? `${n.recipients} members`}. Read in the portal by {n.read} of {n.recipients}.
              {n.emailTotal > 0 && ` Emails handed over for sending: ${n.emailTotal - n.emailWaiting} of ${n.emailTotal}.`}
            </p>
          </CardContent>
        </Card>
      ))}
      <AlertDialog open={removing !== null} onOpenChange={(o) => !o && setRemoving(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Withdraw this notice?</AlertDialogTitle>
            <AlertDialogDescription>It disappears from every member&apos;s portal, and emails still waiting are not sent. Emails already sent can&apos;t be taken back.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep it</AlertDialogCancel>
            <AlertDialogAction onClick={() => removing !== null && withdraw.mutate({ id: removing })}>Withdraw</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
