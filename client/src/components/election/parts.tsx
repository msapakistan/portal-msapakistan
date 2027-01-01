import { toast } from "sonner";
import { useLocation } from "wouter";
import type { inferRouterOutputs } from "@trpc/server";
import { ABSTAIN, NONE, type CandidateState, type ElectionStage } from "@shared/elections";
import type { AppRouter } from "../../../../server/routers";
import { trpc } from "@/lib/trpc";

export type ElectionData = inferRouterOutputs<AppRouter>["elections"]["get"];
export type Item = ElectionData["items"][number];
export type Round = Item["rounds"][number];
export type Candidate = Item["candidates"][number];

export const card = "rounded-xl border border-[#D9E4E1] bg-white";
export const STAGE_TONE: Record<ElectionStage, string> = { draft: "bg-slate-200 text-slate-800", open: "bg-sky-100 text-sky-900", voting: "bg-amber-100 text-amber-900", finished: "bg-emerald-100 text-emerald-900" };
export const CANDIDATE_TONE: Record<CandidateState, string> = { submitted: "bg-amber-100 text-amber-900", valid: "bg-emerald-100 text-emerald-900", invalid: "bg-red-100 text-red-900", withdrawn: "bg-slate-200 text-slate-800" };
export const Pill = ({ tone, children }: { tone: string; children: React.ReactNode }) => <span className={`inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-bold ${tone}`}>{children}</span>;
/** Elections are part of the NGA or SGA, for members and officials. */
export const useElectionPath = () => (useLocation()[0].startsWith("/admin") ? "/admin/nga/elections" : "/nga/elections");

/** Options every change shares: say it is done, reload, or show why not. */
export function useDone() {
  const utils = trpc.useUtils();
  return (words: string | null, after?: () => void) => ({
    onSuccess: () => { if (words) toast.success(words); void utils.elections.invalidate(); void utils.admin.attention.invalidate(); after?.(); },
    onError: (e: { message: string }) => { toast.error(e.message); void utils.elections.invalidate(); },
  });
}
export const nameIn = (item: Item, id: number) => item.candidates.find((c) => c.id === id)?.name ?? "Former candidate";
/** A choice as words, for votes that are not secret. */
export const choiceWords = (item: Item, choice: string) =>
  choice === ABSTAIN ? "Abstained" : choice === NONE ? "None of them" : choice === "for" ? "In favour" : choice === "against" ? "Against" : choice.split("+").map((id) => nameIn(item, Number(id))).join(", ");
