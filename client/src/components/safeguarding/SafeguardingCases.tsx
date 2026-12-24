import { useState } from "react";
import { trpc } from "@/lib/trpc";
import type { inferRouterOutputs } from "@trpc/server";
import type { AppRouter } from "../../../../server/routers";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { AlertTriangle, ArrowLeft, Loader2, Lock, Send, UserMinus, UserPlus } from "lucide-react";
import { toast } from "sonner";
import { CONCERN_LABELS } from "./ReportConcern";

type Out = inferRouterOutputs<AppRouter>["admin"]["safeguarding"];
type Report = Out["get"];

const STATUS_LABELS: Record<string, string> = {
  received: "New",
  under_review: "Under review",
  with_cocc: "With COCC",
  findings_submitted: "Findings in, awaiting decision",
  decided: "Decided",
  closed: "Closed",
};
const STATUS_STYLE: Record<string, string> = {
  received: "bg-amber-100 text-amber-800",
  under_review: "bg-sky-100 text-sky-800",
  with_cocc: "bg-violet-100 text-violet-800",
  findings_submitted: "bg-indigo-100 text-indigo-800",
  decided: "bg-emerald-100 text-emerald-800",
  closed: "bg-slate-100 text-slate-700",
};
const DECISION_LABELS: Record<string, string> = {
  upheld: "Upheld",
  partly_upheld: "Partly upheld",
  not_upheld: "Not upheld",
  referred_to_disciplinary: "Referred to the disciplinary process (bylaw 6.23)",
};
const STEPS = ["received", "under_review", "with_cocc", "findings_submitted", "decided", "closed"];
const when = (d: string) =>
  new Date(d).toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });

/** The case desk for the VPI, the Supervising Council and the COCC. */
export function SafeguardingCases() {
  const role = trpc.admin.safeguarding.role.useQuery();
  const [openId, setOpenId] = useState<number | null>(null);

  if (role.isLoading) return <Loader2 className="h-5 w-5 animate-spin text-[#138A73]" />;
  if (!role.data?.canOpenAny) return null;

  return openId ? (
    <ReportDetail id={openId} onBack={() => setOpenId(null)} role={role.data} />
  ) : (
    <div className="space-y-6">
      <Stats />
      <ReportList onOpen={setOpenId} />
      {(role.data.handler || role.data.cocc) && <CoccPanel canManage={role.data.canManageCocc} />}
    </div>
  );
}

