import { useState } from "react";
import { trpc } from "@/lib/trpc";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { CheckCircle, Download, Loader2, RefreshCw, Trash2, XCircle } from "lucide-react";
import { toast } from "sonner";

const SOURCE_LABELS = { server: "Server", request: "Refused request", browser: "Browser" } as const;
type Source = keyof typeof SOURCE_LABELS;

export default function AdminErrorLog() {
  const [source, setSource] = useState<Source | "all">("all");
  const [confirming, setConfirming] = useState(false);
  const log = trpc.admin.errorLog.list.useQuery();
  const clear = trpc.admin.errorLog.clear.useMutation({
    onSuccess: () => {
      setConfirming(false);
      void log.refetch();
      toast.success("Error log cleared");
    },
    onError: e => toast.error(e.message),
  });

  const entries = log.data?.entries ?? [];
  const shown = source === "all" ? entries : entries.filter(e => e.source === source);

  const download = () => {
    const blob = new Blob([JSON.stringify({ exportedAt: new Date().toISOString(), ...log.data }, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `portal-errors-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6 py-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-[#1B355E]">Error Log</h1>
          <p className="text-sm text-[#5D7086]">
            Problems collected from the server and from visitors' browsers. Repeats are grouped.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" className="gap-2" onClick={() => void log.refetch()} disabled={log.isFetching}>
            <RefreshCw className={`h-4 w-4 ${log.isFetching ? "animate-spin" : ""}`} /> Refresh
          </Button>
          <Button variant="outline" className="gap-2" onClick={download} disabled={!log.data}>
            <Download className="h-4 w-4" /> Download
          </Button>
          {confirming ? (
            <>
              <Button variant="destructive" onClick={() => clear.mutate()} disabled={clear.isPending}>
                Clear {entries.length} entries
              </Button>
              <Button variant="outline" onClick={() => setConfirming(false)}>
                Cancel
              </Button>
            </>
          ) : (
            <Button
              variant="outline"
              className="gap-2"
              onClick={() => setConfirming(true)}
              disabled={entries.length === 0}
            >
              <Trash2 className="h-4 w-4" /> Clear
            </Button>
          )}
        </div>
      </div>

      {log.isLoading && <Loader2 className="mx-auto h-6 w-6 animate-spin text-[#138A73]" />}
      {log.isError && <p className="text-sm text-red-700">Could not load the error log: {log.error.message}</p>}

      {log.data && (
        <>
          <Card>
            <CardHeader>
              <CardTitle className="text-lg text-[#1B355E]">Hosting settings</CardTitle>
            </CardHeader>
            <CardContent>
              <ul className="grid gap-2 md:grid-cols-2">
                {log.data.settings.map(s => (
                  <li key={s.name} className="flex items-start gap-2 text-sm">
                    {s.set ? (
                      <CheckCircle className="mt-0.5 h-4 w-4 shrink-0 text-green-600" />
                    ) : (
                      <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
                    )}
                    <span className="min-w-0 break-words text-[#1B355E]">
                      {s.name}
                      <span className="block text-xs text-[#5D7086]">
                        {s.neededFor}: {s.set ? "set" : "missing"}
                      </span>
                    </span>
                  </li>
                ))}
              </ul>
              <p className="mt-4 text-xs text-[#5D7086]">
                Node {log.data.node}, running for {Math.floor(log.data.uptimeSeconds / 60)} minutes
              </p>
            </CardContent>
          </Card>

          <div className="flex flex-wrap gap-2">
            {(["all", "server", "request", "browser"] as const).map(key => (
              <Button
                key={key}
                size="sm"
                variant={source === key ? "default" : "outline"}
                aria-pressed={source === key}
                onClick={() => setSource(key)}
              >
                {key === "all" ? "All" : SOURCE_LABELS[key]} (
                {key === "all" ? entries.length : entries.filter(e => e.source === key).length})
              </Button>
            ))}
          </div>

          {shown.length === 0 && <p className="py-8 text-center text-sm text-[#5D7086]">No errors collected.</p>}
          <ul className="space-y-3">
            {shown.map(e => (
              <li key={e.id} className="rounded-lg border border-[#D9E4E1] bg-white p-4">
                <div className="flex flex-wrap items-center gap-2 text-xs text-[#5D7086]">
                  <Badge variant="outline">{SOURCE_LABELS[e.source]}</Badge>
                  <span className="break-all">{e.where}</span>
                  <span>{e.count === 1 ? "once" : `${e.count} times`}</span>
                  <span>last {new Date(e.lastSeen).toLocaleString()}</span>
                </div>
                <p className="mt-2 text-sm font-medium break-words text-[#1B355E]">{e.message}</p>
                {e.detail && (
                  <details className="mt-2">
                    <summary className="cursor-pointer text-xs text-[#5D7086]">Technical details</summary>
                    <pre className="mt-2 max-h-64 overflow-auto rounded bg-gray-50 p-3 text-xs break-words whitespace-pre-wrap">
                      {e.detail}
                    </pre>
                  </details>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
