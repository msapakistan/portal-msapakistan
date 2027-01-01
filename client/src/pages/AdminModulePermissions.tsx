import { useEffect, useMemo, useState } from "react";
import { Search } from "lucide-react";
import { toast } from "sonner";
import type { inferRouterOutputs } from "@trpc/server";
import { ACCESS_AREAS, ACCESS_LABELS, ACCESS_LEVELS, MEMBER_POSITION, isStatusKey, isTypeKey, MEMBER_TYPES, NGA_DELEGATE, PLENARY_VOTER, STATUS_TYPES, statusKey, typeKey, type AccessArea, type AccessLevel, type AccessSource } from "@shared/moduleAccess";
import { ACCOUNT_TYPES, accountTypeOf, OFFICIAL_POSITION_LABELS, hasFullAccess } from "@shared/officialPositions";
import type { AppRouter } from "../../../server/routers";
import { useAuth } from "@/_core/hooks/useAuth";
import { AccessDenied } from "@/components/AccessDenied";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { trpc } from "@/lib/trpc";

type Outputs = inferRouterOutputs<AppRouter>["modulePermissions"];
type Overview = Outputs["overview"];
type Person = Outputs["searchPeople"][number];
type Levels = Record<string, AccessLevel>;

const TYPE_LABELS: Record<string, string> = { [MEMBER_POSITION]: "Active members", [NGA_DELEGATE]: "NGA delegates", [PLENARY_VOTER]: "Plenary vote (President or proxy)", ...Object.fromEntries(STATUS_TYPES.map((s) => [statusKey(s), s === "Alumni" ? "Alumni" : `${s} members`])) };
const TYPE_ABOUT: Record<string, string> = {
  [MEMBER_POSITION]: "Every active member. Members with another status have the same access until you change it for that status.",
  [NGA_DELEGATE]: "The voting delegates each LC President names. They have this access until the assembly ends, and everything members have.",
  [PLENARY_VOTER]: "The one delegate who casts a council's vote in plenary sessions: its President, or the proxy they chose.",
};
const STATUS_ABOUT = "They have the same access as active members, except where you set something else here. A member's status is changed in the Members Directory.";
const isMemberType = (p: string) => (MEMBER_TYPES as readonly string[]).includes(p) || isStatusKey(p);
const MEMBER_GROUPS = [
  { label: "Members, by status", keys: [MEMBER_POSITION, ...STATUS_TYPES.map(statusKey)] },
  { label: "General Assembly", keys: [NGA_DELEGATE, PLENARY_VOTER] },
];
const positionLabel = (p: string) => (isTypeKey(p) ? ACCOUNT_TYPES.find((t) => typeKey(t.id) === p)!.label : (OFFICIAL_POSITION_LABELS as Record<string, string>)[p] ?? TYPE_LABELS[p] ?? p);
/** Shorter words for the overview. */
const TYPE_SHORT: Record<string, string> = { [MEMBER_POSITION]: "Members", [NGA_DELEGATE]: "NGA delegates", [PLENARY_VOTER]: "Plenary vote" };
const areasFor = (official: boolean) => ACCESS_AREAS.filter((a) => official || a.members);
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
const describe = (p: Person) => [p.position ? positionLabel(p.position) : p.role === "user" ? "Member" : p.role === "superadmin" ? "Super Admin" : "Official", p.localCouncil, p.membershipId ?? p.email].filter(Boolean).join(", ");

/** One object, so that an unchanged position does not reset the draft. */
const NOTHING: Levels = {};

const MEANING: Record<"official" | "member", Record<AccessLevel, string>> = {
  official: { none: "The pages are hidden and closed.", view: "Can read, not change.", comment: "Can read and comment.", edit: "Can add, change and delete." },
  member: { none: "The pages are hidden and closed.", view: "Can open the pages, register and apply.", comment: "Can also comment. In Governance, it opens the NGA and Plenary pages.", edit: "Can take part: vote in Elections and Governance, file NEF, NRF and expense claims." },
};

