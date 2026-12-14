"use client";

import { useEffect } from "react";
import { setConfettiEnabled } from "@/lib/confetti";
import { setSoundEnabled } from "@/lib/sound";
import type { AppSettings } from "@/lib/types";
import { EventBackground } from "./event-background";

/** Dark full-viewport frame that applies the event theme colours. */
export function EventFrame({ settings, children }: { settings: AppSettings | undefined; children: React.ReactNode }) {
  useEffect(() => {
    if (!settings) return;
    setSoundEnabled(settings.soundEnabled);
    setConfettiEnabled(settings.confettiEnabled);
  }, [settings]);

  const vars = settings
    ? ({ "--ev-primary": settings.primaryColor, "--ev-secondary": settings.secondaryColor, "--ev-accent": settings.accentColor } as React.CSSProperties)
    : undefined;

  return (
    <div className="event-root relative flex h-dvh min-h-[480px] w-full flex-col overflow-hidden" style={vars}>
      <EventBackground style={settings?.backgroundStyle ?? "aurora"} />
      <div className="relative z-10 flex min-h-0 flex-1 flex-col">{children}</div>
    </div>
  );
}

export function EventBranding({ settings, compact }: { settings: AppSettings; compact?: boolean }) {
  return (
    <div className="flex min-w-0 items-center gap-[1.2vmin]">
      {settings.logo && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={settings.logo} alt={settings.companyName} className={compact ? "h-[5vmin] max-h-14 w-auto object-contain" : "h-[8vmin] max-h-24 w-auto object-contain drop-shadow-lg"} />
      )}
      <div className="min-w-0">
        <p className="truncate text-[clamp(0.6rem,1.3vmin,1rem)] font-semibold tracking-[0.35em] text-white/60 uppercase">{settings.companyName}</p>
        <h1 className={`font-display text-gold text-glow truncate leading-tight font-black ${compact ? "text-[clamp(1rem,3vmin,2.2rem)]" : "text-[clamp(1.3rem,4.4vmin,3.6rem)]"}`}>
          {settings.eventName}
        </h1>
        {settings.subtitle && !compact && <p className="truncate text-[clamp(0.75rem,1.8vmin,1.35rem)] text-white/75">{settings.subtitle}</p>}
      </div>
    </div>
  );
}
