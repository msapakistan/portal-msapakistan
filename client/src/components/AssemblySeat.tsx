import { Vote } from "lucide-react";
import { Button } from "@/components/ui/button";
import { trpc } from "@/lib/trpc";

/** Tells a delegate about their seat in the assembly, and opens the ballot for whoever casts the council's vote. */
export function AssemblySeat({ className = "" }: { className?: string }) {
  const seat = trpc.member.seat.get.useQuery(undefined, { retry: false, staleTime: 60_000 }).data;
  if (!seat) return null;
  return (
    <section className={`flex flex-wrap items-center gap-4 rounded-xl border border-[#BFE3D7] bg-[#F1FAF7] p-4 ${className}`}>
      <Vote className="h-6 w-6 shrink-0 text-[#106E5B]" aria-hidden />
      <div className="min-w-0 flex-1 basis-60">
        <h2 className="font-bold text-[#1B355E]">{seat.assembly}</h2>
        <p className="text-sm text-[#42566E]">You are a voting delegate of {seat.council}.{seat.plenary && ` You cast its vote in plenary sessions. ${seat.ballot ? "" : "The ballot opens here once the assembly has started and the CCC has given your council its voting link."}`}</p>
      </div>
      {seat.ballot && <Button asChild className="bg-[#138A73] text-white hover:bg-[#106E5B]"><a href={seat.ballot}>Open the plenary ballot</a></Button>}
    </section>
  );
}
