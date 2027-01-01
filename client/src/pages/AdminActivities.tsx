import { byCouncil, Choose, councilsOf, inTerm, lcName, termsOf, TermSelect } from "@/components/TermCouncil";
import { hasFullAccess } from "@shared/officialPositions";
import { useMemo, useState, type ReactNode } from "react";
import { Link } from "wouter";
import { Award, Plus } from "lucide-react";
import { toast } from "sonner";
import { ACTIVITY_LEVELS, ACTIVITY_STATUSES, activityDetails, COMMITTEE_IDS, type ActivityInput } from "@shared/activities";
import { showPartialDate } from "@shared/councilProfile";
import { useAuth } from "@/_core/hooks/useAuth";
import { ActivityForm, typeLabel, words, type ActivityRow } from "@/components/ActivityForm";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { trpc } from "@/lib/trpc";

type Status = ActivityInput["status"];
const TONE: Partial<Record<Status, string>> = {
  completed: "bg-emerald-100 text-emerald-800",
  approved: "bg-sky-100 text-sky-800",
  registration_open: "bg-sky-100 text-sky-800",
  in_progress: "bg-sky-100 text-sky-800",
  submitted: "bg-amber-100 text-amber-800",
  under_review: "bg-amber-100 text-amber-800",
  rejected: "bg-red-100 text-red-800",
  cancelled: "bg-red-100 text-red-800",
};
/** The next step offered for a status. */
const NEXT: Partial<Record<Status, [Status, string]>> = { draft: ["approved", "Approve"], submitted: ["approved", "Approve"], approved: ["in_progress", "Start"], in_progress: ["completed", "Mark completed"] };
const PAGE = 50;
const selectClass = "h-9 rounded-md border border-input bg-white px-2 text-sm";

const showDay = (d: Date | null, monthOnly = false) => (d ? showPartialDate(new Date(d).toISOString().slice(0, monthOnly ? 7 : 10)) : "No date");
const Badge = ({ status }: { status: Status }) => <span className={`whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-bold ${TONE[status] ?? "bg-slate-100 text-slate-700"}`}>{words(status)}</span>;
const shortName = lcName;

