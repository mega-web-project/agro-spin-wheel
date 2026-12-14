"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import { Download, FileJson, Gift as GiftIcon, PartyPopper, Trophy } from "lucide-react";
import { downloadFile, exportSession, slugify, stamp, winnersToCsv } from "@/lib/backup";
import { celebrate, goldRain } from "@/lib/confetti";
import type { EndReason } from "@/lib/draw";
import { playFinale } from "@/lib/sound";
import type { AppSettings, DrawSession, Gift, Winner } from "@/lib/types";

const TITLES: Record<NonNullable<EndReason> | "COMPLETED", string> = {
  ALL_WON: "ALL EMPLOYEES HAVE WON!",
  NO_GIFTS: "NO MORE GIFTS AVAILABLE",
  COMPLETED: "THE DRAW IS COMPLETE",
};

export function FinalScreen({
  reason,
  session,
  settings,
  winners,
  gifts,
}: {
  reason: NonNullable<EndReason> | "COMPLETED";
  session: DrawSession;
  settings: AppSettings;
  winners: Winner[];
  gifts: Map<string, Gift>;
}) {
  const colors = useRef([settings.primaryColor, settings.secondaryColor, settings.accentColor, "#ffffff"]);
  useEffect(() => {
    playFinale();
    celebrate(colors.current, 4000);
    const t = setTimeout(() => goldRain(colors.current), 1200);
    return () => clearTimeout(t);
  }, []);

  const base = `final-results-${slugify(session.name)}-${stamp()}`;
  const ordered = winners.slice().sort((a, b) => a.drawNumber - b.drawNumber);

  return (
    <motion.div className="absolute inset-0 z-40 flex flex-col items-center overflow-hidden px-[4vmin] pt-[3vmin] pb-[2vmin]" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
      <div className="absolute inset-0 bg-[#05020d]/70 backdrop-blur-sm" />
      <div className="relative flex w-full max-w-[1600px] min-h-0 flex-1 flex-col items-center">
        <motion.div initial={{ scale: 0, rotate: -20 }} animate={{ scale: 1, rotate: 0 }} transition={{ type: "spring", stiffness: 120, damping: 10 }}>
          <PartyPopper className="size-[9vmin] text-[var(--ev-primary)] drop-shadow-[0_0_30px_rgba(255,200,80,0.6)]" />
        </motion.div>
        <motion.h2
          className="font-display text-gold text-glow mt-[1.5vmin] text-center text-[clamp(1.8rem,7vmin,6rem)] leading-none font-black"
          initial={{ y: 40, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          transition={{ delay: 0.3 }}
          data-testid="final-title"
        >
          {TITLES[reason]}
        </motion.h2>
        <p className="mt-[1.5vmin] text-center text-[clamp(0.9rem,2.6vmin,2rem)] text-white/80">
          Congratulations to all {winners.length} winners · Thank you for celebrating with {settings.companyName}!
        </p>

        <div className="mt-[3vmin] grid min-h-0 w-full flex-1 auto-rows-min grid-cols-[repeat(auto-fill,minmax(min(100%,clamp(220px,26vmin,340px)),1fr))] gap-[1.4vmin] overflow-y-auto pr-1">
          {ordered.map((w, i) => {
            const g = gifts.get(w.giftId);
            return (
              <motion.div
                key={w.id}
                className="glass flex items-center gap-[1.2vmin] rounded-[1.4vmin] p-[1.2vmin]"
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.6 + Math.min(i, 40) * 0.04 }}
              >
                <div className="flex size-[6vmin] min-h-10 min-w-10 shrink-0 items-center justify-center overflow-hidden rounded-[1vmin] bg-white">
                  {g?.image ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={g.image} alt="" className="size-full object-contain" />
                  ) : (
                    <GiftIcon className="size-1/2 text-violet-600" />
                  )}
                </div>
                <div className="min-w-0">
                  <p className="truncate text-[clamp(0.85rem,2vmin,1.4rem)] font-bold">{w.employeeName}</p>
                  <p className="truncate text-[clamp(0.7rem,1.6vmin,1.1rem)] text-[var(--ev-primary)]">{w.giftName}</p>
                  {w.department && <p className="truncate text-[clamp(0.6rem,1.3vmin,0.9rem)] text-white/50">{w.department}</p>}
                </div>
              </motion.div>
            );
          })}
        </div>

        <div className="mt-[2vmin] flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={() => downloadFile(`${base}.csv`, winnersToCsv(winners), "text/csv")}
            className="gold-button inline-flex items-center gap-2 rounded-full px-6 py-3 text-[clamp(0.9rem,2vmin,1.3rem)] font-bold"
          >
            <Download className="size-5" /> Export results (CSV)
          </button>
          <button
            type="button"
            onClick={async () => downloadFile(`${base}.json`, JSON.stringify(await exportSession(session.id), null, 2))}
            className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-6 py-3 text-[clamp(0.9rem,2vmin,1.3rem)] font-semibold hover:bg-white/20"
          >
            <FileJson className="size-5" /> Export JSON
          </button>
          <Link
            href="/event/winners"
            className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-6 py-3 text-[clamp(0.9rem,2vmin,1.3rem)] font-semibold hover:bg-white/20"
          >
            <Trophy className="size-5" /> Winners board
          </Link>
        </div>
      </div>
    </motion.div>
  );
}
