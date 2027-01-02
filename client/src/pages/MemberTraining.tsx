import { useState } from "react";
import { Award, GraduationCap, Search } from "lucide-react";
import { Link } from "wouter";
import type { inferRouterOutputs } from "@trpc/server";
import { categoryLabel, readableOn } from "@shared/training";
import type { AppRouter } from "../../../server/routers";
import { PageHeader } from "@/components/PageHeader";
import { Bar, courseFacts, courseField } from "@/components/training/CourseView";
import { Input } from "@/components/ui/input";
import { trpc } from "@/lib/trpc";

type Item = inferRouterOutputs<AppRouter>["training"]["list"][number];

/** Courses members can take, with the ones they have started first. */
export default function MemberTraining() {
  const query = trpc.training.list.useQuery(undefined, { retry: false });
  const [text, setText] = useState(""), [category, setCategory] = useState("");
  const all = query.data ?? [];
  const shown = all.filter((c) => (!category || c.category === category) && `${c.title} ${c.subtitle} ${c.tagline} ${c.description} ${courseField(c)}`.toLowerCase().includes(text.trim().toLowerCase()));
  const groups = [
    { label: "Continue learning", list: shown.filter((c) => c.joined && !c.completedAt) },
    { label: "Courses you can take", list: shown.filter((c) => !c.joined) },
    { label: "Finished", list: shown.filter((c) => c.completedAt) },
  ].filter((g) => g.list.length);
  const categories = Array.from(new Set(all.map((c) => c.category)));
  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6 md:py-10 lg:px-8">
      <PageHeader title="Training" description="Watch the lessons, take the quizzes and earn a certificate for each course you finish." />
      {query.error && <p role="alert" className="text-sm text-red-700">{query.error.message}</p>}
      {query.isLoading && <div className="h-64 animate-pulse rounded-xl bg-white" />}
      {all.length > 3 && (
        <div className="flex flex-wrap gap-3">
          <div className="relative min-w-56 flex-1"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#5D7086]" aria-hidden /><Input aria-label="Search courses" placeholder="Search" className="bg-white pl-9" value={text} onChange={(e) => setText(e.target.value)} /></div>
          {categories.length > 1 && <select aria-label="Subject" className="h-9 rounded-md border border-input bg-white px-2 text-sm" value={category} onChange={(e) => setCategory(e.target.value)}><option value="">All subjects</option>{categories.map((c) => <option key={c} value={c}>{categoryLabel(c)}</option>)}</select>}
        </div>
      )}
      {query.data && !shown.length && <div className="rounded-xl border border-[#D9E4E1] bg-white p-10 text-center text-sm text-[#5D7086]"><GraduationCap className="mx-auto mb-3 h-8 w-8" aria-hidden />{all.length ? "No course matches your search." : "There are no courses yet. New ones appear here."}</div>}
      {groups.map((g) => (
        <section key={g.label} className="space-y-3">
          <h2 className="text-lg font-bold text-[#1B355E]">{g.label}</h2>
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{g.list.map((c) => <CourseCard key={c.id} course={c} />)}</ul>
        </section>
      ))}
    </div>
  );
}

function CourseCard({ course: c }: { course: Item }) {
  return (
    <li className="relative flex flex-col rounded-xl border border-[#D9E4E1] bg-white p-5 transition-colors focus-within:border-[#138A73] hover:border-[#138A73]">
      {c.brand && <div className="-mx-5 -mt-5 mb-4 flex h-20 items-end justify-between rounded-t-[0.7rem] px-5 pb-3 text-sm font-bold" style={{ background: c.brand.primary, color: readableOn(c.brand.primary, c.brand.accent) }}><span className="min-w-0 truncate">{c.slogan}</span>{c.code && <span className="ml-3 rounded px-2 py-0.5 font-extrabold" style={{ background: c.brand.secondary, color: readableOn(c.brand.secondary) }}>{c.code}</span>}</div>}
      <p className="text-xs font-semibold text-[#106E5B]">{courseField(c)}</p>
      <h3 className="mt-1 break-words text-lg font-bold leading-snug text-[#1B355E]"><Link href={`/training/${c.id}`} className="after:absolute after:inset-0 focus-visible:outline-none">{c.title}</Link></h3>
      {c.subtitle && <p className="mt-1 break-words text-sm text-[#2B3F57]">{c.subtitle}</p>}
      {c.tagline && <p className="mt-1 break-words text-sm font-medium text-[#2B3F57]">{c.tagline}</p>}
      {c.description && <p className="mt-1.5 line-clamp-3 break-words text-sm text-[#5D7086]">{c.description}</p>}
      <div className="mt-auto space-y-3 pt-5">
        <p className="text-sm text-[#2B3F57]">{courseFacts(c).join(", ")}</p>
        {c.joined && !c.completedAt && <div className="space-y-1"><Bar percent={c.progress.percent} label={`Progress in ${c.title}`} /><p className="text-xs text-[#5D7086]">{c.progress.done} of {c.progress.total} lessons finished</p></div>}
        {c.completedAt ? <p className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#106E5B]"><Award className="h-4 w-4" aria-hidden /> Finished</p> : c.full ? <p className="text-sm font-semibold text-[#5D7086]">All seats are taken</p> : !c.joined && c.certificate && <p className="inline-flex items-center gap-1.5 text-sm text-[#5D7086]"><Award className="h-4 w-4" aria-hidden /> Certificate included</p>}
      </div>
    </li>
  );
}
