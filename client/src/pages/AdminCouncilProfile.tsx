import { useState, type ReactNode } from "react";
import { Link, useParams } from "wouter";
import { ArrowLeft, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import type { inferRouterOutputs } from "@trpc/server";
import { COUNCIL_EVENTS, COUNCIL_STATUS, councilProfileSchema, showPartialDate, UPGRADES, type CouncilEvent, type CouncilProfile, type CouncilStatus } from "@shared/councilProfile";
import type { AppRouter } from "../../../server/routers";
import { useAuth } from "@/_core/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { trpc } from "@/lib/trpc";

type Overview = inferRouterOutputs<AppRouter>["admin"]["councils"]["profile"];
type Official = { name: string; position: string };

const TONE: Record<CouncilStatus, string> = {
  permanent: "bg-emerald-100 text-emerald-800",
  temporary: "bg-sky-100 text-sky-800",
  candidate: "bg-amber-100 text-amber-800",
  coordinator: "bg-slate-100 text-slate-700",
  suspended: "bg-red-100 text-red-800",
  closed: "bg-red-100 text-red-800",
};
const keysOf = <T extends object>(o: T) => Object.keys(o) as Array<keyof T & string>;
const selectClass = "h-9 w-full rounded-md border border-input bg-white px-2 text-sm";
const sameTerm = (a: string, b: string) => a.replace("/", "-") === b.replace("/", "-");

/** One local council: its status, key dates, officials of every term and history. */
export default function AdminCouncilProfile() {
  const { name = "" } = useParams<{ name: string }>();
  const { user } = useAuth();
  const query = trpc.admin.councils.profile.useQuery({ name }, { retry: false });
  const [editing, setEditing] = useState(false);
  const d = query.data;
  return (
    <div className="space-y-5 py-6">
      <Link href="/admin/councils" className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#106E5B] hover:underline"><ArrowLeft className="h-4 w-4" aria-hidden /> All local councils</Link>
      {query.error && <p role="alert" className="text-sm text-red-700">{query.error.message}</p>}
      {query.isLoading && <div className="h-64 animate-pulse rounded-xl bg-white" />}
      {d && (editing ? <Editor data={d} onClose={() => setEditing(false)} /> : <Profile data={d} onEdit={user?.role === "superadmin" ? () => setEditing(true) : undefined} />)}
    </div>
  );
}

function Panel({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="rounded-xl border border-[#D9E4E1] bg-white p-5">
      <h2 className="mb-3 text-base font-bold text-[#1B355E]">{title}</h2>
      {children}
    </section>
  );
}

function People({ list }: { list: Official[] }) {
  return (
    <ul className="grid gap-x-6 gap-y-2 sm:grid-cols-2">
      {list.map((o, i) => <li key={i} className="text-sm"><span className="font-semibold text-[#1B355E]">{o.name}</span><span className="block text-[#5D7086]">{o.position}</span></li>)}
    </ul>
  );
}

function Profile({ data: { council, profile, members, firstMember, accounts, term }, onEdit }: { data: Overview; onEdit?: () => void }) {
  const established = profile.history.find((h) => h.event === "established");
  const upgrades = profile.history.filter((h) => UPGRADES.includes(h.event));
  const last = upgrades[upgrades.length - 1];
  const key = (o: Official) => o.name.trim().toLowerCase();
  const listed = profile.officials.filter((o) => sameTerm(o.term, term));
  const current = [...accounts, ...listed.filter((o) => !accounts.some((a) => key(a) === key(o)))];
  const pastTerms = Array.from(new Set(profile.officials.filter((o) => !sameTerm(o.term, term)).map((o) => o.term))).sort().reverse();
  const facts: Array<[string, string, string?]> = [
    ["First member joined", firstMember ? showPartialDate(firstMember.on) : "Not recorded", firstMember?.name],
    ["Established", established ? showPartialDate(established.on) : "Not recorded", established?.note],
    ["Last upgraded", last ? showPartialDate(last.on) : "Not recorded", last && [COUNCIL_EVENTS[last.event], last.note].filter(Boolean).join(". ")],
    ["Members in the portal", String(members)],
  ];
  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-bold text-[#1B355E]">{council.name}</h1>
            <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${profile.status ? TONE[profile.status] : "bg-slate-100 text-slate-700"}`}>{profile.status ? COUNCIL_STATUS[profile.status] : "Status not recorded"}</span>
          </div>
          <p className="text-sm text-[#5D7086]">{[council.institute, council.institute.includes(profile.city) ? "" : profile.city, profile.province].filter(Boolean).join(", ")}</p>
          <p className="text-sm text-[#5D7086]">Code <span className="font-mono font-semibold text-[#1B355E]">{council.code}</span></p>
        </div>
        {onEdit && <Button variant="outline" onClick={onEdit}><Pencil className="mr-1.5 h-4 w-4" aria-hidden /> Edit</Button>}
      </div>

      <dl className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {facts.map(([label, value, note]) => (
          <div key={label} className="rounded-xl border border-[#D9E4E1] bg-white p-4">
            <dt className="text-xs font-semibold text-[#5D7086]">{label}</dt>
            <dd className="mt-1 text-lg font-bold text-[#1B355E]">{value}{note && <span className="mt-0.5 block break-words text-xs font-normal text-[#5D7086]">{note}</span>}</dd>
          </div>
        ))}
      </dl>

      <div className="grid gap-5 xl:grid-cols-2 xl:items-start">
        <div className="space-y-5">
          <Panel title={`Current officials, ${term}`}>
            {current.length ? <People list={current} /> : <p className="text-sm text-[#5D7086]">None recorded for this term yet.</p>}
          </Panel>
          <Panel title="Officials of past terms">
            {pastTerms.length ? (
              <div className="space-y-4">
                {pastTerms.map((t) => <div key={t}><h3 className="mb-1.5 border-b border-[#E7EFEC] pb-1 text-sm font-bold text-[#106E5B]">{t}</h3><People list={profile.officials.filter((o) => o.term === t)} /></div>)}
              </div>
            ) : <p className="text-sm text-[#5D7086]">None recorded yet.</p>}
          </Panel>
        </div>
        <Panel title="History">
          {profile.history.length ? (
            <ol className="space-y-3 border-l-2 border-[#CFE3DD] pl-4">
              {profile.history.map((h, i) => (
                <li key={i} className="text-sm">
                  <span className="block text-xs text-[#5D7086]">{showPartialDate(h.on)}</span>
                  <span className="font-semibold text-[#1B355E]">{h.event === "other" && h.note ? h.note : COUNCIL_EVENTS[h.event]}</span>
                  {h.event !== "other" && h.note && <span className="block text-[#5D7086]">{h.note}</span>}
                </li>
              ))}
            </ol>
          ) : <p className="text-sm text-[#5D7086]">Nothing recorded yet.</p>}
        </Panel>
      </div>
    </>
  );
}

function Editor({ data: { council, profile, term }, onClose }: { data: Overview; onClose: () => void }) {
  const utils = trpc.useUtils();
  const [draft, setDraft] = useState<CouncilProfile>(profile);
  const [first, setFirst] = useState({ on: profile.firstMember?.on ?? "", name: profile.firstMember?.name ?? "" });
  const save = trpc.admin.councils.saveProfile.useMutation({
    onSuccess: async () => { await utils.admin.councils.invalidate(); toast.success("Saved."); onClose(); },
    onError: (e) => toast.error(e.message),
  });
  const set = (patch: Partial<CouncilProfile>) => setDraft((d) => ({ ...d, ...patch }));
  const setEvent = (i: number, patch: Partial<CouncilProfile["history"][number]>) => set({ history: draft.history.map((h, n) => (n === i ? { ...h, ...patch } : h)) });
  const setOfficial = (i: number, patch: Partial<CouncilProfile["officials"][number]>) => set({ officials: draft.officials.map((o, n) => (n === i ? { ...o, ...patch } : o)) });
  const remove = (label: string, onClick: () => void) => <Button type="button" size="icon" variant="ghost" aria-label={label} onClick={onClick}><Trash2 className="h-4 w-4 text-red-700" /></Button>;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const checked = councilProfileSchema.safeParse({ ...draft, firstMember: first.on.trim() || first.name.trim() ? { on: first.on.trim(), name: first.name } : null });
    if (!checked.success) return void toast.error(checked.error.issues[0].message);
    save.mutate({ short: council.short, profile: checked.data });
  };

  return (
    <form onSubmit={submit} className="space-y-5">
      <h1 className="text-2xl font-bold text-[#1B355E]">Edit {council.name}</h1>
      <Panel title="Status">
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="space-y-1"><Label htmlFor="c-status">Status</Label>
            <select id="c-status" className={selectClass} value={draft.status ?? ""} onChange={(e) => set({ status: (e.target.value || null) as CouncilStatus | null })}>
              <option value="">Not recorded</option>
              {keysOf(COUNCIL_STATUS).map((s) => <option key={s} value={s}>{COUNCIL_STATUS[s]}</option>)}
            </select></div>
          <div className="space-y-1"><Label htmlFor="c-city">City</Label><Input id="c-city" value={draft.city} onChange={(e) => set({ city: e.target.value })} /></div>
          <div className="space-y-1"><Label htmlFor="c-province">Province</Label><Input id="c-province" value={draft.province} onChange={(e) => set({ province: e.target.value })} /></div>
          <div className="space-y-1"><Label htmlFor="c-first">First member joined on</Label><Input id="c-first" placeholder="2023-05-12" value={first.on} onChange={(e) => setFirst({ ...first, on: e.target.value })} /></div>
          <div className="space-y-1 sm:col-span-2"><Label htmlFor="c-first-name">First member</Label><Input id="c-first-name" value={first.name} onChange={(e) => setFirst({ ...first, name: e.target.value })} /></div>
        </div>
      </Panel>
      <Panel title="Dates and history">
        <p className="mb-3 text-sm text-[#5D7086]">A council is established on the day its first coordinator or president is appointed. Write dates like 2023-05-12, or 2023-05 when you only know the month.</p>
        <ul className="space-y-2">
          {draft.history.map((h, i) => (
            <li key={i} className="grid grid-cols-[1fr_2.25rem] gap-2 border-b border-[#E7EFEC] pb-2 sm:grid-cols-[13rem_9rem_1fr_2.25rem]">
              <select aria-label={`Event ${i + 1}`} className={selectClass} value={h.event} onChange={(e) => setEvent(i, { event: e.target.value as CouncilEvent })}>{keysOf(COUNCIL_EVENTS).map((k) => <option key={k} value={k}>{COUNCIL_EVENTS[k]}</option>)}</select>
              <Input aria-label={`Date of event ${i + 1}`} className="col-start-1 sm:col-start-auto" placeholder="2023-05-12" value={h.on ?? ""} onChange={(e) => setEvent(i, { on: e.target.value.trim() || null })} />
              <Input aria-label={`Note on event ${i + 1}`} className="col-start-1 sm:col-start-auto" placeholder="Note" value={h.note} onChange={(e) => setEvent(i, { note: e.target.value })} />
              {remove(`Remove event ${i + 1}`, () => set({ history: draft.history.filter((_, n) => n !== i) }))}
            </li>
          ))}
        </ul>
        <Button type="button" size="sm" variant="outline" className="mt-3" onClick={() => set({ history: [...draft.history, { event: "established", on: null, note: "" }] })}><Plus className="mr-1.5 h-4 w-4" aria-hidden /> Add a date</Button>
      </Panel>
      <Panel title="Officials">
        <ul className="space-y-2">
          {draft.officials.map((o, i) => (
            <li key={i} className="grid grid-cols-[1fr_2.25rem] gap-2 border-b border-[#E7EFEC] pb-2 sm:grid-cols-[7rem_1fr_1fr_2.25rem]">
              <Input aria-label={`Term of official ${i + 1}`} placeholder={term} value={o.term} onChange={(e) => setOfficial(i, { term: e.target.value })} />
              <Input aria-label={`Name of official ${i + 1}`} className="col-start-1 sm:col-start-auto" placeholder="Name" value={o.name} onChange={(e) => setOfficial(i, { name: e.target.value })} />
              <Input aria-label={`Position of official ${i + 1}`} className="col-start-1 sm:col-start-auto" placeholder="Position" value={o.position} onChange={(e) => setOfficial(i, { position: e.target.value })} />
              {remove(`Remove official ${i + 1}`, () => set({ officials: draft.officials.filter((_, n) => n !== i) }))}
            </li>
          ))}
        </ul>
        <Button type="button" size="sm" variant="outline" className="mt-3" onClick={() => set({ officials: [...draft.officials, { term, name: "", position: "" }] })}><Plus className="mr-1.5 h-4 w-4" aria-hidden /> Add an official</Button>
      </Panel>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
        <Button type="submit" disabled={save.isPending} className="bg-[#138A73] text-white hover:bg-[#106E5B]">{save.isPending ? "Saving…" : "Save"}</Button>
      </div>
    </form>
  );
}
