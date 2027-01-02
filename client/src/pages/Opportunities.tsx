import { useState } from "react";
import { Link } from "wouter";
import { Briefcase, ExternalLink, Search } from "lucide-react";
import { toast } from "sonner";
import type { inferRouterOutputs } from "@trpc/server";
import { COUNCIL_POSTS, POST_DUTIES, type CouncilPost } from "@shared/councilPosts";
import { showPartialDate } from "@shared/councilProfile";
import { APPLICATION_STATUS, applicationInput, isWaiting, OPPORTUNITY_TYPES, type ApplicationStatus, type OpportunityType } from "@shared/opportunities";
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
  submitted: "bg-sky-100 text-sky-900", review: "bg-amber-100 text-amber-900", clarify: "bg-orange-100 text-orange-900", withheld: "bg-amber-100 text-amber-900", interview: "bg-violet-100 text-violet-900", noshow: "bg-orange-100 text-orange-900", accepted: "bg-emerald-100 text-emerald-900", rejected: "bg-slate-200 text-slate-800", withdrawn: "bg-slate-100 text-slate-700",
};
export const lastDay = (o: { deadline: string | null }) => (o.deadline ? `Apply by ${showPartialDate(o.deadline)}` : "No last day");
export const showInterview = (i: { on: string; time: string }) => `${showPartialDate(i.on)} at ${i.time}, Pakistan time`;
export const showPosts = (posts: CouncilPost[]) => posts.map((p) => COUNCIL_POSTS[p]).join("; second choice: ");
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
  const [posts, setPosts] = useState<[CouncilPost | "", CouncilPost | ""]>(["", ""]);
  const [sure, setSure] = useState(false), [answer, setAnswer] = useState("");
  const [ref, setRef] = useState({ name: "", email: "", relation: "" }), withRef = o.type === "council" || o.type === "position";
  const council = o.type === "council", full = council && !o.posts.length;
  const choice = (n: 0 | 1, label: string) => (
    <div className="space-y-1"><Label htmlFor={`op-post${n}`}>{label}</Label>
      <select id={`op-post${n}`} required={n === 0} className="h-9 w-full rounded-md border border-input bg-white px-2 text-sm" value={posts[n]} onChange={(e) => setPosts((p) => (n ? [p[0], e.target.value as CouncilPost] : [e.target.value as CouncilPost, p[1]]))}>
        <option value="">{n ? "None" : "Choose a position"}</option>{o.posts.filter((p) => p !== posts[1 - n]).map((p) => <option key={p} value={p}>{COUNCIL_POSTS[p]}</option>)}
      </select>{posts[n] && <p className="text-xs text-[#5D7086]">{POST_DUTIES[posts[n] as CouncilPost]}</p>}</div>
  );
  const done = (message: string) => () => { toast.success(message); void utils.opportunity.invalidate(); onClose(); };
  const onError = (e: { message: string }) => toast.error(e.message);
  const apply = trpc.opportunity.submit.useMutation({ onSuccess: done("Your application was sent."), onError });
  const withdraw = trpc.opportunity.withdraw.useMutation({ onSuccess: done("Your application was taken back."), onError });
  const reply = trpc.opportunity.reply.useMutation({ onSuccess: done("Your answer was sent."), onError });
  const a = applied(o) ? o.application! : null;
  const points = o.requirements.split("\n").map((l) => l.trim()).filter(Boolean);
  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader><DialogTitle className="break-words pr-6">{o.title}</DialogTitle><DialogDescription>{[OPPORTUNITY_TYPES[o.type], o.term, o.council, o.places && `${o.places} ${o.places === 1 ? "place" : "places"}`, o.open ? lastDay(o) : "Applications closed"].filter(Boolean).join(" · ")}</DialogDescription></DialogHeader>
        <div className="space-y-4 text-sm text-[#1B355E]">
          <p className="whitespace-pre-line break-words">{o.description}</p>
          {points.length > 0 && <div><h3 className="font-bold">Who can apply</h3><ul className="ml-5 list-disc space-y-1">{points.map((p) => <li key={p}>{p}</li>)}</ul></div>}
          {o.link && <a href={o.link} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-semibold text-[#106E5B] underline"><ExternalLink className="h-4 w-4" aria-hidden /> More information</a>}
          {a ? (
            <div className="space-y-2 rounded-lg bg-[#F3FAF7] p-4">
              <p><Badge className={APPLICATION_TONE[a.status]}>{APPLICATION_STATUS[a.status]}</Badge> <span className="text-[#5D7086]">Sent {showPartialDate(a.appliedAt.slice(0, 10))}</span></p>
              {a.posts.length > 0 && <p className="break-words"><strong>{a.post ? "Your position:" : "Applied for:"}</strong> {a.post ? COUNCIL_POSTS[a.post] : showPosts(a.posts)}</p>}
              {a.interview && <p><strong>Interview:</strong> {showInterview(a.interview)}{a.interview.link && <>. <a href={a.interview.link} target="_blank" rel="noopener noreferrer" className="font-semibold text-[#106E5B] underline">Join the interview</a></>}</p>}
              {a.note && <p className="whitespace-pre-line"><strong>Note from the National Office:</strong> {a.note}</p>}
              {a.status === "clarify" && (
                <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); reply.mutate({ id: a.id, text: answer }); }}>
                  <Label htmlFor="op-reply">Your answer</Label><Textarea id="op-reply" rows={4} required minLength={5} maxLength={3000} value={answer} onChange={(e) => setAnswer(e.target.value)} />
                  <Button type="submit" size="sm" className={primary} disabled={reply.isPending}>{reply.isPending ? "Sending…" : "Send my answer"}</Button>
                </form>
              )}
              {a.reply && <p className="whitespace-pre-line break-words"><strong>Your answer:</strong> {a.reply.text}</p>}
              <p className="whitespace-pre-line break-words text-[#5D7086]">{a.text}</p>
              {a.reference && <p className="break-words text-[#5D7086]">Reference: {a.reference}</p>}
              {isWaiting(a.status) && <Button size="sm" variant="ghost" className="text-red-700" disabled={withdraw.isPending} onClick={() => (sure ? withdraw.mutate({ id: a.id }) : setSure(true))}>{sure ? "Take it back?" : "Take back my application"}</Button>}
            </div>
          ) : o.open && full ? <p className="border-t border-[#E7EFEC] pt-4 text-[#5D7086]">Every position in your council is filled for this term.</p> : o.open && (
            <form className="space-y-4 border-t border-[#E7EFEC] pt-4" onSubmit={(e) => {
              e.preventDefault();
              const input = applicationInput.safeParse({ opportunityId: o.id, text, cvId, posts: council ? posts.filter(Boolean) : [], reference: withRef && Object.values(ref).some((v) => v.trim()) ? ref : null });
              if (!input.success) return void toast.error(input.error.issues[0].message);
              apply.mutate(input.data);
            }}>
              {council && <details><summary className="cursor-pointer font-semibold text-[#106E5B]">What each position does</summary><dl className="space-y-2 pt-2">{o.posts.map((p) => <div key={p}><dt className="font-semibold">{COUNCIL_POSTS[p]}</dt><dd className="text-[#5D7086]">{POST_DUTIES[p]}</dd></div>)}</dl></details>}
              {council && <div className="grid gap-4 sm:grid-cols-2">{choice(0, "Position, first choice")}{choice(1, "Second choice (optional)")}</div>}
              <div className="space-y-1"><Label htmlFor="op-text">Why are you applying?</Label><Textarea id="op-text" rows={6} maxLength={3000} value={text} onChange={(e) => setText(e.target.value)} placeholder="Your motivation, and what you have done that fits" /></div>
              {withRef && (
                <fieldset className="space-y-2"><legend className="font-semibold">Reference (optional)</legend>
                  <p className="text-xs text-[#5D7086]">A teacher or an official who knows your work. Ask them first: the National Office may email them about you.</p>
                  <div className="grid gap-3 sm:grid-cols-3">{([["name", "Name", "text"], ["email", "Email", "email"], ["relation", "How they know you", "text"]] as const).map(([k, l, t]) => <div key={k} className="space-y-1"><Label htmlFor={`op-ref-${k}`}>{l}</Label><Input id={`op-ref-${k}`} type={t} maxLength={k === "name" ? 120 : 200} value={ref[k]} onChange={(e) => setRef({ ...ref, [k]: e.target.value })} /></div>)}</div>
                </fieldset>
              )}
              <div className="space-y-1"><Label htmlFor="op-cv">CV{o.cvNeeded ? "" : " (optional)"}</Label>
                {cvs.length > 0
                  ? <select id="op-cv" className="h-9 w-full rounded-md border border-input bg-white px-2 text-sm" value={cvId ?? ""} onChange={(e) => setCvId(Number(e.target.value) || null)}>{!o.cvNeeded && <option value="">Without a CV</option>}{cvs.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
                  : <p className="text-[#5D7086]">You have no CV yet. <Link href="/cv-maker" className="font-semibold text-[#106E5B] underline">Make one in the CV Builder</Link>.</p>}
                <p className="text-xs text-[#5D7086]">The officials who decide see your name, contact details, membership and this CV. The official who interviews you sees the same without your contact details.{council && " Your LC President or Coordinator sees your name, choices and answer, and says whether the council supports you."}</p></div>
              <Button type="submit" className={primary} disabled={apply.isPending || (o.cvNeeded && !cvId)}>{apply.isPending ? "Sending…" : "Send application"}</Button>
            </form>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
