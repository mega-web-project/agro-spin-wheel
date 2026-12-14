"use client";

import { useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { CalendarPlus, Copy, Download, MoreHorizontal, Pencil, Star, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { EmptyState, LoadingBlock, PageHeader } from "@/components/admin/page-header";
import { SessionFormDialog } from "@/components/admin/session-form-dialog";
import { SessionControls } from "@/components/admin/session-controls";
import { SessionStatusBadge } from "@/components/admin/session-status-badge";
import { useSettings } from "@/hooks/use-app-data";
import { downloadFile, exportSession, slugify, stamp } from "@/lib/backup";
import { deleteSession, duplicateSession } from "@/lib/data";
import { getDb } from "@/lib/db";
import { errorMessage, formatDateTime } from "@/lib/format";
import { updateSettings } from "@/lib/settings";
import type { DrawSession } from "@/lib/types";
import { cn } from "@/lib/utils";

export default function SessionsPage() {
  const settings = useSettings();
  const rows = useLiveQuery(async () => {
    const db = getDb();
    const sessions = await db.sessions.orderBy("createdAt").reverse().toArray();
    return Promise.all(
      sessions.map(async (s) => {
        const [employees, gifts, winners] = await Promise.all([
          db.employees.where("sessionId").equals(s.id).count(),
          db.gifts.where("sessionId").equals(s.id).toArray(),
          db.winners.where("sessionId").equals(s.id).count(),
        ]);
        return { session: s, employees, units: gifts.reduce((a, g) => a + g.quantity, 0), winners };
      }),
    );
  }, []);

  const [editing, setEditing] = useState<DrawSession | "new" | null>(null);
  const [duplicating, setDuplicating] = useState<DrawSession | null>(null);
  const [deleting, setDeleting] = useState<DrawSession | null>(null);

  if (!rows || !settings) return <LoadingBlock />;
  const currentId = settings.activeSessionId ?? rows[0]?.session.id;

  return (
    <>
      <PageHeader
        title="Draw Sessions"
        description="Each session has its own employees, gifts and winners. The selected session is used by Event Mode."
        actions={
          <Button onClick={() => setEditing("new")}>
            <CalendarPlus /> New session
          </Button>
        }
      />

      {rows.length === 0 ? (
        <EmptyState
          icon={CalendarPlus}
          title="No draw sessions yet"
          description="Create a session for your event, e.g. “End of Year Party 2026”."
          action={<Button onClick={() => setEditing("new")}>Create your first session</Button>}
        />
      ) : (
        <div className="grid gap-4">
          {rows.map(({ session: s, employees, units, winners }) => {
            const current = s.id === currentId;
            return (
              <Card key={s.id} className={cn(current && "ring-2 ring-primary")}>
                <CardContent className="flex flex-col gap-4 p-5 md:flex-row md:items-center">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="truncate text-lg font-semibold">{s.name}</h3>
                      <SessionStatusBadge status={s.status} />
                      {current && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">
                          <Star className="size-3 fill-current" /> Current
                        </span>
                      )}
                    </div>
                    {s.description && <p className="mt-1 text-sm text-muted-foreground">{s.description}</p>}
                    <p className="mt-2 text-xs text-muted-foreground">
                      {employees} employees · {units} gift units · {winners} winners · created {formatDateTime(s.createdAt)}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {!current && (
                      <Button variant="outline" size="sm" onClick={() => updateSettings({ activeSessionId: s.id })}>
                        <Star /> Make current
                      </Button>
                    )}
                    <SessionControls session={s} />
                    <DropdownMenu>
                      <DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" aria-label="More actions" />}>
                        <MoreHorizontal />
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem onClick={() => setEditing(s)}>
                          <Pencil /> Rename
                        </DropdownMenuItem>
                        <DropdownMenuItem onClick={() => setDuplicating(s)}>
                          <Copy /> Duplicate setup
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          onClick={async () => {
                            const data = await exportSession(s.id);
                            downloadFile(`session-${slugify(s.name)}-${stamp()}.json`, JSON.stringify(data, null, 2));
                          }}
                        >
                          <Download /> Export session
                        </DropdownMenuItem>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem variant="destructive" onClick={() => setDeleting(s)}>
                          <Trash2 /> Delete
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      <SessionFormDialog session={editing} onClose={() => setEditing(null)} />
      <DuplicateDialog session={duplicating} onClose={() => setDuplicating(null)} />
      <ConfirmDialog
        open={!!deleting}
        onOpenChange={(v) => !v && setDeleting(null)}
        title={`Delete “${deleting?.name}”?`}
        description="This permanently deletes the session with all its employees, gifts and winners. Export a backup first if you may need it."
        confirmLabel="Delete session"
        destructive
        requireText="DELETE"
        onConfirm={async () => {
          if (!deleting) return;
          await deleteSession(deleting.id);
          toast.success("Session deleted.");
        }}
      />
    </>
  );
}

function DuplicateDialog({ session, onClose }: { session: DrawSession | null; onClose: () => void }) {
  const [name, setName] = useState("");
  const [employees, setEmployees] = useState(true);
  const [gifts, setGifts] = useState(true);
  const [openedFor, setOpenedFor] = useState<DrawSession | null>(null);
  if (openedFor !== session) {
    setOpenedFor(session);
    if (session) setName(`${session.name} (copy)`);
  }
  return (
    <Dialog open={!!session} onOpenChange={(v) => !v && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Duplicate session setup</DialogTitle>
          <DialogDescription>Creates a new draft session. Winners are never copied and gift stock starts fresh.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="dup-name">New session name</Label>
            <Input id="dup-name" value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <label className="flex items-center justify-between gap-3 text-sm">
            Copy employees <Switch checked={employees} onCheckedChange={setEmployees} />
          </label>
          <label className="flex items-center justify-between gap-3 text-sm">
            Copy gifts and quantities <Switch checked={gifts} onCheckedChange={setGifts} />
          </label>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button
            onClick={async () => {
              if (!session) return;
              try {
                const s = await duplicateSession(session.id, name, { employees, gifts });
                await updateSettings({ activeSessionId: s.id });
                toast.success("Session duplicated and selected.");
                onClose();
              } catch (e) {
                toast.error(errorMessage(e));
              }
            }}
          >
            Duplicate
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
