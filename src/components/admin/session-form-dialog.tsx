"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { createSession, updateSession } from "@/lib/data";
import { errorMessage } from "@/lib/format";
import type { DrawSession } from "@/lib/types";

export function SessionFormDialog({ session, onClose }: { session: DrawSession | "new" | null; onClose: () => void }) {
  const isNew = session === "new";
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [busy, setBusy] = useState(false);
  // Reset the form whenever a different session (or "new") is opened.
  const [openedFor, setOpenedFor] = useState<DrawSession | "new" | null>(null);
  if (openedFor !== session) {
    setOpenedFor(session);
    setName(session && session !== "new" ? session.name : "");
    setDescription(session && session !== "new" ? (session.description ?? "") : "");
  }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      if (isNew) {
        await createSession({ name, description });
        toast.success("Session created and selected.");
      } else if (session) {
        await updateSession(session.id, { name, description });
        toast.success("Session updated.");
      }
      onClose();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={!!session} onOpenChange={(v) => !v && onClose()}>
      <DialogContent>
        <form onSubmit={submit} className="space-y-4">
          <DialogHeader>
            <DialogTitle>{isNew ? "New draw session" : "Edit session"}</DialogTitle>
            <DialogDescription>Sessions keep employees, gifts and winners separate for each event or round.</DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <Label htmlFor="session-name">Name</Label>
            <Input id="session-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="End of Year Party 2026" autoFocus required />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="session-desc">Description (optional)</Label>
            <Textarea id="session-desc" value={description} onChange={(e) => setDescription(e.target.value)} rows={3} />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={busy || !name.trim()}>
              {isNew ? "Create session" : "Save"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
