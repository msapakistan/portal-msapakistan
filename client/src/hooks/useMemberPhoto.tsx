import { useRef, useState } from "react";
import { toast } from "sonner";
import PhotoCropper from "@/components/PhotoCropper";
import { trpc } from "@/lib/trpc";

/**
 * The signed-in member's photo: one photo for their profile and their card.
 * Render `dialogs` once; `choose` opens the file picker, then the crop window.
 */
export function useMemberPhoto(photoUrl: string) {
  const utils = trpc.useUtils();
  const inputRef = useRef<HTMLInputElement>(null);
  const [cropping, setCropping] = useState<File | string | null>(null);
  const setPhoto = trpc.member.card.setPhoto.useMutation({
    onSuccess: (result, vars) => {
      if (!vars.dataUrl) toast.success("Photo removed.");
      else if (result.card?.issued)
        toast.success("Photo saved. Your card will show it once the National Office approves.");
      else toast.success("Photo saved on your profile and card.");
      setCropping(null);
      void utils.auth.me.invalidate();
      void utils.member.portalProfile.invalidate();
      void utils.member.card.get.invalidate();
    },
    onError: (err) => toast.error(err.message),
  });

  const pick = (file: File | undefined) => {
    if (!file) return;
    if (!file.type.startsWith("image/")) return void toast.error("Please choose a photo (JPEG or PNG).");
    if (file.size > 15_000_000) return void toast.error("That photo is over 15 MB. Please choose a smaller one.");
    setCropping(file);
  };

  return {
    busy: setPhoto.isPending,
    choose: () => inputRef.current?.click(),
    crop: () => setCropping(photoUrl),
    remove: () => setPhoto.mutate({ dataUrl: null }),
    dialogs: (
      <>
        <input
          ref={inputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          className="hidden"
          aria-label="Choose your photo"
          onChange={(e) => {
            pick(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
        <PhotoCropper
          source={cropping}
          saving={setPhoto.isPending}
          onClose={() => setCropping(null)}
          onSave={(dataUrl) => setPhoto.mutate({ dataUrl })}
        />
      </>
    ),
  };
}
