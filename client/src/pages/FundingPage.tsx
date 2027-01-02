import { Funding } from "@/components/Funding";
import { PageHeader } from "@/components/PageHeader";

/** Funding requests of officials and councils. */
export default function FundingPage() {
  return <div className="mx-auto max-w-6xl space-y-5 px-4 py-8 sm:px-6"><PageHeader title="Funding requests" description="Up to PKR 5,000 is decided by the VPF, up to PKR 15,000 by the President, and more than that by two thirds of the Executive Board." /><Funding /></div>;
}
