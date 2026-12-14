"use client";

import { useState } from "react";
import { CheckCircle2, Pause, Play, RotateCcw } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { setSessionStatus } from "@/lib/data";
import { errorMessage } from "@/lib/format";
import type { DrawSession, SessionStatus } from "@/lib/types";

export function SessionControls({ session, size = "sm" }: { session: DrawSession; size?: "sm" | "default" }) {
  const [confirmComplete, setConfirmComplete] = useState(false);
  const go = async (status: SessionStatus, msg: string) => {
    try {
      await setSessionStatus(session.id, status);
      toast.success(msg);
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };
  return (
    <div className="flex flex-wrap gap-2">
      {session.status === "draft" && (
        <Button size={size} onClick={() => go("active", "Draw started. Event Mode can now spin.")}>
          <Play /> Start draw
        </Button>
      )}
      {session.status === "active" && (
        <Button size={size} variant="outline" onClick={() => go("paused", "Draw paused. Spinning is disabled.")}>
          <Pause /> Pause
        </Button>
      )}
      {session.status === "paused" && (
        <Button size={size} onClick={() => go("active", "Draw resumed.")}>
          <Play /> Resume
        </Button>
      )}
      {(session.status === "active" || session.status === "paused") && (
        <Button size={size} variant="outline" onClick={() => setConfirmComplete(true)}>
          <CheckCircle2 /> Complete
        </Button>
      )}
      {session.status === "completed" && (
        <Button size={size} variant="outline" onClick={() => go("active", "Draw reopened.")}>
          <RotateCcw /> Reopen draw
        </Button>
      )}
      <ConfirmDialog
        open={confirmComplete}
        onOpenChange={setConfirmComplete}
        title="Complete this draw?"
        description="No further spins will be possible until the draw is reopened. All winners stay recorded."
        confirmLabel="Complete draw"
        onConfirm={() => go("completed", "Draw completed.")}
      />
    </div>
  );
}