/** Super admin: which modules are open, and what each position or person may do in them. */
export default function AdminModulePermissions() {
  const { user, loading } = useAuth();
  const allowed = hasFullAccess(user);
  const overview = trpc.modulePermissions.overview.useQuery(undefined, { enabled: allowed });
  const [unsaved, setUnsaved] = useState(false);
  const [tab, setTab] = useState("modules");
  if (loading) return null;
  if (!allowed) return <AccessDenied />;
  const data = overview.data;
  return (
    <div className="space-y-5 py-6">
      <div>
        <h1 className="text-2xl font-bold text-[#1B355E]">Module Permissions</h1>
        <p className="text-sm text-[#5D7086]">Open modules, then choose what each type of person can do in them. An exception for one person comes before their type.</p>
      </div>
      {overview.error && <p role="alert" className="text-sm text-red-700">{overview.error.message}</p>}
      {overview.isLoading && <div className="h-64 animate-pulse rounded-xl bg-white" />}
      {data && (
        <Tabs value={tab} onValueChange={(t) => { if (mayLeave(unsaved)) { setUnsaved(false); setTab(t); } }}>
          <TabsList className="max-w-full justify-start overflow-x-auto">
            <TabsTrigger value="modules">Modules</TabsTrigger>
            <TabsTrigger value="positions">By type</TabsTrigger>
            <TabsTrigger value="people">By person{data.people.length > 0 && ` (${data.people.length})`}</TabsTrigger>
          </TabsList>
          <TabsContent value="modules" className="mt-4"><Modules data={data} /></TabsContent>
          <TabsContent value="positions" className="mt-4"><Positions data={data} unsaved={unsaved} setUnsaved={setUnsaved} /></TabsContent>
          <TabsContent value="people" className="mt-4"><People data={data} unsaved={unsaved} setUnsaved={setUnsaved} /></TabsContent>
        </Tabs>
      )}
    </div>
  );
}

const mayLeave = (unsaved: boolean) => !unsaved || window.confirm("Leave without saving your changes?");

const levelOf = (data: Overview, position: string, area: string): AccessLevel => data.positions[position]?.[area] ?? data.standard[position][area];

