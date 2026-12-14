import { useState } from "react";
import { trpc } from "@/lib/trpc";
import { toast } from "sonner";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Vote, CheckCircle, Clock, Loader2, Plus, Search, Users, Shield, AlertTriangle, Award,
  BarChart3, Eye, UserPlus, FileText, ChevronRight, Download, CheckCircle2, XCircle,
} from "lucide-react";

// ─── Constants ──────────────────────────────────────────────────────────
const STATUS_COLORS: Record<string, string> = {
  draft: "bg-gray-100 text-gray-700",
  published: "bg-blue-100 text-blue-700",
  nominations_open: "bg-green-100 text-green-700",
  nominations_closed: "bg-yellow-100 text-yellow-700",
  campaigning: "bg-purple-100 text-purple-700",
  voting_active: "bg-red-100 text-red-700",
  counting: "bg-amber-100 text-amber-700",
  disputes: "bg-rose-100 text-rose-700",
  certified: "bg-emerald-100 text-emerald-700",
  published_results: "bg-teal-100 text-teal-700",
  archived: "bg-gray-100 text-gray-500",
};

const CANDIDATE_COLORS: Record<string, string> = {
  nominated: "bg-yellow-100 text-yellow-700",
  verified: "bg-blue-100 text-blue-700",
  approved: "bg-green-100 text-green-700",
  withdrawn: "bg-gray-100 text-gray-500",
  disqualified: "bg-red-100 text-red-700",
};

const ELECTION_TYPES = [
  { value: "presidential", label: "Presidential (§9.1.1)" },
  { value: "board", label: "Executive Board (EB)" },
  { value: "national_team", label: "Team of Officials (TO)" },
  { value: "supco", label: "Supervising Council (§9.3)" },
  { value: "nga_officer", label: "NGA Officer" },
  { value: "regional", label: "Regional Coordinator" },
  { value: "chapter", label: "Chapter President" },
  { value: "committee", label: "Committee Chair" },
  { value: "referendum", label: "Referendum" },
] as const;

const VOTE_METHODS = [
  { value: "plurality", label: "Plurality (most votes wins)" },
  { value: "majority", label: "Absolute majority (>50%)" },
  { value: "ranked_choice", label: "Ranked choice (instant runoff)" },
  { value: "weighted", label: "Weighted by council (§8.7)" },
];

const ELECTION_STATES = [
  "draft", "published", "nominations_open", "nominations_closed", "campaigning",
  "voting_active", "counting", "disputes", "certified", "published_results", "archived",
];

/** The next step for each status; counting and certifying run real work on the server. */
const NEXT_STEP: Record<string, { label: string; status?: string; action?: "count" | "certify" }> = {
  draft: { label: "Publish", status: "published" },
  published: { label: "Open nominations", status: "nominations_open" },
  nominations_open: { label: "Close nominations", status: "nominations_closed" },
  nominations_closed: { label: "Start campaigning", status: "campaigning" },
  campaigning: { label: "Open voting", status: "voting_active" },
  voting_active: { label: "Close voting and count", action: "count" },
  counting: { label: "Certify results", action: "certify" },
  disputes: { label: "Certify results", action: "certify" },
  certified: { label: "Publish results", status: "published_results" },
  published_results: { label: "Archive", status: "archived" },
};

const label = (s?: string | null) => (s ?? "").replace(/_/g, " ");
const onError = (e: { message: string }) => toast.error(e.message);

const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

function download(name: string, body: string, type: string) {
  const url = URL.createObjectURL(new Blob([body], { type }));
  const a = Object.assign(document.createElement("a"), { href: url, download: name });
  a.click();
  URL.revokeObjectURL(url);
}

