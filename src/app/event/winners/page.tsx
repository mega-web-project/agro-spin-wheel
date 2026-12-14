"use client";

import { useMemo } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Clock, Gift as GiftIcon, Sparkles, Trophy, UserCheck } from "lucide-react";
import { EventBranding, EventFrame } from "@/components/event/event-frame";
import { EventControls } from "@/components/event/event-controls";
import { useCurrentDrawState } from "@/hooks/use-app-data";
import { formatTime } from "@/lib/format";
import type { Gift, WheelMode, Winner } from "@/lib/types";
import { cn } from "@/lib/utils";

/**
 * Live winners board. useLiveQuery (Dexie liveQuery) re-runs on every IndexedDB
 * change — including changes made in other tabs/windows — so this screen updates
 * instantly without refreshing. A winner's gift stays hidden until it has been
 * revealed on the event screen.
 */
export default function WinnersBoardPage() {
  const data = useCurrentDrawState();
  const giftMap = useMemo(() => new Map(data?.gifts.map((g) => [g.id, g]) ?? []), [data?.gifts]);
  const winners = useMemo(() => (data?.winners ?? []).slice().sort((a, b) => b.drawNumber - a.drawNumber), [data?.winners]);

  if (!data?.settings) return <EventFrame settings={undefined}>{null}</EventFrame>;
  const settings = data.settings;
  const mode: WheelMode = settings.wheelMode ?? "gifts";
  const latest = winners[0];
  const rest = winners.slice(1);

  const stats = [
    { label: "Total winners", value: data.winnersCount.toLocaleString(), icon: Trophy, color: "var(--ev-primary)" },
    { label: "Gifts awarded", value: `${(data.giftUnitsTotal - data.giftUnitsRemaining).toLocaleString()} / ${data.giftUnitsTotal.toLocaleString()}`, icon: GiftIcon, color: "#34d399" },
    { label: "Gifts remaining", value: data.giftUnitsRemaining.toLocaleString(), icon: Sparkles, color: "var(--ev-accent)" },
    { label: "Still in the draw", value: data.remainingEmployees.toLocaleString(), icon: UserCheck, color: "#a78bfa" },
  ];

  return (
    <EventFrame settings={settings}>
      <header className="flex items-start justify-between gap-4 px-[3vmin] pt-[2.2vmin]">
        <div className="min-w-0">
          <EventBranding settings={settings} compact />
          <p className="font-display mt-[0.6vmin] text-[clamp(1rem,3vmin,2.2rem)] font-bold tracking-[0.2em] text-white/90">WINNERS BOARD</p>
        </div>
        <EventControls settings={settings} view="board" />
      </header>

      <div className="grid grid-cols-2 gap-[1.4vmin] px-[3vmin] pt-[2vmin] md:grid-cols-4">
        {stats.map((s) => (
          <div key={s.label} className="glass flex items-center gap-[1.4vmin] rounded-[1.6vmin] p-[1.6vmin]" data-testid={`board-${s.label}`}>
            <div className="flex size-[5.5vmin] min-h-9 min-w-9 items-center justify-center rounded-[1.2vmin]" style={{ background: `color-mix(in srgb, ${s.color} 22%, transparent)`, color: s.color }}>
              <s.icon className="size-[55%]" />
            </div>
            <div>
              <p className="text-[clamp(1.2rem,4vmin,3rem)] leading-none font-black tabular-nums">{s.value}</p>
              <p className="mt-1 text-[clamp(0.6rem,1.3vmin,0.9rem)] tracking-[0.15em] text-white/60 uppercase">{s.label}</p>
            </div>
          </div>
        ))}
      </div>

      <main className="grid min-h-0 flex-1 gap-[2.4vmin] px-[3vmin] py-[2.4vmin] lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.6fr)]">
        <section className="flex min-h-0 flex-col">
          <p className="mb-[1.2vmin] text-[clamp(0.7rem,1.6vmin,1.1rem)] font-semibold tracking-[0.25em] text-[var(--ev-primary)] uppercase">Latest winner</p>
          <AnimatePresence mode="wait">
            {latest ? (
              <LatestCard key={latest.id + (latest.revealedAt ? "-r" : "")} winner={latest} gift={giftMap.get(latest.giftId)} mode={mode} />
            ) : (
              <motion.div key="empty" className="glass flex flex-1 flex-col items-center justify-center rounded-[2vmin] p-[4vmin] text-center" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
                <Trophy className="mb-4 size-[10vmin] text-[var(--ev-primary)] opacity-70" />
                <p className="font-display text-gold text-[clamp(1.4rem,4vmin,3rem)] font-black">The draw is about to begin</p>
                <p className="mt-2 text-[clamp(0.9rem,2vmin,1.4rem)] text-white/60">Winners will appear here live.</p>
              </motion.div>
            )}
          </AnimatePresence>
        </section>

        <section className="flex min-h-0 flex-col">
          <p className="mb-[1.2vmin] text-[clamp(0.7rem,1.6vmin,1.1rem)] font-semibold tracking-[0.25em] text-white/60 uppercase">All winners</p>
          <div className="min-h-0 flex-1 overflow-y-auto pr-1">
            {rest.length === 0 ? (
              <p className="glass rounded-[1.6vmin] p-[3vmin] text-center text-[clamp(0.85rem,1.8vmin,1.2rem)] text-white/50">
                {latest ? "More winners will appear here." : "No winners yet."}
              </p>
            ) : (
              <motion.ul layout className="grid grid-cols-1 gap-[1.2vmin] sm:grid-cols-2 2xl:grid-cols-3" data-testid="board-list">
                <AnimatePresence initial={false}>
                  {rest.map((w, i) => (
                    <WinnerRow key={w.id} winner={w} gift={giftMap.get(w.giftId)} recent={i < 3} mode={mode} />
                  ))}
                </AnimatePresence>
              </motion.ul>
            )}
          </div>
        </section>
      </main>
    </EventFrame>
  );
}

