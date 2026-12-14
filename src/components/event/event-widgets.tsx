"use client";

import { AnimatePresence, motion } from "framer-motion";
import { Gift as GiftIcon, Trophy, UserCheck, Users } from "lucide-react";
import { formatTime } from "@/lib/format";
import type { Gift, WheelMode, Winner } from "@/lib/types";
import { cn } from "@/lib/utils";

export interface EventStats {
  totalEmployees: number;
  remainingEmployees: number;
  winnersCount: number;
  giftUnitsRemaining: number;
  giftUnitsTotal: number;
}

export function StatCards({ stats, layout }: { stats: EventStats; layout: "column" | "row" }) {
  const items = [
    { label: "Total employees", value: stats.totalEmployees, icon: Users, color: "var(--ev-accent)" },
    { label: "Employees remaining", value: stats.remainingEmployees, icon: UserCheck, color: "#a78bfa" },
    { label: "Winners", value: stats.winnersCount, icon: Trophy, color: "var(--ev-primary)" },
    { label: "Gifts remaining", value: stats.giftUnitsRemaining, icon: GiftIcon, color: "#34d399" },
  ];
  return (
    <div className={cn(layout === "column" ? "flex flex-col gap-[1.6vmin]" : "grid grid-cols-4 gap-2")}>
      {items.map((s) => (
        <div key={s.label} className={cn("glass rounded-[1.6vmin]", layout === "column" ? "flex items-center gap-[1.6vmin] p-[1.8vmin]" : "p-2 text-center")} data-testid={`stat-${s.label}`}>
          <div
            className={cn("flex shrink-0 items-center justify-center rounded-[1.2vmin]", layout === "column" ? "size-[6vmin] min-w-10 min-h-10" : "mx-auto mb-1 size-7")}
            style={{ background: `color-mix(in srgb, ${s.color} 22%, transparent)`, color: s.color }}
          >
            <s.icon className={layout === "column" ? "size-[55%]" : "size-4"} />
          </div>
          <div className="min-w-0">
            <motion.p
              key={s.value}
              initial={{ scale: 1.4, opacity: 0.4 }}
              animate={{ scale: 1, opacity: 1 }}
              className={cn("leading-none font-black tabular-nums", layout === "column" ? "text-[clamp(1.4rem,5vmin,3.6rem)]" : "text-xl")}
            >
              {s.value.toLocaleString()}
            </motion.p>
            <p className={cn("mt-1 text-white/60 uppercase", layout === "column" ? "text-[clamp(0.6rem,1.4vmin,0.95rem)] tracking-[0.15em]" : "text-[10px] leading-tight")}>{s.label}</p>
          </div>
        </div>
      ))}
    </div>
  );
}

export function DrawProgress({ stats }: { stats: EventStats }) {
  const denom = Math.max(1, Math.min(stats.totalEmployees, stats.giftUnitsTotal));
  const pct = Math.min(100, Math.round((stats.winnersCount / denom) * 100));
  return (
    <div className="glass rounded-[1.6vmin] p-[1.8vmin]">
      <div className="mb-[1vmin] flex justify-between text-[clamp(0.6rem,1.4vmin,0.95rem)] tracking-[0.15em] text-white/60 uppercase">
        <span>Draw progress</span>
        <span className="font-bold text-white">{pct}%</span>
      </div>
      <div className="h-[1.2vmin] min-h-2 overflow-hidden rounded-full bg-white/10">
        <motion.div
          className="h-full rounded-full"
          style={{ background: "linear-gradient(90deg, var(--ev-secondary), var(--ev-accent), var(--ev-primary))" }}
          initial={{ width: 0 }}
          animate={{ width: `${pct}%` }}
          transition={{ type: "spring", stiffness: 60, damping: 15 }}
        />
      </div>
    </div>
  );
}

/**
 * Until the reveal has happened on the event screen, the surprise part stays hidden so a
 * second screen never spoils it: the gift (employee wheel) or the winner's name (gift wheel).
 */
export function RecentWinners({ winners, gifts, mode, limit = 6 }: { winners: Winner[]; gifts: Map<string, Gift>; mode: WheelMode; limit?: number }) {
  const list = winners.slice(-limit).reverse();
  return (
    <div className="glass flex min-h-0 flex-col rounded-[1.6vmin] p-[1.8vmin]">
      <p className="mb-[1.2vmin] flex items-center gap-2 text-[clamp(0.65rem,1.5vmin,1rem)] font-semibold tracking-[0.2em] text-white/70 uppercase">
        <Trophy className="size-[1.2em] text-[var(--ev-primary)]" /> Latest winners
      </p>
      {list.length === 0 ? (
        <p className="py-[3vmin] text-center text-[clamp(0.75rem,1.6vmin,1.1rem)] text-white/50">Winners will appear here</p>
      ) : (
        <ul className="flex min-h-0 flex-col gap-[1vmin] overflow-hidden">
          <AnimatePresence initial={false}>
            {list.map((w, i) => {
              const g = gifts.get(w.giftId);
              const revealed = !!w.revealedAt;
              const showGift = revealed || mode === "gifts";
              const showName = revealed || mode === "employees";
              return (
                <motion.li
                  key={w.id}
                  layout
                  initial={{ opacity: 0, x: 60, scale: 0.9 }}
                  animate={{ opacity: 1, x: 0, scale: 1 }}
                  exit={{ opacity: 0 }}
                  className={cn("flex items-center gap-[1.2vmin] rounded-[1.2vmin] p-[1vmin]", i === 0 ? "bg-white/12 ring-1 ring-[color:var(--ev-primary)]/60" : "bg-white/5")}
                >
                  <div className="flex size-[5vmin] min-h-9 min-w-9 shrink-0 items-center justify-center overflow-hidden rounded-[1vmin] bg-white">
                    {showGift && g?.image ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={g.image} alt="" className="size-full object-contain" />
                    ) : (
                      <GiftIcon className="size-1/2 text-violet-600" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[clamp(0.8rem,1.9vmin,1.35rem)] font-bold">{showName ? w.employeeName : "Winner being revealed…"}</p>
                    <p className="truncate text-[clamp(0.65rem,1.45vmin,1rem)] text-[var(--ev-primary)]">{showGift ? w.giftName : "Mystery gift…"}</p>
                  </div>
                  <span className="text-[clamp(0.6rem,1.3vmin,0.9rem)] text-white/40">{formatTime(w.wonAt)}</span>
                </motion.li>
              );
            })}
          </AnimatePresence>
        </ul>
      )}
    </div>
  );
}
