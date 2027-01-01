import { ELECTION_MAJORITY } from "@shared/elections";
import { choiceWords, nameIn, Pill, type Item, type Round } from "./parts";

const WON = "bg-emerald-100 text-emerald-900", LOST = "bg-slate-200 text-slate-800";

/** Votes of a closed round, with a bar for each answer. */
export function Result({ item, round }: { item: Item; round: Round }) {
  if (round.voided) return <p className="text-sm text-[#5D7086]">Round {round.n} was declared void: {round.voided}</p>;
  const r = round.result;
  if (!r) return null;
  const line = (label: string, votes: number, tag?: React.ReactNode) => (
    <li key={label} className="text-sm text-[#1B355E]">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3"><span className="min-w-0 break-words font-semibold">{label} {tag}</span><span>{votes}{r.cast > 0 && ` (${Math.round((votes / r.cast) * 1000) / 10}%)`}</span></div>
      <div className="mt-1 h-2 rounded-full bg-[#E7EFEC]"><div className="h-2 rounded-full bg-[#138A73]" style={{ width: `${r.cast ? (votes / r.cast) * 100 : 0}%` }} /></div>
    </li>
  );
  return (
    <div className="space-y-2">
      <p className="text-sm text-[#5D7086]">{item.rounds.length > 1 && `Round ${round.n}: `}{round.voted} of {round.electors} votes cast. {ELECTION_MAJORITY[item.majority]}.</p>
      {item.kind === "motion" && <p><Pill tone={r.passed ? WON : LOST}>{r.passed ? "Carried" : "Not carried"}</Pill></p>}
      <ul className="space-y-2">
        {item.kind === "motion" ? [line("In favour", r.inFavour), line("Against", r.against)] : [...r.rows.map((x) => line(nameIn(item, x.id), x.votes, x.elected && <Pill tone={WON}>Elected</Pill>)), line(r.rows.length === 1 ? "Against" : "None of them", r.against)]}
        {line("Abstained", r.abstained)}
      </ul>
      {r.tie && <p className="text-sm font-semibold text-amber-800">Equal votes for the last seat, so another round is needed.</p>}
      {item.kind === "people" && !r.tie && !r.rows.some((x) => x.elected) && <p className="text-sm font-semibold text-amber-800">Nobody reached the majority.</p>}
      {round.votes && round.votes.length > 0 && <details className="text-sm"><summary className="cursor-pointer font-semibold text-[#106E5B]">How each council voted</summary><ul className="mt-2 grid gap-1 sm:grid-cols-2">{round.votes.map((v) => <li key={v.unit} className="text-[#1B355E]">{v.unit}: <strong>{choiceWords(item, v.choice)}</strong></li>)}</ul></details>}
    </div>
  );
}
