import { Link } from "wouter";
import { PageHeader } from "@/components/PageHeader";
import { RecordSections } from "@/components/MemberRecord";
import { Button } from "@/components/ui/button";
import { trpc } from "@/lib/trpc";

/** Everything MSA-Pakistan has on record for the signed-in member. */
export default function MyRecord() {
  const utils = trpc.useUtils();
  const query = trpc.member.record.get.useQuery();
  return (
    <div className="mx-auto max-w-3xl space-y-6 px-4 py-8">
      <PageHeader title="My Record" description="Your certificates, achievements, positions and activities, and any case about you."
        action={<Button asChild className="bg-[#138A73] text-white hover:bg-[#106E5B]"><Link href="/cv-maker">Use it in your CV</Link></Button>} />
      {query.error && <p role="alert" className="text-sm text-red-700">{query.error.message}</p>}
      {query.isLoading && <div className="h-64 animate-pulse rounded-xl bg-white" />}
      {query.data && (
        <div className="space-y-5 rounded-xl border border-[#D9E4E1] bg-white px-5 pb-6 pt-1 [&>section:first-child]:border-t-0">
          <RecordSections own record={query.data} openFile={(entryId) => utils.member.record.file.fetch({ entryId })} caseHref={(id) => `/notices#notice-${id}`} />
        </div>
      )}
      <p className="text-sm text-[#5D7086]">Something missing or wrong? Ask the National Office through <Link href="/help" className="font-semibold text-[#106E5B] underline">Get help</Link>. Only you, your council&apos;s board and national officials can see this page; cases are seen only by you, the President, the Supervising Council and the Judging Panel.</p>
    </div>
  );
}
