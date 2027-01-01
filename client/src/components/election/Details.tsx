import { startingDates, type ElectionInput } from "@shared/elections";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

/** Name, term, place and dates of an election. Moving the day moves the other dates with it. */
export function Details({ d, onChange }: { d: ElectionInput; onChange: (d: ElectionInput) => void }) {
  const field = (key: keyof ElectionInput, label: string, type = "text", hint?: string) => (
    <div className="min-w-0 space-y-1"><Label htmlFor={`e-${key}`}>{label}</Label><Input id={`e-${key}`} type={type} value={d[key]} onChange={(e) => onChange({ ...d, [key]: e.target.value, ...(key === "on" && e.target.value.length === 10 ? startingDates(e.target.value) : {}) })} />{hint && <p className="text-xs text-[#5D7086]">{hint}</p>}</div>
  );
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {field("title", "Name")}{field("term", "Term of the elected", "text", "Like 2027-28")}
      {field("on", "Day of the vote", "date")}{field("place", "Place")}
      {field("candidaturesUntil", "Candidatures until", "date", "Three weeks before (Annex 1)")}{field("votersUntil", "Voters until", "date", "Last day to apply and to choose voters")}
      <div className="space-y-1 sm:col-span-2"><Label htmlFor="e-about">Information for members</Label><Textarea id="e-about" rows={3} value={d.about} onChange={(e) => onChange({ ...d, about: e.target.value })} /></div>
    </div>
  );
}
