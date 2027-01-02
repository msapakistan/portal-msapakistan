import { STICKY_HEAD, TableBox } from "@/components/ui/table";
import { useState } from "react";
import { COUNCIL_POSTS } from "@shared/councilPosts";
import { APPLICATION_STATUS } from "@shared/opportunities";
import { trpc } from "@/lib/trpc";

const box = "overflow-clip rounded-xl border border-[#D9E4E1] bg-white";
function Table({ title, heads, rows }: { title: string; heads: string[]; rows: Array<[string, ...number[]]> }) {
  return (
    <section className="space-y-2"><h2 className="text-lg font-bold text-[#1B355E]">{title}</h2>
      <div className={box}><TableBox><table className="w-full text-sm text-[#1B355E]">
        <thead className={STICKY_HEAD}><tr className="border-b border-[#D9E4E1] text-left">{heads.map((h, i) => <th key={h} scope="col" className={`p-3 font-semibold ${i ? "text-right" : ""}`}>{h}</th>)}</tr></thead>
        <tbody className="divide-y divide-[#E7EFEC]">{rows.map(([name, ...n], r) => <tr key={`${name}-${r}`}><th scope="row" className="p-3 text-left font-normal">{name}</th>{n.map((v, i) => <td key={i} className={`p-3 text-right tabular-nums ${v ? "" : "text-[#5D7086]"}`}>{v}</td>)}</tr>)}</tbody>
      </table></TableBox></div></section>
  );
}

/** How many applied, for what, and how far the answers are. */
export function RecruitmentTotals() {
  const [term, setTerm] = useState<string | null>(null);
  const query = trpc.admin.opportunities.totals.useQuery({ term }, { retry: false, placeholderData: (d) => d });
  const d = query.data;
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div><h1 className="text-2xl font-bold text-[#1B355E]">Recruitment totals</h1><p className="text-sm text-[#5D7086]">{d ? `${d.total} ${d.total === 1 ? "application" : "applications"} from ${d.people} ${d.people === 1 ? "member" : "members"}. Applications that members took back are not counted.` : "Loading…"}</p></div>
        <select aria-label="Term" className="h-9 rounded-md border border-input bg-white px-2 text-sm" value={term ?? ""} onChange={(e) => setTerm(e.target.value || null)}><option value="">All terms and opportunities</option>{d?.terms.map((t) => <option key={t} value={t}>Council positions, {t}</option>)}</select>
      </div>
      {query.error && <p role="alert" className="text-sm text-red-700">{query.error.message}</p>}
      {d && (d.total ? (
        <>
          <Table title="Where the applications are" heads={["Stage", "Applications"]} rows={d.byStatus.map((s) => [s.status === "submitted" ? "New" : APPLICATION_STATUS[s.status], s.count])} />
          <p className="text-sm text-[#1B355E]">{d.notEndorsed} still without the endorsement of their council. {d.average === null ? "No interview has been scored yet." : `Average interview score: ${d.average} of 5.`}</p>
          {d.byCouncil.length > 0 && <Table title="Council positions" heads={["Position", "First choice", "Second choice", "Selected"]} rows={d.byPost.map((p) => [COUNCIL_POSTS[p.post], p.first, p.second, p.selected])} />}
          {d.byCouncil.length > 0 && <Table title="Councils" heads={["Council", "Applications", "Waiting", "Selected"]} rows={d.byCouncil.map((c) => [c.name, c.applied, c.waiting, c.selected])} />}
          {d.others.length > 0 && <Table title="Other opportunities" heads={["Opportunity", "Applications", "Waiting", "Accepted"]} rows={d.others.map((o) => [o.title, o.applied, o.waiting, o.selected])} />}
        </>
      ) : <p className="rounded-xl border border-[#D9E4E1] bg-white p-10 text-center text-sm text-[#5D7086]">Nobody has applied yet.</p>)}
    </div>
  );
}
