import { hasFullAccess } from "@shared/officialPositions";
import { useMemo, useState } from "react";
import { trpc } from "@/lib/trpc";
import { useAuth } from "@/_core/hooks/useAuth";
import { canAccessModule } from "@/_core/access";
import { AccessDenied } from "@/components/AccessDenied";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { AlertTriangle, Copy, Mail, Search } from "lucide-react";
import { toast } from "sonner";
import { MEMBERSHIP_ID_EXAMPLE } from "@shared/localCouncils";
import { SpreadsheetInput } from "@/components/SpreadsheetInput";

// Import existing members, then send each one a link to choose a password.
// Importing never sends anything; see server/services/memberInvitationService.ts.

const STATUS = {
  joined: { label: "Joined", tone: "bg-emerald-100 text-emerald-800" },
  sent: { label: "Link sent", tone: "bg-sky-100 text-sky-800" },
  waiting: { label: "Waiting to send", tone: "bg-amber-100 text-amber-800" },
  expired: { label: "Link expired", tone: "bg-orange-100 text-orange-800" },
  failed: { label: "Email failed", tone: "bg-red-100 text-red-800" },
  "not-invited": { label: "Not invited", tone: "bg-slate-100 text-slate-700" },
  inactive: { label: "Not active", tone: "bg-slate-100 text-slate-500" },
} as const;
type Status = keyof typeof STATUS;

const EXAMPLE = [
  ["Membership ID", "Full name", "Email", "Phone", "Institution", "Local council", "Discipline", "Year of study", "Graduation year", "Join date"],
  [MEMBERSHIP_ID_EXAMPLE, "Example Member", "member@example.com", "03001234567", "Example Medical College", "Example Local Council", "MBBS", "3rd Year", "2028", "31/03/2026"],
];

const PAGE_SIZE = 50;
const MAX_LISTED = 100;

