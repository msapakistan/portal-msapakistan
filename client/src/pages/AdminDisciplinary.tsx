import { useState } from "react";
import { trpc } from "@/lib/trpc";
import type { inferRouterOutputs } from "@trpc/server";
import type { AppRouter } from "../../../server/routers";
import { useAuth } from "@/_core/hooks/useAuth";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { ArrowLeft, Clock, FileWarning, Gavel, Loader2, Lock, Plus, Scale, Users } from "lucide-react";
import { toast } from "sonner";

// Disciplinary cases under bylaw 6.23 (admin.disciplinary). Confidential:
// only the President, the Supervising Council and each case's panel see it.

type Case = inferRouterOutputs<AppRouter>["admin"]["disciplinary"]["get"];

const STATUS: Record<string, { label: string; className: string }> = {
  complaint_received: { label: "Complaint received", className: "bg-slate-100 text-slate-700" },
  notice_issued: { label: "Show-cause notice issued", className: "bg-amber-100 text-amber-800" },
  panel_hearing: { label: "With the Judging Panel", className: "bg-blue-100 text-blue-800" },
  decided: { label: "Decided, to implement", className: "bg-purple-100 text-purple-800" },
  implemented: { label: "Implemented", className: "bg-green-100 text-green-800" },
  dismissed: { label: "Dismissed", className: "bg-gray-100 text-gray-600" },
};
const CATEGORY: Record<string, string> = {
  misconduct: "Misconduct",
  bylaws_breach: "Breach of the constitution or bylaws",
  harm_to_association: "Harm to the Association",
  misuse_of_name: "Misuse of the MSA-Pakistan name",
  other: "Other",
};
export const OUTCOME_LABELS: Record<string, string> = {
  no_action: "No action",
  warning: "Written warning",
  withhold_certificates: "Withhold certificates (6.22)",
  deny_opportunities: "Deny MSA-Pakistan opportunities (6.22)",
  expulsion: "Expulsion (needs 2/3 EBTO, 6.23.1)",
};
const STEPS = ["Complaint", "Show-cause notice", "Member's reply", "Judging Panel", "Decision", "Implemented"];
const day = (d: string | null | undefined) =>
  d ? new Date(d).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }) : "";

export default function AdminDisciplinary() {
  const access = trpc.admin.disciplinary.access.useQuery();
  const [openId, setOpenId] = useState<number | null>(null);
  const [recording, setRecording] = useState(false);

  if (access.isLoading) {
    return <div className="flex justify-center py-16"><Loader2 className="h-6 w-6 animate-spin text-[#138A73]" /></div>;
  }
  if (!access.data?.manage && !access.data?.cases) {
    return (
      <div className="py-6">
        <Card>
          <CardContent className="py-14 text-center text-[#5D7086]">
            <Lock className="mx-auto mb-3 h-10 w-10 opacity-40" aria-hidden />
            <p className="font-medium text-[#1B355E]">Disciplinary case files are confidential</p>
            <p className="mx-auto mt-1 max-w-md text-sm">
              Only the President, the Supervising Council and the Judging Panel of a case can open it (bylaw 6.23).
              Complaints go in writing to the President or the Supervising Council.
            </p>
          </CardContent>
        </Card>
      </div>
    );
  }
  if (openId) return <CaseDetail id={openId} onBack={() => setOpenId(null)} president={Boolean(access.data?.president)} />;

  return (
    <div className="space-y-6 py-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#1B355E]">Disciplinary</h1>
          <p className="text-sm text-[#5D7086]">
            Complaint, show-cause notice with at least 7 days to reply, a 3-member Judging Panel with 7 working days, then the President implements (bylaw 6.23).
          </p>
        </div>
        {access.data?.manage && (
          <Button className="bg-[#138A73] text-white hover:bg-[#106E5B]" onClick={() => setRecording(true)}>
            <Plus className="mr-2 h-4 w-4" aria-hidden /> Record a complaint
          </Button>
        )}
      </div>
      <p className="flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
        <Lock className="h-3.5 w-3.5" aria-hidden /> Confidential. Don't share case details outside the President, the Supervising Council and the panel.
      </p>
      <Stats />
      <CaseList onOpen={setOpenId} />
      {recording && <RecordComplaint onClose={() => setRecording(false)} onSaved={(cid) => { setRecording(false); setOpenId(cid); }} />}
    </div>
  );
}

