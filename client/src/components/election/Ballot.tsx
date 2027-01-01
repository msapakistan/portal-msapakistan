import { useState } from "react";
import { CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { trpc } from "@/lib/trpc";
import { primary } from "@/components/forms/parts";
import { Info } from "./Candidates";
import { nameIn, useDone, type Candidate, type Item, type Round } from "./parts";

type Choice = "for" | "against" | "none" | "abstain" | number[];

/** One vote to cast. The person confirms it, because it can't be changed afterwards. */
export function Ballot({ electionId, item, round, unit }: { electionId: number; item: Item; round: Round; unit: Round["mine"][number] }) {
  const [choice, setChoice] = useState<Choice | null>(null), [sure, setSure] = useState(false), [about, setAbout] = useState<Candidate | null>(null);
  const vote = trpc.elections.vote.useMutation(useDone()("Your vote is counted.", () => setSure(false)));
  const many = Array.isArray(choice) ? choice : [], seats = round.seats, name = `b-${item.id}-${unit.unit}`;
  if (unit.voted) return <p role="status" className="flex items-center gap-2 rounded-lg bg-[#E7F4F0] p-4 text-sm font-semibold text-[#106E5B]"><CheckCircle2 className="h-5 w-5 shrink-0" aria-hidden /> {unit.name}: counted. {item.open ? "How each council voted is shown with the result." : "Nobody can see what you chose."}</p>;
  const row = (key: string, label: React.ReactNode, on: boolean, pick: () => void, type: "radio" | "checkbox" = "radio", more?: React.ReactNode) => (
    <li key={key} className={`flex items-center gap-2 rounded-lg border pr-3 ${on ? "border-[#138A73] bg-[#E7F4F0]" : "border-[#D9E4E1]"}`}>
      <label className="flex min-h-12 min-w-0 flex-1 cursor-pointer items-center gap-3 p-3 text-sm font-semibold text-[#1B355E]"><input type={type} name={name} className="h-4 w-4 shrink-0 accent-[#106E5B]" checked={on} onChange={pick} /><span className="min-w-0 break-words">{label}</span></label>{more}
    </li>
  );
  const people = round.candidates.map((id) => item.candidates.find((c) => c.id === id)).filter((c): c is Candidate => Boolean(c));
  const picked = !choice ? "" : Array.isArray(choice) ? choice.map((id) => nameIn(item, id)).join(", ") : { for: "In favour", against: "Against", none: "None of the candidates", abstain: "Abstain" }[choice];
  return (
    <section className="space-y-3 rounded-xl border-2 border-[#138A73] bg-white p-5" aria-label={`Ballot: ${item.title}`}>
      <div><p className="text-xs font-bold text-[#106E5B]">{unit.name}{round.n > 1 && `, round ${round.n}`}</p><h3 className="break-words text-lg font-bold text-[#1B355E]">{item.title}</h3>{item.kind === "people" && seats > 1 && <p className="text-sm text-[#5D7086]">Choose up to {seats}.</p>}</div>
      {item.text && <p className="max-h-72 overflow-y-auto whitespace-pre-wrap break-words rounded-lg bg-[#F7FAF9] p-3 text-sm text-[#1B355E]">{item.text}</p>}
      {!sure ? (
        <>
          <ul className="space-y-2">
            {item.kind === "motion" ? (["for", "against"] as const).map((c) => row(c, c === "for" ? "In favour" : "Against", choice === c, () => setChoice(c)))
              : people.map((c) => row(String(c.id), <>{c.name}{c.council && c.council !== c.name && <span className="block text-xs font-normal text-[#5D7086]">{c.council}</span>}</>, many.includes(c.id),
                () => setChoice(seats === 1 ? [c.id] : many.includes(c.id) ? (many.length > 1 ? many.filter((x) => x !== c.id) : null) : many.length < seats ? [...many, c.id] : many), seats === 1 ? "radio" : "checkbox",
                (c.motivation || c.plan) && <Button type="button" size="sm" variant="ghost" onClick={() => setAbout(c)}>Read</Button>))}
            {item.kind === "people" && row("none", people.length === 1 ? "Against" : "None of the candidates", choice === "none", () => setChoice("none"))}
            {row("abstain", "Abstain", choice === "abstain", () => setChoice("abstain"))}
          </ul>
          <Button className={primary} disabled={!choice} onClick={() => setSure(true)}>Continue</Button>
        </>
      ) : (
        <div className="space-y-3 rounded-lg bg-[#F0F7F4] p-4">
          <p className="text-sm text-[#1B355E]">You chose:<strong className="block break-words text-base">{picked}</strong></p>
          <p className="text-sm text-[#5D7086]">You can&apos;t change your vote after this.</p>
          <div className="flex flex-wrap gap-2"><Button className={primary} disabled={vote.isPending} onClick={() => vote.mutate({ electionId, itemId: item.id, round: round.n, unit: unit.unit, choice: choice! })}>{vote.isPending ? "Sending…" : "Cast my vote"}</Button><Button variant="outline" disabled={vote.isPending} onClick={() => setSure(false)}>Go back</Button></div>
        </div>
      )}
      {about && <Info electionId={electionId} item={item} c={about} onClose={() => setAbout(null)} />}
    </section>
  );
}
