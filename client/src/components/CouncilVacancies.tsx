import { useState } from "react";
import { Link } from "wouter";
import { COUNCIL_POST_IDS, COUNCIL_POSTS, type CouncilPost } from "@shared/councilPosts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { trpc } from "@/lib/trpc";

const selectClass = "h-9 max-w-full rounded-md border border-input bg-white px-2 text-sm";
/** Each council's filled and free positions, from its list of officials. */
export function CouncilVacancies({ onRecruit }: { onRecruit?: (term: string) => void }) {
  const [term, setTerm] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [post, setPost] = useState<CouncilPost | "">("");
  const query = trpc.admin.opportunities.vacancies.useQuery({ term }, { retry: false, placeholderData: (d) => d });
  const d = query.data;
  const start = Number((d?.term ?? "2026").slice(0, 4));
  const terms = Array.from(new Set([d?.term, ...[start + 1, start, start - 1].map((y) => `${y}-${String((y + 1) % 100).padStart(2, "0")}`)])).filter((t): t is string => Boolean(t)).sort().reverse();
  const shown = (d?.councils ?? []).filter((c) => `${c.name} ${c.institute}`.toLowerCase().includes(text.trim().toLowerCase()) && (!post || c.free.includes(post)));
  const free = (d?.councils ?? []).reduce((n, c) => n + c.free.length, 0);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div><h1 className="text-2xl font-bold text-[#1B355E]">Free council positions</h1><p className="text-sm text-[#5D7086]">{d ? `${free} of ${d.councils.length * COUNCIL_POST_IDS.length} positions are free in ${d.term}. A position counts as filled when its official is on the council's page.` : "Loading…"}</p></div>
        {onRecruit && d && <Button className="bg-[#138A73] text-white hover:bg-[#106E5B]" onClick={() => onRecruit(d.term)}>Open applications for {d.term}</Button>}
      </div>
      {query.error && <p role="alert" className="text-sm text-red-700">{query.error.message}</p>}
      <div className="flex flex-wrap gap-2">
        <select aria-label="Term" className={selectClass} value={d?.term ?? ""} onChange={(e) => setTerm(e.target.value)}>{terms.map((t) => <option key={t}>{t}</option>)}</select>
        <select aria-label="Free position" className={selectClass} value={post} onChange={(e) => setPost(e.target.value as CouncilPost | "")}><option value="">Any position</option>{COUNCIL_POST_IDS.map((p) => <option key={p} value={p}>{COUNCIL_POSTS[p]}</option>)}</select>
        <Input aria-label="Search councils" placeholder="Search councils" className="h-9 min-w-48 flex-1 bg-white" value={text} onChange={(e) => setText(e.target.value)} />
      </div>
      {d && !shown.length && <p className="rounded-xl border border-[#D9E4E1] bg-white p-10 text-center text-sm text-[#5D7086]">No council matches.</p>}
      <ul className="divide-y divide-[#E7EFEC] rounded-xl border border-[#D9E4E1] bg-white">
        {shown.map((c) => (
          <li key={c.institute} className="p-4">
            <details>
              <summary className="cursor-pointer text-sm"><span className="font-bold text-[#1B355E]">{c.name}</span> <span className="text-[#5D7086]">{c.institute}. {c.filled.length} filled, {c.free.length} free</span></summary>
              <div className="mt-3 grid gap-4 text-sm text-[#1B355E] sm:grid-cols-2">
                <div><h2 className="font-bold">Filled</h2>{c.filled.length ? <ul className="mt-1 space-y-1">{c.filled.map((f) => <li key={f.post} className="break-words">{COUNCIL_POSTS[f.post]}: <strong>{f.name}</strong></li>)}</ul> : <p className="text-[#5D7086]">Nobody yet.</p>}</div>
                <div><h2 className="font-bold">Free</h2>{c.free.length ? <ul className="mt-1 space-y-1 text-[#5D7086]">{c.free.map((p) => <li key={p}>{COUNCIL_POSTS[p]}</li>)}</ul> : <p className="text-[#5D7086]">None.</p>}</div>
              </div>
              <Link href={`/admin/councils/${encodeURIComponent(c.institute)}`} className="mt-3 inline-block text-sm font-semibold text-[#106E5B] underline">Open the council&apos;s page</Link>
            </details>
          </li>
        ))}
      </ul>
    </div>
  );
}
