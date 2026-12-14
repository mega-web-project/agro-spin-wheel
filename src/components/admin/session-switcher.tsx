"use client";

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useCurrentSession, useSessions } from "@/hooks/use-app-data";
import { updateSettings } from "@/lib/settings";
import { SessionStatusBadge } from "./session-status-badge";

export function SessionSwitcher() {
  const sessions = useSessions();
  const current = useCurrentSession();
  if (!sessions || !current) return <div className="h-8 w-56 animate-pulse rounded-lg bg-muted" />;
  if (!sessions.length) return <span className="text-sm text-muted-foreground">No sessions yet</span>;

  const items = Object.fromEntries(sessions.map((s) => [s.id, s.name]));
  return (
    <div className="flex items-center gap-2">
      <span className="hidden text-xs font-medium tracking-wide text-muted-foreground uppercase sm:inline">Session</span>
      <Select
        items={items}
        value={current.session?.id ?? null}
        onValueChange={(v) => v && updateSettings({ activeSessionId: v as string })}
      >
        <SelectTrigger className="h-8 w-[min(16rem,50vw)]" aria-label="Current draw session">
          <SelectValue placeholder="Select a session" />
        </SelectTrigger>
        <SelectContent>
          {sessions.map((s) => (
            <SelectItem key={s.id} value={s.id}>
              {s.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {current.session && <SessionStatusBadge status={current.session.status} />}
    </div>
  );
}