export default function AdminMemberInvites() {
  const { user, loading } = useAuth();
  const allowed = Boolean(user && canAccessModule(user, "members"));
  const isSuperAdmin = hasFullAccess(user);
  const utils = trpc.useUtils();
  const overview = trpc.memberInvites.overview.useQuery(undefined, {
    enabled: allowed,
    refetchInterval: q => (q.state.data?.waiting ? 30_000 : false),
  });

  const [text, setText] = useState("");
  const [assignIds, setAssignIds] = useState(false);
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<"all" | "testers" | Status>("all");
  const [page, setPage] = useState(0);
  const [limitDraft, setLimitDraft] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<null | "end-test" | "not-invited" | "expired-or-failed" | "testers">(null);

  const refresh = () => utils.memberInvites.overview.invalidate();
  const onError = (e: { message: string }) => toast.error(e.message);
  const preview = trpc.memberInvites.previewImport.useMutation({ onError });
  const runImport = trpc.memberInvites.runImport.useMutation({
    onSuccess: r => {
      toast.success(`${r.created} member account(s) created. No emails were sent.`);
      setText("");
      preview.reset();
      refresh();
    },
    onError,
  });
  const invite = trpc.memberInvites.invite.useMutation({ onSuccess: () => { toast.success("Link sent."); refresh(); }, onError });
  const createLink = trpc.memberInvites.createLink.useMutation({
    onSuccess: async r => {
      refresh();
      try {
        await navigator.clipboard.writeText(r.url);
        toast.success("Link copied. Give it only to this member; it works once.");
      } catch {
        toast.message("Copy this link and give it only to this member:", { description: r.url, duration: 60_000 });
      }
    },
    onError,
  });
  const start = trpc.memberInvites.startSending.useMutation({
    onSuccess: r => { toast.success(r.added ? `${r.added} member(s) are waiting for their link.` : "Nobody needs a link right now."); refresh(); },
    onError,
  });
  const stop = trpc.memberInvites.stopSending.useMutation({
    onSuccess: r => { toast.success(`Stopped. ${r.left} link(s) were not sent.`); refresh(); },
    onError,
  });
  const settings = trpc.memberInvites.updateSettings.useMutation({
    onSuccess: () => { setLimitDraft(null); toast.success("Saved."); refresh(); utils.memberInvites.applicationsOpen.invalidate(); },
    onError,
  });

  const data = overview.data;
  const members = data?.members ?? [];
  const counts = useMemo(() => {
    const c = Object.fromEntries(Object.keys(STATUS).map(k => [k, 0])) as Record<Status, number>;
    for (const m of members) c[m.status] += 1;
    return c;
  }, [members]);
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return members.filter(m =>
      (status === "all" || (status === "testers" ? m.tester : m.status === status)) &&
      (!q || [m.name, m.email, m.membershipId, m.localCouncil].some(v => String(v ?? "").toLowerCase().includes(q)))
    );
  }, [members, query, status]);

  if (loading) return null;
  if (!allowed) return <AccessDenied />;
  if (overview.isLoading) return <p className="py-6 text-sm text-[#5D7086]">Loading members…</p>;
  if (!data) {
    return (
      <div role="alert" className="space-y-3 py-6 text-sm text-[#5D7086]">
        <p>The member list could not be loaded.</p>
        <Button variant="outline" size="sm" onClick={() => overview.refetch()}>Try again</Button>
      </div>
    );
  }

  const { testPhase, applicationsOpen, importEnabled, dailyLimit } = data.settings;
  const plan = preview.data;
  const toCreate = plan?.rows.filter(r => r.outcome === "create").length ?? 0;
  const existing = plan?.rows.filter(r => r.outcome === "exists").length ?? 0;
  const problems = plan?.rows.filter(r => r.outcome === "problem") ?? [];
  const withNotes = plan?.rows.filter(r => r.outcome === "create" && r.notes.length) ?? [];
  const ignored = plan?.columns.filter(c => !c.field && c.heading).map(c => c.heading) ?? [];
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const current = Math.min(page, pages - 1);
  const retry = counts.expired + counts.failed;
  const toTest = members.filter(m => m.tester && ["not-invited", "expired", "failed"].includes(m.status)).length, going = confirm === "testers" ? toTest : confirm === "not-invited" ? counts["not-invited"] : retry;
  const daysFor = (n: number) => Math.max(1, Math.ceil(n / dailyLimit));

  return (
    <div className="space-y-6 py-6">
      <div>
        <h1 className="text-2xl font-bold text-[#1B355E]">Import &amp; Invite Members</h1>
        <p className="text-sm text-[#5D7086]">
          Add your existing members, then send each one a personal link to choose a password. Officials are invited under Officials Management.
        </p>
      </div>

      {isSuperAdmin && <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <CardTitle className="text-[#1B355E]">1. Import your member list</CardTitle>
            <div className="flex items-center gap-2">
              <Switch id="import-enabled" checked={importEnabled} disabled={settings.isPending} onCheckedChange={on => { settings.mutate({ importEnabled: on }); if (!on) { setText(""); preview.reset(); } }} />
              <Label htmlFor="import-enabled">Bulk import is {importEnabled ? "on" : "off"}</Label>
            </div>
          </div>
          <CardDescription>
            {importEnabled ? <>Choose your Excel or CSV file, or paste the cells with their heading row. Name and email are required. Approved members without an ID are added with the ID left blank. Importing sends no emails.</> : "Turn this on when you want to add a member list, and off again when you are done."}
          </CardDescription>
        </CardHeader>
        {importEnabled && <CardContent className="space-y-4">
          <div className="flex items-start gap-2 text-sm text-[#1B355E]">
            <input id="assign-ids" type="checkbox" className="mt-1 accent-[#106E5B]" checked={assignIds} onChange={e => { setAssignIds(e.target.checked); preview.reset(); }} />
            <label htmlFor="assign-ids">Give members without an ID the next free one of their council. <span className="text-[#5D7086]">The year comes from the join date. Use this only for a list of accepted members.</span></label>
          </div>
          <SpreadsheetInput label="Member list" sample={{ name: "sample-members", rows: EXAMPLE }} text={text} checking={preview.isPending} onText={t => { setText(t); preview.reset(); }} onCheck={t => preview.mutate({ text: t, assignIds })} />

          {plan?.error && <p role="alert" className="text-sm text-red-700">{plan.error}</p>}
          {plan && !plan.error && (
            <div className="space-y-3 rounded-xl border border-[#D9E4E1] bg-[#F6F9F8] p-4 text-sm text-[#1B355E]">
              <p>
                <strong>{toCreate}</strong> new account(s), <strong>{existing}</strong> already in the portal, <strong>{problems.length}</strong> with a problem.
              </p>
              {ignored.length > 0 && <p className="text-[#5D7086]">Columns not used: {ignored.join(", ")}</p>}
              {[...problems, ...withNotes].length > 0 && (
                <ul className="max-h-60 space-y-1 overflow-y-auto">
                  {[...problems, ...withNotes].slice(0, MAX_LISTED).map(r => (
                    <li key={r.row}>
                      <span className={r.outcome === "problem" ? "font-semibold text-red-700" : "font-semibold"}>Row {r.row}</span>
                      {r.member.name ? ` (${r.member.name})` : ""}: {r.notes.join("; ")}
                    </li>
                  ))}
                  {problems.length + withNotes.length > MAX_LISTED && <li>and {problems.length + withNotes.length - MAX_LISTED} more</li>}
                </ul>
              )}
              <Button className="bg-[#138A73] text-white hover:bg-[#106E5B]" disabled={!toCreate || runImport.isPending} onClick={() => runImport.mutate({ text, assignIds })}>
                {runImport.isPending ? "Creating accounts…" : `Create ${toCreate} account(s)`}
              </Button>
              {problems.length > 0 && <p className="text-[#5D7086]">Rows with a problem are left out. Fix them in your sheet and import again; existing accounts are not changed.</p>}
            </div>
          )}
        </CardContent>}
      </Card>}

      <Card>
        <CardHeader>
          <CardTitle className="text-[#1B355E]">{isSuperAdmin ? "2. " : ""}Send the links</CardTitle>
          <CardDescription>
            {testPhase
              ? "Test phase is on, so the portal is invite-only. Choose the test members on the All Members page, then give them their links here: by email, or copy a link and hand it over yourself. Nothing is sent until you press a button."
              : `Links go out a few at a time, up to ${dailyLimit} emails in 24 hours. Each link lasts 7 days.`}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4 text-sm text-[#1B355E]">
          {[...data.blockers, ...(data.stopped ? [data.stopped] : [])].map(b => (
            <p key={b} role="alert" className="flex items-start gap-2 rounded-lg bg-amber-50 p-3 text-amber-900">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden /> {b}
            </p>
          ))}
          {data.waiting > 0 && (
            <div className="flex flex-wrap items-center gap-3 rounded-lg bg-[#E7F4F0] p-3">
              <span>
                {data.waiting} member(s) waiting, about {daysFor(data.waiting)} day(s). {data.emailsToday} of {dailyLimit} emails used in the last 24 hours.
              </span>
              <Button size="sm" variant="outline" disabled={stop.isPending} onClick={() => stop.mutate()}>Stop sending</Button>
            </div>
          )}
          {isSuperAdmin ? (
            <>
              <div className="flex flex-wrap gap-2">
                {testPhase && <Button className="bg-[#138A73] text-white hover:bg-[#106E5B]" disabled={data.blockers.length > 0 || !toTest || start.isPending} onClick={() => setConfirm("testers")}><Mail className="mr-1 h-4 w-4" aria-hidden /> Email a link to the test members ({toTest})</Button>}
                {testPhase && <Button variant="outline" onClick={() => setConfirm("end-test")}>End test phase</Button>}
                <Button className="bg-[#138A73] text-white hover:bg-[#106E5B]" disabled={testPhase || data.blockers.length > 0 || !counts["not-invited"] || start.isPending} onClick={() => setConfirm("not-invited")}>
                  <Mail className="mr-1 h-4 w-4" aria-hidden /> Invite everyone not invited ({counts["not-invited"]})
                </Button>
                {retry > 0 && (
                  <Button variant="outline" disabled={testPhase || data.blockers.length > 0 || start.isPending} onClick={() => setConfirm("expired-or-failed")}>
                    Send new links to expired or failed ({retry})
                  </Button>
                )}
              </div>
              <div className="flex flex-wrap items-end gap-6 border-t border-[#E7EFEC] pt-4">
                <div className="space-y-1">
                  <Label htmlFor="daily-limit">Emails per 24 hours</Label>
                  <div className="flex gap-2">
                    <Input id="daily-limit" type="number" min={1} max={5000} className="h-9 w-28" value={limitDraft ?? dailyLimit} onChange={e => setLimitDraft(e.target.value)} />
                    <Button size="sm" variant="outline" className="h-9" disabled={limitDraft === null || !(Number(limitDraft) >= 1) || settings.isPending} onClick={() => settings.mutate({ dailyLimit: Math.min(5000, Math.floor(Number(limitDraft))) })}>Save</Button>
                  </div>
                  <p className="text-xs text-[#5D7086]">Keep this below your mailbox's own limit.</p>
                </div>
                <div className="flex items-center gap-2">
                  <Switch id="applications" checked={applicationsOpen} disabled={testPhase || settings.isPending} onCheckedChange={open => settings.mutate({ applicationsOpen: open })} />
                  <Label htmlFor="applications">Public membership form is {applicationsOpen ? "open" : testPhase ? "closed during the test phase" : "closed"}</Label>
                </div>
                {!testPhase && <Button size="sm" variant="ghost" disabled={settings.isPending} onClick={() => settings.mutate({ testPhase: true })}>Back to test phase</Button>}
              </div>
            </>
          ) : (
            <p className="text-[#5D7086]">Only the super admin can end the test phase and invite everyone.</p>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-[#1B355E]">Members ({members.length})</CardTitle>
          <CardDescription>
            {(Object.keys(STATUS) as Status[]).filter(k => counts[k]).map(k => `${STATUS[k].label}: ${counts[k]}`).join(" · ") || "No members yet."}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex flex-wrap gap-3">
            <div className="relative">
              <Search className="absolute left-2 top-2.5 h-4 w-4 text-[#8A9BAE]" aria-hidden />
              <Input aria-label="Search members" placeholder="Search name, ID, email, council…" value={query} onChange={e => { setQuery(e.target.value); setPage(0); }} className="h-9 w-72 max-w-full pl-8" />
            </div>
            <Select value={status} onValueChange={v => { setStatus(v as typeof status); setPage(0); }}>
              <SelectTrigger className="h-9 w-48" aria-label="Filter by status"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All statuses</SelectItem>
                <SelectItem value="testers">Test members</SelectItem>
                {(Object.keys(STATUS) as Status[]).map(k => <SelectItem key={k} value={k}>{STATUS[k].label}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Membership ID</TableHead><TableHead>Name</TableHead><TableHead>Email</TableHead>
                  <TableHead>Status</TableHead><TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filtered.slice(current * PAGE_SIZE, (current + 1) * PAGE_SIZE).map(m => (
                  <TableRow key={m.id}>
                    <TableCell>{m.membershipId ?? "—"}</TableCell>
                    <TableCell>{m.name ?? "—"}</TableCell>
                    <TableCell>{m.email ?? "—"}</TableCell>
                    <TableCell><Badge className={STATUS[m.status].tone}>{STATUS[m.status].label}</Badge></TableCell>
                    <TableCell className="space-x-2 text-right">
                      {m.status !== "joined" && m.status !== "inactive" && (
                        <>
                          <Button size="sm" variant="outline" disabled={data.blockers.length > 0 || invite.isPending} onClick={() => invite.mutate({ userId: m.id })}>
                            {m.status === "not-invited" || m.status === "waiting" ? "Send link" : "Send new link"}
                          </Button>
                          {isSuperAdmin && (
                            <Button size="sm" variant="ghost" disabled={createLink.isPending} aria-label={`Copy a setup link for ${m.name ?? m.membershipId}`} onClick={() => createLink.mutate({ userId: m.id })}>
                              <Copy className="h-4 w-4" aria-hidden />
                            </Button>
                          )}
                        </>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
                {!filtered.length && <TableRow><TableCell colSpan={5} className="py-8 text-center text-[#5D7086]">{members.length ? "No members match." : (isSuperAdmin ? "Import your member list to begin." : "No members yet.")}</TableCell></TableRow>}
              </TableBody>
            </Table>
          </div>
          {pages > 1 && (
            <div className="flex items-center justify-end gap-2 text-sm text-[#5D7086]">
              <Button size="sm" variant="outline" disabled={current === 0} onClick={() => setPage(current - 1)}>Previous</Button>
              Page {current + 1} of {pages}
              <Button size="sm" variant="outline" disabled={current >= pages - 1} onClick={() => setPage(current + 1)}>Next</Button>
            </div>
          )}
        </CardContent>
      </Card>

      <AlertDialog open={confirm !== null} onOpenChange={open => !open && setConfirm(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {confirm === "end-test" ? "End the test phase?" : confirm === "testers" || confirm === "not-invited" ? `Email a link to ${going} member(s)?` : `Email a new link to ${retry} member(s)?`}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {confirm === "end-test"
                ? "The portal stops being invite-only: the public membership form opens, and imported members can ask for their own link. You can then invite every member at once, officials sign for themselves, and the portal starts its usual emails. No emails are sent yet. Remove any made-up test members first."
                : `This emails real people and sent emails can't be taken back. At ${dailyLimit} a day it takes about ${daysFor(going)} day(s). You can stop it at any time.`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-[#138A73] text-white hover:bg-[#106E5B]"
              onClick={() => { if (confirm === "end-test") settings.mutate({ testPhase: false }); else if (confirm) start.mutate({ audience: confirm }); }}
            >
              {confirm === "end-test" ? "End test phase" : "Send links"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