function Stats() {
  const s = trpc.admin.disciplinary.stats.useQuery().data;
  const tiles = [
    { label: "Open cases", value: s?.open ?? 0, icon: FileWarning, color: "text-[#138A73]" },
    { label: "Awaiting member's reply", value: s?.awaitingResponse ?? 0, icon: Clock, color: "text-amber-600" },
    { label: "With a panel", value: s?.withPanel ?? 0, icon: Users, color: "text-blue-600", note: s?.panelOverdue ? `${s.panelOverdue} past 7 working days` : "" },
    { label: "To implement", value: s?.toImplement ?? 0, icon: Gavel, color: "text-purple-600" },
  ];
  return (
    <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
      {tiles.map((t) => (
        <Card key={t.label}>
          <CardContent className="flex items-center gap-3 p-4">
            <div className={`rounded-lg bg-gray-50 p-2 ${t.color}`}><t.icon className="h-5 w-5" aria-hidden /></div>
            <div>
              <p className="text-2xl font-bold text-[#1B355E]">{t.value}</p>
              <p className="text-xs text-[#5D7086]">{t.label}</p>
              {t.note && <p className="text-[11px] font-semibold text-red-600">{t.note}</p>}
            </div>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}

function CaseList({ onOpen }: { onOpen: (id: number) => void }) {
  const list = trpc.admin.disciplinary.list.useQuery();
  if (list.isLoading) return <div className="flex justify-center py-12"><Loader2 className="h-6 w-6 animate-spin text-[#138A73]" /></div>;
  const rows = list.data ?? [];
  if (rows.length === 0) {
    return (
      <Card>
        <CardContent className="py-12 text-center text-[#5D7086]">
          <Scale className="mx-auto mb-3 h-12 w-12 opacity-30" aria-hidden />
          <p className="font-medium">No cases</p>
        </CardContent>
      </Card>
    );
  }
  return (
    <Card>
      <CardContent className="divide-y p-0">
        {rows.map((c) => {
          const st = STATUS[c.status];
          const late = c.decideBy && c.status === "panel_hearing" && new Date(c.decideBy) < new Date();
          return (
            <button key={c.id} onClick={() => onOpen(c.id)} className="flex w-full flex-wrap items-center justify-between gap-3 px-4 py-3 text-left hover:bg-[#F8FBFA]">
              <div className="min-w-0">
                <p className="font-semibold text-[#1B355E]">{c.respondent.name} <span className="font-normal text-[#5D7086]">({c.respondent.membershipId ?? "no ID"})</span></p>
                <p className="text-xs text-[#5D7086]">{c.number} · {CATEGORY[c.category]} · {c.respondent.localCouncil ?? ""}</p>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                {c.status === "notice_issued" && <span className="text-[#5D7086]">{c.responded ? "Reply received" : `Reply due ${day(c.respondBy)}`}</span>}
                {c.status === "panel_hearing" && <span className={late ? "font-semibold text-red-600" : "text-[#5D7086]"}>Panel decision due {day(c.decideBy)}</span>}
                <span className={`rounded-full px-2 py-0.5 font-semibold ${st.className}`}>{st.label}</span>
              </div>
            </button>
          );
        })}
      </CardContent>
    </Card>
  );
}

function RecordComplaint({ onClose, onSaved }: { onClose: () => void; onSaved: (id: number) => void }) {
  const [identifier, setIdentifier] = useState("");
  const [kind, setKind] = useState("member");
  const [complainant, setComplainant] = useState("");
  const [category, setCategory] = useState("misconduct");
  const [allegation, setAllegation] = useState("");
  const found = trpc.admin.disciplinary.findMember.useQuery({ identifier: identifier.trim() }, { enabled: identifier.trim().length >= 3 });
  const record = trpc.admin.disciplinary.record.useMutation({
    onSuccess: (c) => { toast.success(`Complaint recorded as ${c.number}.`); onSaved(c.id); },
    onError: (e) => toast.error(e.message),
  });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Record a written complaint</DialogTitle>
          <DialogDescription>From a member, an official or a collaborating organisation (bylaw 6.23.2).</DialogDescription>
        </DialogHeader>
        <form id="dc-form" className="space-y-3" onSubmit={(e) => {
          e.preventDefault();
          record.mutate({ respondentIdentifier: identifier, complainant: { kind: kind as never, name: complainant }, category: category as never, allegation });
        }}>
          <div className="space-y-1.5">
            <Label htmlFor="dc-member">Complaint is about (membership ID or email)</Label>
            <Input id="dc-member" value={identifier} onChange={(e) => setIdentifier(e.target.value)} required />
            {identifier.trim().length >= 3 && !found.isLoading && (
              <p className={`text-xs ${found.data ? "text-[#106E5B]" : "text-red-600"}`}>
                {found.data ? `${found.data.name} · ${found.data.membershipId ?? ""} · ${found.data.localCouncil ?? ""}` : "No member found."}
              </p>
            )}
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="dc-kind">Complaint from</Label>
              <Select value={kind} onValueChange={setKind}>
                <SelectTrigger id="dc-kind"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="member">A member</SelectItem>
                  <SelectItem value="official">An official</SelectItem>
                  <SelectItem value="organisation">A collaborating organisation</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5"><Label htmlFor="dc-from">Their name</Label><Input id="dc-from" value={complainant} onChange={(e) => setComplainant(e.target.value)} required minLength={2} /></div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="dc-cat">Nature</Label>
            <Select value={category} onValueChange={setCategory}>
              <SelectTrigger id="dc-cat"><SelectValue /></SelectTrigger>
              <SelectContent>{Object.entries(CATEGORY).map(([v, l]) => <SelectItem key={v} value={v}>{l}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="dc-alleg">The complaint, as written</Label>
            <Textarea id="dc-alleg" rows={5} value={allegation} onChange={(e) => setAllegation(e.target.value)} required minLength={20} maxLength={5000} />
          </div>
        </form>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button type="submit" form="dc-form" className="bg-[#138A73] text-white hover:bg-[#106E5B]" disabled={record.isPending || !found.data}>Record complaint</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function stepIndex(c: Case) {
  if (c.status === "implemented" || c.status === "dismissed") return 6;
  if (c.status === "decided") return 4;
  if (c.status === "panel_hearing") return 3;
  if (c.status === "notice_issued") return c.response ? 3 : 2;
  return 1;
}

function CaseDetail({ id, onBack, president }: { id: number; onBack: () => void; president: boolean }) {
  const { user } = useAuth();
  const utils = trpc.useUtils();
  const q = trpc.admin.disciplinary.get.useQuery({ id });
  const refresh = () => {
    utils.admin.disciplinary.get.invalidate({ id });
    utils.admin.disciplinary.list.invalidate();
    utils.admin.disciplinary.stats.invalidate();
  };
  if (q.isLoading) return <div className="flex justify-center py-16"><Loader2 className="h-6 w-6 animate-spin text-[#138A73]" /></div>;
  if (!q.data) return <p className="py-6 text-sm text-red-600">{q.error?.message ?? "Case not found."}</p>;
  const c = q.data;
  const st = STATUS[c.status];
  const done = stepIndex(c);
  const onPanel = c.panel?.members.some((m) => m.userId === user?.id);

  return (
    <div className="space-y-5 py-6">
      <Button variant="ghost" size="sm" onClick={onBack}><ArrowLeft className="mr-1.5 h-4 w-4" aria-hidden /> All cases</Button>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[#1B355E]">{c.number}: {c.respondent.name}</h1>
          <p className="text-sm text-[#5D7086]">{c.respondent.membershipId} · {c.respondent.localCouncil} · {CATEGORY[c.category]}</p>
        </div>
        <span className={`rounded-full px-3 py-1 text-xs font-semibold ${st.className}`}>{st.label}</span>
      </div>

      <ol className="grid grid-cols-3 gap-2 text-xs sm:grid-cols-6" aria-label="Progress">
        {STEPS.map((s, i) => (
          <li key={s} className={`rounded-md border px-2 py-1.5 text-center ${i < done ? "border-[#138A73] bg-[#E7F4F0] font-semibold text-[#106E5B]" : "border-[#D9E4E1] text-[#5D7086]"}`}>{s}</li>
        ))}
      </ol>

      <div className="grid gap-5 lg:grid-cols-[1fr_300px]">
        <div className="space-y-4">
          <Section title={`Complaint from ${c.complainant.name} (${c.complainant.kind})`} sub={`Recorded by ${c.recordedBy.name} on ${day(c.createdAt)}`}>
            {c.allegation}
          </Section>
          {c.notice && (
            <Section title="Show-cause notice" sub={`Issued by ${c.notice.issuedBy.name} on ${day(c.notice.issuedAt)} · reply due ${day(c.notice.respondBy)}`}>
              {c.notice.text}
            </Section>
          )}
          {c.notice && (
            <Section title="Member's explanation" sub={c.response ? `Received ${day(c.response.at)}` : "Not received yet"}>
              {c.response?.text ?? "The member can reply from their portal until the deadline."}
            </Section>
          )}
          {c.panel && (
            <Section title="Judging Panel" sub={`Formed ${day(c.panel.formedAt)} · decision due ${day(c.panel.decideBy)} (7 working days)`}>
              {c.panel.members.map((m) => {
                const v = c.votes.find((x) => x.member.userId === m.userId);
                return `${m.name}${m.position ? ` (${m.position.toUpperCase()})` : ""}: ${v ? `${OUTCOME_LABELS[v.outcome]}. ${v.reasoning}` : "no decision yet"}`;
              }).join("\n\n")}
            </Section>
          )}
          {c.decision && (
            <Section title={`Panel decision: ${OUTCOME_LABELS[c.decision.outcome]}`} sub={`Decided ${day(c.decision.at)}`}>
              {c.decision.reasoning}
            </Section>
          )}
          {c.expulsionVote && (
            <Section title="EBTO vote on expulsion" sub={day(c.expulsionVote.at)}>
              {`${c.expulsionVote.inFavour} of ${c.expulsionVote.total} in favour: ${c.expulsionVote.carried ? "carried, 2/3 reached." : "not carried, 2/3 not reached."}`}
            </Section>
          )}
          {c.implementation && (
            <Section title={c.status === "dismissed" ? "Dismissed" : "Implemented"} sub={`${c.implementation.by.name} on ${day(c.implementation.at)}`}>
              {c.implementation.note}
            </Section>
          )}
        </div>

        <div className="space-y-4">
          <NextStep c={c} president={president} onPanel={Boolean(onPanel)} onDone={refresh} />
          <Card>
            <CardContent className="space-y-2 pt-5">
              <p className="text-xs font-semibold uppercase tracking-wide text-[#5D7086]">Case record</p>
              <ul className="space-y-2 text-xs">
                {c.events.map((e, i) => (
                  <li key={i}><span className="text-[#5D7086]">{day(e.at)} · {e.by}</span><br />{e.text}</li>
                ))}
              </ul>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}

function Section({ title, sub, children }: { title: string; sub?: string; children: string }) {
  return (
    <Card>
      <CardContent className="space-y-1.5 pt-5">
        <p className="font-semibold text-[#1B355E]">{title}</p>
        {sub && <p className="text-xs text-[#5D7086]">{sub}</p>}
        <p className="whitespace-pre-wrap text-sm text-[#23344E]">{children}</p>
      </CardContent>
    </Card>
  );
}

function NextStep({ c, president, onPanel, onDone }: { c: Case; president: boolean; onPanel: boolean; onDone: () => void }) {
  const [text, setText] = useState("");
  const [outcome, setOutcome] = useState("warning");
  const [picked, setPicked] = useState<string[]>(["", "", ""]);
  const [votes, setVotes] = useState({ inFavour: "", total: "" });
  const opts = { onSuccess: () => { toast.success("Saved."); setText(""); onDone(); }, onError: (e: { message: string }) => toast.error(e.message) };
  const notice = trpc.admin.disciplinary.issueNotice.useMutation(opts);
  const panel = trpc.admin.disciplinary.formPanel.useMutation(opts);
  const vote = trpc.admin.disciplinary.vote.useMutation(opts);
  const ebto = trpc.admin.disciplinary.expulsionVote.useMutation(opts);
  const implement = trpc.admin.disciplinary.implement.useMutation(opts);
  const dismiss = trpc.admin.disciplinary.dismiss.useMutation(opts);
  const candidates = trpc.admin.disciplinary.panelCandidates.useQuery(undefined, { enabled: president && c.status === "notice_issued" });

  const box = (title: string, body: React.ReactNode) => (
    <Card className="border-[#138A73]">
      <CardContent className="space-y-3 pt-5">
        <p className="text-xs font-semibold uppercase tracking-wide text-[#106E5B]">Next step</p>
        <p className="font-semibold text-[#1B355E]">{title}</p>
        {body}
      </CardContent>
    </Card>
  );
  const closed = c.status === "implemented" || c.status === "dismissed";
  const dismissBtn = president && !closed && (
    <Button variant="ghost" size="sm" className="text-red-700" disabled={text.trim().length < 10 || dismiss.isPending}
      onClick={() => dismiss.mutate({ id: c.id, reason: text })}>Dismiss the complaint (reason above)</Button>
  );

  if (c.status === "complaint_received") {
    if (!president) return box("The President issues a show-cause notice", <p className="text-sm text-[#5D7086]">Waiting for the President.</p>);
    return box("Issue the show-cause notice", <>
      <Textarea rows={5} aria-label="Notice text" value={text} onChange={(e) => setText(e.target.value)} placeholder="What the member is accused of, and that they have at least 7 days to explain." />
      <Button className="w-full bg-[#138A73] text-white hover:bg-[#106E5B]" disabled={notice.isPending || text.trim().length < 20}
        onClick={() => notice.mutate({ id: c.id, text })}>Issue notice (7 days to reply)</Button>
      {dismissBtn}
    </>);
  }
  if (c.status === "notice_issued") {
    const waiting = !c.response && c.notice && new Date(c.notice.respondBy) > new Date();
    if (!president) return box("The President forms the Judging Panel", <p className="text-sm text-[#5D7086]">After the member replies or the deadline passes.</p>);
    if (waiting) return box("Wait for the member's explanation", <p className="text-sm text-[#5D7086]">They have until {day(c.notice?.respondBy)}. The panel can be formed once they reply or the deadline passes.</p>);
    const list = candidates.data ?? [];
    return box("Form the 3-member Judging Panel", <>
      <p className="text-xs text-[#5D7086]">Uninvolved Supervising Council, Executive Board or National Officers. People involved in the complaint are refused.</p>
      {[0, 1, 2].map((i) => (
        <Select key={i} value={picked[i]} onValueChange={(v) => setPicked(picked.map((p, j) => (j === i ? v : p)))}>
          <SelectTrigger aria-label={`Panel member ${i + 1}`}><SelectValue placeholder={`Panel member ${i + 1}`} /></SelectTrigger>
          <SelectContent>
            {list.map((o) => <SelectItem key={o.id} value={String(o.id)} disabled={picked.includes(String(o.id)) && picked[i] !== String(o.id)}>{o.name} ({String(o.position).toUpperCase()})</SelectItem>)}
          </SelectContent>
        </Select>
      ))}
      <Button className="w-full bg-[#138A73] text-white hover:bg-[#106E5B]" disabled={panel.isPending || picked.some((p) => !p)}
        onClick={() => panel.mutate({ id: c.id, memberIds: picked.map(Number) })}>Form panel</Button>
      <Textarea rows={2} aria-label="Reason to dismiss" value={text} onChange={(e) => setText(e.target.value)} placeholder="Reason, only if dismissing" />
      {dismissBtn}
    </>);
  }
  if (c.status === "panel_hearing") {
    if (!onPanel) return box("The Judging Panel is hearing the case", <p className="text-sm text-[#5D7086]">Decision due {day(c.panel?.decideBy)}. Two of three agreeing decides it.</p>);
    return box("Your decision as a panel member", <>
      <p className="text-xs text-[#5D7086]">Hear both sides first: the complaint and the member's explanation. Two of three agreeing decides the case.</p>
      <Select value={outcome} onValueChange={setOutcome}>
        <SelectTrigger aria-label="Outcome"><SelectValue /></SelectTrigger>
        <SelectContent>{Object.entries(OUTCOME_LABELS).map(([v, l]) => <SelectItem key={v} value={v}>{l}</SelectItem>)}</SelectContent>
      </Select>
      <Textarea rows={4} aria-label="Reasons" value={text} onChange={(e) => setText(e.target.value)} placeholder="Your reasons" />
      <Button className="w-full bg-[#138A73] text-white hover:bg-[#106E5B]" disabled={vote.isPending || text.trim().length < 20}
        onClick={() => vote.mutate({ id: c.id, outcome: outcome as never, reasoning: text })}>Record my decision</Button>
    </>);
  }
  if (c.status === "decided") {
    if (!president) return box("The President implements the decision", <p className="text-sm text-[#5D7086]">Forwarded to the President (bylaw 6.23.3).</p>);
    if (c.decision?.outcome === "expulsion" && !c.expulsionVote) {
      return box("Record the EBTO vote on expulsion", <>
        <p className="text-xs text-[#5D7086]">Expulsion needs a 2/3 majority of the EBTO (bylaw 6.23.1).</p>
        <div className="grid grid-cols-2 gap-2">
          <div><Label htmlFor="ev-for" className="text-xs">In favour</Label><Input id="ev-for" type="number" min={0} value={votes.inFavour} onChange={(e) => setVotes({ ...votes, inFavour: e.target.value })} /></div>
          <div><Label htmlFor="ev-total" className="text-xs">Voting</Label><Input id="ev-total" type="number" min={3} value={votes.total} onChange={(e) => setVotes({ ...votes, total: e.target.value })} /></div>
        </div>
        <Button className="w-full bg-[#138A73] text-white hover:bg-[#106E5B]" disabled={ebto.isPending || !votes.inFavour || !votes.total}
          onClick={() => ebto.mutate({ id: c.id, inFavour: Number(votes.inFavour), total: Number(votes.total) })}>Record vote</Button>
      </>);
    }
    const notCarried = c.decision?.outcome === "expulsion" && c.expulsionVote && !c.expulsionVote.carried;
    return box(notCarried ? "Close the case: expulsion not carried" : "Implement the panel's decision", <>
      {c.decision?.outcome === "expulsion" && c.expulsionVote?.carried && (
        <p className="text-xs text-red-700">After implementing, end the membership from Lifecycle so the card and letter stop working.</p>
      )}
      <Textarea rows={3} aria-label="How it was implemented" value={text} onChange={(e) => setText(e.target.value)} placeholder="How it was carried out, and when the member was told" />
      <Button className="w-full bg-[#138A73] text-white hover:bg-[#106E5B]" disabled={implement.isPending || text.trim().length < 5}
        onClick={() => implement.mutate({ id: c.id, note: text })}>{notCarried ? "Close case" : "Mark implemented"}</Button>
    </>);
  }
  return null;
}