/** Hide the surprise until revealed on the event screen: the gift (employee wheel) or the name (gift wheel). */
function visibility(winner: Winner, mode: WheelMode) {
  const revealed = !!winner.revealedAt;
  return { showGift: revealed || mode === "gifts", showName: revealed || mode === "employees" };
}

function LatestCard({ winner, gift, mode }: { winner: Winner; gift: Gift | undefined; mode: WheelMode }) {
  const { showGift, showName } = visibility(winner, mode);
  return (
    <motion.div
      className="relative flex flex-1 flex-col items-center justify-center overflow-hidden rounded-[2vmin] border-2 border-[color:var(--ev-primary)]/70 bg-gradient-to-b from-white/15 to-white/5 p-[3vmin] text-center shadow-[0_0_60px_color-mix(in_srgb,var(--ev-primary)_35%,transparent)]"
      initial={{ opacity: 0, scale: 0.85, y: 30 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.95 }}
      transition={{ type: "spring", stiffness: 140, damping: 16 }}
      data-testid="latest-winner"
    >
      <div className="animate-shimmer pointer-events-none absolute inset-0 opacity-40" />
      <span className="absolute top-[2vmin] left-[2vmin] rounded-full bg-[var(--ev-primary)] px-3 py-1 text-[clamp(0.65rem,1.4vmin,1rem)] font-black text-black">
        #{winner.drawNumber}
      </span>
      <div className="relative mb-[2.4vmin] flex size-[clamp(120px,26vmin,320px)] items-center justify-center overflow-hidden rounded-[2vmin] bg-white shadow-2xl">
        {showGift && gift?.image ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={gift.image} alt={winner.giftName} className="size-full object-contain p-[1.5vmin]" />
        ) : (
          <div className="flex size-full items-center justify-center bg-gradient-to-br from-amber-200 via-amber-400 to-amber-700">
            <motion.div animate={showGift ? {} : { rotate: [0, -8, 8, 0] }} transition={{ repeat: Infinity, duration: 1.6 }}>
              <GiftIcon className="size-[12vmin] text-violet-800" />
            </motion.div>
          </div>
        )}
      </div>
      <p className="text-[clamp(1.6rem,6vmin,4.6rem)] leading-tight font-black" data-testid="latest-name">
        {showName ? winner.employeeName : "Winner being revealed…"}
      </p>
      {showName && winner.department && <p className="mt-[0.6vmin] text-[clamp(0.8rem,2vmin,1.4rem)] tracking-[0.2em] text-[var(--ev-accent)] uppercase">{winner.department}</p>}
      <p className="font-display text-gold text-glow mt-[1.6vmin] text-[clamp(1.3rem,4.6vmin,3.6rem)] leading-tight font-black" data-testid="latest-gift">
        {showGift ? winner.giftName : "Mystery gift…"}
      </p>
      <p className="mt-[1.2vmin] flex items-center gap-1.5 text-[clamp(0.7rem,1.5vmin,1rem)] text-white/50">
        <Clock className="size-[1.1em]" /> {formatTime(winner.wonAt)}
      </p>
    </motion.div>
  );
}

function WinnerRow({ winner, gift, recent, mode }: { winner: Winner; gift: Gift | undefined; recent: boolean; mode: WheelMode }) {
  const { showGift, showName } = visibility(winner, mode);
  return (
    <motion.li
      layout
      initial={{ opacity: 0, y: -24, scale: 0.9 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, scale: 0.9 }}
      transition={{ type: "spring", stiffness: 200, damping: 22 }}
      className={cn("glass flex items-center gap-[1.4vmin] rounded-[1.4vmin] p-[1.3vmin]", recent && "ring-1 ring-white/25")}
    >
      <div className="flex size-[7vmin] min-h-12 min-w-12 shrink-0 items-center justify-center overflow-hidden rounded-[1vmin] bg-white">
        {showGift && gift?.image ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={gift.image} alt="" className="size-full object-contain" />
        ) : (
          <GiftIcon className="size-1/2 text-violet-600" />
        )}
      </div>
      <div className="min-w-0 flex-1">
        <p className="truncate text-[clamp(0.9rem,2.2vmin,1.5rem)] font-bold">{showName ? winner.employeeName : "Winner being revealed…"}</p>
        <p className="truncate text-[clamp(0.75rem,1.7vmin,1.15rem)] font-semibold text-[var(--ev-primary)]">{showGift ? winner.giftName : "Mystery gift…"}</p>
        <p className="truncate text-[clamp(0.6rem,1.3vmin,0.9rem)] text-white/50">
          {[winner.department, formatTime(winner.wonAt)].filter(Boolean).join(" · ")}
        </p>
      </div>
      <span className="self-start text-[clamp(0.6rem,1.3vmin,0.9rem)] font-bold text-white/40">#{winner.drawNumber}</span>
    </motion.li>
  );
}
