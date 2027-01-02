import { Link } from "wouter";
import { BylawsBook } from "@/components/BylawsBook";
import { MSAPLogo } from "@/components/MSAPLogo";
import { PageHeader } from "@/components/PageHeader";

/** The Constitution and Bylaws, inside the member and official portals. */
export default function Bylaws() {
  return <div className="mx-auto max-w-6xl space-y-5 px-4 py-8 sm:px-6"><PageHeader title="Constitution and Bylaws" description="The text in force today, and every change with its motion and vote." /><BylawsBook /></div>;
}

/** The same for visitors who are not signed in. */
export function PublicBylaws() {
  return (
    <div className="min-h-screen bg-[#F3F8F6]">
      <header className="sticky top-0 z-40 border-b border-[#D9E4E1] bg-white"><div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3 sm:px-6"><Link href="/" aria-label="Home"><MSAPLogo className="h-10 w-auto" /></Link><Link href="/login" className="font-semibold text-[#106E5B] hover:underline">Sign in</Link></div></header>
      <main><Bylaws /></main>
    </div>
  );
}
