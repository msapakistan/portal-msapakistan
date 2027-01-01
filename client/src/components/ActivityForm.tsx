import { useState, type ComponentProps } from "react";
import { X } from "lucide-react";
import { toast } from "sonner";
import type { inferRouterOutputs } from "@trpc/server";
import { ACTIVITY_LEVELS, ACTIVITY_MODES, ACTIVITY_STATUSES, ACTIVITY_TYPES, activityDetails, activityInput, COMMITTEE_IDS, COMMITTEES, type ActivityInput } from "@shared/activities";
import type { AppRouter } from "../../../server/routers";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { trpc } from "@/lib/trpc";

export type ActivityRow = inferRouterOutputs<AppRouter>["admin"]["activities"]["list"][number];
export const words = (value: string | null | undefined) => (value ?? "").replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());
export const typeLabel = (type: string) => (ACTIVITY_TYPES as Record<string, string>)[type] ?? words(type);
const selectClass = "h-9 w-full rounded-md border border-input bg-white px-2 text-sm";
const day = (d: Date | null | undefined) => (d ? new Date(d).toISOString().slice(0, 10) : null);

const blank: ActivityInput = {
  title: "", description: "", type: "activity", status: "draft", activityLevel: "local", standingCommittee: null, startDate: null, endDate: null,
  monthOnly: false, venue: "", city: "", mode: "in_person", maxParticipants: null, budget: null, localCouncils: [], sdgs: [], nga: false,
};
const fromRow = (a: ActivityRow): ActivityInput => ({
  title: a.title, description: a.description ?? "", type: a.type, status: a.status, activityLevel: a.activityLevel ?? "local",
  standingCommittee: COMMITTEE_IDS.find((c) => c === a.standingCommittee) ?? null, startDate: day(a.startDate), endDate: day(a.endDate),
  venue: a.venue ?? "", city: a.city ?? "", mode: a.mode ?? "in_person", maxParticipants: a.maxParticipants, budget: a.budget, ...activityDetails(a.metadata),
});