function Stats() {
  const stats = trpc.admin.safeguarding.stats.useQuery();
  const s = stats.data;
  if (!s) return <div className="h-20" aria-busy="true" />;
  const items = [
    { label: "New", value: s?.newReports ?? 0 },
    { label: "Urgent and open", value: s?.urgentOpen ?? 0, warn: true },
    { label: "With COCC", value: s?.withCocc ?? 0 },
    { label: "Awaiting decision", value: s?.awaitingDecision ?? 0 },
  ];
  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {items.map((i) => (
        <Card key={i.label}>
          <CardContent className="pt-5">
            <p className={`text-2xl font-extrabold ${i.warn && i.value > 0 ? "text-amber-700" : "text-[#1B355E]"}`}>{i.value}</p>
            <p className="text-xs text-[#5D7086]">{i.label}</p>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}

function ReportList({ onOpen }: { onOpen: (id: number) => void }) {
  const [status, setStatus] = useState<string>("open");
  const list = trpc.admin.safeguarding.list.useQuery();
  const rows = (list.data ?? []).filter((r) => (status === "open" ? r.status !== "closed" : status === "all" ? true : r.status === status));
  return (
    <Card>
      <CardContent className="space-y-4 pt-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-bold text-[#1B355E]">Reports</h2>
          <Select value={status} onValueChange={setStatus}>
            <SelectTrigger className="w-56" aria-label="Show reports"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="open">Open reports</SelectItem>
              <SelectItem value="all">All reports</SelectItem>
              {Object.entries(STATUS_LABELS).map(([v, l]) => (
                <SelectItem key={v} value={v}>{l}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        {list.isLoading ? (
          <Loader2 className="h-5 w-5 animate-spin text-[#138A73]" />
        ) : rows.length === 0 ? (
          <p className="py-6 text-center text-sm text-[#5D7086]">No reports here.</p>
        ) : (
          <ul className="divide-y divide-[#E7EFEC]">
            {rows.map((r) => (
              <li key={r.id}>
                <button onClick={() => onOpen(r.id)} className="flex w-full flex-wrap items-center gap-3 py-3 text-left hover:bg-[#F8FBFA]">
                  {r.urgent && <AlertTriangle className="h-4 w-4 text-amber-600" aria-label="Urgent" />}
                  <span className="font-mono text-sm font-semibold text-[#1B355E]">{r.number}</span>
                  <span className="text-sm text-[#23344E]">{CONCERN_LABELS[r.type] ?? r.type}</span>
                  {r.anonymous && <span className="text-xs text-[#8A9BAE]">anonymous</span>}
                  <span className={`ml-auto rounded-full px-2.5 py-0.5 text-xs font-semibold ${STATUS_STYLE[r.status]}`}>{STATUS_LABELS[r.status]}</span>
                  <span className="w-28 text-right text-xs text-[#8A9BAE]">{new Date(r.updatedAt).toLocaleDateString("en-GB")}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

function ReportDetail({ id, onBack, role }: { id: number; onBack: () => void; role: Out["role"] }) {
  const report = trpc.admin.safeguarding.get.useQuery({ id });
  const r = report.data;
  return (
    <div className="space-y-5">
      <Button variant="ghost" onClick={onBack} className="-ml-2 text-[#1B355E]">
        <ArrowLeft className="mr-1 h-4 w-4" /> All reports
      </Button>
      {!r ? (
        <Loader2 className="h-5 w-5 animate-spin text-[#138A73]" />
      ) : (
        <>
          <Card>
            <CardContent className="space-y-4 pt-6">
              <div className="flex flex-wrap items-center gap-3">
                <h2 className="text-xl font-bold text-[#1B355E]">{r.number}</h2>
                <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${STATUS_STYLE[r.status]}`}>{STATUS_LABELS[r.status]}</span>
                {r.urgent && (
                  <span className="flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-800">
                    <AlertTriangle className="h-3 w-3" /> Urgent
                  </span>
                )}
              </div>
              <ol className="flex flex-wrap gap-1 text-[11px]" aria-label="Progress">
                {STEPS.map((s, i) => {
                  const reached = STEPS.indexOf(r.status) >= i;
                  return (
                    <li key={s} className={`rounded px-2 py-1 ${reached ? "bg-[#138A73] text-white" : "bg-[#EEF3F1] text-[#8A9BAE]"}`}>
                      {STATUS_LABELS[s]}
                    </li>
                  );
                })}
              </ol>
              <dl className="grid gap-3 text-sm sm:grid-cols-2">
                <Field label="Type" value={CONCERN_LABELS[r.type] ?? r.type} />
                <Field label="Reported by" value={r.reporter ? `${r.reporter.name}${r.reporter.email ? ` (${r.reporter.email})` : ""}` : "Anonymous"} />
                <Field label="When and where" value={r.whenWhere || "Not given"} />
                <Field label="People involved" value={r.peopleInvolved || "Not given"} />
              </dl>
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-[#8A9BAE]">What happened</p>
                <p className="mt-1 whitespace-pre-wrap rounded-lg bg-[#F8FBFA] p-3 text-sm text-[#23344E]">{r.description}</p>
              </div>
              {r.transfer && (
                <Block title={`Sent to the COCC by ${r.transfer.by.name}, ${when(r.transfer.at)}`} text={r.transfer.brief} />
              )}
              {r.findings && (
                <Block
                  title={`COCC findings, ${when(r.findings.at)}`}
                  text={`${r.findings.text}\n\nRecommendation: ${r.findings.recommendation}`}
                />
              )}
              {r.decision && (
                <Block
                  title={`Supervising Council decision: ${DECISION_LABELS[r.decision.decision]}`}
                  text={r.decision.reasoning}
                />
              )}
              {r.closure && <Block title={`Closed; outcome shared with the reporter`} text={r.closure.note} />}
            </CardContent>
          </Card>

          <NextStep r={r} role={role} />
          {role.handler && <ReporterMessages r={r} />}
          <Notes r={r} />

          <Card>
            <CardContent className="pt-6">
              <h3 className="mb-2 font-semibold text-[#1B355E]">History</h3>
              <ul className="space-y-1 text-sm text-[#5D7086]">
                {r.events.map((e, i) => (
                  <li key={i}>
                    {when(e.at)} · {e.by}: {e.text}
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}

function Field({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-xs font-semibold uppercase tracking-wide text-[#8A9BAE]">{label}</dt>
      <dd className="text-[#23344E]">{value}</dd>
    </div>
  );
}

function Block({ title, text }: { title: string; text: string }) {
  return (
    <div className="rounded-lg border border-[#D9E4E1] p-3">
      <p className="text-xs font-semibold text-[#106E5B]">{title}</p>
      <p className="mt-1 whitespace-pre-wrap text-sm text-[#23344E]">{text}</p>
    </div>
  );
}

function useAfter(msg: string) {
  const utils = trpc.useUtils();
  return {
    onSuccess: () => {
      toast.success(msg);
      utils.admin.safeguarding.invalidate();
    },
    onError: (e: { message: string }) => toast.error(e.message),
  };
}

/** The one action that moves the report on, for whoever is looking at it. */
function NextStep({ r, role }: { r: Report; role: Out["role"] }) {
  const [text, setText] = useState("");
  const [rec, setRec] = useState("");
  const [decision, setDecision] = useState<string>("");
  const ack = trpc.admin.safeguarding.acknowledge.useMutation(useAfter("You've taken this report up for review."));
  const transfer = trpc.admin.safeguarding.transfer.useMutation(useAfter("Sent to the Code of Conduct Committee."));
  const findings = trpc.admin.safeguarding.findings.useMutation(useAfter("Findings sent to the Supervising Council."));
  const decide = trpc.admin.safeguarding.decide.useMutation(useAfter("Decision recorded."));
  const close = trpc.admin.safeguarding.close.useMutation(useAfter("Report closed and the outcome shared."));

  let body: React.ReactNode = null;
  if (role.handler && (r.status === "received" || r.status === "under_review")) {
    body = (
      <>
        <p className="text-sm text-[#5D7086]">
          Review the report. Send it to the Code of Conduct Committee to investigate, or, if it's clear-cut, the
          Supervising Council can decide now.
        </p>
        {r.status === "received" && (
          <Button variant="outline" onClick={() => ack.mutate({ id: r.id })} disabled={ack.isPending}>
            Take it up for review
          </Button>
        )}
        <Label htmlFor="sg-brief">What should the COCC look into?</Label>
        <Textarea id="sg-brief" rows={3} value={text} onChange={(e) => setText(e.target.value)} />
        <Button onClick={() => transfer.mutate({ id: r.id, brief: text })} disabled={text.trim().length < 10 || transfer.isPending} className="msap-primary-action text-white">
          Transfer to COCC
        </Button>
      </>
    );
  } else if (r.status === "with_cocc" && (role.cocc || role.handler)) {
    body = role.cocc ? (
      <>
        <Label htmlFor="sg-find">Findings</Label>
        <Textarea id="sg-find" rows={5} value={text} onChange={(e) => setText(e.target.value)} placeholder="What you found, who you spoke to, what evidence you saw." />
        <Label htmlFor="sg-rec">Recommendation to the Supervising Council</Label>
        <Input id="sg-rec" value={rec} onChange={(e) => setRec(e.target.value)} />
        <Button
          onClick={() => findings.mutate({ id: r.id, text, recommendation: rec })}
          disabled={text.trim().length < 20 || rec.trim().length < 5 || findings.isPending}
          className="msap-primary-action text-white"
        >
          Send findings
        </Button>
      </>
    ) : (
      <p className="text-sm text-[#5D7086]">The Code of Conduct Committee is investigating. Its findings will appear here.</p>
    );
  }
  // SupCo can also decide straight away on a clear-cut report, under the transfer option.
  const canDecide = role.judge && ["findings_submitted", "received", "under_review"].includes(r.status);
  const canClose = role.handler && r.status === "decided";

  if (!body && !canDecide && !canClose) return null;
  return (
    <Card className="border-[#A8D8CD]">
      <CardContent className="space-y-3 pt-6">
        <h3 className="font-semibold text-[#1B355E]">Next step</h3>
        {body}
        {canDecide && (
          <div className="space-y-3 border-t border-[#E7EFEC] pt-3">
            <p className="text-sm font-medium text-[#1B355E]">Supervising Council decision</p>
            <Select value={decision} onValueChange={setDecision}>
              <SelectTrigger aria-label="Decision"><SelectValue placeholder="Choose a decision" /></SelectTrigger>
              <SelectContent>
                {Object.entries(DECISION_LABELS).map(([v, l]) => (
                  <SelectItem key={v} value={v}>{l}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Textarea rows={3} value={rec} onChange={(e) => setRec(e.target.value)} placeholder="Reasoning" aria-label="Reasoning" />
            <Button
              onClick={() => decide.mutate({ id: r.id, decision: decision as "upheld", reasoning: rec })}
              disabled={!decision || rec.trim().length < 10 || decide.isPending}
              className="msap-primary-action text-white"
            >
              Record decision
            </Button>
          </div>
        )}
        {canClose && (
          <>
            <Label htmlFor="sg-close">Outcome to share with the reporter</Label>
            <Textarea id="sg-close" rows={3} value={text} onChange={(e) => setText(e.target.value)} />
            <Button onClick={() => close.mutate({ id: r.id, note: text })} disabled={text.trim().length < 5 || close.isPending} className="msap-primary-action text-white">
              Close and tell the reporter
            </Button>
          </>
        )}
      </CardContent>
    </Card>
  );
}

function ReporterMessages({ r }: { r: Report }) {
  const [text, setText] = useState("");
  const send = trpc.admin.safeguarding.messageReporter.useMutation(useAfter("Message sent to the reporter."));
  return (
    <Card>
      <CardContent className="space-y-3 pt-6">
        <h3 className="font-semibold text-[#1B355E]">Messages with the reporter</h3>
        {r.messages.length === 0 ? (
          <p className="text-sm text-[#5D7086]">No messages yet. The reporter sees these on their own report page.</p>
        ) : (
          <ul className="space-y-2">
            {r.messages.map((m, i) => (
              <li key={i} className={`rounded-lg px-3 py-2 text-sm ${m.from === "handler" ? "bg-[#EAF1F6]" : "border border-[#E7EFEC]"}`}>
                <p className="text-xs font-semibold text-[#5D7086]">{m.byName} · {when(m.at)}</p>
                <p className="whitespace-pre-wrap">{m.text}</p>
              </li>
            ))}
          </ul>
        )}
        {r.status !== "closed" && (
          <div className="flex gap-2">
            <Textarea rows={2} value={text} onChange={(e) => setText(e.target.value)} placeholder="Write to the reporter" aria-label="Message to the reporter" />
            <Button variant="outline" disabled={text.trim().length < 2 || send.isPending} onClick={() => { send.mutate({ id: r.id, text }); setText(""); }} aria-label="Send">
              <Send className="h-4 w-4" />
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function Notes({ r }: { r: Report }) {
  const [text, setText] = useState("");
  const add = trpc.admin.safeguarding.note.useMutation(useAfter("Note added."));
  return (
    <Card>
      <CardContent className="space-y-3 pt-6">
        <h3 className="flex items-center gap-2 font-semibold text-[#1B355E]">
          <Lock className="h-4 w-4" /> Internal notes
        </h3>
        <p className="text-xs text-[#8A9BAE]">Seen by the VPI, the Supervising Council and, once transferred, the COCC. Never by the reporter.</p>
        {r.notes.map((n, i) => (
          <div key={i} className="rounded-lg bg-[#F8FBFA] px-3 py-2 text-sm">
            <p className="text-xs font-semibold text-[#5D7086]">{n.by.name} · {when(n.at)}</p>
            <p className="whitespace-pre-wrap">{n.text}</p>
          </div>
        ))}
        <div className="flex gap-2">
          <Textarea rows={2} value={text} onChange={(e) => setText(e.target.value)} placeholder="Add a note" aria-label="Internal note" />
          <Button variant="outline" disabled={text.trim().length < 2 || add.isPending} onClick={() => { add.mutate({ id: r.id, text }); setText(""); }} aria-label="Add note">
            <Send className="h-4 w-4" />
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

function CoccPanel({ canManage }: { canManage: boolean }) {
  const [identifier, setIdentifier] = useState("");
  const list = trpc.admin.safeguarding.cocc.list.useQuery();
  const add = trpc.admin.safeguarding.cocc.add.useMutation({
    ...useAfter("Added to the Code of Conduct Committee."),
  });
  const remove = trpc.admin.safeguarding.cocc.remove.useMutation(useAfter("Removed from the committee."));
  return (
    <Card>
      <CardContent className="space-y-3 pt-6">
        <h2 className="text-lg font-bold text-[#1B355E]">Code of Conduct Committee</h2>
        <p className="text-sm text-[#5D7086]">
          The VPI selects the committee (bylaw 11.3.7). Members see only reports transferred to the COCC.
        </p>
        {list.isLoading ? (
          <Loader2 className="h-5 w-5 animate-spin text-[#138A73]" />
        ) : (list.data ?? []).length === 0 ? (
          <p className="text-sm text-amber-700">No members yet, so reports can't be transferred.</p>
        ) : (
          <ul className="divide-y divide-[#E7EFEC]">
            {(list.data ?? []).map((m) => (
              <li key={m.userId} className="flex items-center justify-between py-2 text-sm">
                <span>
                  {m.name}
                  {m.position ? <span className="text-[#8A9BAE]"> · {m.position}</span> : null}
                </span>
                {canManage && (
                  <Button variant="ghost" size="sm" onClick={() => remove.mutate({ userId: m.userId })} aria-label={`Remove ${m.name}`}>
                    <UserMinus className="h-4 w-4" />
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
        {canManage && (
          <div className="flex gap-2">
            <Input value={identifier} onChange={(e) => setIdentifier(e.target.value)} placeholder="Membership ID or email" aria-label="Membership ID or email of the new committee member" />
            <Button
              variant="outline"
              disabled={identifier.trim().length < 3 || add.isPending}
              onClick={() => { add.mutate({ identifier }); setIdentifier(""); }}
            >
              <UserPlus className="mr-1 h-4 w-4" /> Add
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
