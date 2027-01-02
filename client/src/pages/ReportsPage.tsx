import { Reports } from "@/components/Reports";
import { PageHeader } from "@/components/PageHeader";

/** Reports that officials and councils hand in under the bylaws. */
export default function ReportsPage() {
  return <div className="mx-auto max-w-6xl space-y-5 px-4 py-8 sm:px-6"><PageHeader title="Reports" description="The reports the bylaws ask for, with their deadlines. Once handed in, every official can read them." /><Reports /></div>;
}
