import { hasFullAccess } from "@shared/officialPositions";
import { useState } from "react";
import { Link } from "wouter";
import { Pencil, Plus } from "lucide-react";
import { toast } from "sonner";
import { isNationalOfficial, showPartialDate } from "@shared/councilProfile";
import { NATIONAL_GROUPS, type NationalGroup, type NationalOfficial } from "@shared/nationalOfficials";
import { useAuth } from "@/_core/hooks/useAuth";
import { AccessDenied } from "@/components/AccessDenied";
import { councilsOf, CouncilSelect, inTerm, termsOf, TermSelect } from "@/components/TermCouncil";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { PositionPick, TermPick } from "@/components/PositionPick";
import { Label } from "@/components/ui/label";
import { trpc } from "@/lib/trpc";

/** The Executive Board, Team of Officials and Supervising Council of every term. */
export default function AdminNationalOfficials() {
  const { user, loading } = useAuth();
  const allowed = isNationalOfficial(user);
  const canEdit = hasFullAccess(user);
  const query = trpc.admin.nationalOfficials.list.useQuery(undefined, { enabled: allowed });
  const [search, setSearch] = useState(""), [term, setTerm] = useState(""), [council, setCouncil] = useState("");
  const [editing, setEditing] = useState<NationalOfficial | "new" | null>(null);

  if (loading) return null;
  if (!allowed) return <AccessDenied />;
  const all = query.data?.officials ?? [];
  const find = search.trim().toLowerCase();
  const shown = all.filter((o) => inTerm(o.term, term) && (!council || o.council === council) && `${o.term} ${o.group} ${o.name} ${o.position} ${o.council}`.toLowerCase().includes(find));
  const terms = Array.from(new Set(shown.map((o) => o.term)));

  return (
    <div className="space-y-5 py-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#1B355E]">National Officials</h1>
          <p className="text-sm text-[#5D7086]">Who served in each term. Portal accounts are separate.</p>
        </div>
        {canEdit && (
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" asChild><Link href="/admin/bulk-import">Import a list</Link></Button>
            <Button className="bg-[#138A73] text-white hover:bg-[#106E5B]" onClick={() => setEditing("new")}><Plus className="mr-1 h-4 w-4" aria-hidden /> Add official</Button>
          </div>
        )}
      </div>
      <div className="flex flex-wrap gap-2">
        <Input aria-label="Search national officials" placeholder="Search by name or position" value={search} onChange={(e) => setSearch(e.target.value)} className="w-full bg-white sm:w-72" />
        <TermSelect terms={termsOf(all.map((o) => o.term))} value={term} onChange={setTerm} />
        <CouncilSelect councils={councilsOf(all.map((o) => o.council))} value={council} onChange={setCouncil} />
      </div>
      {query.error && <p role="alert" className="text-sm text-red-700">{query.error.message}</p>}
      {query.isLoading && <div className="h-64 animate-pulse rounded-xl bg-white" />}
      {query.data && !shown.length && <p className="rounded-xl border border-[#D9E4E1] bg-white p-8 text-center text-sm text-[#5D7086]">{all.length ? "No official matches." : "No officials recorded yet."}</p>}
      {terms.map((term) => (
        <section key={term} className="rounded-xl border border-[#D9E4E1] bg-white p-5">
          <h2 className="text-lg font-bold text-[#1B355E]">{term}{term === query.data?.term && <span className="ml-2 rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-bold text-emerald-800">Current term</span>}</h2>
          {NATIONAL_GROUPS.map((group) => {
            const people = shown.filter((o) => o.term === term && o.group === group);
            return people.length > 0 && (
              <div key={group} className="mt-4">
                <h3 className="mb-2 border-b border-[#E7EFEC] pb-1 text-sm font-bold text-[#106E5B]">{group}</h3>
                <ul className="grid gap-x-6 gap-y-2 sm:grid-cols-2 xl:grid-cols-3">
                  {people.map((o) => (
                    <li key={o.id} className="flex items-start justify-between gap-2 text-sm">
                      <div className="min-w-0">
                        <span className="font-semibold text-[#1B355E]">{o.name}</span>
                        <span className="block text-[#5D7086]">{o.position}{o.until && `, until ${showPartialDate(o.until)}`}</span>
                        {(o.council || o.note) && <span className="block break-words text-xs text-[#5D7086]">{[o.council, o.note].filter(Boolean).join(". ")}</span>}
                      </div>
                      {canEdit && <Button size="icon" variant="ghost" aria-label={`Edit ${o.name}, ${o.position}, ${o.term}`} onClick={() => setEditing(o)}><Pencil className="h-4 w-4" aria-hidden /></Button>}
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
        </section>
      ))}
      {editing && <OfficialForm official={editing === "new" ? null : editing} term={query.data?.term ?? ""} onClose={() => setEditing(null)} />}
    </div>
  );
}

function OfficialForm({ official, term, onClose }: { official: NationalOfficial | null; term: string; onClose: () => void }) {
  const utils = trpc.useUtils();
  const councils = trpc.admin.councils.list.useQuery();
  const [draft, setDraft] = useState({ term: official?.term ?? term, group: official?.group ?? ("Executive Board" as NationalGroup), name: official?.name ?? "", position: official?.position ?? "", council: official?.council ?? "", note: official?.note ?? "", until: official?.until });
  const [sure, setSure] = useState(false);
  const done = { onSuccess: () => { toast.success("Saved."); void utils.admin.nationalOfficials.invalidate(); onClose(); }, onError: (e: { message: string }) => toast.error(e.message) };
  const add = trpc.admin.nationalOfficials.add.useMutation(done);
  const update = trpc.admin.nationalOfficials.update.useMutation(done);
  const remove = trpc.admin.nationalOfficials.remove.useMutation(done);
  const busy = add.isPending || update.isPending || remove.isPending;
  const field = (key: "name" | "council" | "note", label: string, props: React.ComponentProps<typeof Input> = {}) => (
    <div className="space-y-1">
      <Label htmlFor={`official-${key}`}>{label}</Label>
      <Input id={`official-${key}`} value={draft[key]} onChange={(e) => setDraft((d) => ({ ...d, [key]: e.target.value }))} {...props} />
    </div>
  );
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{official ? `Edit ${official.name}` : "Add a national official"}</DialogTitle>
          <DialogDescription>This is a record of who served. To give someone access, use Officials.</DialogDescription>
        </DialogHeader>
        <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); official ? update.mutate({ id: official.id, official: draft }) : add.mutate(draft); }}>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1"><Label htmlFor="official-term">Term</Label><TermPick id="official-term" value={draft.term} onPick={(t) => setDraft((d) => ({ ...d, term: t }))} /></div>
            <div className="space-y-1">
              <Label htmlFor="official-group">Group</Label>
              <select id="official-group" className="h-9 w-full rounded-md border border-input bg-white px-2 text-sm" value={draft.group} onChange={(e) => setDraft((d) => ({ ...d, group: e.target.value as NationalGroup }))}>
                {NATIONAL_GROUPS.map((g) => <option key={g}>{g}</option>)}
              </select>
            </div>
          </div>
          {field("name", "Name", { required: true })}
          <div className="space-y-1"><Label htmlFor="official-position">Position</Label><PositionPick id="official-position" scope="national" value={draft.position} onPick={(position, body) => setDraft((d) => ({ ...d, position, ...(body && body !== "council" ? { group: body } : {}) }))} /></div>
          {field("council", "Local council (optional)", { list: "official-councils" })}
          <datalist id="official-councils">{councils.data?.map((c) => <option key={c.institute} value={c.name}>{c.institute}</option>)}</datalist>
          {field("note", "Note (optional)", { maxLength: 500 })}
          <DialogFooter className="gap-2">
            {official && <Button type="button" variant="ghost" className="text-red-700 sm:mr-auto" disabled={busy} onClick={() => (sure ? remove.mutate({ id: official.id }) : setSure(true))}>{sure ? "Remove this entry?" : "Remove"}</Button>}
            <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
            <Button type="submit" className="bg-[#138A73] text-white hover:bg-[#106E5B]" disabled={busy}>{busy ? "Saving…" : "Save"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
