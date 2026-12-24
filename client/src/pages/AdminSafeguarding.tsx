import { trpc } from "@/lib/trpc";
import { PageHeader } from "@/components/PageHeader";
import { Loader2 } from "lucide-react";
import { ReportConcern } from "@/components/safeguarding/ReportConcern";
import { SafeguardingCases } from "@/components/safeguarding/SafeguardingCases";

/**
 * Safeguarding in the Official Portal. The VPI, the Supervising Council and
 * COCC members get the case desk; every other official can report a concern.
 */
export default function AdminSafeguarding() {
  const role = trpc.admin.safeguarding.role.useQuery();
  if (role.isLoading) return <Loader2 className="h-6 w-6 animate-spin text-[#138A73]" />;
  const desk = role.data?.canOpenAny;
  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <PageHeader
        label="Confidential"
        title="Safeguarding"
        description={
          desk
            ? "Reports of harassment, bullying, discrimination or abuse. The VPI and Supervising Council receive them, the Code of Conduct Committee investigates, and the Supervising Council decides."
            : "Report harassment, bullying, discrimination or abuse. Your report goes to the VPI and the Supervising Council only."
        }
      />
      {desk ? (
        <>
          <SafeguardingCases />
          <details className="rounded-xl border border-[#D9E4E1] bg-white p-4">
            <summary className="cursor-pointer text-sm font-semibold text-[#1B355E]">Report a concern yourself</summary>
            <div className="mt-4">
              <ReportConcern />
            </div>
          </details>
        </>
      ) : (
        <ReportConcern />
      )}
    </div>
  );
}