export default function AdminActivities() {
  const { user } = useAuth();
  const query = trpc.admin.activities.list.useQuery();
  const [filters, setFilters] = useState({ text: "", status: "", level: "", committee: "", council: "", term: "", sort: "" });
  const [limit, setLimit] = useState(PAGE);
  const [openId, setOpenId] = useState<number | null>(null);
  const [editing, setEditing] = useState<ActivityRow | "new" | null>(null);

  const all = useMemo(() => (query.data ?? []).map((a) => ({ ...a, details: activityDetails(a.metadata) })), [query.data]);
  const councils = useMemo(() => councilsOf(all.flatMap((a) => a.details.localCouncils)), [all]);
  const text = filters.text.trim().toLowerCase();
  const found = all.filter((a) =>
    inTerm(a.term, filters.term) &&
    (!filters.status || a.status === filters.status) &&
    (!filters.level || a.activityLevel === filters.level) &&
    (!filters.committee || a.standingCommittee === filters.committee) &&
    (!filters.council || a.details.localCouncils.includes(filters.council)) &&
    `${a.title} ${a.venue ?? ""} ${a.city ?? ""} ${a.details.localCouncils.join(" ")}`.toLowerCase().includes(text));
  const rows = filters.sort === "council" ? byCouncil(found, (a) => a.details.localCouncils[0]) : filters.sort === "title" ? [...found].sort((a, b) => a.title.localeCompare(b.title)) : found;
  const set = (patch: Partial<typeof filters>) => { setFilters((f) => ({ ...f, ...patch })); setLimit(PAGE); };
  const open = all.find((a) => a.id === openId);

  const filter = (key: "status" | "level" | "committee" | "council", label: string, options: Array<[string, string]>) => (
    <select aria-label={label} className={selectClass} value={filters[key]} onChange={(e) => set({ [key]: e.target.value })}>
      <option value="">{label}</option>
      {options.map(([value, name]) => <option key={value} value={value}>{name}</option>)}
    </select>
  );

  return (
    <div className="space-y-5 py-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#1B355E]">Activities</h1>
          <p className="text-sm text-[#5D7086]">Local, national and international activities of every term.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {hasFullAccess(user) && <Button variant="outline" asChild><Link href="/admin/bulk-import">Import a list</Link></Button>}
          <Button variant="outline" asChild><Link href="/admin/activities/report">Term report</Link></Button>
          <Button variant="outline" asChild><Link href="/admin/certificates">Certificates</Link></Button>
          <Button className="bg-[#138A73] text-white hover:bg-[#106E5B]" onClick={() => setEditing("new")}><Plus className="mr-1 h-4 w-4" aria-hidden /> Add activity</Button>
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        <Input aria-label="Search activities" placeholder="Search by title, place or council" value={filters.text} onChange={(e) => set({ text: e.target.value })} className="w-full sm:w-72" />
        <TermSelect terms={termsOf(all.map((a) => a.term))} value={filters.term} onChange={(term) => set({ term })} />
        {filter("status", "All statuses", ACTIVITY_STATUSES.map((s) => [s, words(s)]))}
        {filter("level", "All levels", ACTIVITY_LEVELS.map((l) => [l, words(l)]))}
        {filter("committee", "All committees", COMMITTEE_IDS.map((c) => [c, c]))}
        {filter("council", "All councils", councils.map((c) => [c, shortName(c)]))}
        <Choose label="Sort by" all={null} value={filters.sort} onChange={(sort) => set({ sort })} options={[["", "Newest first"], ["council", "Sort by council"], ["title", "Sort by title"]]} />
      </div>

      {query.error && <p role="alert" className="text-sm text-red-700">{query.error.message}</p>}
      {query.isLoading && <div className="h-64 animate-pulse rounded-xl bg-white" />}
      {query.data && (
        <>
          <div className="overflow-x-auto rounded-xl border border-[#D9E4E1] bg-white">
            <Table>
              <TableHeader><TableRow><TableHead>Activity</TableHead><TableHead>Date</TableHead><TableHead>Level</TableHead><TableHead>Committee</TableHead><TableHead>Councils</TableHead><TableHead>Status</TableHead></TableRow></TableHeader>
              <TableBody>
                {rows.slice(0, limit).map((a) => (
                  <TableRow key={a.id}>
                    <TableCell className="min-w-64 whitespace-normal"><button type="button" className="text-left font-semibold text-[#106E5B] underline-offset-2 hover:underline" onClick={() => setOpenId(a.id)}>{a.title}</button></TableCell>
                    <TableCell className="whitespace-nowrap">{showDay(a.startDate, a.details.monthOnly)}</TableCell>
                    <TableCell>{words(a.activityLevel)}</TableCell>
                    <TableCell>{a.standingCommittee ?? "—"}</TableCell>
                    <TableCell className="min-w-32 whitespace-normal">{a.details.localCouncils.map(shortName).join(", ") || "—"}</TableCell>
                    <TableCell><Badge status={a.status} /></TableCell>
                  </TableRow>
                ))}
                {!rows.length && <TableRow><TableCell colSpan={6} className="py-8 text-center text-[#5D7086]">{all.length ? "No activity matches." : "No activities yet."}</TableCell></TableRow>}
              </TableBody>
            </Table>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-sm text-[#5D7086]">
            <p>{Math.min(limit, rows.length)} of {rows.length} shown</p>
            {rows.length > limit && <Button size="sm" variant="outline" onClick={() => setLimit(limit + PAGE)}>Show more</Button>}
          </div>
        </>
      )}

      {open && !editing && <Details activity={open} onEdit={() => setEditing(open)} onClose={() => setOpenId(null)} />}
      {editing && <ActivityForm activity={editing === "new" ? null : editing} onClose={() => setEditing(null)} />}
    </div>
  );
}

function Details({ activity: a, onEdit, onClose }: { activity: ActivityRow; onEdit: () => void; onClose: () => void }) {
  const utils = trpc.useUtils();
  const [sure, setSure] = useState(false);
  const { localCouncils, sdgs, monthOnly } = activityDetails(a.metadata);
  const onError = (e: { message: string }) => toast.error(e.message);
  const status = trpc.admin.activities.updateStatus.useMutation({ onSuccess: () => { toast.success("Saved."); void utils.admin.activities.invalidate(); }, onError });
  const remove = trpc.admin.activities.delete.useMutation({ onSuccess: () => { toast.success("Deleted."); void utils.admin.activities.invalidate(); onClose(); }, onError });
  const next = NEXT[a.status];
  const sameDay = !a.endDate || showDay(a.endDate) === showDay(a.startDate);
  const facts: Array<[string, ReactNode]> = [
    ["Date", monthOnly || sameDay ? showDay(a.startDate, monthOnly) : `${showDay(a.startDate)} to ${showDay(a.endDate)}`],
    ["Level", words(a.activityLevel)],
    ["Type", typeLabel(a.type)],
    ["Standing committee", a.standingCommittee],
    ["Local councils", localCouncils.join(", ")],
    ["Venue", [a.venue, a.city].filter(Boolean).join(", ")],
    ["Mode", words(a.mode)],
    ["SDGs", sdgs.join(", ")],
    ["Participants", a.maxParticipants],
    ["Budget", a.budget != null && `PKR ${a.budget.toLocaleString("en-GB")}`],
    ["Budget approved", a.budgetApprovedAt && showDay(a.budgetApprovedAt)],
    ["Certificate", a.certificateIssued && "Issued"],
  ];
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle className="pr-6 text-left">{a.title}</DialogTitle>
          <DialogDescription asChild><div><Badge status={a.status} /></div></DialogDescription>
        </DialogHeader>
        {a.description && <p className="whitespace-pre-line text-sm text-[#23344E]">{a.description}</p>}
        <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
          {facts.filter(([, value]) => value).map(([label, value]) => <div key={label}><dt className="text-xs font-semibold text-[#5D7086]">{label}</dt><dd className="text-[#1B355E]">{value}</dd></div>)}
        </dl>
        <Button variant="outline" asChild className="justify-self-start"><Link href={`/admin/activities/${a.id}/certificates`}><Award className="mr-1.5 h-4 w-4" aria-hidden /> People and certificates</Link></Button>
        <DialogFooter className="gap-2">
          <Button variant="ghost" className="text-red-700 sm:mr-auto" disabled={remove.isPending} onClick={() => (sure ? remove.mutate({ id: a.id }) : setSure(true))}>{sure ? "Delete this activity and its registrations?" : "Delete"}</Button>
          {next && <Button variant="outline" disabled={status.isPending} onClick={() => status.mutate({ id: a.id, status: next[0] })}>{next[1]}</Button>}
          <Button className="bg-[#138A73] text-white hover:bg-[#106E5B]" onClick={onEdit}>Edit</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
