import { hasFullAccess } from "@shared/officialPositions";
import { useState } from "react";
import { Link } from "wouter";
import { Pencil, Plus } from "lucide-react";
import { toast } from "sonner";
import type { inferRouterOutputs } from "@trpc/server";
import type { AppRouter } from "../../../server/routers";
import { trpc } from "@/lib/trpc";
import { COUNCIL_STATUS, isNationalOfficial } from "@shared/councilProfile";
import { useAuth } from "@/_core/hooks/useAuth";
import { Choose, lcName, termsOf, TermSelect } from "@/components/TermCouncil";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

type Council = inferRouterOutputs<AppRouter>["admin"]["councils"]["overview"]["councils"][number];

const STATUS_ORDER = ["permanent", "temporary", "candidate", "coordinator"];

/** Every local council with the code used in its members' IDs. */
export default function AdminCouncils() {
  const { user } = useAuth();
  const canEdit = hasFullAccess(user);
  const councils = trpc.admin.councils.overview.useQuery();
  const [query, setQuery] = useState(""), [term, setTerm] = useState(""), [status, setStatus] = useState(""), [sort, setSort] = useState("code");
  const [editing, setEditing] = useState<Council | "new" | null>(null);
  const all = councils.data?.councils ?? [];
  const find = query.trim().toLowerCase();
  const at = (c: Council) => (term ? c.terms[term] ?? { members: 0, officials: 0, activities: 0, head: "" } : { members: c.members, officials: null, activities: Object.values(c.terms).reduce((n, t) => n + t.activities, 0), head: c.terms[councils.data?.term ?? ""]?.head ?? "" });
  // In a term, only the councils that had members, officials or activities then.
  const rows = all.filter((c) => (!term || Boolean(c.terms[term])) && (!status || (c.status ?? "none") === status) && `${c.institute} ${c.name} ${c.code} ${c.aliases.join(" ")}`.toLowerCase().includes(find))
    .sort((a, b) => (sort === "members" ? at(b).members - at(a).members : sort === "activities" ? at(b).activities - at(a).activities : sort === "status" ? STATUS_ORDER.indexOf(a.status ?? "") - STATUS_ORDER.indexOf(b.status ?? "") : 0) || (sort === "code" ? a.code.localeCompare(b.code, undefined, { numeric: true }) : 0) || lcName(a.name).localeCompare(lcName(b.name)));
  const shared = (c: Council) => all.find((o) => o.code === c.code && o.institute !== c.institute);

  return (
    <div className="space-y-5 py-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#1B355E]">Local Councils</h1>
          <p className="text-sm text-[#5D7086]">The code is the middle part of a membership ID: F2 in MSAP-F2-0000/2026.</p>
        </div>
        {canEdit && (
          <div className="flex gap-2">
            <Button variant="outline" asChild><Link href="/admin/bulk-import">Import lists or history</Link></Button>
            <Button className="bg-[#138A73] text-white hover:bg-[#106E5B]" onClick={() => setEditing("new")}><Plus className="mr-1 h-4 w-4" aria-hidden /> Add council</Button>
          </div>
        )}
      </div>
      <div className="flex flex-wrap gap-2">
        <Input aria-label="Search councils" placeholder="Search by institute, name or code" value={query} onChange={(e) => setQuery(e.target.value)} className="w-full bg-white sm:w-72" />
        <TermSelect terms={termsOf(all.flatMap((c) => Object.keys(c.terms)))} value={term} onChange={setTerm} />
        <Choose label="Status" all="Any status" value={status} onChange={setStatus} options={[...Object.entries(COUNCIL_STATUS), ["none", "No status yet"]]} />
        <Choose label="Sort by" all={null} value={sort} onChange={setSort} options={[["code", "Sort by code"], ["name", "Sort by name"], ["status", "Sort by status"], ["members", "Most members"], ["activities", "Most activities"]]} />
      </div>
      {councils.error && <p role="alert" className="text-sm text-red-700">{councils.error.message}</p>}
      {councils.data && (
        <div className="overflow-x-auto rounded-xl border border-[#D9E4E1] bg-white">
          <Table>
            <TableHeader><TableRow><TableHead>Code</TableHead><TableHead>Council</TableHead><TableHead>Status</TableHead><TableHead>Institute</TableHead><TableHead>President or Coordinator</TableHead><TableHead className="text-right">{term ? "New members" : "Members"}</TableHead><TableHead className="text-right">Activities</TableHead>{canEdit && <TableHead><span className="sr-only">Edit</span></TableHead>}</TableRow></TableHeader>
            <TableBody>
              {rows.map((c) => (
                <TableRow key={c.institute}>
                  <TableCell className="font-mono font-semibold">{c.code}</TableCell>
                  <TableCell className="whitespace-nowrap">{isNationalOfficial(user) ? <Link href={`/admin/councils/${encodeURIComponent(c.short)}`} className="font-semibold text-[#106E5B] underline-offset-2 hover:underline">{lcName(c.name)}</Link> : lcName(c.name)}</TableCell>
                  <TableCell className="whitespace-nowrap">{c.status ? COUNCIL_STATUS[c.status] : "—"}</TableCell>
                  <TableCell className="min-w-64 whitespace-normal">{c.institute}{shared(c) && <p className="text-xs font-semibold text-amber-800">{shared(c)!.name} has the same code</p>}</TableCell>
                  <TableCell className="min-w-36 whitespace-normal">{at(c).head || "—"}</TableCell>
                  <TableCell className="text-right">{at(c).members}</TableCell>
                  <TableCell className="text-right">{at(c).activities}</TableCell>
                  {canEdit && <TableCell className="text-right"><Button size="sm" variant="ghost" aria-label={`Edit ${c.name}`} onClick={() => setEditing(c)}><Pencil className="h-4 w-4" aria-hidden /></Button></TableCell>}
                </TableRow>
              ))}
              {!rows.length && <TableRow><TableCell colSpan={8} className="py-8 text-center text-[#5D7086]">No council matches.</TableCell></TableRow>}
            </TableBody>
          </Table>
        </div>
      )}
      {councils.data && <p className="text-sm text-[#5D7086]">{rows.length} of {all.length} councils{term && ` with members, officials or activities in ${term}`}</p>}
      {editing && <CouncilForm council={editing === "new" ? null : editing} onClose={() => setEditing(null)} />}
    </div>
  );
}

