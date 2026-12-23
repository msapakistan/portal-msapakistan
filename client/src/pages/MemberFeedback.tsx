import { useState } from "react";
import { trpc } from "@/lib/trpc";
import { PageHeader } from "@/components/PageHeader";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { Loader2, MessageSquareHeart, Send, Star } from "lucide-react";
import { toast } from "sonner";

// Members send suggestions, compliments and complaints (member.feedback).

export const FEEDBACK_TYPE_LABELS: Record<string, string> = {
  suggestion: "Suggestion",
  compliment: "Compliment",
  complaint: "Complaint",
};
export const FEEDBACK_AREA_LABELS: Record<string, string> = {
  portal: "This portal",
  national_office: "National Office",
  local_council: "My local council",
  events: "Events and activities",
  membership: "Membership process",
  other: "Something else",
};
export const FEEDBACK_STATUS_LABELS: Record<string, string> = {
  new: "Received",
  acknowledged: "Acknowledged",
  actioned: "Acted on",
  closed: "Closed",
};

export function Stars({ value, onChange }: { value: number | null; onChange?: (v: number | null) => void }) {
  return (
    <div className="flex items-center gap-1" role={onChange ? "radiogroup" : undefined} aria-label="Rating">
      {[1, 2, 3, 4, 5].map((n) => {
        const on = value != null && n <= value;
        const star = <Star className={`h-5 w-5 ${on ? "fill-amber-400 text-amber-400" : "text-slate-300"}`} aria-hidden />;
        return onChange ? (
          <button key={n} type="button" role="radio" aria-checked={value === n} aria-label={`${n} out of 5`}
            onClick={() => onChange(value === n ? null : n)} className="rounded p-0.5 hover:bg-amber-50">
            {star}
          </button>
        ) : (
          <span key={n}>{star}</span>
        );
      })}
    </div>
  );
}

export default function MemberFeedback() {
  const utils = trpc.useUtils();
  const mine = trpc.member.feedback.mine.useQuery();
  const [type, setType] = useState("suggestion");
  const [area, setArea] = useState("portal");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [rating, setRating] = useState<number | null>(null);
  const [anonymous, setAnonymous] = useState(false);
  const submit = trpc.member.feedback.submit.useMutation({
    onSuccess: (r) => {
      toast.success(r.anonymous ? "Thank you. Your feedback was sent anonymously." : "Thank you. You'll see any response below.");
      setSubject("");
      setBody("");
      setRating(null);
      setAnonymous(false);
      utils.member.feedback.mine.invalidate();
    },
    onError: (e) => toast.error(e.message),
  });

  return (
    <div className="mx-auto max-w-4xl space-y-6 px-4 py-8">
      <PageHeader
        label="Your voice"
        title="Give feedback"
        description="Suggestions, compliments and complaints go straight to the National Office. You can stay anonymous."
      />
      <Card>
        <CardContent className="pt-6">
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              submit.mutate({ type: type as never, area: area as never, subject, body, rating, anonymous });
            }}
          >
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="fb-type">Type</Label>
                <Select value={type} onValueChange={setType}>
                  <SelectTrigger id="fb-type"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {Object.entries(FEEDBACK_TYPE_LABELS).map(([v, l]) => <SelectItem key={v} value={v}>{l}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="fb-area">About</Label>
                <Select value={area} onValueChange={setArea}>
                  <SelectTrigger id="fb-area"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {Object.entries(FEEDBACK_AREA_LABELS).map(([v, l]) => <SelectItem key={v} value={v}>{l}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="fb-subject">Subject</Label>
              <Input id="fb-subject" value={subject} onChange={(e) => setSubject(e.target.value)} maxLength={160} required minLength={3} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="fb-body">Your feedback</Label>
              <Textarea id="fb-body" rows={5} value={body} onChange={(e) => setBody(e.target.value)} maxLength={5000} required minLength={5} />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="space-y-1">
                <p className="text-sm font-medium text-[#1B355E]">Overall, how satisfied are you? <span className="font-normal text-[#66788D]">(optional)</span></p>
                <Stars value={rating} onChange={setRating} />
              </div>
              <label className="flex max-w-xs items-start gap-2 text-sm text-[#5D7086]">
                <Switch checked={anonymous} onCheckedChange={setAnonymous} aria-label="Send anonymously" className="mt-0.5" />
                <span>Send anonymously. Your name isn't stored, so we can't reply to you.</span>
              </label>
            </div>
            <div className="flex justify-end">
              <Button type="submit" className="bg-[#138A73] text-white hover:bg-[#106E5B]" disabled={submit.isPending}>
                {submit.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Send className="mr-2 h-4 w-4" aria-hidden />}
                Send feedback
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <section className="space-y-3">
        <h2 className="text-lg font-bold text-[#1B355E]">Your feedback</h2>
        {mine.isLoading ? (
          <Loader2 className="h-5 w-5 animate-spin text-[#138A73]" />
        ) : (mine.data ?? []).length === 0 ? (
          <Card>
            <CardContent className="py-8 text-center text-sm text-[#5D7086]">
              <MessageSquareHeart className="mx-auto mb-2 h-8 w-8 opacity-30" aria-hidden />
              Feedback you send with your name appears here with any response.
            </CardContent>
          </Card>
        ) : (
          (mine.data ?? []).map((f) => (
            <Card key={f.id}>
              <CardContent className="space-y-2 pt-5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold text-[#1B355E]">{f.subject}</span>
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700">{FEEDBACK_TYPE_LABELS[f.type]}</span>
                  <span className="rounded-full bg-[#E7F4F0] px-2 py-0.5 text-[11px] font-semibold text-[#106E5B]">{FEEDBACK_STATUS_LABELS[f.status]}</span>
                </div>
                <p className="whitespace-pre-wrap text-sm text-[#23344E]">{f.body}</p>
                {f.response && (
                  <div className="rounded-lg border border-[#BFE3D7] bg-[#F1FAF7] p-3 text-sm">
                    <p className="text-xs font-semibold text-[#106E5B]">Response from {f.response.byName}</p>
                    <p className="mt-1 whitespace-pre-wrap text-[#23344E]">{f.response.body}</p>
                  </div>
                )}
              </CardContent>
            </Card>
          ))
        )}
      </section>
    </div>
  );
}
