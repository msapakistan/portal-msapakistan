import { Departures } from "@/components/Departures";

/** The same page for members and officials; each sees only their own cases and those they decide. */
export default function DeparturesPage() {
  return (
    <div className="mx-auto max-w-5xl space-y-5 px-4 py-6 sm:px-6">
      <div><h1 className="text-2xl font-bold text-[#1B355E]">Resignations and removals</h1><p className="max-w-2xl text-sm text-[#5D7086]">How an official leaves office before the end of the term, in the steps of the bylaws. Every decision is kept here.</p></div>
      <Departures />
    </div>
  );
}
