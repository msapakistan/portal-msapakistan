import { Download, Loader2 } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import LetterPreview from "@/components/LetterPreview";
import { PageHeader } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { download, readDataUrl } from "@/lib/letterFiles";

/** The member's own letter, made fresh from the saved design each time. */
export default function MembershipLetter() {
  const letter = useQuery({
    queryKey: ["membership-letter"],
    queryFn: async () => {
      const res = await fetch("/api/letter-pdf?inline=1", { credentials: "same-origin" });
      if (!res.headers.get("content-type")?.includes("application/pdf")) {
        // These replies are written for the member; anything else is a fault.
        const known = [404, 409, 429].includes(res.status);
        throw new Error(known ? await res.text() : "Your letter could not be opened. Please try again.");
      }
      const url = await readDataUrl(await res.blob());
      return url.slice(url.indexOf(",") + 1);
    },
    retry: false,
    refetchOnWindowFocus: false,
    staleTime: 0,
    gcTime: 0,
  });

  return (
    <div className="msap-page min-h-screen p-4 md:p-8">
      <div className="mx-auto max-w-3xl space-y-6">
        <PageHeader
          label="Your membership"
          title="Membership Letter"
          description="Official letter confirming your MSAP membership."
          action={
            <Button
              className="bg-[#106E5B] text-white hover:bg-[#0E5D4D]"
              disabled={!letter.data}
              onClick={() =>
                letter.data &&
                download(
                  Uint8Array.from(atob(letter.data), c => c.charCodeAt(0)),
                  "application/pdf",
                  "MSAP-Membership-Letter.pdf"
                )
              }
            >
              <Download className="mr-1.5 h-4 w-4" aria-hidden /> Download PDF
            </Button>
          }
        />
        {letter.isPending ? (
          <p
            className="flex items-center justify-center gap-2 rounded-xl border border-[#D9E4E1] bg-white py-20 text-sm text-[#5D7086]"
            role="status"
          >
            <Loader2 className="h-5 w-5 animate-spin" aria-hidden /> Preparing your letter
          </p>
        ) : letter.error ? (
          <div className="rounded-xl border border-[#D9E4E1] bg-white p-8 text-center text-sm text-[#5D7086]" role="alert">
            <p>{letter.error.message}</p>
            <Button variant="outline" className="mt-4" onClick={() => letter.refetch()}>
              Try again
            </Button>
          </div>
        ) : (
          <LetterPreview pdf={letter.data} busy={false} />
        )}
      </div>
    </div>
  );
}
