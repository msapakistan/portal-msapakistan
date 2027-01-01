import { useState } from "react";
import { ArrowLeft, FileText, Plus } from "lucide-react";
import { toast } from "sonner";
import type { inferRouterOutputs } from "@trpc/server";
import { COUNCIL_POSTS, type CouncilPost } from "@shared/councilPosts";
import { showPartialDate } from "@shared/councilProfile";
import { APPLICATION_STATUS, ENDORSEMENT, interviewInput, OPPORTUNITY_STATUS, OPPORTUNITY_TYPES, opportunityInput, type ApplicationStatus, type OpportunityInput } from "@shared/opportunities";
import type { AppRouter } from "../../../server/routers";
import { canAccessModule, officialLevel } from "@/_core/access";
import { useAuth } from "@/_core/hooks/useAuth";
import { AccessDenied } from "@/components/AccessDenied";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { TermPick } from "@/components/PositionPick";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { openDataUrl } from "@/lib/letterFiles";
import { trpc } from "@/lib/trpc";
import { CouncilVacancies } from "@/components/CouncilVacancies";
import { APPLICATION_TONE, lastDay, showInterview, showPosts } from "./Opportunities";

type Admin = inferRouterOutputs<AppRouter>["admin"]["opportunities"];
type Row = Admin["list"][number];
type Applicant = Admin["applicants"]["applicants"][number];
const primary = "bg-[#138A73] text-white hover:bg-[#106E5B]";
const selectClass = "h-9 w-full rounded-md border border-input bg-white px-2 text-sm";
/** The next council recruitment, ready to check and post. */
const councilCall = (term: string): OpportunityInput => ({ ...EMPTY, type: "council", term, title: `Local council officials, ${term}`, description: "Apply for a position in your local council's Executive Board or Team of Officials. You only see positions that are still free in your council.", requirements: "Active member of MSA-Pakistan\nOne person holds one position" });
const onError = (e: { message: string }) => toast.error(e.message);
const EMPTY: OpportunityInput = { title: "", type: "position", description: "", requirements: "", council: null, places: null, deadline: null, link: null, cvNeeded: true, status: "open", term: null };

