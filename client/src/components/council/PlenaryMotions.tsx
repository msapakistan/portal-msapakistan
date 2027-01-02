import { MAJORITIES } from "@shared/ccc/voteRules";
import { Button } from "@/components/ui/button";
import { trpc } from "@/lib/trpc";

const when = (v: string) => `${new Date(v).toLocaleString("en-GB", { timeZone: "Asia/Karachi", dateStyle: "medium", timeStyle: "short" })} PKT`;
/** The motions of the assembly with their votes: the same record as on the slides, in CCC Review and in the minutes. */
export function PlenaryMotions({ toSlides }: { toSlides: () => void }) {
  const list = trpc.plenarySlides.list.useQuery().data, a = list?.assemblies.find((x) => x.id === list.chosen);
  const query = trpc.plenarySlides.motions.useQuery({ assembly: a?.id ?? 0 }, { enabled: Boolean(a), refetchInterval: 5000 }), motions = query.data ?? [];
  return (
    <section className="space-y-3 rounded-xl border border-[#D9E4E1] bg-white p-5 text-sm text-[#1B355E]">
      <div className="flex flex-wrap items-start justify-between gap-3"><div><h3 className="text-base font-bold">Motions{a && ` of the ${a.title}`}</h3><p className="text-[#5D7086]">Votes are taken on the slide of a motion, or in CCC Review. Both are one record, and it goes into the minutes.</p></div><Button variant="outline" onClick={toSlides}>Open the slides</Button></div>
      {query.error && <p role="alert" className="text-red-700">{query.error.message}</p>}
      {query.data && !motions.length && <p>No motion was voted on yet.</p>}
      {motions.length > 0 && <ul className="divide-y divide-[#E7EFEC]">{motions.map((m) => (
        <li key={m.id} className="space-y-0.5 py-2.5"><p><strong>{m.title}</strong> <span className={m.open ? "text-amber-800" : "font-semibold"}>{m.open ? `Voting is open, ${m.voted} of ${m.rights} councils have voted` : m.outcome}</span></p>{m.text && <p className="line-clamp-2 text-[#33475B]">{m.text}</p>}
          <p className="text-[#5D7086]">{[m.votes && `${m.votes[0]} in favour, ${m.votes[1]} against, ${m.votes[2]} abstained`, MAJORITIES.find((x) => x.value === m.majority)?.label, m.byHand && "counted in the hall", when(m.at)].filter(Boolean).join(". ")}</p></li>))}</ul>}
    </section>
  );
}
