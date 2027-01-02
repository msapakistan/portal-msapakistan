import { ArrowLeft } from "lucide-react";
import { toast } from "sonner";
import { Link, useLocation, useParams } from "wouter";
import { CourseView, courseFacts, courseField, Finished, Outline, primary } from "@/components/training/CourseView";
import { Button } from "@/components/ui/button";
import { trpc } from "@/lib/trpc";

/** One course: what it is about before joining, its lessons after. */
export default function CoursePage() {
  const { id, lesson } = useParams<{ id: string; lesson?: string }>(), courseId = Number(id);
  const [, go] = useLocation();
  const utils = trpc.useUtils();
  const query = trpc.training.open.useQuery({ id: courseId }, { enabled: Number.isInteger(courseId) && courseId > 0, retry: false });
  const join = trpc.training.join.useMutation({ onSuccess: () => void utils.training.invalidate(), onError: (e) => toast.error(e.message) });
  const c = query.data;
  const joinButton = c && <Button size="lg" className={primary} disabled={join.isPending} onClick={() => join.mutate({ id: c.id })}>{join.isPending ? "Joining…" : "Start this course"}</Button>;
  return (
    <div className="mx-auto max-w-7xl space-y-5 px-4 py-6 sm:px-6">
      <Link href="/training" className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#106E5B] hover:underline"><ArrowLeft className="h-4 w-4" aria-hidden /> Training</Link>
      {(query.error || !(courseId > 0)) && <p role="alert" className="rounded-xl border border-[#D9E4E1] bg-white p-10 text-center text-sm text-[#5D7086]">{query.error?.message ?? "This course was not found."}</p>}
      {query.isLoading && courseId > 0 && <div className="aspect-video max-w-4xl animate-pulse rounded-xl bg-white" />}
      {c && (
        <header className="space-y-1">
          <p className="text-sm font-semibold text-[#106E5B]">{courseField(c)}</p>
          <h1 className="break-words text-2xl font-extrabold tracking-tight text-[#1B355E] sm:text-3xl">{c.title}</h1>
          {c.tagline && <p className="max-w-[70ch] break-words text-base text-[#5D7086] sm:text-lg">{c.tagline}</p>}
        </header>
      )}
      {c?.joined && <><Finished course={c} /><CourseView course={c} lessonId={lesson ?? null} onPick={(l) => go(`/training/${c.id}/${l}`)} /></>}
      {c && !c.joined && (
        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_24rem]">
          <div className="space-y-5 rounded-xl border border-[#D9E4E1] bg-white p-6">
            <p className="max-w-[70ch] whitespace-pre-line break-words text-[15px] leading-7 text-[#2B3F57]">{c.description || "No description yet."}</p>
            <ul className="space-y-1 text-sm text-[#2B3F57]">
              <li>{courseFacts(c).join(", ")}</li>
              {c.ordered && <li>Each lesson opens when the one before it is finished</li>}
              {c.certificate && <li>You get a certificate of completion with your name and a number anyone can check</li>}
            </ul>
            {joinButton}
          </div>
          <section aria-label="What is in the course" className="rounded-xl border border-[#D9E4E1] bg-white"><Outline course={c} /></section>
        </div>
      )}
    </div>
  );
}
