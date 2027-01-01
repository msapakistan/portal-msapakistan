import { useState } from "react";
import { Link } from "wouter";
import { Briefcase, ExternalLink, Search } from "lucide-react";
import { toast } from "sonner";
import type { inferRouterOutputs } from "@trpc/server";
import { showPartialDate } from "@shared/councilProfile";
import { APPLICATION_STATUS, applicationInput, OPPORTUNITY_TYPES, type ApplicationStatus, type OpportunityType } from "@shared/opportunities";
import type { AppRouter } from "../../../server/routers";
import { PageHeader } from "@/components/PageHeader";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { trpc } from "@/lib/trpc";

type Data = inferRouterOutputs<AppRouter>["opportunity"]["list"];
type Item = Data["opportunities"][number];
const primary = "bg-[#138A73] text-white hover:bg-[#106E5B]";
export const APPLICATION_TONE: Record<ApplicationStatus, string> = {
  submitted: "bg-sky-100 text-sky-900", review: "bg-amber-100 text-amber-900", accepted: "bg-emerald-100 text-emerald-900", rejected: "bg-slate-200 text-slate-800", withdrawn: "bg-slate-100 text-slate-700",
};
export const lastDay = (o: { deadline: string | null }) => (o.deadline ? `Apply by ${showPartialDate(o.deadline)}` : "No last day");
const applied = (o: Item) => o.application && o.application.status !== "withdrawn";

