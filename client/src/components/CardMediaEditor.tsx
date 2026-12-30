import { useRef, useState } from "react";
import { trpc } from "@/lib/trpc";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Crop, Upload } from "lucide-react";
import PhotoCropper from "./PhotoCropper";
import SignatureEditor from "./SignatureEditor";

/** National Office: crop a member's card photo, and clean or straighten their signature. */
export default function CardMediaEditor({ member, onClose, onSaved }: { member: { userId: number; name: string } | null; onClose: () => void; onSaved: () => void }) {
  const media = trpc.admin.card.media.useQuery({ userId: member?.userId ?? 0 }, { enabled: member !== null, retry: false });
  const [cropping, setCropping] = useState<File | string | null>(null);
  const [adjusting, setAdjusting] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const save = trpc.admin.card.updateMedia.useMutation({
    onSuccess: () => {
      toast.success("Saved. The member's card now shows it.");
      setCropping(null);
      setAdjusting(false);
      void media.refetch();
      onSaved();
    },
    onError: (e) => toast.error(e.message),
  });
  const close = () => {
    setAdjusting(false);
    setCropping(null);
    onClose();
  };
  if (!member) return null;
  const { photoUrl, signatureUrl } = media.data ?? {};

  return (
    <>
      <Dialog open={cropping === null} onOpenChange={(open) => !open && close()}>
        <DialogContent className="max-h-[95vh] overflow-y-auto sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-[#1B355E]">{member.name || "Member"}: photo and signature</DialogTitle>
            <DialogDescription>Changes apply to the member&apos;s card straight away and are kept in the audit log.</DialogDescription>
          </DialogHeader>
          {media.isLoading ? (
            <p className="py-6 text-center text-sm text-[#66788D]">Loading…</p>
          ) : media.error ? (
            <p className="py-6 text-center text-sm text-red-700">{media.error.message}</p>
          ) : (
            <div className="space-y-5">
              <section className="flex items-center gap-4">
                <div className="h-[100px] w-[80px] shrink-0 overflow-hidden rounded-lg border border-[#D9E4E1] bg-[#E3E8F0]">
                  {photoUrl && <img src={photoUrl} alt="Card photo" className="h-full w-full object-cover" />}
                </div>
                <div className="flex flex-wrap gap-2">
                  {photoUrl && (
                    <Button size="sm" variant="outline" onClick={() => setCropping(photoUrl)}>
                      <Crop className="mr-1.5 h-4 w-4" aria-hidden /> Crop photo
                    </Button>
                  )}
                  <Button size="sm" variant="outline" onClick={() => fileRef.current?.click()}>
                    <Upload className="mr-1.5 h-4 w-4" aria-hidden /> {photoUrl ? "Replace photo" : "Add photo"}
                  </Button>
                  <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={(e) => {
                    setCropping(e.target.files?.[0] ?? null);
                    e.target.value = "";
                  }} />
                </div>
              </section>
              <section>
                <h3 className="mb-2 text-sm font-semibold text-[#1B355E]">Signature</h3>
                {!signatureUrl ? (
                  <p className="text-sm text-[#66788D]">The member hasn&apos;t added a signature yet.</p>
                ) : adjusting ? (
                  <SignatureEditor initial={signatureUrl} submitLabel="Save signature" saving={save.isPending} onCancel={() => setAdjusting(false)} onSave={(signature) => save.mutate({ userId: member.userId, signature })} />
                ) : (
                  <div className="flex items-center gap-4">
                    <div className="flex h-20 flex-1 items-center justify-center rounded-lg border border-[#D9E4E1] bg-white p-2">
                      <img src={signatureUrl} alt="Member's signature" className="max-h-full max-w-full object-contain" />
                    </div>
                    <Button size="sm" variant="outline" onClick={() => setAdjusting(true)}>Clean and straighten</Button>
                  </div>
                )}
              </section>
            </div>
          )}
        </DialogContent>
      </Dialog>
      <PhotoCropper source={cropping} saving={save.isPending} onClose={() => setCropping(null)} onSave={(photo) => save.mutate({ userId: member.userId, photo })} />
    </>
  );
}
