import { useState } from "react";
import { trpc } from "@/lib/trpc";
import type { inferRouterOutputs } from "@trpc/server";
import type { AppRouter } from "../../../../server/routers";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Loader2, Lock, Send, ShieldCheck } from "lucide-react";
import { toast } from "sonner";

export const CONCERN_LABELS: Record<string, string> = {
  harassment: "Harassment",
  bullying: "Bullying",
  discrimination: "Discrimination",
  abuse: "Abuse",
  unsafe_event: "Unsafe event or activity",
  other: "Something else",
};

const day = (d: string) => new Date(d).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });

type MyReport = inferRouterOutputs<AppRouter>["member"]["reportConcern"]["mine"][number];

/** Report a concern, then follow your own reports. Used in both portals. */
export function ReportConcern() {
  const mine = trpc.member.reportConcern.mine.useQuery();
  return (
    <div className="space-y-6">
      <Card className="border-[#BFE3D7] bg-[#F1FAF7]">
        <CardContent className="flex gap-3 pt-6 text-sm leading-6 text-[#23344E]">
          <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-[#106E5B]" />
          <div>
            <p className="font-semibold text-[#1B355E]">Who sees your report</p>
            <p>
              It goes to the Vice-President Internal (VPI) and the Supervising Council only. They may pass it to the
              Code of Conduct Committee to investigate, and the Supervising Council decides. You can stay anonymous,
              but then we can only reach you through this page.
            </p>
            <p className="mt-1 text-[#5D7086]">If someone is in immediate danger, call 15 (police) or 1122 (rescue) first.</p>
          </div>
        </CardContent>
      </Card>

      <ReportForm />

      <section className="space-y-3">
        <h2 className="text-lg font-bold text-[#1B355E]">Your reports</h2>
        {mine.isLoading ? (
          <Loader2 className="h-5 w-5 animate-spin text-[#138A73]" />
        ) : (mine.data ?? []).length === 0 ? (
          <p className="text-sm text-[#5D7086]">You haven't reported anything.</p>
        ) : (
          (mine.data ?? []).map((r) => <MyReportCard key={r.id} r={r} />)
        )}
      </section>
    </div>
  );
}

function ReportForm() {
  const utils = trpc.useUtils();
  const [type, setType] = useState("");
  const [description, setDescription] = useState("");
  const [whenWhere, setWhenWhere] = useState("");
  const [peopleInvolved, setPeopleInvolved] = useState("");
  const [urgent, setUrgent] = useState(false);
  const [anonymous, setAnonymous] = useState(false);
  const submit = trpc.member.reportConcern.submit.useMutation({
    onSuccess: (r) => {
      toast.success(`Report ${r.number} sent. The VPI and Supervising Council have been told.`);
      setType("");
      setDescription("");
      setWhenWhere("");
      setPeopleInvolved("");
      setUrgent(false);
      setAnonymous(false);
      utils.member.reportConcern.mine.invalidate();
    },
    onError: (e) => toast.error(e.message),
  });
  const ready = type && description.trim().length >= 20;

  return (
    <Card>
      <CardContent className="space-y-5 pt-6">
        <h2 className="text-lg font-bold text-[#1B355E]">Report a concern</h2>
        <fieldset className="space-y-2">
          <legend className="text-sm font-medium text-[#1B355E]">What kind of concern is it?</legend>
          <div className="flex flex-wrap gap-2">
            {Object.entries(CONCERN_LABELS).map(([value, label]) => (
              <button
                key={value}
                type="button"
                onClick={() => setType(value)}
                aria-pressed={type === value}
                className={`rounded-full border px-3 py-1.5 text-sm transition-colors ${
                  type === value
                    ? "border-[#138A73] bg-[#138A73] text-white"
                    : "border-[#D9E4E1] bg-white text-[#1B355E] hover:border-[#A8D8CD]"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </fieldset>
        <div className="space-y-1.5">
          <Label htmlFor="sg-what">What happened?</Label>
          <Textarea
            id="sg-what"
            rows={5}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Describe what happened in your own words."
          />
          <p className="text-xs text-[#8A9BAE]">At least 20 characters.</p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="sg-when">When and where (optional)</Label>
            <Input id="sg-when" value={whenWhere} onChange={(e) => setWhenWhere(e.target.value)} placeholder="e.g. 12 March, after the workshop" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="sg-who">Who was involved (optional)</Label>
            <Input id="sg-who" value={peopleInvolved} onChange={(e) => setPeopleInvolved(e.target.value)} placeholder="Names or roles, if you know them" />
          </div>
        </div>
        <div className="space-y-2">
          <label className="flex items-start gap-2 text-sm text-[#23344E]">
            <Checkbox checked={urgent} onCheckedChange={(v) => setUrgent(v === true)} className="mt-0.5" />
            <span>This is urgent: it is still happening, or someone may be at risk.</span>
          </label>
          <label className="flex items-start gap-2 text-sm text-[#23344E]">
            <Checkbox checked={anonymous} onCheckedChange={(v) => setAnonymous(v === true)} className="mt-0.5" />
            <span>Keep my name off this report. The people handling it won't see who sent it.</span>
          </label>
        </div>
        <Button
          disabled={!ready || submit.isPending}
          onClick={() =>
            submit.mutate({
              type: type as "harassment",
              description,
              whenWhere: whenWhere || undefined,
              peopleInvolved: peopleInvolved || undefined,
              urgent,
              anonymous,
            })
          }
          className="msap-primary-action text-white"
        >
          {submit.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Send className="mr-2 h-4 w-4" />}
          Send report
        </Button>
      </CardContent>
    </Card>
  );
}

function MyReportCard({ r }: { r: MyReport }) {
  const utils = trpc.useUtils();
  const [text, setText] = useState("");
  const reply = trpc.member.reportConcern.reply.useMutation({
    onSuccess: () => {
      setText("");
      toast.success("Message sent.");
      utils.member.reportConcern.mine.invalidate();
    },
    onError: (e) => toast.error(e.message),
  });
  return (
    <Card>
      <CardContent className="space-y-3 pt-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="font-semibold text-[#1B355E]">
            {r.number} · {CONCERN_LABELS[r.type] ?? r.type}
          </p>
          <span className="text-xs text-[#5D7086]">Sent {day(r.createdAt)}{r.anonymous ? " · anonymous" : ""}</span>
        </div>
        <p className="rounded-lg bg-[#F8FBFA] px-3 py-2 text-sm text-[#23344E]">{r.stage}</p>
        {r.outcome && (
          <p className="rounded-lg border border-[#BFE3D7] bg-[#F1FAF7] px-3 py-2 text-sm text-[#23344E]">
            <span className="font-semibold text-[#106E5B]">Outcome: </span>
            {r.outcome}
          </p>
        )}
        {r.messages.length > 0 && (
          <ul className="space-y-2">
            {r.messages.map((m, i) => (
              <li key={i} className={`rounded-lg px-3 py-2 text-sm ${m.from === "handler" ? "bg-[#EAF1F6]" : "bg-white border border-[#E7EFEC]"}`}>
                <p className="text-xs font-semibold text-[#5D7086]">
                  {m.from === "handler" ? m.byName : "You"} · {day(m.at)}
                </p>
                <p className="whitespace-pre-wrap text-[#23344E]">{m.text}</p>
              </li>
            ))}
          </ul>
        )}
        {r.status !== "closed" && (
          <div className="flex gap-2">
            <Textarea rows={2} value={text} onChange={(e) => setText(e.target.value)} placeholder="Add information or reply" />
            <Button
              variant="outline"
              disabled={text.trim().length < 2 || reply.isPending}
              onClick={() => reply.mutate({ id: r.id, text })}
              aria-label="Send message"
            >
              <Send className="h-4 w-4" />
            </Button>
          </div>
        )}
        <p className="flex items-center gap-1 text-xs text-[#8A9BAE]">
          <Lock className="h-3 w-3" /> Only you and the people handling this report can see it.
        </p>
      </CardContent>
    </Card>
  );
}
