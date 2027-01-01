import { Camera, Crop, Loader2, Trash2, Upload } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useMemberPhoto } from "@/hooks/useMemberPhoto";

/** The member's picture (or initials) with a button to add or change it. */
export default function ProfilePhoto({ photoUrl, initials }: { photoUrl: string; initials: string }) {
  const photo = useMemberPhoto(photoUrl);
  const face = (
    <>
      <span className="flex h-full w-full items-center justify-center overflow-hidden rounded-2xl bg-[linear-gradient(135deg,#1B355E,#138A73)] text-2xl font-bold text-white">
        {photoUrl ? <img src={photoUrl} alt="" className="h-full w-full object-cover object-[50%_25%]" /> : initials}
      </span>
      <span className="absolute -bottom-1.5 -right-1.5 flex h-8 w-8 items-center justify-center rounded-full border-2 border-white bg-[#138A73] text-white shadow-sm group-hover:bg-[#106E5B]">
        {photo.busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Camera className="h-4 w-4" aria-hidden />}
      </span>
    </>
  );
  const button =
    "group relative h-20 w-20 shrink-0 rounded-2xl focus:outline-none focus-visible:ring-2 focus-visible:ring-[#138A73] focus-visible:ring-offset-2";
  return (
    <>
      {photoUrl ? (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button type="button" className={button} disabled={photo.busy} aria-label="Change your photo">{face}</button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-44">
            <DropdownMenuItem onSelect={photo.choose}><Upload className="mr-2 h-4 w-4" /> Change photo</DropdownMenuItem>
            <DropdownMenuItem onSelect={photo.crop}><Crop className="mr-2 h-4 w-4" /> Crop</DropdownMenuItem>
            <DropdownMenuItem onSelect={photo.remove} className="text-red-700"><Trash2 className="mr-2 h-4 w-4" /> Remove</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      ) : (
        <button type="button" className={button} disabled={photo.busy} onClick={photo.choose} aria-label="Upload your photo">{face}</button>
      )}
      {photo.dialogs}
    </>
  );
}
