"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { AnimatePresence, animate, motion, useMotionValue } from "framer-motion";
import { liveQuery } from "dexie";
import { toast } from "sonner";
import { EventBranding, EventFrame } from "@/components/event/event-frame";
import { EventControls } from "@/components/event/event-controls";
import { DrawProgress, RecentWinners, StatCards } from "@/components/event/event-widgets";
import { FinalScreen } from "@/components/event/final-screen";
import { GiftFirstReveal, type GiftFirstStage } from "@/components/event/gift-first-reveal";
import { WinnerReveal, type RevealStage } from "@/components/event/winner-reveal";
import { Wheel, indexAtRotation, targetRotation, type WheelEntry } from "@/components/wheel/wheel";
import { useCurrentDrawState } from "@/hooks/use-app-data";
import { getDb } from "@/lib/db";
import { isAirConditionGift } from "@/lib/data";
import { acknowledgeWinner, drawWinner, DrawError } from "@/lib/draw";
import { errorMessage } from "@/lib/format";
import { randomFloat, randomInt, shuffle } from "@/lib/random";
import { playSpinStart, playTick, unlockAudio } from "@/lib/sound";
import type { Winner, WheelMode } from "@/lib/types";
import { cn } from "@/lib/utils";

/** Above this many names, the wheel shows a random sample (always including the winner) so names stay readable. */
const MAX_SEGMENTS = 60;

type Phase = "idle" | "spinning" | "presenting";
type Presenting =
  | { mode: "employees"; winner: Winner; stage: RevealStage }
  | { mode: "gifts"; winner: Winner; stage: GiftFirstStage; candidates: string[] };

