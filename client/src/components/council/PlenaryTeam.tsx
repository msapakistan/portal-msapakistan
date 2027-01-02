import { useState } from "react";
import { Trash2, UserPlus } from "lucide-react";
import { toast } from "sonner";
import { LEADS, PLENARY_LEVELS, PLENARY_ROLES, type PlenaryLevel, type PlenaryRole } from "@shared/plenaryTeam";
import { primary, selectClass } from "@/components/registry/parts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { trpc } from "@/lib/trpc";

const ROLES = Object.keys(PLENARY_ROLES) as PlenaryRole[], LEVELS = Object.keys(PLENARY_LEVELS) as PlenaryLevel[];
/** The plenary team of an assembly. The Chair and Vice Chair decide what each person may do. */
export function PlenaryTeam({ assembly, leads, names }: { assembly: number; leads: boolean; names: boolean }) {
  const query = trpc.plenarySlides.team.useQuery({ assembly }), utils = trpc.useUtils(), team = query.data ?? [], may = (r: PlenaryRole) => (LEADS.includes(r) ? names : leads), roles = ROLES.filter(may);
  const [text, setText] = useState(""), [wanted, setWanted] = useState(""), [role, setRole] = useState<PlenaryRole | null>(null), [level, setLevel] = useState<PlenaryLevel>("view");
  const free = roles.filter((r) => !LEADS.includes(r) || !team.some((s) => s.role === r)), chosen = role && free.includes(role) ? role : free[0];
  const people = trpc.plenarySlides.people.useQuery({ assembly, text: wanted }, { enabled: wanted.length >= 3 && free.length > 0 });
  const seat = trpc.plenarySlides.seat.useMutation({ onSuccess: () => { void utils.plenarySlides.invalidate(); }, onError: (e) => { toast.error(e.message); } });
  return (
    <section className="space-y-3 border-t border-[#E7EFEC] pt-4">
      <div><h3 className="text-base font-bold">Plenary team</h3><p className="text-[#5D7086]">The Chair and Vice Chair decide who can open the slides and who can change them. The National President or the Secretary General enters the Chair and Vice Chair.</p></div>
      {query.error && <p role="alert" className="text-red-700">{query.error.message}</p>}
      {query.data && !team.length && <p>Nobody is on the team yet.{names && " Start with the Chair."}</p>}
      {team.length > 0 && <ul className="divide-y divide-[#E7EFEC] rounded-lg border border-[#D9E4E1]">{team.map((s) => (
        <li key={s.userId} className="flex flex-wrap items-center gap-2 px-3 py-2">
          <div className="min-w-48 flex-1"><p className="font-semibold">{s.name}</p><p className="text-[#5D7086]">{[PLENARY_ROLES[s.role], s.council].filter(Boolean).join(", ")}</p></div>
          {LEADS.includes(s.role) || !leads ? <p>{LEADS.includes(s.role) ? "Changes slides and sets access" : PLENARY_LEVELS[s.level]}</p>
            : <select aria-label={`Access of ${s.name}`} className={`${selectClass} w-full sm:w-52`} disabled={seat.isPending} value={s.level} onChange={(e) => seat.mutate({ assembly, userId: s.userId, role: s.role, level: e.target.value as PlenaryLevel })}>{LEVELS.map((l) => <option key={l} value={l}>{PLENARY_LEVELS[l]}</option>)}</select>}
          {may(s.role) && <Button size="icon" variant="ghost" className="h-8 w-8 text-red-700" aria-label={`Remove ${s.name} from the team`} disabled={seat.isPending} onClick={() => { if (window.confirm(`Remove ${s.name} from the plenary team?`)) seat.mutate({ assembly, userId: s.userId, role: null, level: "none" }); }}><Trash2 aria-hidden /></Button>}
        </li>))}</ul>}
      {chosen && <div className="space-y-2 rounded-lg bg-[#F3F8F6] p-3">
        <p className="font-semibold">Add a person</p>
        <div className="grid gap-2 sm:grid-cols-2">
          <label>Role<select className={`${selectClass} mt-1`} value={chosen} onChange={(e) => setRole(e.target.value as PlenaryRole)}>{free.map((r) => <option key={r} value={r}>{PLENARY_ROLES[r]}</option>)}</select></label>
          {!LEADS.includes(chosen) && <label>Access<select className={`${selectClass} mt-1`} value={level} onChange={(e) => setLevel(e.target.value as PlenaryLevel)}>{LEVELS.filter((l) => l !== "none").map((l) => <option key={l} value={l}>{PLENARY_LEVELS[l]}</option>)}</select></label>}
        </div>
        <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); setWanted(text.trim()); }}><Input aria-label="Name, email or membership ID" placeholder="Name, email or membership ID" className="bg-white" value={text} maxLength={120} onChange={(e) => setText(e.target.value)} /><Button type="submit" variant="outline" disabled={text.trim().length < 3}>Search</Button></form>
        {people.error && <p role="alert" className="text-red-700">{people.error.message}</p>}
        {people.data && !people.data.length && <p>No active account found that isn't on the team already.</p>}
        <ul className="space-y-1">{people.data?.map((p) => <li key={p.userId} className="flex items-center justify-between gap-2 rounded bg-white px-3 py-1.5"><span><strong>{p.name}</strong>{p.council && <span className="text-[#5D7086]"> {p.council}</span>}</span><Button size="sm" className={primary} aria-label={`Add ${p.name} as ${PLENARY_ROLES[chosen]}`} disabled={seat.isPending} onClick={() => seat.mutate({ assembly, userId: p.userId, role: chosen, level: LEADS.includes(chosen) ? "edit" : level })}><UserPlus aria-hidden />Add</Button></li>)}</ul>
      </div>}
    </section>
  );
}