function CouncilForm({ council, onClose }: { council: Council | null; onClose: () => void }) {
  const utils = trpc.useUtils();
  const [draft, setDraft] = useState({ institute: council?.institute ?? "", short: council?.short ?? "", code: council?.code ?? "", aliases: council?.aliases.join(", ") ?? "" });
  const [sure, setSure] = useState(false);
  const done = { onSuccess: () => { toast.success("Saved."); void utils.admin.councils.invalidate(); onClose(); }, onError: (e: { message: string }) => toast.error(e.message) };
  const save = trpc.admin.councils.save.useMutation(done);
  const remove = trpc.admin.councils.remove.useMutation(done);
  const field = (key: keyof typeof draft, label: string, hint?: string, required = true) => (
    <div className="space-y-1">
      <Label htmlFor={`council-${key}`}>{label}</Label>
      <Input id={`council-${key}`} value={draft[key]} required={required} onChange={(e) => setDraft((d) => ({ ...d, [key]: e.target.value }))} />
      {hint && <p className="text-xs text-[#5D7086]">{hint}</p>}
    </div>
  );
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{council ? council.name : "Add a council"}</DialogTitle>
          <DialogDescription>{council ? "A new code is used for new IDs only. IDs already given stay the same." : "Members of this institute get IDs with this code."}</DialogDescription>
        </DialogHeader>
        <form className="space-y-3" onSubmit={(e) => {
          e.preventDefault();
          save.mutate({ previous: council?.institute ?? null, entry: { institute: draft.institute, short: draft.short, code: draft.code, aliases: draft.aliases.split(",").map((a) => a.trim()).filter(Boolean) } });
        }}>
          {field("institute", "Institute")}
          {field("short", "Short name", `Shown as MSA-Pakistan ${draft.short || "KEMU"} LC`)}
          {field("code", "Code", "Letters and a number, like F2")}
          {field("aliases", "Other names", "Separate them with commas. They help match what members type.", false)}
          <DialogFooter className="gap-2">
            {council && <Button type="button" variant="ghost" className="text-red-700 sm:mr-auto" disabled={remove.isPending} onClick={() => (sure ? remove.mutate({ institute: council.institute }) : setSure(true))}>{sure ? "Remove this council?" : "Remove"}</Button>}
            <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
            <Button type="submit" className="bg-[#138A73] text-white hover:bg-[#106E5B]" disabled={save.isPending}>{save.isPending ? "Saving…" : "Save"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