export default function EventPage() {
  const data = useCurrentDrawState();
  const rotation = useMotionValue(0);
  const [phase, setPhase] = useState<Phase>("idle");
  const [presenting, setPresenting] = useState<Presenting | null>(null);
  const [entries, setEntries] = useState<WheelEntry[]>([]);
  const [pointerLabel, setPointerLabel] = useState<string>("");
  /** Synchronous lock: blocks double clicks / key repeats before React re-renders. */
  const lock = useRef(false);
  const entriesRef = useRef<WheelEntry[]>([]);
  const acked = useRef(new Set<string>());

  const session = data?.session;
  const settings = data?.settings;
  const giftMap = useMemo(() => new Map(data?.gifts.map((g) => [g.id, g]) ?? []), [data?.gifts]);
  const mode: WheelMode = settings?.wheelMode ?? "gifts";
  const giftsInStock = useMemo(() => data?.gifts.filter((g) => g.quantity - g.awarded > 0) ?? [], [data?.gifts]);
  // Gift-first: the wheel shows the gifts that still have stock. Otherwise it shows eligible employees.
  const sourceKey =
    mode === "gifts"
      ? "g:" + giftsInStock.map((g) => `${g.id}:${g.name}`).join("|")
      : "e:" + (data?.eligible.map((e) => e.id).join("|") ?? "");

  // Rebuild the wheel from the live eligible list, but only while idle:
  // during a spin/presentation the wheel stays frozen on the names it showed.
  useEffect(() => {
    if (!data || phase !== "idle") return;
    const source: WheelEntry[] =
      mode === "gifts" ? giftsInStock.map((g) => ({ id: g.id, label: g.name })) : data.eligible.map((e) => ({ id: e.id, label: e.name }));
    const byId = new Map(source.map((e) => [e.id, e]));
    // Keep existing order (the wheel just loses the winner's slice), then top up with new names.
    const kept = entriesRef.current.filter((e) => byId.has(e.id)).map((e) => byId.get(e.id)!);
    const keptIds = new Set(kept.map((e) => e.id));
    const extra = shuffle([...byId.values()].filter((e) => !keptIds.has(e.id)));
    const ordered = [...kept, ...extra];
    const next =
      mode === "gifts"
        ? [...ordered.filter((e) => !isAirConditionGift(e.label)), ...ordered.filter((e) => isAirConditionGift(e.label))].slice(-MAX_SEGMENTS)
        : ordered.slice(0, MAX_SEGMENTS);
    entriesRef.current = next;
    setEntries(next);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sourceKey, phase, session?.id]);

  // Pointer label + tick sound whenever a new segment passes the pointer.
  useEffect(() => {
    let last = -1;
    const update = (v: number) => {
      const list = entriesRef.current;
      const i = indexAtRotation(v, list.length);
      if (i !== last) {
        if (last !== -1) playTick();
        last = i;
        setPointerLabel(list[i]?.label ?? "");
      }
    };
    update(rotation.get());
    return rotation.on("change", update);
  }, [rotation, entries]);

  // Slow idle drift so the wheel feels alive.
  useEffect(() => {
    if (phase !== "idle") return;
    let raf = 0;
    const loop = () => {
      rotation.set(rotation.get() + 0.04);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [phase, rotation]);

  // Resume an interrupted presentation (refresh / closed tab / second screen).
  // The winner and gift come from the stored record, so they never change.
  useEffect(() => {
    if (!data?.pendingWinner || phase !== "idle" || lock.current) return;
    if (acked.current.has(data.pendingWinner.id)) return; // stale live-query snapshot
    lock.current = true;
    const w = data.pendingWinner;
    setPresenting(
      mode === "gifts"
        ? { mode, winner: w, stage: w.revealedAt ? "winner" : "prize", candidates: [...data.eligible.map((e) => e.name), w.employeeName] }
        : { mode, winner: w, stage: w.revealedAt ? "reveal" : "announce" },
    );
    setPhase("presenting");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data?.pendingWinner, phase]);

  // If the presentation was confirmed elsewhere (admin "mark as presented"), close it here too.
  const presentingId = presenting?.winner.id;
  useEffect(() => {
    if (!presentingId) return;
    const sub = liveQuery(() => getDb().winners.get(presentingId)).subscribe((rec) => {
      if (rec?.acknowledgedAt) {
        acked.current.add(presentingId);
        setPresenting(null);
        setPhase("idle");
        lock.current = false;
      }
    });
    return () => sub.unsubscribe();
  }, [presentingId]);

  const canSpin = !!session && session.status === "active" && !data?.pendingWinner && !data?.endReason && entries.length > 0;

  const spin = useCallback(async () => {
    if (lock.current || phase !== "idle" || !session || !settings) return;
    lock.current = true;
    setPhase("spinning");
    unlockAudio();
    const spinMode = mode;
    const candidates = data?.eligible.map((e) => e.name) ?? [];
    let winner: Winner;
    try {
      winner = await drawWinner(session.id, { giftPick: spinMode === "gifts" ? "type" : "unit" });
    } catch (e) {
      const msg = e instanceof DrawError ? e.message : `The draw could not be completed. ${errorMessage(e)}`;
      toast.error(msg, { duration: 5000 });
      setPhase("idle");
      lock.current = false;
      return;
    }

    // The result is committed. Everything from here on is presentation only.
    try {
      let list = entriesRef.current;
      const landId = spinMode === "gifts" ? winner.giftId : winner.employeeId;
      let idx = list.findIndex((e) => e.id === landId);
      if (idx < 0) {
        list = list.length ? [...list] : [];
        idx = list.length ? randomInt(list.length) : 0;
        list[idx] = spinMode === "gifts" ? { id: winner.giftId, label: winner.giftName } : { id: winner.employeeId, label: winner.employeeName };
        entriesRef.current = list;
        setEntries(list);
      }
      playSpinStart();
      const duration = Math.max(3, settings.spinDurationSeconds);
      const target = targetRotation(rotation.get(), idx, list.length, Math.round(duration * 1.1) + 3, randomFloat() - 0.5);
      await animate(rotation, target, { duration, ease: [0.12, 0.75, 0.12, 1] });
    } catch {
      /* animation problems must never undo a committed winner */
    }
    setPresenting(spinMode === "gifts" ? { mode: "gifts", winner, stage: "prize", candidates } : { mode: "employees", winner, stage: "announce" });
    setPhase("presenting");
  }, [phase, session, settings, rotation, mode, data?.eligible]);

  const onContinue = useCallback(async () => {
    if (!presenting) return;
    try {
      await acknowledgeWinner(presenting.winner.id);
      acked.current.add(presenting.winner.id);
    } catch (e) {
      toast.error(`Could not confirm: ${errorMessage(e)}`);
      return;
    }
    setPresenting(null);
    setPhase("idle");
    lock.current = false;
  }, [presenting]);

  // Keyboard: Space / Enter spins (handy with a presentation clicker).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.code === "Space" || e.code === "Enter") && !e.repeat && phase === "idle" && canSpin) {
        const tag = (e.target as HTMLElement)?.tagName;
        if (tag === "INPUT" || tag === "TEXTAREA" || tag === "BUTTON") return;
        e.preventDefault();
        void spin();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [phase, canSpin, spin]);

  if (!data || !settings) return <EventFrame settings={undefined}>{null}</EventFrame>;

  if (!session) {
    return (
      <EventFrame settings={settings}>
        <CenterMessage title="No draw session yet" text="Create a draw session, add employees and gifts in Admin Mode." />
      </EventFrame>
    );
  }

  const stats = {
    totalEmployees: data.totalEmployees,
    remainingEmployees: data.remainingEmployees,
    winnersCount: data.winnersCount,
    giftUnitsRemaining: data.giftUnitsRemaining,
    giftUnitsTotal: data.giftUnitsTotal,
  };
  const setupIncomplete = data.totalEmployees === 0 || data.giftUnitsTotal === 0;
  const finalReason = phase === "idle" && !presenting && data.winnersCount > 0 ? (data.endReason ?? (session.status === "completed" ? "COMPLETED" : null)) : null;

  let hubLabel = "SPIN";
  let statusText = "";
  if (phase === "spinning") hubLabel = "…";
  else if (session.status === "draft") {
    hubLabel = "SOON";
    statusText = "The draw will begin shortly";
  } else if (session.status === "paused") {
    hubLabel = "PAUSED";
    statusText = "The draw is paused";
  } else if (session.status === "completed") {
    hubLabel = "DONE";
    statusText = "The draw is complete";
  } else if (setupIncomplete) {
    hubLabel = "WAIT";
    statusText = data.totalEmployees === 0 ? "No employees in this draw yet" : "No gifts in this draw yet";
  } else if (data.endReason === "ALL_WON") hubLabel = "DONE";
  else if (data.endReason === "NO_GIFTS") hubLabel = "DONE";

  return (
    <EventFrame settings={settings}>
      <header className="flex items-start justify-between gap-4 px-[3vmin] pt-[2.2vmin]">
        <EventBranding settings={settings} />
        <EventControls settings={settings} view="wheel" />
      </header>

      <div className="px-[3vmin] pt-[1.5vmin] lg:hidden">
        <StatCards stats={stats} layout="row" />
      </div>

      <main className="grid min-h-0 flex-1 grid-cols-1 items-center gap-[3vmin] px-[3vmin] pb-[2vmin] lg:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]">
        <aside className="hidden max-w-[360px] flex-col gap-[1.6vmin] justify-self-start lg:flex">
          <StatCards stats={stats} layout="column" />
          <DrawProgress stats={stats} />
        </aside>

        <section className="flex min-h-0 flex-col items-center justify-center gap-[2vmin]">
          <Wheel
            entries={entries}
            palette={settings.wheelPalette}
            rotation={rotation}
            idle={phase !== "spinning"}
            className="w-[min(62dvh,92vw)] lg:w-[min(68dvh,44vw)]"
            hub={
              <button
                type="button"
                onClick={() => void spin()}
                disabled={!canSpin || phase !== "idle"}
                className={cn(
                  "font-display flex size-full items-center justify-center rounded-full text-[clamp(0.9rem,3.6vmin,2.8rem)] font-black tracking-wider transition-transform",
                  canSpin && phase === "idle" ? "gold-button animate-pulse-ring cursor-pointer hover:scale-105 active:scale-95" : "cursor-not-allowed bg-[#1d1338] text-white/50",
                )}
                aria-label="Spin the wheel"
                data-testid="spin-button"
              >
                {hubLabel}
              </button>
            }
          />
          <div className="glass flex min-h-[9vmin] w-[min(90vw,64vmin)] flex-col items-center justify-center rounded-full px-[3vmin] py-[1vmin] text-center">
            <AnimatePresence mode="popLayout">
              <motion.p
                key={statusText || pointerLabel || "empty"}
                initial={{ y: 12, opacity: 0.2 }}
                animate={{ y: 0, opacity: 1 }}
                exit={{ y: -12, opacity: 0 }}
                transition={{ duration: phase === "spinning" ? 0.05 : 0.2 }}
                className={cn("w-full truncate font-black", statusText ? "text-[clamp(1rem,3.2vmin,2.4rem)] text-white/80" : "text-gold text-[clamp(1.3rem,5vmin,3.8rem)] leading-tight")}
                data-testid="pointer-label"
              >
                {statusText || pointerLabel || "—"}
              </motion.p>
            </AnimatePresence>
            {!statusText && (mode === "gifts" || data.eligible.length > MAX_SEGMENTS) && (
              <p className="text-[clamp(0.6rem,1.3vmin,0.9rem)] text-white/50" data-testid="pointer-sub">
                {mode === "gifts"
                  ? `${data.eligible.length} employees still in the draw · ${data.giftUnitsRemaining} gifts left`
                  : `Drawing from all ${data.eligible.length} eligible employees`}
              </p>
            )}
          </div>
        </section>

        <aside className="hidden max-h-full min-h-0 max-w-[400px] flex-col justify-self-end lg:flex">
          <RecentWinners winners={data.winners} gifts={giftMap} mode={mode} />
        </aside>
      </main>

      {finalReason && <FinalScreen reason={finalReason} session={session} settings={settings} winners={data.winners} gifts={giftMap} />}

      <AnimatePresence>
        {presenting?.mode === "gifts" && (
          <GiftFirstReveal
            key={presenting.winner.id}
            winner={presenting.winner}
            gift={giftMap.get(presenting.winner.giftId)}
            settings={settings}
            candidates={presenting.candidates}
            initialStage={presenting.stage}
            onContinue={onContinue}
          />
        )}
        {presenting?.mode === "employees" && (
          <WinnerReveal
            key={presenting.winner.id}
            winner={presenting.winner}
            gift={giftMap.get(presenting.winner.giftId)}
            settings={settings}
            initialStage={presenting.stage}
            onContinue={onContinue}
          />
        )}
      </AnimatePresence>
    </EventFrame>
  );
}

function CenterMessage({ title, text }: { title: string; text: string }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-4 p-8 text-center">
      <h1 className="font-display text-gold text-glow text-[clamp(2rem,6vmin,5rem)] font-black">{title}</h1>
      <p className="max-w-xl text-[clamp(1rem,2.4vmin,1.6rem)] text-white/70">{text}</p>
      <Link href="/dashboard" className="mt-4 rounded-full border border-white/20 bg-white/10 px-6 py-3 font-semibold hover:bg-white/20">
        Go to Admin Mode
      </Link>
    </div>
  );
}