/** Post positions and opportunities, and answer the members who apply. */
export default function AdminOpportunities() {
  const { user, loading } = useAuth();
  const allowed = canAccessModule(user, "recruitment"), mayEdit = officialLevel(user, "recruitment") === "edit";
  const list = trpc.admin.opportunities.list.useQuery(undefined, { enabled: allowed, retry: false });
  const [view, setView] = useState<{ edit: Row | null; start?: OpportunityInput } | { applicants: number } | { vacancies: true } | null>(null);
  if (loading) return null;
  if (!allowed) return <AccessDenied />;
  if (view) return (
    <div className="space-y-5 py-6">
      <button type="button" className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#106E5B] hover:underline" onClick={() => setView(null)}><ArrowLeft className="h-4 w-4" aria-hidden /> Opportunities</button>
      {"edit" in view ? <Editor row={view.edit} start={view.start} onDone={() => setView(null)} /> : "vacancies" in view ? <CouncilVacancies onRecruit={mayEdit ? (term) => setView({ edit: null, start: councilCall(term) }) : undefined} /> : <Applicants id={view.applicants} mayEdit={mayEdit} />}
    </div>
  );
  return (
    <div className="space-y-5 py-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div><h1 className="text-2xl font-bold text-[#1B355E]">Opportunities</h1><p className="text-sm text-[#5D7086]">Members see what is open, apply with their CV, and get your answer in the portal and by email.</p></div>
        <div className="flex flex-wrap gap-2"><Button variant="outline" onClick={() => setView({ vacancies: true })}>Free council positions</Button>
          {mayEdit && <Button className={primary} onClick={() => setView({ edit: null })}><Plus className="mr-1.5 h-4 w-4" aria-hidden /> New opportunity</Button>}</div>
      </div>
      {list.error && <p role="alert" className="text-sm text-red-700">{list.error.message}</p>}
      {list.isLoading && <div className="h-64 animate-pulse rounded-xl bg-white" />}
      {list.data && (list.data.length ? (
        <ul className="divide-y divide-[#E7EFEC] rounded-xl border border-[#D9E4E1] bg-white">
          {list.data.map((o) => (
            <li key={o.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
              <div className="min-w-0 flex-1 basis-64">
                <h2 className="break-words font-bold text-[#1B355E]">{o.title}</h2>
                <p className="text-sm text-[#5D7086]">{[OPPORTUNITY_TYPES[o.type], o.council ?? (o.type === "council" ? "All councils" : "All members"), o.status === "open" && !o.open ? "Last day has passed" : o.status === "open" ? lastDay(o) : OPPORTUNITY_STATUS[o.status]].join(" · ")}</p>
              </div>
              <Button size="sm" variant="outline" onClick={() => setView({ applicants: o.id })}>{o.applications} {o.applications === 1 ? "application" : "applications"}{o.waiting > 0 && <span className="ml-1 font-bold text-[#106E5B]">({o.waiting} new)</span>}</Button>
              {mayEdit && <Button size="sm" variant="ghost" onClick={() => setView({ edit: o })}>Edit</Button>}
            </li>
          ))}
        </ul>
      ) : <p className="rounded-xl border border-[#D9E4E1] bg-white p-10 text-center text-sm text-[#5D7086]">Nothing posted yet.</p>)}
    </div>
  );
}

function Editor({ row, start, onDone }: { row: Row | null; start?: OpportunityInput; onDone: () => void }) {
  const utils = trpc.useUtils();
  const [draft, setDraft] = useState<OpportunityInput>(() => (row ? { title: row.title, type: row.type, description: row.description, requirements: row.requirements, council: row.council, places: row.places, deadline: row.deadline, link: row.link, cvNeeded: row.cvNeeded, status: row.status, term: row.term ?? null } : start ?? EMPTY));
  const [sure, setSure] = useState(false);
  const names = trpc.admin.opportunities.councils.useQuery();
  const done = (m: string) => () => { toast.success(m); void utils.admin.opportunities.invalidate(); onDone(); };
  const save = trpc.admin.opportunities.save.useMutation({ onSuccess: done("Saved."), onError });
  const remove = trpc.admin.opportunities.remove.useMutation({ onSuccess: done("Deleted."), onError });
  const set = (patch: Partial<OpportunityInput>) => setDraft((d) => ({ ...d, ...patch }));
  return (
    <form className="max-w-3xl space-y-4 rounded-xl border border-[#D9E4E1] bg-white p-5" onSubmit={(e) => {
      e.preventDefault();
      const input = opportunityInput.safeParse({ ...draft, link: draft.link?.trim() || null, ...(draft.type === "council" ? { places: null } : { term: null }) });
      if (!input.success) return void toast.error(input.error.issues[0].message);
      save.mutate({ id: row?.id ?? null, opportunity: input.data });
    }}>
      <h1 className="text-xl font-bold text-[#1B355E]">{row ? "Edit opportunity" : "New opportunity"}</h1>
      <div className="grid gap-4 sm:grid-cols-[2fr_1fr]">
        <div className="space-y-1"><Label htmlFor="o-title">Title</Label><Input id="o-title" maxLength={200} value={draft.title} onChange={(e) => set({ title: e.target.value })} placeholder="National Officer on Public Health, 2026-27" /></div>
        <div className="space-y-1"><Label htmlFor="o-type">Type</Label><select id="o-type" className={selectClass} value={draft.type} onChange={(e) => set({ type: e.target.value as OpportunityInput["type"] })}>{Object.entries(OPPORTUNITY_TYPES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></div>
      </div>
      <div className="space-y-1"><Label htmlFor="o-desc">Description</Label><Textarea id="o-desc" rows={6} maxLength={5000} value={draft.description} onChange={(e) => set({ description: e.target.value })} /></div>
      <div className="space-y-1"><Label htmlFor="o-req">Who can apply, one point per line</Label><Textarea id="o-req" rows={4} maxLength={3000} value={draft.requirements} onChange={(e) => set({ requirements: e.target.value })} /></div>
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="space-y-1"><Label htmlFor="o-council">Open to</Label><select id="o-council" className={selectClass} value={draft.council ?? ""} onChange={(e) => set({ council: e.target.value || null })}><option value="">{draft.type === "council" ? "All councils" : "All members"}</option>{(names.data ?? []).map((n) => <option key={n}>{n}</option>)}</select></div>
        <div className="space-y-1"><Label htmlFor="o-day">Last day to apply</Label><Input id="o-day" type="date" value={draft.deadline ?? ""} onChange={(e) => set({ deadline: e.target.value || null })} /></div>
        {draft.type === "council"
          ? <div className="space-y-1"><Label htmlFor="o-term">Term they will serve</Label><TermPick id="o-term" value={draft.term ?? ""} onPick={(t) => set({ term: t || null })} /></div>
          : <div className="space-y-1"><Label htmlFor="o-places">Places</Label><Input id="o-places" type="number" min={1} max={999} value={draft.places ?? ""} onChange={(e) => set({ places: Number(e.target.value) || null })} /></div>}
      </div>
      <div className="space-y-1"><Label htmlFor="o-link">Link with more information</Label><Input id="o-link" type="url" placeholder="https://" maxLength={500} value={draft.link ?? ""} onChange={(e) => set({ link: e.target.value })} /></div>
      <label className="flex items-center gap-2 text-sm text-[#1B355E]"><Checkbox checked={draft.cvNeeded} onCheckedChange={(v) => set({ cvNeeded: v === true })} /> Applicants must attach a CV</label>
      <div className="max-w-xs space-y-1"><Label htmlFor="o-status">Status</Label><select id="o-status" className={selectClass} value={draft.status} onChange={(e) => set({ status: e.target.value as OpportunityInput["status"] })}><option value="draft">Draft, hidden from members</option><option value="open">Open</option><option value="closed">Closed</option></select></div>
      <div className="flex flex-wrap gap-2"><Button type="submit" className={primary} disabled={save.isPending}>{save.isPending ? "Saving…" : "Save"}</Button><Button type="button" variant="outline" onClick={onDone}>Cancel</Button>
        {row && row.applications === 0 && <Button type="button" variant="ghost" className="ml-auto text-red-700" disabled={remove.isPending} onClick={() => (sure ? remove.mutate({ id: row.id }) : setSure(true))}>{sure ? "Delete it?" : "Delete"}</Button>}</div>
    </form>
  );
}

function Applicants({ id, mayEdit }: { id: number; mayEdit: boolean }) {
  const query = trpc.admin.opportunities.applicants.useQuery({ id }, { retry: false });
  const [status, setStatus] = useState<ApplicationStatus | "">("");
  const d = query.data;
  const count = (s: ApplicationStatus) => d?.applicants.filter((a) => a.status === s).length ?? 0;
  return (
    <div className="space-y-4">
      {query.error && <p role="alert" className="text-sm text-red-700">{query.error.message}</p>}
      {query.isLoading && <div className="h-64 animate-pulse rounded-xl bg-white" />}
      {d && (
        <>
          <div><h1 className="break-words text-2xl font-bold text-[#1B355E]">{d.opportunity.title}</h1><p className="text-sm text-[#5D7086]">{d.applicants.length} {d.applicants.length === 1 ? "application" : "applications"}</p></div>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Show">
            {(["", "submitted", "review", "interview", "accepted", "rejected"] as const).map((s) => <Button key={s} size="sm" variant="outline" aria-pressed={s === status} className={s === status ? "border-[#138A73] bg-[#E7F4F0]" : ""} onClick={() => setStatus(s)}>{s ? `${s === "submitted" ? "New" : APPLICATION_STATUS[s]} (${count(s)})` : "All"}</Button>)}
          </div>
          <ul className="space-y-3">{d.applicants.filter((a) => !status || a.status === status).map((a) => <ApplicantCard key={`${a.id}-${a.status}`} a={a} mayEdit={mayEdit} />)}</ul>
          {!d.applicants.length && <p className="rounded-xl border border-[#D9E4E1] bg-white p-10 text-center text-sm text-[#5D7086]">Nobody has applied yet.</p>}
        </>
      )}
    </div>
  );
}

function ApplicantCard({ a, mayEdit }: { a: Applicant; mayEdit: boolean }) {
  const utils = trpc.useUtils();
  const [note, setNote] = useState(a.note);
  const [post, setPost] = useState<CouncilPost | null>(a.posts[0] ?? null);
  const [planning, setPlanning] = useState(false);
  const [meet, setMeet] = useState({ on: a.interview?.on ?? "", time: a.interview?.time ?? "", link: a.interview?.link ?? "" });
  const decide = trpc.admin.opportunities.decide.useMutation({ onSuccess: () => { toast.success("Saved, and the member was told."); void utils.admin.opportunities.invalidate(); setPlanning(false); }, onError });
  const openCv = async () => { try { await openDataUrl(async () => `data:application/pdf;base64,${await utils.admin.opportunities.cv.fetch({ id: a.id })}`); } catch (e) { onError(e as Error); } };
  const go = (status: "review" | "noshow" | "accepted" | "rejected", label: string, tone = "") => a.status !== status && <Button size="sm" variant={tone ? "default" : "outline"} className={tone} disabled={decide.isPending} onClick={() => decide.mutate({ id: a.id, status, note, post: status === "accepted" ? post : null })}>{label}</Button>;
  return (
    <li className="space-y-3 rounded-xl border border-[#D9E4E1] bg-white p-5 text-sm">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0"><h2 className="break-words text-base font-bold text-[#1B355E]">{a.member.name}</h2><p className="break-words text-[#5D7086]">{[a.member.membershipId, a.member.council, a.member.status].filter(Boolean).join(" · ")}</p><p className="break-words text-[#5D7086]">{[a.member.email, a.member.phone].filter(Boolean).join(" · ")}</p></div>
        <div className="text-right"><Badge className={APPLICATION_TONE[a.status]}>{a.status === "submitted" ? "New" : APPLICATION_STATUS[a.status]}</Badge><p className="mt-1 text-xs text-[#5D7086]">{showPartialDate(a.appliedAt.slice(0, 10))}</p></div>
      </div>
      {a.posts.length > 0 && <p className="break-words text-[#1B355E]"><strong>{a.post ? "Selected as:" : "Applied for:"}</strong> {a.post ? COUNCIL_POSTS[a.post] : showPosts(a.posts)}</p>}
      <p className="whitespace-pre-line break-words text-[#1B355E]">{a.text}</p>
      {a.posts.length > 0 && <p className="break-words rounded-lg bg-[#F3FAF7] p-3 text-[#1B355E]">{a.endorsement ? <><strong>{ENDORSEMENT[a.endorsement.answer]}</strong> by {a.endorsement.by}{a.endorsement.note && `: ${a.endorsement.note}`}</> : "The LC President or Coordinator has not endorsed this application yet."}</p>}
      {a.interview && <p className="text-[#1B355E]"><strong>Interview:</strong> {showInterview(a.interview)}</p>}
      {a.hasCv ? <Button size="sm" variant="outline" onClick={() => void openCv()}><FileText className="mr-1.5 h-4 w-4" aria-hidden /> Open CV</Button> : <p className="text-[#5D7086]">No CV attached.</p>}
      {mayEdit && (
        <div className="space-y-2 border-t border-[#E7EFEC] pt-3">
          <Label htmlFor={`n-${a.id}`}>Note to the member (optional)</Label>
          <Textarea id={`n-${a.id}`} rows={2} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} />
          {a.posts.length > 1 && a.status !== "accepted" && <div className="space-y-1"><Label htmlFor={`p-${a.id}`}>Position, if you accept</Label><select id={`p-${a.id}`} className={selectClass} value={post ?? ""} onChange={(e) => setPost(e.target.value as CouncilPost)}>{a.posts.map((p) => <option key={p} value={p}>{COUNCIL_POSTS[p]}</option>)}</select></div>}
          {planning && (
            <form className="grid items-end gap-3 rounded-lg border border-[#D9E4E1] p-3 sm:grid-cols-[auto_auto_1fr_auto]" onSubmit={(e) => {
              e.preventDefault();
              const interview = interviewInput.safeParse({ ...meet, link: meet.link.trim() || null });
              if (!interview.success) return void toast.error(interview.error.issues[0].message);
              decide.mutate({ id: a.id, status: "interview", note, interview: interview.data });
            }}>
              <div className="space-y-1"><Label htmlFor={`d-${a.id}`}>Day</Label><Input id={`d-${a.id}`} type="date" required value={meet.on} onChange={(e) => setMeet({ ...meet, on: e.target.value })} /></div>
              <div className="space-y-1"><Label htmlFor={`t-${a.id}`}>Time in Pakistan</Label><Input id={`t-${a.id}`} type="time" required value={meet.time} onChange={(e) => setMeet({ ...meet, time: e.target.value })} /></div>
              <div className="space-y-1"><Label htmlFor={`l-${a.id}`}>Meeting link (optional)</Label><Input id={`l-${a.id}`} type="url" placeholder="https://meet.google.com/" value={meet.link} onChange={(e) => setMeet({ ...meet, link: e.target.value })} /></div>
              <Button type="submit" className={primary} disabled={decide.isPending}>Send invitation</Button>
            </form>
          )}
          <div className="flex flex-wrap gap-2">{go("review", "Mark under review")}<Button size="sm" variant="outline" aria-expanded={planning} onClick={() => setPlanning(!planning)}>{a.interview ? "Change the interview" : "Invite to an interview"}</Button>{a.status === "interview" && go("noshow", "Missed the interview")}{go("accepted", "Accept", primary)}{go("rejected", "Not selected")}</div>
        </div>
      )}
    </li>
  );
}
