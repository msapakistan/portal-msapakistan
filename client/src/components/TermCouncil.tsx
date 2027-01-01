/** Term and council choices shared by the lists, so each list filters and sorts the same way. */
import { termKey } from "@shared/councilPosts";

export const lcName = (council: string) => council.replace(/^MSA-Pakistan (.+) LC$/, "$1");
/** Newest first; 2026/27 and 2026-27 are one term. */
export const termsOf = (values: Array<string | null | undefined>): string[] => Array.from(new Set(values.filter((v): v is string => Boolean(v)).map(termKey))).sort((a, b) => b.localeCompare(a));
export const councilsOf = (values: string[]): string[] => Array.from(new Set(values.filter(Boolean))).sort((a, b) => lcName(a).localeCompare(lcName(b)));
export const inTerm = (term: string | null | undefined, wanted: string) => !wanted || (Boolean(term) && termKey(term!) === wanted);

export const filterSelect = "h-9 w-[calc(50%-0.25rem)] rounded-md border border-input bg-white px-2 text-sm text-[#1B355E] sm:w-auto sm:max-w-52";
/** The first option stands for no filter, unless `all` is null. */
export function Choose({ label, all, value, onChange, options }: { label: string; all: string | null; value: string; onChange: (v: string) => void; options: Array<[string, string]> }) {
  return (
    <select aria-label={label} className={filterSelect} value={value} onChange={(e) => onChange(e.target.value)}>
      {all !== null && <option value="">{all}</option>}
      {options.map(([v, text]) => <option key={v} value={v}>{text}</option>)}
    </select>
  );
}
export const TermSelect = ({ terms, value, onChange }: { terms: string[]; value: string; onChange: (v: string) => void }) => <Choose label="Term" all="All terms" value={value} onChange={onChange} options={terms.map((t) => [t, t])} />;
export const CouncilSelect = ({ councils, value, onChange }: { councils: string[]; value: string; onChange: (v: string) => void }) => <Choose label="Local council" all="All councils" value={value} onChange={onChange} options={councils.map((c) => [c, lcName(c)])} />;

/** Sort by council, then by the order the list already has. */
export const byCouncil = <T,>(rows: T[], council: (row: T) => string | null | undefined): T[] => [...rows].sort((a, b) => Number(!council(a)) - Number(!council(b)) || lcName(council(a) ?? "").localeCompare(lcName(council(b) ?? "")));
