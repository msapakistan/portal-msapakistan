import { useAuth } from "@/_core/hooks/useAuth";
import { canAccessModule } from "@/_core/access";
import { trpc } from "@/lib/trpc";
import {
  Card,
  CardContent,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { useState, useEffect } from "react";
import { toast } from "sonner";
import {
  Scale,
  Save,
  RotateCcw,
  Tag,
  Vote,
  Mic,
  Users,
  Building,
  Bell,
  FileText,
  Shield,
  Settings,
  Search,
  ChevronDown,
  ChevronUp,
  Loader2,
  Sparkles,
} from "lucide-react";
import { AccessDenied } from "@/components/AccessDenied";

// ── Domain icon mapping ───────────────────────────────────────────
const DOMAIN_ICONS: Record<string, React.ElementType> = {
  Terminology: Tag,
  Governance: Scale,
  Elections: Vote,
  Plenary: Mic,
  Membership: Users,
  "Local Councils": Building,
  Notifications: Bell,
  Document: FileText,
  Security: Shield,
};

const ORDER = ["Governance", "Membership", "Local Councils", "Elections", "Plenary", "Document", "Notifications", "Security", "Terminology"];
const NAMES: Record<string, string> = { Governance: "Boards and terms", Elections: "Elections", Plenary: "Plenary and quorum", Document: "Documents", Terminology: "Names and titles" };

// ── Config entry type (mirrors server) ────────────────────────────
interface ConfigEntry {
  key: string;
  value: string;
  domain: string;
  label: string;
  description: string;
  type: "string" | "number" | "boolean" | "json" | "select";
  options?: string[];
  defaultValue: string;
  updatedAt?: string;
}

// ── Single Config Row ─────────────────────────────────────────────
function ConfigRow({
  entry,
  onSave,
  onReset,
  saving,
}: {
  entry: ConfigEntry;
  onSave: (key: string, value: string) => void;
  onReset: (key: string) => void;
  saving: boolean;
}) {
  const [localValue, setLocalValue] = useState(entry.value);
  const [expanded, setExpanded] = useState(false);
  const isChanged = localValue !== entry.value;

  useEffect(() => {
    setLocalValue(entry.value);
  }, [entry.value]);

  const renderInput = () => {
    switch (entry.type) {
      case "boolean":
        return (
          <div className="flex items-center gap-3">
            <Switch
              checked={localValue === "true"}
              onCheckedChange={(checked) =>
                setLocalValue(checked ? "true" : "false")
              }
            />
            <span className="text-sm text-[#66788D]">
              {localValue === "true" ? "Enabled" : "Disabled"}
            </span>
          </div>
        );
      case "select":
        return (
          <Select value={localValue} onValueChange={setLocalValue}>
            <SelectTrigger className="w-full">
              <SelectValue placeholder="Select..." />
            </SelectTrigger>
            <SelectContent>
              {(entry.options ?? []).map((opt) => (
                <SelectItem key={opt} value={opt}>
                  {opt.replace(/_/g, " ")}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        );
      case "number":
        return (
          <Input
            type="number"
            value={localValue}
            onChange={(e) => setLocalValue(e.target.value)}
            className="font-mono text-sm"
          />
        );
      case "json":
        return (
          <div>
            <Textarea
              value={localValue}
              onChange={(e) => setLocalValue(e.target.value)}
              className="font-mono text-xs"
              rows={expanded ? 4 : 1}
            />
            <Button
              variant="ghost"
              size="sm"
              className="mt-1 h-6 text-xs"
              onClick={() => setExpanded(!expanded)}
            >
              {expanded ? (
                <>
                  <ChevronUp className="h-3 w-3 mr-1" /> Collapse
                </>
              ) : (
                <>
                  <ChevronDown className="h-3 w-3 mr-1" /> Expand
                </>
              )}
            </Button>
          </div>
        );
      default:
        return (
          <Input
            value={localValue}
            onChange={(e) => setLocalValue(e.target.value)}
            className="text-sm"
          />
        );
    }
  };

  return (
    <div className="grid gap-2 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] lg:items-center py-3 border-b border-[#E7F4F0] last:border-0">
      <div>
        <div className="flex items-center gap-2">
          <Label className="text-sm font-medium text-[#1B355E]">
            {entry.label}
          </Label>
          {entry.value !== entry.defaultValue && (
            <Badge
              variant="outline"
              className="border-amber-200 bg-amber-50 text-xs text-amber-800"
            >
              Changed
            </Badge>
          )}
        </div>
        <p className="mt-0.5 text-xs text-[#5D7086]">{entry.description}</p>
      </div>
      <div>{renderInput()}</div>
      <div className="flex gap-1 justify-end">
        {isChanged && (
          <Button
            size="sm"
            onClick={() => onSave(entry.key, localValue)}
            disabled={saving}
            className="h-7 bg-[#138A73] hover:bg-[#106E5B] text-white text-xs gap-1"
          >
            {saving ? (
              <Loader2 className="h-3 w-3 animate-spin" />
            ) : (
              <Save className="h-3 w-3" />
            )}
            Save
          </Button>
        )}
        {entry.value !== entry.defaultValue && (
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              setLocalValue(entry.defaultValue);
              onReset(entry.key);
            }}
            className="h-7 text-xs gap-1 text-[#8A9BAE] hover:text-[#1B355E]"
          >
            <RotateCcw className="h-3 w-3" />
            Default
          </Button>
        )}
      </div>
    </div>
  );
}

// ── Simulation Dialog ─────────────────────────────────────────────
function SimulationDialog({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const [question, setQuestion] = useState("");
  const simulateQuery = trpc.enterprise.governanceConfig.simulate.useQuery(
    { question },
    { enabled: false }
  );

  const handleSimulate = () => {
    if (!question.trim()) return;
    simulateQuery.refetch();
  };

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="text-[#1B355E] flex items-center gap-2">
            <Sparkles className="h-5 w-5 text-[#138A73]" />
            Ask about a rule
          </DialogTitle>
          <DialogDescription>
            Ask a question about the current governance rules to see how they
            apply.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="flex gap-2">
            <Input
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder='e.g. "Who can vote in NGA?" or "What is quorum?"'
              className="flex-1"
              onKeyDown={(e) => {
                if (e.key === "Enter") handleSimulate();
              }}
            />
            <Button
              onClick={handleSimulate}
              disabled={!question.trim() || simulateQuery.isFetching}
              className="bg-[#138A73] hover:bg-[#106E5B] text-white"
            >
              {simulateQuery.isFetching ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Sparkles className="h-4 w-4" />
              )}
            </Button>
          </div>
          {simulateQuery.data && (
            <Card className="bg-[#F0FAF7] border-[#138A73]/20">
              <CardContent className="p-4">
                <p className="text-sm text-[#1B355E] font-medium mb-2">
                  {simulateQuery.data.answer}
                </p>
                {simulateQuery.data.applicableRules.length > 0 && (
                  <div className="space-y-1">
                    <p className="text-[10px] font-semibold text-[#66788D] uppercase tracking-wider">
                      Applicable Rules
                    </p>
                    {simulateQuery.data.applicableRules.map((rule, i) => (
                      <div
                        key={i}
                        className="flex items-center gap-2 text-xs text-[#8A9BAE]"
                      >
                        <Badge
                          variant="outline"
                          className="text-[9px] font-mono"
                        >
                          {rule.key}
                        </Badge>
                        <span>= {rule.value}</span>
                      </div>
                    ))}
                  </div>
                )}
                <Badge
                  className={`mt-2 text-[10px] ${
                    simulateQuery.data.confidence === "high"
                      ? "bg-green-50 text-green-700 border-green-200"
                      : simulateQuery.data.confidence === "medium"
                      ? "bg-yellow-50 text-yellow-700 border-yellow-200"
                      : "bg-red-50 text-red-700 border-red-200"
                  }`}
                >
                  Confidence: {simulateQuery.data.confidence}
                </Badge>
              </CardContent>
            </Card>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Close
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ── Main Page ─────────────────────────────────────────────────────
export default function AdminGovernanceConfig() {
  const { user, loading } = useAuth();
  const [searchQuery, setSearchQuery] = useState("");
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const [simOpen, setSimOpen] = useState(false);
  const [chosen, setChosen] = useState("Governance");

  // ── Queries ─────────────────────────────────────────────────────
  const configQuery =
    trpc.enterprise.governanceConfig.listGrouped.useQuery(undefined, { retry: false });
  const domainsQuery =
    trpc.enterprise.governanceConfig.domains.useQuery(undefined, { retry: false });

  // ── Mutations ───────────────────────────────────────────────────
  const updateMutation =
    trpc.enterprise.governanceConfig.update.useMutation({
      onSuccess: () => {
        configQuery.refetch();
        toast.success("Configuration saved");
      },
      onError: (err) => toast.error(err.message || "Failed to save"),
    });

  const resetMutation =
    trpc.enterprise.governanceConfig.reset.useMutation({
      onSuccess: () => {
        configQuery.refetch();
        toast.success("Value reset to default");
      },
      onError: (err) => toast.error(err.message || "Failed to reset"),
    });

  const resetDomainMutation =
    trpc.enterprise.governanceConfig.resetDomain.useMutation({
      onSuccess: () => {
        configQuery.refetch();
        toast.success("Domain reset to defaults");
      },
      onError: (err) => toast.error(err.message || "Failed to reset domain"),
    });

  // ── Auth Guard ──────────────────────────────────────────────────
  if (loading) {
    return (
      <div className="msap-page min-h-screen flex items-center justify-center">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-[#138A73]" />
      </div>
    );
  }

  if (!user || !canAccessModule(user, "config")) {
    return <AccessDenied />;
  }

  // ── Handlers ────────────────────────────────────────────────────
  const handleSave = async (key: string, value: string) => {
    setSavingKey(key);
    try {
      await updateMutation.mutateAsync({ key, value });
    } finally {
      setSavingKey(null);
    }
  };

  const handleReset = async (key: string) => {
    await resetMutation.mutateAsync({ key });
  };

  // ── Data ────────────────────────────────────────────────────────
  const grouped = (configQuery.data ?? {}) as Record<string, ConfigEntry[]>;
  const domains = (domainsQuery.data ?? []) as Array<{
    key: string;
    label: string;
    icon: string;
    count: number;
  }>;

  // Filter by search
  const filterEntries = (entries: ConfigEntry[]): ConfigEntry[] => {
    if (!searchQuery.trim()) return entries;
    const q = searchQuery.toLowerCase();
    return entries.filter(
      (e) =>
        e.key.toLowerCase().includes(q) ||
        e.label.toLowerCase().includes(q) ||
        e.description.toLowerCase().includes(q)
    );
  };

  const changedIn = (key: string) => (grouped[key] ?? []).filter((e) => e.value !== e.defaultValue).length;
  // The rules people look for first come first; what things are called comes last.
  const sections = [...domains].sort((a, b) => ORDER.indexOf(a.key) - ORDER.indexOf(b.key));
  const section = sections.find((d) => d.key === chosen) ?? sections[0];
  const searching = searchQuery.trim() !== "";
  const shown = searching ? sections.map((d) => ({ d, entries: filterEntries(grouped[d.key] ?? []) })).filter((x) => x.entries.length) : section ? [{ d: section, entries: grouped[section.key] ?? [] }] : [];

  return (
    <div className="space-y-5 py-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold text-[#1B355E]">Governance rules</h1>
          <p className="text-sm text-[#5D7086]">The numbers and limits the portal uses, such as quorum, terms and voting. A change counts from the moment you save it.</p>
        </div>
        <Button variant="outline" onClick={() => setSimOpen(true)}><Sparkles className="mr-1.5 h-4 w-4" aria-hidden /> Ask about a rule</Button>
      </div>
      <div className="relative max-w-md">
        <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#5D7086]" aria-hidden />
        <Input aria-label="Search rules" placeholder="Search every section" value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} className="bg-white pl-9" />
      </div>
      {configQuery.error && <p role="alert" className="text-sm text-red-700">{configQuery.error.message}</p>}
      {configQuery.isLoading && <div className="h-64 animate-pulse rounded-xl bg-white" />}
      {sections.length > 0 && (
        <div className="grid gap-5 lg:grid-cols-[14rem_minmax(0,1fr)] lg:items-start">
          <nav aria-label="Sections" className="rounded-xl border border-[#D9E4E1] bg-white p-2">
            <ul className="grid grid-cols-2 gap-1 sm:grid-cols-3 lg:grid-cols-1">
              {sections.map((d) => {
                const Icon = DOMAIN_ICONS[d.key] ?? Settings, on = !searching && d.key === section?.key, changed = changedIn(d.key);
                return (
                  <li key={d.key}><button type="button" aria-current={on ? "true" : undefined} onClick={() => { setChosen(d.key); setSearchQuery(""); }} className={`flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm font-semibold ${on ? "bg-[#E7F4F0] text-[#106E5B]" : "text-[#1B355E] hover:bg-[#F3FAF7]"}`}>
                    <Icon className="h-4 w-4 shrink-0" aria-hidden /><span className="min-w-0 flex-1">{NAMES[d.key] ?? d.label}</span>{changed > 0 && <span className="text-xs font-bold text-amber-800" title="Changed rules">{changed}</span>}
                  </button></li>
                );
              })}
            </ul>
          </nav>
          <div className="space-y-5">
            {!shown.length && <p className="rounded-xl border border-[#D9E4E1] bg-white p-10 text-center text-sm text-[#5D7086]">No rule matches.</p>}
            {shown.map(({ d, entries }) => (
              <section key={d.key} className="rounded-xl border border-[#D9E4E1] bg-white p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-lg font-bold text-[#1B355E]">{NAMES[d.key] ?? d.label}</h2>
                  {!searching && changedIn(d.key) > 0 && <Button variant="outline" size="sm" disabled={resetDomainMutation.isPending} onClick={() => { if (confirm(`Set every ${(NAMES[d.key] ?? d.label).toLowerCase()} rule back to its standard value?`)) resetDomainMutation.mutate({ domain: d.key }); }}><RotateCcw className="mr-1.5 h-3.5 w-3.5" aria-hidden /> Back to standard</Button>}
                </div>
                {entries.map((entry) => <ConfigRow key={entry.key} entry={entry} onSave={handleSave} onReset={handleReset} saving={savingKey === entry.key} />)}
              </section>
            ))}
          </div>
        </div>
      )}
      <SimulationDialog open={simOpen} onClose={() => setSimOpen(false)} />
    </div>
  );
}
