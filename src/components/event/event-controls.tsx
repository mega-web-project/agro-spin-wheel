"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Disc3, Lock, Maximize, Minimize, Trophy, Volume2, VolumeX } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { hashPin, updateSettings } from "@/lib/settings";
import type { AppSettings } from "@/lib/types";
import { cn } from "@/lib/utils";

function useFullscreen() {
  const [isFs, setIsFs] = useState(false);
  useEffect(() => {
    const on = () => setIsFs(!!document.fullscreenElement);
    on();
    document.addEventListener("fullscreenchange", on);
    return () => document.removeEventListener("fullscreenchange", on);
  }, []);
  const toggle = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen({ navigationUI: "hide" });
    } catch {
      /* Fullscreen may be blocked (e.g. iOS Safari); ignore. */
    }
  };
  return { isFs, toggle };
}

/** Event toolbar: fades out when the mouse is idle so the screen stays clean. */
export function EventControls({ settings, view }: { settings: AppSettings; view: "wheel" | "board" }) {
  const { isFs, toggle } = useFullscreen();
  const [visible, setVisible] = useState(true);
  const [pinOpen, setPinOpen] = useState(false);
  const router = useRouter();

  useEffect(() => {
    let t: ReturnType<typeof setTimeout>;
    const show = () => {
      setVisible(true);
      clearTimeout(t);
      t = setTimeout(() => setVisible(false), 3500);
    };
    show();
    window.addEventListener("mousemove", show);
    window.addEventListener("touchstart", show);
    window.addEventListener("keydown", show);
    return () => {
      clearTimeout(t);
      window.removeEventListener("mousemove", show);
      window.removeEventListener("touchstart", show);
      window.removeEventListener("keydown", show);
    };
  }, []);

  const exitToAdmin = () => {
    if (settings.adminPinHash) setPinOpen(true);
    else {
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
      router.push("/dashboard");
    }
  };

  const btn = "h-[clamp(2.25rem,4.5vmin,3rem)] rounded-full border border-white/15 bg-white/10 px-[clamp(0.75rem,1.6vmin,1.25rem)] text-white backdrop-blur hover:bg-white/20 hover:text-white";

  return (
    <>
      <div className={cn("flex items-center gap-2 transition-opacity duration-500", visible ? "opacity-100" : "pointer-events-none opacity-0")}>
        {view === "wheel" ? (
          <Button className={btn} render={<Link href="/event/winners" />}>
            <Trophy /> <span className="hidden md:inline">Winners board</span>
          </Button>
        ) : (
          <Button className={btn} render={<Link href="/event" />}>
            <Disc3 /> <span className="hidden md:inline">Wheel</span>
          </Button>
        )}
        <Button
          className={btn}
          onClick={() => updateSettings({ soundEnabled: !settings.soundEnabled })}
          aria-label={settings.soundEnabled ? "Mute sound" : "Unmute sound"}
        >
          {settings.soundEnabled ? <Volume2 /> : <VolumeX />}
        </Button>
        <Button className={btn} onClick={toggle} aria-label={isFs ? "Exit full screen" : "Full screen"}>
          {isFs ? <Minimize /> : <Maximize />} <span className="hidden md:inline">{isFs ? "Exit full screen" : "Full screen"}</span>
        </Button>
        <Button className={btn} onClick={exitToAdmin} aria-label="Return to Admin Mode">
          <Lock /> <span className="hidden md:inline">Admin</span>
        </Button>
      </div>
      <PinDialog open={pinOpen} onOpenChange={setPinOpen} hash={settings.adminPinHash} onSuccess={() => router.push("/dashboard")} />
    </>
  );
}

function PinDialog({ open, onOpenChange, hash, onSuccess }: { open: boolean; onOpenChange: (v: boolean) => void; hash?: string; onSuccess: () => void }) {
  const [pin, setPin] = useState("");
  const [error, setError] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if ((await hashPin(pin)) === hash) {
      if (document.fullscreenElement) await document.exitFullscreen().catch(() => {});
      onOpenChange(false);
      onSuccess();
    } else {
      setError(true);
      setPin("");
    }
  };
  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        onOpenChange(v);
        setPin("");
        setError(false);
      }}
    >
      <DialogContent className="sm:max-w-sm">
        <form onSubmit={submit} className="space-y-4">
          <DialogHeader>
            <DialogTitle>Return to Admin Mode</DialogTitle>
            <DialogDescription>Enter the administrator PIN.</DialogDescription>
          </DialogHeader>
          <Input
            type="password"
            inputMode="numeric"
            autoFocus
            value={pin}
            onChange={(e) => {
              setPin(e.target.value);
              setError(false);
            }}
            aria-label="Admin PIN"
            aria-invalid={error}
            className="text-center text-lg tracking-[0.5em]"
          />
          {error && <p className="text-sm text-destructive">Incorrect PIN.</p>}
          <DialogFooter>
            <Button type="submit" className="w-full" disabled={!pin}>
              Unlock
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
