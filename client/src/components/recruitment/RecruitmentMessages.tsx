import { useEffect, useState } from "react";
import { toast } from "sonner";
import { COUNCIL_POST_IDS, COUNCIL_POSTS } from "@shared/councilPosts";
import { AUTOMATIC, recruitmentSettings, type Automatic, type RecruitmentSettings } from "@shared/opportunities";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { trpc } from "@/lib/trpc";

/** What the portal sends by itself, and the WhatsApp group and toolkit of each council position. */
export function RecruitmentMessages({ mayEdit }: { mayEdit: boolean }) {
  const utils = trpc.useUtils();
  const query = trpc.admin.opportunities.settings.useQuery(undefined, { retry: false });
  const [draft, setDraft] = useState<RecruitmentSettings | null>(null);
  useEffect(() => { if (query.data) setDraft((d) => d ?? query.data); }, [query.data]);
  const save = trpc.admin.opportunities.saveSettings.useMutation({ onSuccess: () => { toast.success("Saved."); void utils.admin.opportunities.settings.invalidate(); }, onError: (e) => toast.error(e.message) });
  return (
    <form className="max-w-4xl space-y-5" onSubmit={(e) => {
      e.preventDefault();
      const input = recruitmentSettings.safeParse(draft);
      if (!input.success) return void toast.error(input.error.issues[0].message);
      save.mutate(input.data);
    }}>
      <div><h1 className="text-2xl font-bold text-[#1B355E]">Messages and links</h1><p className="text-sm text-[#5D7086]">The portal sends these messages by itself, once each, from nine in the morning.</p></div>
      {query.error && <p role="alert" className="text-sm text-red-700">{query.error.message}</p>}
      {draft && (
        <>
          <section className="space-y-3 rounded-xl border border-[#D9E4E1] bg-white p-5">
            {(Object.entries(AUTOMATIC) as Array<[Automatic, string]>).map(([k, l]) => <label key={k} className="flex items-start gap-2 text-sm text-[#1B355E]"><Checkbox className="mt-0.5" disabled={!mayEdit} checked={draft.on[k]} onCheckedChange={(v) => setDraft({ ...draft, on: { ...draft.on, [k]: v === true } })} /> {l}</label>)}
            <p className="text-xs text-[#5D7086]">In the test phase members only see them in the portal, and nothing is emailed.</p>
          </section>
          <section className="space-y-3 rounded-xl border border-[#D9E4E1] bg-white p-5">
            <div><h2 className="text-lg font-bold text-[#1B355E]">Links for new officials</h2><p className="text-sm text-[#5D7086]">A new official gets the WhatsApp group on the first day and the toolkit after three days. Leave a field empty if there is no link.</p></div>
            {COUNCIL_POST_IDS.map((p) => (
              <fieldset key={p} disabled={!mayEdit} className="grid items-center gap-2 border-t border-[#E7EFEC] pt-3 sm:grid-cols-[14rem_1fr_1fr]">
                <legend className="sr-only">{COUNCIL_POSTS[p]}</legend><span aria-hidden className="text-sm font-semibold text-[#1B355E]">{COUNCIL_POSTS[p]}</span>
                <Input type="url" aria-label={`WhatsApp group, ${COUNCIL_POSTS[p]}`} placeholder="WhatsApp group: https://" maxLength={500} value={draft.groups[p] ?? ""} onChange={(e) => setDraft({ ...draft, groups: { ...draft.groups, [p]: e.target.value } })} />
                <Input type="url" aria-label={`Toolkit, ${COUNCIL_POSTS[p]}`} placeholder="Toolkit: https://" maxLength={500} value={draft.toolkits[p] ?? ""} onChange={(e) => setDraft({ ...draft, toolkits: { ...draft.toolkits, [p]: e.target.value } })} />
              </fieldset>
            ))}
          </section>
          {mayEdit && <Button type="submit" className="bg-[#138A73] text-white hover:bg-[#106E5B]" disabled={save.isPending}>{save.isPending ? "Saving…" : "Save"}</Button>}
        </>
      )}
    </form>
  );
}
