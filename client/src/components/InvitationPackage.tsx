import { useState } from "react";
import { FileText, Upload } from "lucide-react";
import { toast } from "sonner";
import { MAX_PACKAGE_FILES, MAX_PACKAGE_MB, PACKAGE_ACCEPT, packageProblem, packageTitle, type PackageFile } from "@shared/assemblyCall";
import { showPartialDate } from "@shared/councilProfile";
import { UPLOAD_NAMES } from "@shared/councilToolkit";
import { Button } from "@/components/ui/button";
import { downloadDataUrl, openDataUrl, readDataUrl } from "@/lib/letterFiles";
import { trpc } from "@/lib/trpc";

const card = "rounded-xl border border-[#D9E4E1] bg-white p-5", soft = "text-[#5D7086]";
const size = (n: number) => (n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`);

/** PDFs and pictures open in a new tab; other files are downloaded. */
export function PackageFiles({ files, guest, onRemove }: { files: PackageFile[]; /** On the public observer form. */ guest?: boolean; onRemove?: (f: PackageFile) => void }) {
  const member = trpc.assembly.package.open.useMutation(), visitor = trpc.assembly.observer.openPackage.useMutation(), read = guest ? visitor : member;
  const open = async (f: PackageFile) => {
    const get = () => read.mutateAsync({ id: f.id });
    try { if (f.format === "pdf" || f.format === "png" || f.format === "jpg") await openDataUrl(get); else downloadDataUrl(await get(), f.name); }
    catch (e) { toast.error((e as Error).message); }
  };
  return (
    <ul className="space-y-2">{files.map((f) => (
      <li key={f.id} className="flex flex-wrap items-center gap-3 rounded-lg border border-[#D9E4E1] p-3">
        <FileText className="h-5 w-5 shrink-0 text-[#106E5B]" aria-hidden />
        <span className="min-w-0 flex-1 basis-40 break-words"><strong>{f.name}</strong><span className={`block text-xs ${soft}`}>{UPLOAD_NAMES[f.format]}, {size(f.size)}{onRemove && `. Added by ${f.by} on ${showPartialDate(f.on)}`}</span></span>
        <span className="flex gap-2"><Button type="button" size="sm" variant="outline" aria-label={`Open ${f.name}`} disabled={read.isPending} onClick={() => void open(f)}>{read.isPending && read.variables?.id === f.id ? "Opening" : "Open"}</Button>{onRemove && <Button type="button" size="sm" variant="outline" aria-label={`Remove ${f.name}`} onClick={() => onRemove(f)}>Remove</Button>}</span>
      </li>
    ))}</ul>
  );
}

/** The package as a card of its own. With `manage`, the officials of the assembly add and remove files. */
export function InvitationPackage({ kind, files, manage }: { kind: "nga" | "sga"; files: PackageFile[]; manage?: { sessionId: number; called: boolean; observers: boolean } }) {
  const utils = trpc.useUtils(), [busy, setBusy] = useState(false), title = packageTitle(kind);
  const add = trpc.assembly.package.add.useMutation(), remove = trpc.assembly.package.remove.useMutation({ onSuccess: () => { toast.success("Removed."); void utils.assembly.invalidate(); }, onError: (e) => { toast.error(e.message); } });
  if (!manage && !files.length) return null;
  const upload = async (picked: File[]) => {
    setBusy(true);
    for (const f of picked) {
      try {
        const problem = packageProblem(f.name, f.size);
        if (problem) throw new Error(problem);
        const data = await readDataUrl(f);
        await add.mutateAsync({ sessionId: manage!.sessionId, name: f.name, data: data.slice(data.indexOf(",") + 1) });
        toast.success(`${f.name} was added.`);
      } catch (e) { toast.error(`${f.name}: ${(e as Error).message}`); }
    }
    await utils.assembly.invalidate();
    setBusy(false);
  };
  const seen = !manage ? "" : !manage.called ? "Members see it as soon as you open the call." : manage.observers ? "Members see it on the registration page, and visitors on the observer form." : "Members see it on the registration page.";
  return (
    <section className={`${card} space-y-3 text-sm text-[#1B355E]`}>
      <div><h2 className="text-base font-bold">{title}</h2>{manage && <p className={soft}>The invitation, programme and other files that people read before they register. {seen}</p>}</div>
      {files.length > 0 && <PackageFiles files={files} onRemove={manage && ((f) => { if (!remove.isPending && window.confirm(`Remove ${f.name}?`)) remove.mutate({ id: f.id }); })} />}
      {manage && (files.length < MAX_PACKAGE_FILES ? (
        <div className="flex flex-wrap items-center gap-3">
          <label className={`inline-flex items-center gap-2 rounded-md bg-[#138A73] px-4 py-2 font-semibold text-white focus-within:ring-2 focus-within:ring-[#138A73] focus-within:ring-offset-2 ${busy ? "opacity-60" : "cursor-pointer hover:bg-[#106E5B]"}`}>
            <Upload className="h-4 w-4" aria-hidden /> {busy ? "Uploading" : files.length ? "Add another file" : `Upload the ${title}`}
            <input type="file" multiple className="sr-only" accept={PACKAGE_ACCEPT} disabled={busy} onChange={(e) => { const picked = Array.from(e.target.files ?? []); e.target.value = ""; if (picked.length) void upload(picked); }} />
          </label>
          <span className={`text-xs ${soft}`}>PDF, Word, Excel, PowerPoint or picture. Up to {MAX_PACKAGE_FILES} files of {MAX_PACKAGE_MB} MB each.</span>
        </div>
      ) : <p className={`text-xs ${soft}`}>The package has {MAX_PACKAGE_FILES} files, which is the most it can have.</p>)}
    </section>
  );
}
