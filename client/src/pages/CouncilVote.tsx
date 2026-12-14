import { useState } from "react";
import { useRoute } from "wouter";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { AlertTriangle, CheckCircle2, Loader2, Vote } from "lucide-react";

const VOTE_LABEL = { for: "For", against: "Against", abstain: "Abstain" } as const;
type Choice = keyof typeof VOTE_LABEL;

/**
 * Public plenary ballot for one Local Council. The link token is the
 * credential; the server allows one ballot per council per motion.
 */
export default function CouncilVote() {
  const [, params] = useRoute("/vote/:token");
  const token = params?.token ?? "";
  const [pending, setPending] = useState<Choice | null>(null);
  const [confirm, setConfirm] = useState<Choice | null>(null);

  const ctx = trpc.ccc.ballot.context.useQuery(
    { token },
    { enabled: token.length >= 20, refetchInterval: 10_000, retry: false }
  );
  const cast = trpc.ccc.ballot.cast.useMutation({
    onSettled: () => {
      setPending(null);
      setConfirm(null);
      void ctx.refetch();
    },
  });

  const data = ctx.data;
  const error =
    token.length < 20
      ? "This voting link is not valid."
      : cast.data && "error" in cast.data
        ? cast.data.error
        : data && "error" in data && data.error
          ? data.error
          : ctx.error?.message;

  const submit = (vote: Choice) => {
    setPending(vote);
    cast.mutate({ token, vote });
  };

  return (
    <main className="min-h-screen bg-[#F4F8F7] flex items-start justify-center px-4 py-10 sm:py-16">
      <div className="w-full max-w-lg space-y-4">
        <div className="text-center">
          <p className="text-xs font-extrabold uppercase tracking-[0.2em] text-[#106E5B]">
            MSA Pakistan · Plenary ballot
          </p>
          {data && "lc" in data && (
            <h1 className="mt-2 text-2xl font-extrabold tracking-tight text-[#1B355E]">{data.lc}</h1>
          )}
          {data && "assembly" in data && <p className="mt-1 text-[#5D7086]">{data.assembly}</p>}
        </div>

        {ctx.isLoading && (
          <Card>
            <CardContent className="flex items-center gap-3 p-6 text-[#5D7086]">
              <Loader2 className="h-5 w-5 animate-spin" aria-hidden /> Loading your ballot…
            </CardContent>
          </Card>
        )}

        {error && (
          <Card role="alert" className="border-amber-300 bg-amber-50">
            <CardContent className="flex gap-3 p-5 text-amber-900">
              <AlertTriangle className="h-5 w-5 shrink-0" aria-hidden />
              <p>{error}</p>
            </CardContent>
          </Card>
        )}

        {data && "lc" in data && !data.motion && (
          <Card>
            <CardContent className="p-6 text-center text-[#5D7086]">
              <Vote className="mx-auto mb-3 h-8 w-8 text-[#138A73]" aria-hidden />
              No motion is open for voting yet. Keep this page open: it updates when the chair opens a vote.
            </CardContent>
          </Card>
        )}

        {data && "lc" in data && data.motion && (
          <Card>
            <CardHeader>
              <CardDescription>
                {data.motion.majorityLabel} required · one vote for your council
              </CardDescription>
              <CardTitle className="text-xl text-[#1B355E]">{data.motion.title}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {data.motion.text && (
                <p className="whitespace-pre-wrap rounded-md bg-[#F4F8F7] p-3 text-sm text-[#33475B]">
                  {data.motion.text}
                </p>
              )}

              {data.voted ? (
                <div role="status" className="flex items-center gap-3 rounded-md bg-[#E7F4F0] p-4 text-[#106E5B]">
                  <CheckCircle2 className="h-5 w-5 shrink-0" aria-hidden />
                  <p>
                    Your council voted <strong>{VOTE_LABEL[data.voted as Choice]}</strong>. A ballot cannot be changed.
                  </p>
                </div>
              ) : confirm ? (
                <div className="space-y-3">
                  <p className="font-medium text-[#1B355E]">
                    Cast your council's vote as <strong>{VOTE_LABEL[confirm]}</strong>? It cannot be changed afterwards.
                  </p>
                  <div className="flex gap-2">
                    <Button
                      className="flex-1 bg-[#138A73] hover:bg-[#106E5B] text-white"
                      disabled={cast.isPending}
                      onClick={() => submit(confirm)}
                    >
                      {pending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden /> : null}
                      Confirm vote
                    </Button>
                    <Button variant="outline" className="flex-1" disabled={cast.isPending} onClick={() => setConfirm(null)}>
                      Go back
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="grid gap-2 sm:grid-cols-3">
                  <Button className="h-12 bg-[#138A73] hover:bg-[#106E5B] text-white" onClick={() => setConfirm("for")}>
                    For
                  </Button>
                  <Button className="h-12 bg-[#B42318] hover:bg-[#912018] text-white" onClick={() => setConfirm("against")}>
                    Against
                  </Button>
                  <Button variant="outline" className="h-12" onClick={() => setConfirm("abstain")}>
                    Abstain
                  </Button>
                </div>
              )}
            </CardContent>
          </Card>
        )}

        <p className="text-center text-xs text-[#8A9BAE]">
          This link belongs to your council. Don't share it outside your delegation.
        </p>
      </div>
    </main>
  );
}