/** Open a print-ready page; the browser's "Save as PDF" turns it into a PDF. */
function printPage(title: string, bodyHtml: string) {
  const w = window.open("", "_blank", "noopener=no,width=900,height=1000");
  if (!w) {
    toast.error("Allow pop-ups for this site to print.");
    return;
  }
  w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>${escapeHtml(title)}</title>
<style>
body{font-family:Georgia,serif;color:#1B355E;margin:40px}
h1{font-size:26px;margin:0 0 4px}h2{font-size:18px;margin:24px 0 8px}
table{border-collapse:collapse;width:100%;font-family:Arial,sans-serif;font-size:13px}
th,td{border:1px solid #D9E4E1;padding:6px 8px;text-align:left}
.muted{color:#5D7086;font-family:Arial,sans-serif;font-size:13px}
.cert{page-break-after:always;border:6px double #138A73;padding:60px;text-align:center;min-height:80vh;display:flex;flex-direction:column;justify-content:center}
.cert h1{font-size:34px}.cert .name{font-size:30px;margin:24px 0;color:#106E5B}
@media print{body{margin:0}}
</style></head><body>${bodyHtml}<script>window.onload=()=>window.print()</script></body></html>`);
  w.document.close();
}

// ─── Component ──────────────────────────────────────────────────────────
export default function AdminElections() {
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [selectedTab, setSelectedTab] = useState("elections");
  const [createOpen, setCreateOpen] = useState(false);
  const [detailOpen, setDetailOpen] = useState(false);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [candidateOpen, setCandidateOpen] = useState(false);
  const [observerOpen, setObserverOpen] = useState(false);
  const [disputeOpen, setDisputeOpen] = useState(false);

  const [newElection, setNewElection] = useState({
    title: "", description: "", type: "presidential" as (typeof ELECTION_TYPES)[number]["value"],
    votingStart: "", votingEnd: "", nominationsStart: "", nominationsEnd: "",
    votingMethod: "plurality", requireEndorsement: false, disputePeriodDays: 7,
  });
  const [newCandidate, setNewCandidate] = useState({ member: "", position: "", statement: "" });
  const [disputeForm, setDisputeForm] = useState({ type: "process" as "recount" | "eligibility" | "process" | "result", description: "", evidence: "" });
  const [resolution, setResolution] = useState<Record<number, string>>({});

  // ─── Queries ────────────────────────────────────────────────────────
  const utils = trpc.useUtils();
  const availability = trpc.admin.elections.availability.useQuery();
  const noDatabase = availability.data?.database === false;
  const elections = trpc.admin.elections.list.useQuery({
    status: statusFilter === "all" ? undefined : statusFilter,
    limit: 50,
  });
  const detail = trpc.admin.elections.detail.useQuery(
    { electionId: selectedId ?? 0 },
    { enabled: selectedId !== null }
  );
  const refresh = () => utils.admin.elections.invalidate();

  const createElection = trpc.admin.elections.create.useMutation({
    onSuccess: (r) => {
      toast.success("Election created as a draft");
      setCreateOpen(false);
      setSelectedId(r.id);
      void refresh();
    },
    onError,
  });
  const setStatus = trpc.admin.elections.setStatus.useMutation({ onSuccess: () => { toast.success("Election updated"); void refresh(); }, onError });
  const count = trpc.admin.elections.count.useMutation({ onSuccess: () => { toast.success("Votes counted"); void refresh(); }, onError });
  const certify = trpc.admin.elections.certify.useMutation({ onSuccess: () => { toast.success("Results certified"); void refresh(); }, onError });
  const nominate = trpc.admin.elections.nominate.useMutation({
    onSuccess: () => {
      toast.success("Candidate nominated");
      setCandidateOpen(false);
      setNewCandidate({ member: "", position: "", statement: "" });
      void refresh();
    },
    onError,
  });
  const review = trpc.admin.elections.reviewCandidate.useMutation({ onSuccess: () => void refresh(), onError });
  const fileDispute = trpc.admin.elections.fileDispute.useMutation({
    onSuccess: () => {
      toast.success("Dispute filed");
      setDisputeOpen(false);
      setDisputeForm({ type: "process", description: "", evidence: "" });
      void refresh();
    },
    onError,
  });
  const resolveDispute = trpc.admin.elections.resolveDispute.useMutation({ onSuccess: () => { toast.success("Dispute closed"); void refresh(); }, onError });

  const all = (elections.data ?? []) as any[];
  const filtered = all.filter((e) => !searchQuery || e.title?.toLowerCase().includes(searchQuery.toLowerCase()));
  const selected = (detail.data?.election ?? all.find((e) => e.id === selectedId) ?? null) as any;
  const candidates = (detail.data?.candidates ?? []) as any[];
  const result = detail.data?.result as any;
  const disputes = (detail.data?.disputes ?? []) as any[];
  const turnout = detail.data?.turnout;
  const busy = setStatus.isPending || count.isPending || certify.isPending;

  const runNext = () => {
    if (!selected) return;
    const step = NEXT_STEP[selected.status];
    if (!step) return;
    if (step.action === "count") {
      if (window.confirm("Close voting and count the ballots? Members can no longer vote after this.")) count.mutate({ electionId: selected.id });
    } else if (step.action === "certify") {
      if (window.confirm("Certify these results? This is the official declaration.")) certify.mutate({ electionId: selected.id });
    } else if (step.status) {
      setStatus.mutate({ electionId: selected.id, status: step.status as any });
    }
  };

  const ranked = (result?.results ?? [])
    .map((r: any) => ({ ...r, candidate: candidates.find((c) => c.id === r.candidateId) }))
    .sort((a: any, b: any) => a.rank - b.rank);

  const exportCsv = () => {
    if (!selected || !result) return;
    const rows = [["Rank", "Candidate", "Position", "Votes", "Percent", "Elected"]];
    ranked.forEach((r: any) =>
      rows.push([r.rank, r.candidate?.name ?? r.candidateId, r.candidate?.position ?? "", r.votes, Number(r.percentage).toFixed(1), r.elected ? "Yes" : "No"])
    );
    const csv = rows.map((row) => row.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(",")).join("\n");
    download(`${selected.title.replace(/[^\w-]+/g, "-")}-results.csv`, csv, "text/csv");
  };

  const printResults = () => {
    if (!selected || !result) return;
    const rows = ranked
      .map((r: any) => `<tr><td>${r.rank}</td><td>${escapeHtml(r.candidate?.name ?? String(r.candidateId))}</td><td>${r.votes}</td><td>${Number(r.percentage).toFixed(1)}%</td><td>${r.elected ? "Elected" : ""}</td></tr>`)
      .join("");
    printPage(
      `${selected.title} — results`,
      `<h1>${escapeHtml(selected.title)}</h1>
<p class="muted">Medical Students' Association of Pakistan · ${escapeHtml(label(selected.type))} election · method: ${escapeHtml(label(result.method))}</p>
<p class="muted">Votes cast: ${result.totalVotes} of ${result.totalEligible} eligible (${result.turnout ?? 0}% turnout)
${result.certifiedAt ? ` · certified ${new Date(result.certifiedAt).toLocaleString()}` : " · not yet certified"}</p>
<table><thead><tr><th>Rank</th><th>Candidate</th><th>Votes</th><th>Share</th><th></th></tr></thead><tbody>${rows}</tbody></table>`
    );
  };

  const printCertificates = () => {
    if (!selected || !result?.certifiedAt) return;
    const winners = ranked.filter((r: any) => r.elected);
    if (!winners.length) {
      toast.error("No candidate is marked elected in this result.");
      return;
    }
    printPage(
      `${selected.title} — certificates`,
      winners
        .map(
          (w: any) => `<div class="cert">
<p class="muted">Medical Students' Association of Pakistan</p>
<h1>Certificate of Election</h1>
<p>This certifies that</p>
<p class="name">${escapeHtml(w.candidate?.name ?? "")}</p>
<p>was elected ${escapeHtml(w.candidate?.position || label(selected.type))} in <strong>${escapeHtml(selected.title)}</strong>,</p>
<p>with ${w.votes} vote(s), as certified on ${new Date(result.certifiedAt).toLocaleDateString("en-GB", { dateStyle: "long" })}.</p>
</div>`
        )
        .join("")
    );
  };

  const needsElection = (
    <Card className="py-10 text-center">
      <CardContent className="text-[#5D7086]">Pick an election on the Elections tab first.</CardContent>
    </Card>
  );

  return (
    <div className="py-6 space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-xs font-extrabold uppercase tracking-[0.2em] text-[#106E5B]">Governance</p>
          <h1 className="mt-1.5 text-3xl font-extrabold tracking-tight text-[#1B355E]">Election Runner</h1>
          <p className="mt-2 text-[#66788D]">§9, §13: nominations, voting, counting, certification and disputes</p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={() => setObserverOpen(true)}>
            <Eye className="h-4 w-4 mr-2" aria-hidden /> Observers
          </Button>
          <Button className="bg-[#138A73] hover:bg-[#106E5B] text-white" disabled={noDatabase} onClick={() => setCreateOpen(true)}>
            <Plus className="h-4 w-4 mr-2" aria-hidden /> New Election
          </Button>
        </div>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
        {[
          { label: "Total Elections", value: all.length, icon: Vote, color: "text-[#138A73]", bg: "bg-[#E7F4F0]" },
          { label: "Active", value: all.filter((e) => ["voting_active", "nominations_open", "campaigning"].includes(e.status)).length, icon: Clock, color: "text-blue-600", bg: "bg-blue-50" },
          { label: "Certified", value: all.filter((e) => ["certified", "published_results"].includes(e.status)).length, icon: CheckCircle, color: "text-green-600", bg: "bg-green-50" },
          { label: "In dispute", value: all.filter((e) => e.status === "disputes").length, icon: AlertTriangle, color: "text-orange-600", bg: "bg-orange-50" },
          { label: "Candidates", value: selected ? candidates.length : "—", icon: Users, color: "text-purple-600", bg: "bg-purple-50" },
        ].map((stat) => (
          <Card key={stat.label}>
            <CardContent className="p-4">
              <div className="flex items-center gap-3">
                <div className={`rounded-lg ${stat.bg} p-2`}><stat.icon className={`h-5 w-5 ${stat.color}`} aria-hidden /></div>
                <div>
                  <p className="text-2xl font-bold text-[#1B355E]">{stat.value}</p>
                  <p className="text-xs text-[#5D7086]">{stat.label}</p>
                </div>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* §8.7 Voting Matrix */}
      <Card className="border-[#E7F4F0]">
        <CardHeader className="pb-3">
          <CardTitle className="text-sm font-semibold text-[#1B355E] flex items-center gap-2">
            <BarChart3 className="h-4 w-4 text-[#138A73]" aria-hidden /> Voting Matrix — §8.7 (Bylaws)
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[#E7F4F0]">
                  <th className="text-left py-2 px-3 font-semibold text-[#1B355E]">Organization Type</th>
                  <th className="text-center py-2 px-3 font-semibold text-[#138A73]">Plenary Votes (§8.7.1)</th>
                  <th className="text-center py-2 px-3 font-semibold text-[#1B355E]">Election Votes (§8.7.1)</th>
                  <th className="text-left py-2 px-3 font-semibold text-[#5D7086]">Rule Source</th>
                </tr>
              </thead>
              <tbody>
                {[
                  { type: "Permanent Local Chapter", plenary: 1, election: "10 (max)", rule: "B-8.7.1", note: "If <10 delegates, votes = delegate count" },
                  { type: "Temporary Local Chapter", plenary: 1, election: "10 (max)", rule: "B-8.7.1", note: "If <10 delegates, votes = delegate count" },
                  { type: "Candidate Local Chapter", plenary: 0, election: 1, rule: "B-8.7.2", note: "Observation / candidacy status" },
                  { type: "Coordinator I (CI)", plenary: 0, election: 1, rule: "B-8.7.2", note: "Individual coordinator" },
                ].map((row) => (
                  <tr key={row.type} className="border-b border-[#F4F8F7] hover:bg-[#F4F8F7]">
                    <td className="py-2 px-3 font-medium text-[#1B355E]">{row.type}</td>
                    <td className="py-2 px-3 text-center">
                      <Badge className={row.plenary > 0 ? "bg-emerald-100 text-emerald-700" : "bg-gray-100 text-gray-400"}>
                        {row.plenary > 0 ? `${row.plenary} vote` : "0 (non-voting)"}
                      </Badge>
                    </td>
                    <td className="py-2 px-3 text-center">
                      <Badge className="bg-[#1B355E]/10 text-[#1B355E]">{row.election} vote{row.election !== 1 ? "s" : ""}</Badge>
                    </td>
                    <td className="py-2 px-3 text-xs text-[#5D7086]">{row.rule} — {row.note}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-xs text-[#5D7086] mt-3">
            §8.7.4: If &lt;10 delegates, election votes = delegate count. If &gt;10, Head of Delegation nominates voters. §8.7.6: Debts &gt; PKR 2,000 may suspend voting.
            For NGA election counts with council weights, use NGA › CCC Review.
          </p>
        </CardContent>
      </Card>

      {noDatabase && (
        <Card role="status" className="border-amber-200 bg-amber-50">
          <CardContent className="p-4 text-sm text-amber-900">
            Elections are saved in the portal's database, which isn't connected on this server, so nothing here can be saved yet.
            Council votes and NGA election counts in NGA › CCC Review work without it.
          </CardContent>
        </Card>
      )}

      {elections.error && (
        <Card role="alert" className="border-amber-200 bg-amber-50">
          <CardContent className="p-4 text-sm text-amber-900">{elections.error.message}</CardContent>
        </Card>
      )}

      {/* Tabs */}
      <Tabs value={selectedTab} onValueChange={setSelectedTab}>
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <TabsList className="border border-[#D9E4E1] bg-[#E9F0EE]">
            <TabsTrigger value="elections">Elections</TabsTrigger>
            <TabsTrigger value="candidates">Candidates</TabsTrigger>
            <TabsTrigger value="ballot">Ballot Preview</TabsTrigger>
            <TabsTrigger value="results">Results</TabsTrigger>
            <TabsTrigger value="disputes">Disputes</TabsTrigger>
          </TabsList>
          {selected && (
            <p className="text-sm text-[#5D7086]">
              Working on: <strong className="text-[#1B355E]">{selected.title}</strong>
            </p>
          )}
        </div>

        {/* ─── Elections Tab ─── */}
        <TabsContent value="elections" className="space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#5D7086]" aria-hidden />
              <Input className="pl-9" aria-label="Search elections" placeholder="Search elections..." value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} />
            </div>
            <Select value={statusFilter} onValueChange={setStatusFilter}>
              <SelectTrigger className="w-[200px]" aria-label="Filter by status"><SelectValue placeholder="All Statuses" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Statuses</SelectItem>
                {ELECTION_STATES.map((s) => <SelectItem key={s} value={s}>{label(s)}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>

          {elections.isLoading ? (
            <Card className="py-16 text-center"><CardContent><Loader2 className="mx-auto h-8 w-8 animate-spin text-[#138A73]" aria-label="Loading" /></CardContent></Card>
          ) : filtered.length === 0 ? (
            <Card className="py-12 text-center">
              <CardContent>
                <Vote className="mx-auto mb-4 h-12 w-12 text-[#8A9BAE]" aria-hidden />
                <p className="text-[#5D7086]">{noDatabase ? "No elections. Connect the database to create one." : "No elections yet. Create one with \"New Election\"."}</p>
              </CardContent>
            </Card>
          ) : (
            <div className="space-y-3">
              {filtered.map((election) => (
                <button
                  key={election.id}
                  type="button"
                  className={`block w-full rounded-xl border bg-white p-5 text-left hover:shadow-md transition-shadow ${election.id === selectedId ? "border-[#138A73]" : "border-[#E7F4F0]"}`}
                  onClick={() => { setSelectedId(election.id); setDetailOpen(true); }}
                >
                  <div className="flex items-start justify-between">
                    <div className="flex-1">
                      <div className="flex items-center gap-2">
                        <h3 className="font-semibold text-[#1B355E]">{election.title}</h3>
                        <Badge className={`text-[10px] ${STATUS_COLORS[election.status] ?? "bg-gray-100 text-gray-600"}`}>{label(election.status)}</Badge>
                      </div>
                      <div className="flex flex-wrap items-center gap-4 mt-1 text-xs text-[#5D7086]">
                        <span className="capitalize">{label(election.type)}</span>
                        {election.votingStart && <span>{new Date(election.votingStart).toLocaleDateString()} — {new Date(election.votingEnd).toLocaleDateString()}</span>}
                        <span className="capitalize">{label(String(election.votingMethod?.type ?? "plurality"))}</span>
                      </div>
                    </div>
                    <ChevronRight className="h-5 w-5 text-[#5D7086]" aria-hidden />
                  </div>
                </button>
              ))}
            </div>
          )}
        </TabsContent>

        {/* ─── Candidates Tab ─── */}
        <TabsContent value="candidates" className="space-y-4">
          {!selected ? needsElection : (
            <>
              <div className="flex justify-between items-center">
                <h3 className="text-lg font-semibold text-[#1B355E]">Candidates</h3>
                <Button
                  size="sm"
                  className="bg-[#138A73] text-white"
                  disabled={!["published", "nominations_open"].includes(selected.status)}
                  title={["published", "nominations_open"].includes(selected.status) ? undefined : "Nominations are closed for this election"}
                  onClick={() => setCandidateOpen(true)}
                >
                  <UserPlus className="h-3 w-3 mr-1" aria-hidden /> Nominate member
                </Button>
              </div>
              {detail.isLoading ? (
                <Loader2 className="mx-auto h-6 w-6 animate-spin text-[#138A73]" aria-label="Loading" />
              ) : candidates.length === 0 ? (
                <Card className="py-10 text-center"><CardContent className="text-[#5D7086]">No candidates yet.</CardContent></Card>
              ) : (
                <div className="space-y-3">
                  {candidates.map((c) => (
                    <Card key={c.id}>
                      <CardContent className="p-4">
                        <div className="flex items-center gap-4">
                          <div className="h-12 w-12 shrink-0 rounded-full bg-gradient-to-br from-[#1B355E] to-[#138A73] flex items-center justify-center text-white font-bold" aria-hidden>
                            {String(c.name).split(" ").map((n: string) => n[0]).join("").slice(0, 2)}
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2">
                              <h4 className="font-semibold text-[#1B355E]">{c.name}</h4>
                              <Badge className={`text-[10px] ${CANDIDATE_COLORS[c.status] ?? ""}`}>{c.status}</Badge>
                            </div>
                            <p className="text-xs text-[#5D7086]">
                              {[c.position, c.council, `${c.endorsements?.length ?? 0} endorsement(s)`].filter(Boolean).join(" • ")}
                            </p>
                            {c.nominationData?.statement && <p className="text-xs text-[#5D7086] mt-1 line-clamp-2">{String(c.nominationData.statement)}</p>}
                          </div>
                          {["nominated", "verified"].includes(c.status) && (
                            <div className="flex gap-1">
                              <Button size="sm" variant="ghost" aria-label={`Approve ${c.name}`} disabled={review.isPending} onClick={() => review.mutate({ candidateId: c.id, approved: true })}>
                                <CheckCircle2 className="h-4 w-4 text-green-600" />
                              </Button>
                              <Button
                                size="sm"
                                variant="ghost"
                                aria-label={`Disqualify ${c.name}`}
                                disabled={review.isPending}
                                onClick={() => window.confirm(`Disqualify ${c.name}?`) && review.mutate({ candidateId: c.id, approved: false })}
                              >
                                <XCircle className="h-4 w-4 text-red-600" />
                              </Button>
                            </div>
                          )}
                        </div>
                      </CardContent>
                    </Card>
                  ))}
                </div>
              )}
            </>
          )}
        </TabsContent>

        {/* ─── Ballot Preview Tab ─── */}
        <TabsContent value="ballot" className="space-y-4">
          {!selected ? needsElection : (
            <Card>
              <CardHeader>
                <CardTitle className="text-lg text-[#1B355E] flex items-center gap-2"><FileText className="h-5 w-5" aria-hidden /> Ballot Preview</CardTitle>
                <CardDescription>Approved candidates as members will see them. Method: {label(String(selected.votingMethod?.type ?? "plurality"))}.</CardDescription>
              </CardHeader>
              <CardContent>
                <div className="rounded-lg border-2 border-[#1B355E] p-6 max-w-lg">
                  <div className="text-center mb-6">
                    <h3 className="text-xl font-bold text-[#1B355E]">MSA-Pakistan Official Ballot</h3>
                    <p className="text-sm text-[#5D7086]">{selected.title}</p>
                  </div>
                  {(() => {
                    const approved = candidates.filter((c) => c.status === "approved");
                    if (!approved.length) return <p className="text-sm text-[#5D7086]">No approved candidates yet.</p>;
                    const positions = Array.from(new Set(approved.map((c) => c.position || "Candidates")));
                    return positions.map((position) => (
                      <fieldset key={position} className="mb-6">
                        <legend className="font-bold text-[#1B355E] border-b border-[#E7F4F0] pb-2 mb-3 w-full">{position}</legend>
                        {approved.filter((c) => (c.position || "Candidates") === position).map((c) => (
                          <label key={c.id} className="flex items-center gap-3 rounded-lg border border-[#E7F4F0] p-3 mb-2">
                            <input type="radio" name={position} disabled className="h-4 w-4" />
                            <span className="flex-1">
                              <span className="block font-medium text-[#1B355E]">{c.name}</span>
                              {c.council && <span className="block text-xs text-[#5D7086]">{c.council}</span>}
                            </span>
                          </label>
                        ))}
                      </fieldset>
                    ));
                  })()}
                </div>
              </CardContent>
            </Card>
          )}
        </TabsContent>

        {/* ─── Results Tab ─── */}
        <TabsContent value="results" className="space-y-4">
          {!selected ? needsElection : (
            <Card>
              <CardHeader>
                <CardTitle className="text-lg text-[#1B355E] flex items-center gap-2"><BarChart3 className="h-5 w-5" aria-hidden /> Results</CardTitle>
                <CardDescription>
                  {turnout ? `Turnout so far: ${turnout.totalVoted} of ${turnout.totalEligible} (${turnout.turnoutPercentage.toFixed(1)}%).` : ""}
                </CardDescription>
              </CardHeader>
              <CardContent>
                {!result ? (
                  <p className="text-center py-8 text-[#5D7086]">No count yet. Close voting to count the ballots.</p>
                ) : (
                  <div className="rounded-lg border border-[#E7F4F0] p-4">
                    <div className="flex items-center justify-between mb-3">
                      <h4 className="font-bold text-[#1B355E]">{selected.title}</h4>
                      <Badge className={result.certifiedAt ? "bg-emerald-100 text-emerald-700" : "bg-amber-100 text-amber-700"}>
                        {result.certifiedAt ? "Certified" : "Counted, not certified"}
                      </Badge>
                    </div>
                    <div className="space-y-2">
                      {ranked.map((r: any) => (
                        <div key={r.candidateId} className="flex items-center gap-3">
                          <span className="w-6 text-center text-sm font-bold text-[#1B355E]">{r.rank}</span>
                          <div className="flex-1">
                            <div className="flex items-center justify-between mb-1">
                              <span className="text-sm font-medium text-[#1B355E]">{r.candidate?.name ?? `Candidate #${r.candidateId}`}</span>
                              <span className="text-sm text-[#5D7086]">{r.votes} votes ({Number(r.percentage).toFixed(1)}%)</span>
                            </div>
                            <div className="h-2 bg-gray-100 rounded-full overflow-hidden">
                              <div className={`h-full rounded-full ${r.elected ? "bg-[#138A73]" : "bg-[#8A9BAE]"}`} style={{ width: `${Number(r.percentage)}%` }} />
                            </div>
                          </div>
                          {r.elected && <Award className="h-5 w-5 text-amber-500" aria-label="Elected" />}
                        </div>
                      ))}
                    </div>
                    <p className="text-xs text-[#5D7086] mt-3">
                      Total votes: {result.totalVotes} of {result.totalEligible} eligible • Turnout: {result.turnout ?? 0}%
                    </p>
                  </div>
                )}
                <div className="mt-4 flex flex-wrap gap-2">
                  <Button variant="outline" disabled={!result} onClick={printResults}><FileText className="h-4 w-4 mr-2" aria-hidden /> Print or save as PDF</Button>
                  <Button variant="outline" disabled={!result} onClick={exportCsv}><Download className="h-4 w-4 mr-2" aria-hidden /> Download CSV</Button>
                  <Button
                    variant="outline"
                    disabled={!result?.certifiedAt}
                    title={result?.certifiedAt ? undefined : "Certify the results first"}
                    onClick={printCertificates}
                  >
                    <Award className="h-4 w-4 mr-2" aria-hidden /> Print certificates
                  </Button>
                </div>
              </CardContent>
            </Card>
          )}
        </TabsContent>

        {/* ─── Disputes Tab ─── */}
        <TabsContent value="disputes" className="space-y-4">
          {!selected ? needsElection : (
            <Card>
              <CardHeader>
                <CardTitle className="text-lg text-[#1B355E] flex items-center gap-2"><Shield className="h-5 w-5" aria-hidden /> Disputes — §9.7</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="flex justify-end">
                  <Button size="sm" className="bg-[#138A73] text-white" onClick={() => setDisputeOpen(true)}>
                    <Plus className="h-3 w-3 mr-1" aria-hidden /> File Dispute
                  </Button>
                </div>
                {disputes.length === 0 && <p className="text-center py-8 text-[#5D7086]">No disputes for this election.</p>}
                {disputes.map((d) => (
                  <div key={d.id} className="rounded-lg border border-[#E7F4F0] p-3">
                    <div className="flex items-center gap-2">
                      <Badge variant="outline" className="capitalize">{d.type}</Badge>
                      <Badge className={d.status === "resolved" ? "bg-green-100 text-green-700" : d.status === "dismissed" ? "bg-gray-100 text-gray-600" : "bg-amber-100 text-amber-800"}>{label(d.status)}</Badge>
                      <span className="text-xs text-[#5D7086]">{new Date(d.createdAt).toLocaleString()}</span>
                    </div>
                    <p className="mt-2 text-sm text-[#33475B]">{d.description}</p>
                    {d.evidence && <p className="mt-1 text-xs text-[#5D7086]">Evidence: {d.evidence}</p>}
                    {d.resolution && <p className="mt-1 text-sm text-[#106E5B]">Decision: {d.resolution}</p>}
                    {["filed", "under_review"].includes(d.status) && (
                      <div className="mt-2 space-y-2">
                        <Label htmlFor={`res-${d.id}`}>Decision</Label>
                        <Textarea id={`res-${d.id}`} rows={2} value={resolution[d.id] ?? ""} onChange={(e) => setResolution({ ...resolution, [d.id]: e.target.value })} />
                        <div className="flex gap-2">
                          <Button size="sm" disabled={(resolution[d.id] ?? "").trim().length < 5 || resolveDispute.isPending} onClick={() => resolveDispute.mutate({ disputeId: d.id, resolution: resolution[d.id], dismiss: false })}>Uphold</Button>
                          <Button size="sm" variant="outline" disabled={(resolution[d.id] ?? "").trim().length < 5 || resolveDispute.isPending} onClick={() => resolveDispute.mutate({ disputeId: d.id, resolution: resolution[d.id], dismiss: true })}>Dismiss</Button>
                        </div>
                      </div>
                    )}
                  </div>
                ))}
              </CardContent>
            </Card>
          )}
        </TabsContent>
      </Tabs>

      {/* ─── Create Election Dialog ─── */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
          <DialogHeader><DialogTitle>Create Election</DialogTitle></DialogHeader>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 py-4">
            <div className="sm:col-span-2 space-y-1">
              <Label htmlFor="el-title">Title *</Label>
              <Input id="el-title" value={newElection.title} onChange={(e) => setNewElection({ ...newElection, title: e.target.value })} placeholder="e.g. National President Election" />
            </div>
            <div className="sm:col-span-2 space-y-1">
              <Label htmlFor="el-desc">Description</Label>
              <Textarea id="el-desc" value={newElection.description} onChange={(e) => setNewElection({ ...newElection, description: e.target.value })} rows={2} />
            </div>
            <div className="space-y-1">
              <Label htmlFor="el-type">Type</Label>
              <Select value={newElection.type} onValueChange={(v) => setNewElection({ ...newElection, type: v as typeof newElection.type })}>
                <SelectTrigger id="el-type"><SelectValue /></SelectTrigger>
                <SelectContent>{ELECTION_TYPES.map((t) => <SelectItem key={t.value} value={t.value}>{t.label}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="el-method">Voting Method</Label>
              <Select value={newElection.votingMethod} onValueChange={(v) => setNewElection({ ...newElection, votingMethod: v })}>
                <SelectTrigger id="el-method"><SelectValue /></SelectTrigger>
                <SelectContent>{VOTE_METHODS.map((m) => <SelectItem key={m.value} value={m.value}>{m.label}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="el-nstart">Nominations Open</Label>
              <Input id="el-nstart" type="datetime-local" value={newElection.nominationsStart} onChange={(e) => setNewElection({ ...newElection, nominationsStart: e.target.value })} />
            </div>
            <div className="space-y-1">
              <Label htmlFor="el-nend">Nominations Close</Label>
              <Input id="el-nend" type="datetime-local" value={newElection.nominationsEnd} onChange={(e) => setNewElection({ ...newElection, nominationsEnd: e.target.value })} />
            </div>
            <div className="space-y-1">
              <Label htmlFor="el-vstart">Voting Opens *</Label>
              <Input id="el-vstart" type="datetime-local" value={newElection.votingStart} onChange={(e) => setNewElection({ ...newElection, votingStart: e.target.value })} />
            </div>
            <div className="space-y-1">
              <Label htmlFor="el-vend">Voting Closes *</Label>
              <Input id="el-vend" type="datetime-local" value={newElection.votingEnd} onChange={(e) => setNewElection({ ...newElection, votingEnd: e.target.value })} />
            </div>
            <div className="space-y-1">
              <Label htmlFor="el-dispute">Dispute Period (days)</Label>
              <Input id="el-dispute" type="number" min={0} value={newElection.disputePeriodDays} onChange={(e) => setNewElection({ ...newElection, disputePeriodDays: Number(e.target.value) })} />
            </div>
            <label className="flex items-center gap-2 cursor-pointer self-end pb-2">
              <input type="checkbox" checked={newElection.requireEndorsement} onChange={(e) => setNewElection({ ...newElection, requireEndorsement: e.target.checked })} className="rounded border-[#D9E4E1]" />
              <span className="text-sm font-medium text-[#1B355E]">Require endorsement for nominations</span>
            </label>
            <div className="sm:col-span-2 flex justify-end gap-2">
              <Button variant="outline" onClick={() => setCreateOpen(false)}>Cancel</Button>
              <Button
                className="bg-[#138A73] hover:bg-[#106E5B] text-white"
                disabled={!newElection.title || !newElection.votingStart || !newElection.votingEnd || createElection.isPending}
                onClick={() => {
                  if (new Date(newElection.votingEnd) <= new Date(newElection.votingStart)) {
                    toast.error("Voting must close after it opens.");
                    return;
                  }
                  createElection.mutate({
                    title: newElection.title,
                    description: newElection.description || undefined,
                    type: newElection.type,
                    votingMethod: newElection.votingMethod,
                    votingStart: new Date(newElection.votingStart),
                    votingEnd: new Date(newElection.votingEnd),
                    nominationsStart: newElection.nominationsStart ? new Date(newElection.nominationsStart) : undefined,
                    nominationsEnd: newElection.nominationsEnd ? new Date(newElection.nominationsEnd) : undefined,
                    requireEndorsement: newElection.requireEndorsement,
                    disputePeriodDays: newElection.disputePeriodDays,
                  });
                }}
              >
                {createElection.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}
                Create Election
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* ─── Election Detail Dialog ─── */}
      <Dialog open={detailOpen} onOpenChange={setDetailOpen}>
        <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
          <DialogHeader><DialogTitle>Election Detail</DialogTitle></DialogHeader>
          {selected && (
            <div className="space-y-4 py-4">
              <div className="flex items-center gap-3">
                <h2 className="text-xl font-bold text-[#1B355E]">{selected.title}</h2>
                <Badge className={STATUS_COLORS[selected.status]}>{label(selected.status)}</Badge>
              </div>
              {selected.description && <p className="text-sm text-[#5D7086]">{selected.description}</p>}
              <div className="grid grid-cols-2 gap-3 text-sm">
                <div className="rounded-lg border border-[#E7F4F0] p-3"><p className="text-[#8A9BAE] text-xs">Type</p><p className="font-semibold text-[#1B355E] capitalize">{label(selected.type)}</p></div>
                <div className="rounded-lg border border-[#E7F4F0] p-3"><p className="text-[#8A9BAE] text-xs">Method</p><p className="font-semibold text-[#1B355E] capitalize">{label(String(selected.votingMethod?.type ?? "plurality"))}</p></div>
                <div className="rounded-lg border border-[#E7F4F0] p-3"><p className="text-[#8A9BAE] text-xs">Voting Opens</p><p className="font-semibold text-[#1B355E]">{selected.votingStart ? new Date(selected.votingStart).toLocaleString() : "—"}</p></div>
                <div className="rounded-lg border border-[#E7F4F0] p-3"><p className="text-[#8A9BAE] text-xs">Voting Closes</p><p className="font-semibold text-[#1B355E]">{selected.votingEnd ? new Date(selected.votingEnd).toLocaleString() : "—"}</p></div>
                <div className="rounded-lg border border-[#E7F4F0] p-3"><p className="text-[#8A9BAE] text-xs">Candidates</p><p className="font-semibold text-[#1B355E]">{candidates.length}</p></div>
                <div className="rounded-lg border border-[#E7F4F0] p-3"><p className="text-[#8A9BAE] text-xs">Open disputes</p><p className="font-semibold text-[#1B355E]">{disputes.filter((d) => ["filed", "under_review"].includes(d.status)).length}</p></div>
              </div>
              <div className="border-t border-[#E7F4F0] pt-4 space-y-3">
                <p className="text-sm font-medium text-[#1B355E]">Next step</p>
                <div className="flex flex-wrap gap-2">
                  {NEXT_STEP[selected.status] ? (
                    <Button className="bg-[#138A73] hover:bg-[#106E5B] text-white" disabled={busy} onClick={runNext}>
                      {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}
                      {NEXT_STEP[selected.status].label}
                    </Button>
                  ) : (
                    <p className="text-sm text-[#5D7086]">This election is archived.</p>
                  )}
                  {["counting", "certified"].includes(selected.status) && (
                    <Button variant="outline" disabled={busy} onClick={() => setStatus.mutate({ electionId: selected.id, status: "disputes" })}>
                      Hold for disputes
                    </Button>
                  )}
                  <Button variant="outline" onClick={() => { setDetailOpen(false); setSelectedTab("candidates"); }}>Candidates</Button>
                  <Button variant="outline" onClick={() => { setDetailOpen(false); setSelectedTab("results"); }}>Results</Button>
                </div>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* ─── Nominate Candidate Dialog ─── */}
      <Dialog open={candidateOpen} onOpenChange={setCandidateOpen}>
        <DialogContent className="max-w-lg max-h-[85vh] overflow-y-auto">
          <DialogHeader><DialogTitle>Nominate a member</DialogTitle></DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-1">
              <Label htmlFor="cand-member">Member email or membership ID *</Label>
              <Input id="cand-member" value={newCandidate.member} onChange={(e) => setNewCandidate({ ...newCandidate, member: e.target.value })} />
              <p className="text-xs text-[#5D7086]">The member's eligibility is checked against the election's rules.</p>
            </div>
            <div className="space-y-1">
              <Label htmlFor="cand-position">Position</Label>
              <Input id="cand-position" value={newCandidate.position} onChange={(e) => setNewCandidate({ ...newCandidate, position: e.target.value })} placeholder="e.g. President" />
            </div>
            <div className="space-y-1">
              <Label htmlFor="cand-statement">Candidate statement</Label>
              <Textarea id="cand-statement" value={newCandidate.statement} onChange={(e) => setNewCandidate({ ...newCandidate, statement: e.target.value })} rows={3} />
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setCandidateOpen(false)}>Cancel</Button>
              <Button
                className="bg-[#138A73] text-white"
                disabled={!selected || newCandidate.member.trim().length < 3 || nominate.isPending}
                onClick={() => selected && nominate.mutate({ electionId: selected.id, member: newCandidate.member, position: newCandidate.position || undefined, statement: newCandidate.statement || undefined })}
              >
                Nominate
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* ─── Observers Dialog ─── */}
      <Dialog open={observerOpen} onOpenChange={setObserverOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader><DialogTitle>Election Observers — §9.6</DialogTitle></DialogHeader>
          <div className="space-y-4 py-4">
            <p className="text-sm text-[#5D7086]">Observers can follow status, candidates and turnout. Ballots are encrypted and stored without the voter's identity, so nobody can link a vote to a member.</p>
          </div>
        </DialogContent>
      </Dialog>

      {/* ─── File Dispute Dialog ─── */}
      <Dialog open={disputeOpen} onOpenChange={setDisputeOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader><DialogTitle>File Election Dispute — §9.7</DialogTitle></DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-1">
              <Label htmlFor="disp-type">Type</Label>
              <Select value={disputeForm.type} onValueChange={(v) => setDisputeForm({ ...disputeForm, type: v as typeof disputeForm.type })}>
                <SelectTrigger id="disp-type"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="recount">Recount</SelectItem>
                  <SelectItem value="eligibility">Eligibility</SelectItem>
                  <SelectItem value="process">Process</SelectItem>
                  <SelectItem value="result">Result</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="disp-desc">Reason *</Label>
              <Textarea id="disp-desc" value={disputeForm.description} onChange={(e) => setDisputeForm({ ...disputeForm, description: e.target.value })} rows={3} />
            </div>
            <div className="space-y-1">
              <Label htmlFor="disp-ev">Evidence</Label>
              <Textarea id="disp-ev" value={disputeForm.evidence} onChange={(e) => setDisputeForm({ ...disputeForm, evidence: e.target.value })} rows={2} />
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setDisputeOpen(false)}>Cancel</Button>
              <Button
                className="bg-red-600 text-white"
                disabled={!selected || disputeForm.description.trim().length < 10 || fileDispute.isPending}
                onClick={() => selected && fileDispute.mutate({ electionId: selected.id, type: disputeForm.type, description: disputeForm.description, evidence: disputeForm.evidence || undefined })}
              >
                File Dispute
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
