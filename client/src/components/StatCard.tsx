/**
 * StatCard — compact stat display card used across dashboards.
 *
 * Shows an icon, label, and a large number with optional detail text.
 * Consistent styling across admin and member pages.
 */

import { ReactNode } from "react";
import { Card, CardContent } from "@/components/ui/card";

interface StatCardProps {
  /** Lucide icon component */
  icon: ReactNode;
  /** Stat label (e.g. "Activities") */
  label: string;
  /** Primary stat value */
  value: string | number;
  /** Optional detail text below the label */
  detail?: string;
  /** Tailwind color classes for the icon container */
  iconColor?: string;
  /** Click handler — makes the card interactive */
  onClick?: () => void;
  /** Extra className */
  className?: string;
}

export function StatCard({
  icon,
  label,
  value,
  detail,
  iconColor = "bg-[#E7F4F0] text-[#106E5B] border border-[#A8D8CD]",
  onClick,
  className = "",
}: StatCardProps) {
  const Wrapper = onClick ? "button" : "div";
  const wrapperProps = onClick
    ? { onClick, className: `text-left w-full ${className}` }
    : { className };

  return (
    <Wrapper {...wrapperProps}>
      <Card className={`h-full py-0 transition-all ${onClick ? "cursor-pointer hover:-translate-y-0.5 hover:border-[#A8D8CD] hover:shadow-md" : ""}`}>
        <CardContent className="flex h-full items-start justify-between gap-3 p-4">
          <div className="min-w-0">
            <p className="text-xs font-medium text-[#5D7086]">{label}</p>
            <p className={`mt-1 font-bold text-[#1B355E] ${String(value).length > 8 ? "break-words text-base leading-6" : "text-2xl leading-8"}`}>{value}</p>
            {detail && <p className="mt-0.5 line-clamp-2 text-xs text-[#5D7086]">{detail}</p>}
          </div>
          <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${iconColor}`}>{icon}</div>
        </CardContent>
      </Card>
    </Wrapper>
  );
}
