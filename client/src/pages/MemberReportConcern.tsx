import { trpc } from "@/lib/trpc";
import { PageHeader } from "@/components/PageHeader";
import { ReportConcern } from "@/components/safeguarding/ReportConcern";
import { SafeguardingCases } from "@/components/safeguarding/SafeguardingCases";

/** Members report a concern here; members on the COCC also see the reports sent to the committee. */
export default function MemberReportConcern() {
  const role = trpc.admin.safeguarding.role.useQuery();
  return (
    <div className="mx-auto max-w-4xl space-y-8 px-4 py-6 sm:px-6 md:py-10 lg:px-8">
      <PageHeader
        label="Safe space"
        title="Report a concern"
        description="Tell us about harassment, bullying, discrimination or abuse in MSA-Pakistan. Reports are confidential."
      />
      {role.data?.cocc && (
        <section className="space-y-3">
          <h2 className="text-lg font-bold text-[#1B355E]">Code of Conduct Committee: reports to investigate</h2>
          <SafeguardingCases />
        </section>
      )}
      <ReportConcern />
    </div>
  );
}
