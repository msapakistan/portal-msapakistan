import { useState } from "react";
import { toast } from "sonner";
import { CRITERIA, CRITERION_IDS, RECOMMENDATION, scoreInput, type Criterion, type Score } from "@shared/opportunities";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

type Input = ReturnType<typeof scoreInput.parse>;
const WRITTEN = [["strengths", "Strengths"], ["improve", "What could be better"], ["note", "Other notes for the National Office"]] as const;

/** Scores from 1 to 5 after an interview. The applicant never sees them. */
export function ScoreForm({ id, mine, busy, onSave }: { id: number; mine: Score | null; busy: boolean; onSave: (v: Input) => void }) {
  const [marks, setMarks] = useState<Partial<Record<Criterion, number>>>(mine?.marks ?? {});
  const [recommendation, setRecommendation] = useState<Score["recommendation"] | "">(mine?.recommendation ?? "");
  const [words, setWords] = useState({ strengths: mine?.strengths ?? "", improve: mine?.improve ?? "", note: mine?.note ?? "" });
  return (
    <form className="space-y-3 rounded-lg border border-[#D9E4E1] p-3 text-sm text-[#1B355E]" onSubmit={(e) => {
      e.preventDefault();
      if (CRITERION_IDS.some((c) => !marks[c])) return void toast.error("Give every point a score from 1 to 5");
      if (!recommendation) return void toast.error("Choose your recommendation");
      const input = scoreInput.safeParse({ id, marks, recommendation, ...words });
      if (!input.success) return void toast.error(input.error.issues[0].message);
      onSave(input.data);
    }}>
      <p className="text-[#5D7086]">1 is weak, 5 is excellent. The applicant does not see your scores.</p>
      {CRITERION_IDS.map((c) => (
        <fieldset key={c} className="flex flex-wrap items-center gap-x-4 gap-y-1"><legend className="float-left w-52 font-semibold">{CRITERIA[c]}</legend>
          {[1, 2, 3, 4, 5].map((n) => <label key={n} className="flex items-center gap-1.5 py-1"><input type="radio" name={`s-${id}-${c}`} className="h-4 w-4 accent-[#138A73]" checked={marks[c] === n} onChange={() => setMarks({ ...marks, [c]: n })} /> {n}</label>)}
        </fieldset>
      ))}
      <fieldset className="flex flex-wrap gap-x-5 gap-y-1"><legend className="mb-1 font-semibold">Your recommendation</legend>
        {(Object.entries(RECOMMENDATION) as Array<[Score["recommendation"], string]>).map(([k, l]) => <label key={k} className="flex items-center gap-2"><input type="radio" name={`r-${id}`} className="accent-[#138A73]" checked={recommendation === k} onChange={() => setRecommendation(k)} /> {l}</label>)}
      </fieldset>
      {WRITTEN.map(([k, l]) => <div key={k} className="space-y-1"><Label htmlFor={`${k}-${id}`}>{l} (optional)</Label><Textarea id={`${k}-${id}`} rows={2} maxLength={1000} value={words[k]} onChange={(e) => setWords({ ...words, [k]: e.target.value })} /></div>)}
      <Button type="submit" size="sm" className="bg-[#138A73] text-white hover:bg-[#106E5B]" disabled={busy}>{busy ? "Saving…" : "Save my scores"}</Button>
    </form>
  );
}

export function ScoreView({ scores, average }: { scores: Score[]; average: number | null }) {
  if (!scores.length) return null;
  return (
    <div className="space-y-2 rounded-lg bg-[#F3FAF7] p-3 text-[#1B355E]">
      {average !== null && <p><strong>Interview score: {average} of 5</strong>{scores.length > 1 && `, from ${scores.length} interviewers`}</p>}
      {scores.map((s) => (
        <div key={s.userId}><p><strong>{s.by}:</strong> {RECOMMENDATION[s.recommendation]}. {CRITERION_IDS.map((c) => `${CRITERIA[c]} ${s.marks[c]}`).join(", ")}.</p>
          {WRITTEN.map(([k, l]) => s[k] && <p key={k} className="whitespace-pre-line break-words text-[#5D7086]">{l}: {s[k]}</p>)}</div>
      ))}
    </div>
  );
}