function Modules({ data }: { data: Overview }) {
  const utils = trpc.useUtils();
  const save = trpc.modulePermissions.setAvailability.useMutation({
    onSuccess: async (_r, { enabled }) => { await utils.modulePermissions.invalidate(); toast.success(enabled ? "Module opened." : "Module closed."); },
    onError: (e) => toast.error(e.message),
  });
  const positions = ACCOUNT_TYPES.flatMap((t) => t.positions as string[]).filter((p) => p !== "admin" && p !== "president");
  const open = data.modules.filter((m) => m.enabled).length;
  return (
    <div className="space-y-3">
      <p className="text-sm text-[#5D7086]">{open} of {data.modules.length} modules are open. A closed module is hidden from everyone.</p>
      <ul className="divide-y divide-[#E7EFEC] rounded-xl border border-[#D9E4E1] bg-white">
        {data.modules.map((m) => {
          const area = ACCESS_AREAS.find((a) => a.id === m.id)!;
          const editors = positions.filter((p) => levelOf(data, p, area.id) === "edit");
          return (
            <li key={m.id} className="flex items-start justify-between gap-4 p-4">
              <div className="min-w-0">
                <h2 className="text-sm font-bold text-[#1B355E]">{area.label}</h2>
                <p className="text-sm text-[#5D7086]">{area.description}</p>
                {area.members && <p className="mt-1 text-xs text-[#5D7086]">{MEMBER_TYPES.map((t) => <span key={t} className="mr-3 inline-block"><span className="font-semibold text-[#1B355E]">{TYPE_SHORT[t]}:</span> {ACCESS_LABELS[levelOf(data, t, area.id)]}</span>)}</p>}
                <p className="mt-1 text-xs text-[#5D7086]"><span className="font-semibold text-[#1B355E]">Officials who can edit:</span> {["President", "Administrator", ...editors.map(positionLabel)].join(", ")}</p>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <span className="text-sm text-[#5D7086]">{m.locked ? "Always open" : m.enabled ? "Open" : "Closed"}</span>
                <Switch checked={m.enabled} disabled={m.locked || save.isPending} aria-label={area.label} onCheckedChange={(enabled) => save.mutate({ moduleId: m.id, enabled })} />
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

type Saving = { unsaved: boolean; setUnsaved: (on: boolean) => void };

function Positions({ data, unsaved, setUnsaved }: { data: Overview } & Saving) {
  const utils = trpc.useUtils();
  const [position, setPosition] = useState(MEMBER_POSITION);
  const save = trpc.modulePermissions.savePosition.useMutation({
    onSuccess: async () => { await utils.modulePermissions.invalidate(); toast.success("Saved."); },
    onError: (e) => toast.error(e.message),
  });
  const changed = (p: string) => Object.keys(data.positions[p] ?? {}).length;
  const go = (p: string) => { if (p !== position && mayLeave(unsaved)) { setUnsaved(false); setPosition(p); } };
  const accountType = isMemberType(position) ? undefined : ACCOUNT_TYPES.find((t) => typeKey(t.id) === position) ?? accountTypeOf(position);
  const choice = (key: string, label: string, on: boolean, count: number) => (
    <Button key={key} type="button" size="sm" variant="outline" aria-pressed={on} className={on ? "border-[#138A73] bg-[#E7F4F0] hover:bg-[#E7F4F0]" : ""} onClick={() => { if (!on) go(key); }}>
      {label}{count > 0 && <span className="ml-1 text-[#106E5B]">({count} changed)</span>}
    </Button>
  );
  const own = (accountType?.positions as string[] | undefined)?.filter(changed) ?? [];
  return (
    <div className="space-y-4">
      <div className="space-y-3 rounded-xl border border-[#D9E4E1] bg-white p-4">
        {MEMBER_GROUPS.map((g) => (
          <div key={g.label} role="group" aria-label={g.label}>
            <h2 className="mb-1.5 text-sm font-bold text-[#1B355E]">{g.label}</h2>
            <div className="flex flex-wrap gap-2">{g.keys.map((k) => choice(k, TYPE_LABELS[k], k === position, changed(k)))}</div>
          </div>
        ))}
        <div role="group" aria-label="Official accounts">
          <h2 className="mb-1.5 text-sm font-bold text-[#1B355E]">Official accounts</h2>
          <div className="flex flex-wrap gap-2">
            {ACCOUNT_TYPES.map((t) => choice(t.positions.length > 1 ? typeKey(t.id) : t.positions[0], t.label, t === accountType, changed(typeKey(t.id)) + (t.positions as string[]).reduce((n, p) => n + changed(p), 0)))}
          </div>
        </div>
      </div>
      {isMemberType(position) && <p className="text-sm text-[#5D7086]">{TYPE_ABOUT[position] ?? STATUS_ABOUT}{position === MEMBER_POSITION && " Suspended and terminated members can't sign in."}</p>}
      {accountType && accountType.positions.length > 1 && (
        <div className="max-w-md space-y-1">
          <Label htmlFor="perm-position">Who in the {accountType.label}</Label>
          <select id="perm-position" className="h-10 w-full rounded-md border border-input bg-white px-2 text-sm" value={position} onChange={(e) => go(e.target.value)}>
            <option value={typeKey(accountType.id)}>Everyone</option>
            {(accountType.positions as string[]).map((p) => <option key={p} value={p}>{positionLabel(p)}{changed(p) ? ` (${changed(p)} changed)` : ""}</option>)}
          </select>
          {isTypeKey(position) && own.length > 0 && <p className="text-sm text-amber-800">These keep what is set for them alone: {own.map(positionLabel).join(", ")}.</p>}
        </div>
      )}
      {position === "president" ? <p className="rounded-xl border border-[#D9E4E1] bg-white p-4 text-sm text-[#1B355E]">The National President has the same access as the super admin until their term ends, so there is nothing to set here. Safeguarding reports stay with the VPI and the Supervising Council.</p> : <AccessEditor key={position} official={!isMemberType(position)} modules={data.modules}
        saved={data.positions[position] ?? NOTHING} usual={(area) => ({ level: data.standard[position][area] ?? null, why: isTypeKey(position) ? "Each position has its own level" : isStatusKey(position) ? "Same as active members" : "Standard" })}
        busy={save.isPending} setUnsaved={setUnsaved} onSave={(levels) => save.mutate({ position, levels })} />}
    </div>
  );
}

function People({ data, unsaved, setUnsaved }: { data: Overview } & Saving) {
  const [text, setText] = useState("");
  const [wanted, setWanted] = useState("");
  const [userId, setUserId] = useState<number | null>(null);
  useEffect(() => { const t = setTimeout(() => setWanted(text.trim()), 250); return () => clearTimeout(t); }, [text]);
  const found = trpc.modulePermissions.searchPeople.useQuery({ text: wanted }, { enabled: wanted.length >= 2 });
  if (userId) return <PersonAccess userId={userId} data={data} setUnsaved={setUnsaved} onBack={() => { if (mayLeave(unsaved)) { setUnsaved(false); setUserId(null); } }} />;

  const searching = wanted.length >= 2;
  const list: Array<Person & { exceptions?: number }> = searching ? found.data ?? [] : data.people;
  return (
    <div className="space-y-4">
      <div className="relative max-w-md">
        <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#5D7086]" aria-hidden />
        <Input aria-label="Find a person" placeholder="Name, membership ID or email" className="pl-9" value={text} onChange={(e) => setText(e.target.value)} />
      </div>
      {found.error && <p role="alert" className="text-sm text-red-700">{found.error.message}</p>}
      {!searching && <h2 className="text-sm font-bold text-[#1B355E]">People with exceptions</h2>}
      {list.length > 0 ? (
        <ul className="divide-y divide-[#E7EFEC] rounded-xl border border-[#D9E4E1] bg-white">
          {list.map((p) => (
            <li key={p.id}>
              <button type="button" className="flex w-full items-center justify-between gap-4 p-4 text-left hover:bg-[#F6F9F8]" onClick={() => setUserId(p.id)}>
                <span className="min-w-0"><span className="block font-semibold text-[#106E5B]">{p.name}</span><span className="block break-words text-sm text-[#5D7086]">{describe(p)}</span></span>
                {p.exceptions !== undefined && <span className="shrink-0 text-sm text-[#5D7086]">{plural(p.exceptions, "exception")}</span>}
              </button>
            </li>
          ))}
        </ul>
      ) : <p className="rounded-xl border border-[#D9E4E1] bg-white p-8 text-center text-sm text-[#5D7086]">{searching ? (found.isLoading ? "Searching…" : "No one matches.") : "Nobody has an exception. Search for a person to add one."}</p>}
    </div>
  );
}

const WHY: Record<AccessSource, string> = { superadmin: "Super admin", person: "Exception", "officials-page": "Ticked on the Officials page", seat: "NGA delegate", position: "Set for their type", standard: "Standard", expired: "Term has ended" };

function PersonAccess({ userId, data, setUnsaved, onBack }: { userId: number; data: Overview; setUnsaved: (on: boolean) => void; onBack: () => void }) {
  const utils = trpc.useUtils();
  const query = trpc.modulePermissions.person.useQuery({ userId });
  const save = trpc.modulePermissions.savePerson.useMutation({
    onSuccess: async () => { await utils.modulePermissions.invalidate(); toast.success("Saved."); },
    onError: (e) => toast.error(e.message),
  });
  const d = query.data;
  return (
    <div className="space-y-4">
      <Button variant="outline" size="sm" onClick={onBack}>Back to the list</Button>
      {query.error && <p role="alert" className="text-sm text-red-700">{query.error.message}</p>}
      {query.isLoading && <div className="h-64 animate-pulse rounded-xl bg-white" />}
      {d && (
        <>
          <div><h2 className="text-lg font-bold text-[#1B355E]">{d.person.name}</h2><p className="text-sm text-[#5D7086]">{describe(d.person)}</p></div>
          {d.full ? <p className="text-sm text-[#1B355E]">{d.person.role === "superadmin" ? "The super admin" : "The President"} always has full access.</p> : (
            <>
              {d.ended && <p className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-2 text-sm text-amber-900">This official's term has ended, so the official pages are closed to them whatever is set here.</p>}
              <AccessEditor key={userId} official={d.official} modules={data.modules} saved={d.exceptions} keepEqual
                usual={(area) => ({ level: d.usual[area].level, why: WHY[d.usual[area].source] })}
                busy={save.isPending} setUnsaved={setUnsaved} onSave={(levels) => save.mutate({ userId, levels })} />
            </>
          )}
        </>
      )}
    </div>
  );
}

/** One row per area with its four levels. Nothing changes until Save. */
function AccessEditor({ official, modules, saved, usual, keepEqual = false, busy, setUnsaved, onSave }: {
  official: boolean;
  modules: Overview["modules"];
  saved: Levels;
  /** No level when the people in it differ. */
  usual: (area: string) => { level: AccessLevel | null; why: string };
  /** An exception equal to the usual level still counts, because the usual level can change later. */
  keepEqual?: boolean;
  busy: boolean;
  setUnsaved: (on: boolean) => void;
  onSave: (levels: Levels) => void;
}) {
  const [draft, setDraft] = useState<Levels>(saved);
  useEffect(() => setDraft(saved), [saved]);
  const areas = areasFor(official);
  const changes = useMemo(() => areas.filter((a) => draft[a.id] !== saved[a.id]).length, [areas, draft, saved]);
  useEffect(() => setUnsaved(changes > 0), [changes, setUnsaved]);
  const meaning = MEANING[official ? "official" : "member"];

  const choose = (area: AccessArea, level: AccessLevel | null) => setDraft((d) => {
    const { [area.id]: _old, ...rest } = d;
    return level === null || (!keepEqual && level === usual(area.id).level) ? rest : { ...rest, [area.id]: level };
  });

  return (
    <div className="space-y-4">
      <dl className="grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
        {ACCESS_LEVELS.map((l) => <div key={l}><dt className="inline font-semibold text-[#1B355E]">{ACCESS_LABELS[l]}: </dt><dd className="inline text-[#5D7086]">{meaning[l]}</dd></div>)}
      </dl>
      <ul className="divide-y divide-[#E7EFEC] rounded-xl border border-[#D9E4E1] bg-white">
        {areas.map((area) => {
          const normal = usual(area.id);
          const own = draft[area.id];
          const level = own ?? normal.level;
          const closed = !modules.find((m) => m.id === area.module)?.enabled;
          return (
            <li key={area.id} className={`flex flex-col gap-3 p-4 lg:flex-row lg:items-center lg:justify-between ${own ? "bg-[#F3FAF7]" : ""}`}>
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-[#1B355E]">{area.label}{closed && <span className="ml-2 rounded-full bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-700">Module closed</span>}</h3>
                <p className="text-sm text-[#5D7086]">{area.description}</p>
                <p className="text-xs text-[#5D7086]">
                  {own ? <>{keepEqual ? "Exception" : "Changed"}. {normal.level ? `${normal.why === "Same as active members" ? "Active members have" : `${normal.why} is`} ${ACCESS_LABELS[normal.level]}.` : ""} <button type="button" className="font-semibold text-[#106E5B] underline" aria-label={`Reset ${area.label}`} onClick={() => choose(area, null)}>Reset</button></> : normal.why}
                </p>
              </div>
              <div role="radiogroup" aria-label={area.label} className="grid shrink-0 grid-cols-4 rounded-lg border border-[#CBD8D4] bg-white p-0.5 lg:w-96">
                {ACCESS_LEVELS.map((l) => (
                  <label key={l} className={`cursor-pointer rounded-md px-1 py-1.5 text-center text-xs font-semibold has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-[#138A73] sm:text-sm ${l === level ? (l === "none" ? "bg-slate-600 text-white" : "bg-[#138A73] text-white") : "text-[#3D5268] hover:bg-[#F0F5F3]"}`}>
                    <input type="radio" name={`access-${area.id}`} className="sr-only" checked={l === level} onChange={() => choose(area, l)} />
                    {ACCESS_LABELS[l]}
                  </label>
                ))}
              </div>
            </li>
          );
        })}
      </ul>
      <div className="sticky bottom-3 flex flex-wrap items-center gap-2 rounded-xl border border-[#D9E4E1] bg-white p-3 shadow-sm">
        <p className="mr-auto text-sm text-[#5D7086]">{changes ? `${plural(changes, "unsaved change")}` : "Everything is saved."}</p>
        {Object.keys(draft).length > 0 && <Button variant="ghost" disabled={busy} onClick={() => setDraft({})}>Reset all</Button>}
        {changes > 0 && <Button variant="outline" disabled={busy} onClick={() => setDraft(saved)}>Discard</Button>}
        <Button className="bg-[#138A73] text-white hover:bg-[#106E5B]" disabled={!changes || busy} onClick={() => onSave(draft)}>{busy ? "Saving…" : "Save"}</Button>
      </div>
    </div>
  );
}
