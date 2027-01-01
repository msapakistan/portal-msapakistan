import type { LucideIcon } from "lucide-react";
import { ChevronRight } from "lucide-react";
import { Link } from "wouter";

/** Shared pieces of the member and official home pages, so every box of a row has the same size. */

export function HomeBanner({ picture, over, title, facts, actions }: { picture?: React.ReactNode; over: string; title: string; facts: Array<string | null | undefined | false>; actions?: React.ReactNode }) {
  return (
    <section className="rounded-2xl bg-[linear-gradient(120deg,#12294D_0%,#1B355E_55%,#106E5B_100%)] p-6 text-white sm:p-8">
      <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
        {picture}
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-emerald-200">{over}</p>
          <h1 className="mt-0.5 break-words text-2xl font-bold sm:text-3xl">{title}</h1>
          <p className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-sm text-white/85">{facts.filter(Boolean).map((f) => <span key={f as string} className="break-words">{f}</span>)}</p>
        </div>
        {actions && <div className="flex shrink-0 flex-wrap gap-2 sm:flex-col sm:items-stretch lg:flex-row">{actions}</div>}
      </div>
    </section>
  );
}

export const HomeTitle = ({ children, id }: { children: React.ReactNode; id?: string }) => <h2 id={id} className="mb-3 text-lg font-bold text-[#1B355E]">{children}</h2>;

/** Numbers of equal width and height, whatever their length. */
export function HomeNumbers({ items }: { items: Array<{ label: string; value: number | string; path: string }> }) {
  if (!items.length) return null;
  return (
    <ul className={`grid grid-cols-2 overflow-hidden rounded-xl border border-[#D9E4E1] bg-[#D9E4E1] gap-px ${["", "", "", "sm:grid-cols-3", "lg:grid-cols-4"][items.length] ?? "lg:grid-cols-4"}`}>
      {items.map((n, i) => (
        <li key={n.label} className={items.length % 2 && i === items.length - 1 ? "col-span-2 sm:col-span-1" : ""}>
          <Link href={n.path} className="flex h-full flex-col bg-white p-4 hover:bg-[#F3FAF7] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#138A73]">
            <span className="text-2xl font-bold tabular-nums text-[#1B355E]">{n.value}</span>
            <span className="text-sm text-[#5D7086]">{n.label}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

export type HomeLinkItem = { title: string; description: string; path: string; icon: LucideIcon };
export function HomeLinks({ items }: { items: HomeLinkItem[] }) {
  return (
    <ul className="grid auto-rows-fr gap-3 sm:grid-cols-2 xl:grid-cols-3">
      {items.map((c) => (
        <li key={c.path}>
          <Link href={c.path} className="group flex h-full items-center gap-3 rounded-xl border border-[#D9E4E1] bg-white p-4 transition-colors hover:border-[#138A73] hover:bg-[#F3FAF7] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#138A73]">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#E7F4F0] text-[#106E5B]"><c.icon className="h-5 w-5" aria-hidden /></span>
            <span className="min-w-0 flex-1"><span className="block text-sm font-bold text-[#1B355E]">{c.title}</span><span className="block text-sm leading-5 text-[#5D7086]">{c.description}</span></span>
            <ChevronRight className="h-4 w-4 shrink-0 text-[#8A9BAE]" aria-hidden />
          </Link>
        </li>
      ))}
    </ul>
  );
}