/** What members can apply for, and the answers to what they sent. */
export default function Opportunities() {
  const query = trpc.opportunity.list.useQuery(undefined, { retry: false });
  const [text, setText] = useState("");
  const [type, setType] = useState<OpportunityType | "">("");
  const [openId, setOpenId] = useState<number | null>(null);
  const all = query.data?.opportunities ?? [];
  const shown = all.filter((o) => (!type || o.type === type) && `${o.title} ${o.description}`.toLowerCase().includes(text.trim().toLowerCase()));
  const groups = [
    { label: "Your applications", list: shown.filter(applied) },
    { label: "Open now", list: shown.filter((o) => !applied(o) && o.open) },
    { label: "Closed", list: shown.filter((o) => !applied(o) && !o.open) },
  ].filter((g) => g.list.length);
  const open = all.find((o) => o.id === openId);
  return (
    <div className="mx-auto max-w-5xl space-y-5 px-4 py-8 sm:px-6">
      <PageHeader title="Opportunities" description="Positions in MSA-Pakistan, electives, scholarships and more. Apply here and follow the answer." />
      {query.error && <p role="alert" className="text-sm text-red-700">{query.error.message}</p>}
      {query.isLoading && <div className="h-64 animate-pulse rounded-xl bg-white" />}
      {all.length > 0 && (
        <div className="flex flex-wrap gap-3">
          <div className="relative min-w-56 flex-1"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#5D7086]" aria-hidden /><Input aria-label="Search opportunities" placeholder="Search" className="bg-white pl-9" value={text} onChange={(e) => setText(e.target.value)} /></div>
          <select aria-label="Type" className="h-9 rounded-md border border-input bg-white px-2 text-sm" value={type} onChange={(e) => setType(e.target.value as OpportunityType | "")}><option value="">All types</option>{Object.entries(OPPORTUNITY_TYPES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
        </div>
      )}
      {query.data && !shown.length && <div className="rounded-xl border border-[#D9E4E1] bg-white p-10 text-center text-sm text-[#5D7086]"><Briefcase className="mx-auto mb-3 h-8 w-8" aria-hidden />{all.length ? "Nothing matches your search." : "Nothing is open right now. New opportunities appear here."}</div>}
      {groups.map((g) => (
        <section key={g.label} className="space-y-3">
          <h2 className="text-lg font-bold text-[#1B355E]">{g.label}</h2>
          <ul className="grid gap-3 md:grid-cols-2">
            {g.list.map((o) => (
              <li key={o.id} className="flex flex-col rounded-xl border border-[#D9E4E1] bg-white p-5">
                <p className="text-xs font-semibold text-[#106E5B]">{OPPORTUNITY_TYPES[o.type]}</p>
                <h3 className="break-words font-bold text-[#1B355E]">{o.title}</h3>
                <p className="mt-1 line-clamp-3 whitespace-pre-line break-words text-sm text-[#5D7086]">{o.description}</p>
                <div className="mt-auto flex flex-wrap items-center justify-between gap-2 pt-4">
                  <span className="text-sm text-[#5D7086]">{applied(o) ? <Badge className={APPLICATION_TONE[o.application!.status]}>{APPLICATION_STATUS[o.application!.status]}</Badge> : o.open ? lastDay(o) : "Applications closed"}</span>
                  <Button size="sm" variant={o.open && !applied(o) ? "default" : "outline"} className={o.open && !applied(o) ? primary : ""} onClick={() => setOpenId(o.id)}>{o.open && !applied(o) ? "See and apply" : "See details"}</Button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      ))}
      {open && <Details key={open.id} item={open} cvs={query.data!.cvs} onClose={() => setOpenId(null)} />}
    </div>
  );
}

function Details({ item: o, cvs, onClose }: { item: Item; cvs: Data["cvs"]; onClose: () => void }) {
  const utils = trpc.useUtils();
  const [text, setText] = useState("");
  const [cvId, setCvId] = useState<number | null>(cvs[0]?.id ?? null);
  const [sure, setSure] = useState(false);
  const done = (message: string) => () => { toast.success(message); void utils.opportunity.invalidate(); onClose(); };
  const onError = (e: { message: string }) => toast.error(e.message);
  const apply = trpc.opportunity.submit.useMutation({ onSuccess: done("Your application was sent."), onError });
  const withdraw = trpc.opportunity.withdraw.useMutation({ onSuccess: done("Your application was taken back."), onError });
  const a = applied(o) ? o.application! : null;
  const points = o.requirements.split("\n").map((l) => l.trim()).filter(Boolean);
  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader><DialogTitle className="break-words pr-6">{o.title}</DialogTitle><DialogDescription>{[OPPORTUNITY_TYPES[o.type], o.council, o.places && `${o.places} ${o.places === 1 ? "place" : "places"}`, o.open ? lastDay(o) : "Applications closed"].filter(Boolean).join(" · ")}</DialogDescription></DialogHeader>
        <div className="space-y-4 text-sm text-[#1B355E]">
          <p className="whitespace-pre-line break-words">{o.description}</p>
          {points.length > 0 && <div><h3 className="font-bold">Who can apply</h3><ul className="ml-5 list-disc space-y-1">{points.map((p) => <li key={p}>{p}</li>)}</ul></div>}
          {o.link && <a href={o.link} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-semibold text-[#106E5B] underline"><ExternalLink className="h-4 w-4" aria-hidden /> More information</a>}
          {a ? (
            <div className="space-y-2 rounded-lg bg-[#F3FAF7] p-4">
              <p><Badge className={APPLICATION_TONE[a.status]}>{APPLICATION_STATUS[a.status]}</Badge> <span className="text-[#5D7086]">Sent {showPartialDate(a.appliedAt.slice(0, 10))}</span></p>
              {a.note && <p className="whitespace-pre-line"><strong>Note from the National Office:</strong> {a.note}</p>}
              <p className="whitespace-pre-line break-words text-[#5D7086]">{a.text}</p>
              {(a.status === "submitted" || a.status === "review") && <Button size="sm" variant="ghost" className="text-red-700" disabled={withdraw.isPending} onClick={() => (sure ? withdraw.mutate({ id: a.id }) : setSure(true))}>{sure ? "Take it back?" : "Take back my application"}</Button>}
            </div>
          ) : o.open && (
            <form className="space-y-4 border-t border-[#E7EFEC] pt-4" onSubmit={(e) => {
              e.preventDefault();
              const input = applicationInput.safeParse({ opportunityId: o.id, text, cvId });
              if (!input.success) return void toast.error(input.error.issues[0].message);
              apply.mutate(input.data);
            }}>
              <div className="space-y-1"><Label htmlFor="op-text">Why are you applying?</Label><Textarea id="op-text" rows={6} maxLength={3000} value={text} onChange={(e) => setText(e.target.value)} placeholder="Your motivation, and what you have done that fits" /></div>
              <div className="space-y-1"><Label htmlFor="op-cv">CV{o.cvNeeded ? "" : " (optional)"}</Label>
                {cvs.length > 0
                  ? <select id="op-cv" className="h-9 w-full rounded-md border border-input bg-white px-2 text-sm" value={cvId ?? ""} onChange={(e) => setCvId(Number(e.target.value) || null)}>{!o.cvNeeded && <option value="">Without a CV</option>}{cvs.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
                  : <p className="text-[#5D7086]">You have no CV yet. <Link href="/cv-maker" className="font-semibold text-[#106E5B] underline">Make one in the CV Builder</Link>.</p>}
                <p className="text-xs text-[#5D7086]">The officials who decide see your name, contact details, membership and this CV.</p></div>
              <Button type="submit" className={primary} disabled={apply.isPending || (o.cvNeeded && !cvId)}>{apply.isPending ? "Sending…" : "Send application"}</Button>
            </form>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