/** Add one activity, or change one. */
export function ActivityForm({ activity, onClose }: { activity: ActivityRow | null; onClose: () => void }) {
  const utils = trpc.useUtils();
  const councils = trpc.admin.councils.list.useQuery();
  const [draft, setDraft] = useState<ActivityInput>(() => (activity ? fromRow(activity) : blank));
  const [sdgs, setSdgs] = useState(draft.sdgs.join(", "));
  const done = { onSuccess: () => { toast.success("Saved."); void utils.admin.activities.invalidate(); onClose(); }, onError: (e: { message: string }) => toast.error(e.message) };
  const create = trpc.admin.activities.create.useMutation(done);
  const update = trpc.admin.activities.update.useMutation(done);
  const busy = create.isPending || update.isPending;
  const set = (patch: Partial<ActivityInput>) => setDraft((d) => ({ ...d, ...patch }));

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const numbers = sdgs.split(/[,\s]+/).filter(Boolean).map(Number);
    if (numbers.some((n) => !Number.isInteger(n) || n < 1 || n > 17)) return void toast.error("SDGs are numbers from 1 to 17, like 3, 5.");
    const checked = activityInput.safeParse({ ...draft, endDate: draft.monthOnly ? draft.startDate : draft.endDate, sdgs: Array.from(new Set(numbers)) });
    if (!checked.success) return void toast.error(checked.error.issues[0].message);
    activity ? update.mutate({ id: activity.id, activity: checked.data }) : create.mutate(checked.data);
  };

  const input = (key: "title" | "venue" | "city", label: string, props: ComponentProps<typeof Input> = {}) => (
    <div className="space-y-1"><Label htmlFor={`a-${key}`}>{label}</Label><Input id={`a-${key}`} value={draft[key]} onChange={(e) => set({ [key]: e.target.value })} {...props} /></div>
  );
  const number = (key: "maxParticipants" | "budget", label: string) => (
    <div className="space-y-1"><Label htmlFor={`a-${key}`}>{label}</Label><Input id={`a-${key}`} type="number" min={0} value={draft[key] ?? ""} onChange={(e) => set({ [key]: e.target.value === "" ? null : Number(e.target.value) })} /></div>
  );
  const choose = (key: "type" | "status" | "activityLevel" | "standingCommittee" | "mode", label: string, options: Array<[string, string]>) => (
    <div className="space-y-1"><Label htmlFor={`a-${key}`}>{label}</Label>
      <select id={`a-${key}`} className={selectClass} value={draft[key] ?? ""} onChange={(e) => set({ [key]: e.target.value || null })}>{options.map(([value, text]) => <option key={value} value={value}>{text}</option>)}</select></div>
  );
  const types: Array<[string, string]> = Object.entries(ACTIVITY_TYPES);
  if (!types.some(([t]) => t === draft.type)) types.push([draft.type, typeLabel(draft.type)]);
  const names = councils.data?.map((c) => c.name) ?? [];

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{activity ? "Edit activity" : "Add an activity"}</DialogTitle>
          <DialogDescription>{activity ? "Changes show as soon as you save." : "For a long list, use Bulk Import."}</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          {input("title", "Title", { required: true, maxLength: 255 })}
          <div className="grid gap-4 sm:grid-cols-2">
            {choose("status", "Status", ACTIVITY_STATUSES.map((s) => [s, words(s)]))}
            {choose("activityLevel", "Level", ACTIVITY_LEVELS.map((l) => [l, words(l)]))}
            {choose("type", "Type", types)}
            {choose("standingCommittee", "Standing committee", [["", "None"], ...COMMITTEE_IDS.map((c): [string, string] => [c, `${c}, ${COMMITTEES[c]}`])])}
            <div className="space-y-1"><Label htmlFor="a-start">Start date</Label><Input id="a-start" type="date" value={draft.startDate ?? ""} onChange={(e) => set({ startDate: e.target.value || null })} />
              <label className="flex items-center gap-2 text-sm text-[#5D7086]"><input type="checkbox" checked={draft.monthOnly} onChange={(e) => set({ monthOnly: e.target.checked })} /> Only the month is known</label></div>
            {!draft.monthOnly && <div className="space-y-1"><Label htmlFor="a-end">End date</Label><Input id="a-end" type="date" value={draft.endDate ?? ""} onChange={(e) => set({ endDate: e.target.value || null })} /></div>}
          </div>
          <label className="flex items-center gap-2 text-sm text-[#1B355E]"><input type="checkbox" checked={draft.nga} onChange={(e) => set({ nga: e.target.checked })} /> Part of the National General Assembly. The next Vice President for Members signs its certificates.</label>
          <div className="space-y-1">
            <Label htmlFor="a-council">Local councils</Label>
            {draft.localCouncils.length > 0 && (
              <ul className="flex flex-wrap gap-1.5">
                {draft.localCouncils.map((c) => <li key={c} className="inline-flex items-center gap-1 rounded-full bg-[#E7F4F0] py-0.5 pl-2.5 pr-1 text-sm text-[#106E5B]">{c}<button type="button" aria-label={`Remove ${c}`} className="rounded-full p-1 hover:bg-white" onClick={() => set({ localCouncils: draft.localCouncils.filter((x) => x !== c) })}><X className="h-3.5 w-3.5" aria-hidden /></button></li>)}
              </ul>
            )}
            <select id="a-council" className={selectClass} value="" onChange={(e) => e.target.value && set({ localCouncils: [...draft.localCouncils, e.target.value] })}>
              <option value="">Add a council</option>
              {names.filter((n) => !draft.localCouncils.includes(n)).map((n) => <option key={n}>{n}</option>)}
            </select>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            {input("venue", "Venue", { maxLength: 500 })}
            {input("city", "City", { maxLength: 100 })}
            {choose("mode", "Mode", ACTIVITY_MODES.map((m) => [m, words(m)]))}
            <div className="space-y-1"><Label htmlFor="a-sdgs">SDGs</Label><Input id="a-sdgs" placeholder="3, 5" value={sdgs} onChange={(e) => setSdgs(e.target.value)} /></div>
            {number("maxParticipants", "Participants")}
            {number("budget", "Budget (PKR)")}
          </div>
          <div className="space-y-1"><Label htmlFor="a-description">Description</Label><Textarea id="a-description" rows={4} value={draft.description} onChange={(e) => set({ description: e.target.value })} /></div>
          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
            <Button type="submit" disabled={busy} className="bg-[#138A73] text-white hover:bg-[#106E5B]">{busy ? "Saving…" : "Save"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
