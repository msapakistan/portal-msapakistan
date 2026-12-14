import { ShieldAlert } from "lucide-react";
import { useLocation } from "wouter";
import { Button } from "@/components/ui/button";

/**
 * Shown when an official opens a page they have no access to. Replaces the
 * old silent bounce to /official, which looked like a broken link.
 */
export function AccessDenied({
  title = "You don't have access to this page",
  description = "Your role doesn't include this module. Ask the Super Admin to grant access if you need it.",
}: {
  title?: string;
  description?: string;
}) {
  const [, navigate] = useLocation();
  return (
    <div className="msap-page flex min-h-[60vh] items-center justify-center p-6">
      <div role="alert" className="max-w-md rounded-2xl border border-[#D9E4E1] bg-white p-8 text-center shadow-sm">
        <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-[#FDF2E9] text-[#B45309]">
          <ShieldAlert size={24} aria-hidden="true" />
        </div>
        <h1 className="text-xl font-bold text-[#1B355E]">{title}</h1>
        <p className="mt-2 text-sm leading-6 text-[#52657E]">{description}</p>
        <Button className="mt-6" onClick={() => navigate("/official")}>
          Back to Official Home
        </Button>
      </div>
    </div>
  );
}

export default AccessDenied;
