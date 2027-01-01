import { useState } from "react";
import { COUNCIL_POSITIONS, NATIONAL_POSITIONS, termChoices } from "@shared/positionChoices";
import { NATIONAL_GROUPS, type NationalGroup } from "@shared/nationalOfficials";
import { Input } from "@/components/ui/input";

type Group = { label: string; options: Array<[value: string, text: string]> };
const OTHER = "\u0000other";
const selectClass = "h-9 w-full min-w-0 rounded-md border border-input bg-white px-2 text-sm disabled:opacity-60";
type Common = { id?: string; label?: string; disabled?: boolean; className?: string };

/** A list with a last choice that lets the person type something the list doesn't have. A saved value outside the list stays selectable. */
export function PickOrType({ value, onPick, groups, other, empty, id, label, disabled, className = "", maxLength = 150 }: Common & { value: string; onPick: (value: string, group: string | null) => void; groups: Group[]; other: string; empty: string; maxLength?: number }) {
  const [typing, setTyping] = useState(false), [group, setGroup] = useState<string | null>(null);
  // Two groups can share a name, such as President, so the group is part of the choice.
  const at = groups.findIndex((g) => (group === null || g.label === group) && g.options.some(([v]) => v === value)), found = at >= 0 ? at : groups.findIndex((g) => g.options.some(([v]) => v === value));
  const shown = typing ? OTHER : !value ? "" : found >= 0 ? `${found}|${value}` : value;
  return (
    <div className={`space-y-2 ${className}`}>
      <select id={id} aria-label={label} disabled={disabled} className={selectClass} value={shown} onChange={(e) => {
        const v = e.target.value, cut = v.indexOf("|"), g = groups[Number(v.slice(0, cut))];
        setTyping(v === OTHER);
        if (v === OTHER || !v) { setGroup(null); return onPick("", null); }
        setGroup(g?.label ?? null);
        onPick(v.slice(cut + 1), g?.label ?? null);
      }}>
        <option value="">{empty}</option>
        {value && found < 0 && !typing && <option value={value}>{value}</option>}
        {groups.map((g, i) => <optgroup key={g.label} label={g.label}>{g.options.map(([v, text]) => <option key={v} value={`${i}|${v}`}>{text}</option>)}</optgroup>)}
        <option value={OTHER}>{other}</option>
      </select>
      {typing && <Input autoFocus aria-label={other} maxLength={maxLength} className="bg-white" value={value} onChange={(e) => onPick(e.target.value, null)} />}
    </div>
  );
}

const same = (list: readonly string[]): Group["options"] => list.map((v) => [v, v]);
const nationalGroups = (only?: NationalGroup): Group[] => Object.entries(NATIONAL_POSITIONS).filter(([g]) => !only || only === "Other" || g === only).map(([g, list]) => ({ label: `National ${g}`, options: same(list) }));
const LOCAL = "Local council";

/** `scope` narrows the list to national or council positions. `onPick` also tells which body the position belongs to. */
export function PositionPick({ value, onPick, scope, group, ...rest }: Common & { value: string; onPick: (position: string, body: NationalGroup | "council" | null) => void; scope?: "national" | "council"; group?: NationalGroup }) {
  const groups = [...(scope !== "council" ? nationalGroups(group) : []), ...(scope !== "national" ? [{ label: LOCAL, options: same(COUNCIL_POSITIONS) }] : [])];
  return <PickOrType {...rest} value={value} groups={groups} empty="Choose a position" other="Another position" onPick={(v, g) => onPick(v, g === LOCAL ? "council" : ((g?.replace("National ", "") as NationalGroup | undefined) ?? null))} />;
}

/** The national bodies and every council. */
export function BodyPick({ councils, ...rest }: Common & { value: string; onPick: (body: string) => void; councils: string[] }) {
  return <PickOrType {...rest} maxLength={255} groups={[{ label: "National", options: same(NATIONAL_GROUPS.map((g) => (g === "Other" ? "National" : g))) }, { label: "Local councils", options: same(councils) }]} empty="Choose a body" other="Another body" />;
}

export const TermPick = (p: Common & { value: string; onPick: (term: string) => void }) => <PickOrType {...p} maxLength={20} value={p.value.replace("/", "-")} groups={[{ label: "Terms", options: same(termChoices()) }]} empty="Choose a term" other="Another term" />;
