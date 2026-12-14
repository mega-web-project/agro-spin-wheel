import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import type { SessionStatus } from "@/lib/types";

const STYLES: Record<SessionStatus, { label: string; className: string; dot: string }> = {
  draft: { label: "Draft", className: "bg-slate-100 text-slate-700 border-slate-200", dot: "bg-slate-400" },
  active: { label: "Live", className: "bg-emerald-50 text-emerald-700 border-emerald-200", dot: "bg-emerald-500 animate-pulse" },
  paused: { label: "Paused", className: "bg-amber-50 text-amber-700 border-amber-200", dot: "bg-amber-500" },
  completed: { label: "Completed", className: "bg-violet-50 text-violet-700 border-violet-200", dot: "bg-violet-500" },
};

export function SessionStatusBadge({ status, className }: { status: SessionStatus; className?: string }) {
  const s = STYLES[status];
  return (
    <Badge variant="outline" className={cn("gap-1.5 font-medium", s.className, className)}>
      <span className={cn("size-1.5 rounded-full", s.dot)} />
      {s.label}
    </Badge>
  );
}
