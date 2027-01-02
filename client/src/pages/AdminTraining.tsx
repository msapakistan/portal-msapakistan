import { useRef, useState } from "react";
import { FileUp, GraduationCap, Plus, Search } from "lucide-react";
import { toast } from "sonner";
import { Link, useLocation } from "wouter";
import { COURSE_STATUS, courseInput } from "@shared/training";
import { canAccessModule, officialLevel } from "@/_core/access";
import { useAuth } from "@/_core/hooks/useAuth";
import { AccessDenied } from "@/components/AccessDenied";
import { courseFacts, courseField, primary } from "@/components/training/CourseView";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { trpc } from "@/lib/trpc";

export const STATUS_TONE = { draft: "bg-slate-200 text-slate-800", published: "bg-emerald-100 text-emerald-900", archived: "bg-amber-100 text-amber-900" } as const;

/** Every course, with who is learning and what waits to be marked. */
export default function AdminTraining() {
  const { user, loading } = useAuth();
  const allowed = canAccessModule(user, "training"), mayEdit = officialLevel(user, "training") === "edit";
  const list = trpc.admin.training.list.useQuery(undefined, { enabled: allowed, retry: false });
  const [text, setText] = useState("");
  const [, go] = useLocation(), utils = trpc.useUtils(), picker = useRef<HTMLInputElement>(null);
  const add = trpc.admin.training.save.useMutation({ onSuccess: (r) => { toast.success("The course was added as a draft."); void utils.admin.training.list.invalidate(); go(`/admin/training/${r.id}`); }, onError: (e) => toast.error(e.message) });
  /** A course prepared as a file always comes in as a draft, to be read before members see it. */
  const bring = async (file: File) => {
    const found = await file.text().then((t) => JSON.parse(t) as unknown).catch(() => null);
    const course = courseInput.safeParse(found && typeof found === "object" ? { ...found, status: "draft" } : null);
    if (course.success) add.mutate({ id: null, course: course.data });
    else toast.error("This file is not a course made for the portal.");
  };
  if (loading) return null;
  if (!allowed) return <AccessDenied />;
  const all = list.data ?? [], shown = all.filter((c) => `${c.title} ${courseField(c)}`.toLowerCase().includes(text.trim().toLowerCase()));
  const sum = (k: "learners" | "completed" | "waiting") => all.reduce((t, c) => t + c[k], 0);
  return (
    <div className="space-y-5 py-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div><h1 className="text-2xl font-bold text-[#1B355E]">Training</h1><p className="text-sm text-[#5D7086]">{all.length ? `${sum("learners")} enrolments, ${sum("completed")} finished, ${sum("waiting")} with assignments to mark` : "Courses with video lessons, quizzes, assignments and certificates."}</p></div>
        {mayEdit && <div className="flex flex-wrap gap-2">
          <input ref={picker} type="file" accept=".json,application/json" className="sr-only" aria-label="Course file" tabIndex={-1} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void bring(f); }} />
          <Button type="button" variant="outline" disabled={add.isPending} onClick={() => picker.current?.click()}><FileUp className="mr-1.5 h-4 w-4" aria-hidden /> {add.isPending ? "Adding…" : "Import a course"}</Button>
          <Button asChild className={primary}><Link href="/admin/training/new"><Plus className="mr-1.5 h-4 w-4" aria-hidden /> New course</Link></Button>
        </div>}
      </div>
      {list.error && <p role="alert" className="text-sm text-red-700">{list.error.message}</p>}
      {list.isLoading && <div className="h-64 animate-pulse rounded-xl bg-white" />}
      {all.length > 5 && <div className="relative max-w-sm"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#5D7086]" aria-hidden /><Input aria-label="Search courses" placeholder="Search" className="bg-white pl-9" value={text} onChange={(e) => setText(e.target.value)} /></div>}
      {list.data && !shown.length && <div className="rounded-xl border border-[#D9E4E1] bg-white p-10 text-center text-sm text-[#5D7086]"><GraduationCap className="mx-auto mb-3 h-8 w-8" aria-hidden />{all.length ? "No course matches your search." : "No courses yet. Make the first one: it stays a draft until you publish it."}</div>}
      {shown.length > 0 && (
        <ul className="divide-y divide-[#E7EFEC] rounded-xl border border-[#D9E4E1] bg-white">
          {shown.map((c) => (
            <li key={c.id} className="relative flex flex-wrap items-center gap-x-6 gap-y-2 p-4 hover:bg-[#F8FBFA]">
              <div className="min-w-0 flex-1 basis-72">
                <h2 className="break-words font-bold text-[#1B355E]"><Link href={`/admin/training/${c.id}`} className="after:absolute after:inset-0">{c.title}</Link></h2>
                {c.tagline && <p className="break-words text-sm text-[#2B3F57]">{c.tagline}</p>}
                <p className="text-sm text-[#5D7086]">{[courseField(c), ...courseFacts(c)].join(", ")}</p>
              </div>
              <p className="text-sm text-[#2B3F57]">{c.learners} {c.learners === 1 ? "learner" : "learners"}, {c.completed} finished{c.waiting > 0 && <strong className="block text-[#106E5B]">{c.waiting} to mark</strong>}</p>
              <Badge className={STATUS_TONE[c.status]}>{COURSE_STATUS[c.status]}</Badge>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
