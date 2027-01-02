import { PlenarySlides } from "@/components/council/PlenarySlides";

/** The same page for members and officials on the plenary team. */
export default function PlenaryPresentation() {
  return (
    <div className="mx-auto max-w-5xl space-y-4">
      <h1 className="text-2xl font-bold text-[#1B355E]">Plenary Presentation</h1>
      <PlenarySlides />
    </div>
  );
}
