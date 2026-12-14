"use client";

import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowRight, Gift as GiftIcon, RotateCcw } from "lucide-react";
import { burst, celebrate, goldRain } from "@/lib/confetti";
import { markRevealed } from "@/lib/draw";
import { randomInt } from "@/lib/random";
import { playFanfare, playReveal, playTick } from "@/lib/sound";
import type { AppSettings, Gift, Winner } from "@/lib/types";
import { Rays } from "./winner-reveal";

export type GiftFirstStage = "prize" | "shuffle" | "winner";

/**
 * Gift-first presentation: the wheel landed on a gift, then the matched employee is revealed.
 * The winner + gift were committed to the database before the wheel even started;
 * this component only presents that stored record and can never change it.
 */
export function GiftFirstReveal({
  winner,
  gift,
  settings,
  candidates,
  initialStage = "prize",
  onContinue,
}: {
  winner: Winner;
  gift: Gift | undefined;
  settings: AppSettings;
  /** Names used for the suspense roulette (eligible employees at spin time). */
  candidates: string[];
  initialStage?: GiftFirstStage;
  onContinue: () => Promise<void>;
}) {
  const [stage, setStage] = useState<GiftFirstStage>(initialStage);
  const [rouletteName, setRouletteName] = useState("");
  const [busy, setBusy] = useState(false);
  const colors = [settings.primaryColor, settings.secondaryColor, settings.accentColor, "#ffffff"];
  const suspense = settings.mysteryRevealEnabled;
  const live = useRef({ colors, suspense, candidates });
  useEffect(() => {
    live.current = { colors, suspense, candidates };
  });

  useEffect(() => {
    const { colors: c, suspense: s, candidates: names } = live.current;
    if (stage === "prize") {
      playReveal();
      burst(c);
      const t = setTimeout(() => setStage(s ? "shuffle" : "winner"), 4500);
      return () => clearTimeout(t);
    }
    if (stage === "shuffle") {
      const pool = names.filter((n) => n !== winner.employeeName);
      let delay = 55;
      let timer: ReturnType<typeof setTimeout>;
      const step = () => {
        if (delay > 420) {
          setRouletteName(winner.employeeName);
          timer = setTimeout(() => setStage("winner"), 900);
          return;
        }
        setRouletteName(pool.length ? pool[randomInt(pool.length)] : winner.employeeName);
        playTick();
        delay *= 1.11;
        timer = setTimeout(step, delay);
      };
      step();
      return () => clearTimeout(timer);
    }
    if (stage === "winner") {
      playFanfare();
      burst(c);
      celebrate(c);
      const t = setTimeout(() => goldRain(c), 900);
      // Presentation bookkeeping only; failures must not affect the committed result.
      markRevealed(winner.id).catch(() => {});
      return () => clearTimeout(t);
    }
  }, [stage, winner.id, winner.employeeName]);

  const name = winner.employeeName.toUpperCase();
  const giftName = winner.giftName.toUpperCase();

  const giftImage = (size: string) => (
    <div className="relative" style={{ width: size, height: size }}>
      <div className="absolute inset-[-14%] rounded-full blur-3xl" style={{ background: "radial-gradient(circle, var(--ev-primary), transparent 70%)", opacity: 0.55 }} />
      <div className="relative flex size-full items-center justify-center overflow-hidden rounded-[2vmin] border-[0.5vmin] border-[color:var(--ev-primary)] bg-white shadow-[0_0_80px_rgba(255,200,80,0.45)]">
        {gift?.image ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={gift.image} alt={winner.giftName} className="size-full object-contain p-[1.5vmin]" />
        ) : (
          <div className="flex size-full items-center justify-center bg-gradient-to-br from-violet-700 to-fuchsia-600">
            <GiftIcon className="size-1/2 text-amber-300" />
          </div>
        )}
        <div className="animate-shimmer pointer-events-none absolute inset-0" />
      </div>
    </div>
  );

  return (
    <motion.div
      className="fixed inset-0 z-50 flex items-center justify-center overflow-hidden px-[4vmin] py-[3vmin]"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      role="dialog"
      aria-modal
      aria-label="Prize and winner announcement"
    >
      <div className="absolute inset-0 bg-[#05020d]/85 backdrop-blur-md" />
      <Rays />

      <AnimatePresence mode="wait">
        {stage === "prize" && (
          <motion.div key="prize" className="relative flex flex-col items-center text-center" exit={{ opacity: 0, scale: 0.92, transition: { duration: 0.35 } }}>
            <motion.p
              className="text-[clamp(1rem,3.4vmin,2.6rem)] font-semibold tracking-[0.45em] text-[var(--ev-accent)]"
              initial={{ opacity: 0, y: -20 }}
              animate={{ opacity: 1, y: 0 }}
            >
              THIS PRIZE GOES TO…
            </motion.p>
            <motion.div className="my-[3vmin]" initial={{ scale: 0, rotate: -12 }} animate={{ scale: 1, rotate: 0 }} transition={{ type: "spring", stiffness: 140, damping: 12, delay: 0.2 }}>
              {giftImage("clamp(170px, 38vmin, 460px)")}
            </motion.div>
            <motion.p
              className="font-display text-gold text-glow text-[clamp(2rem,8vmin,7rem)] leading-tight font-black"
              initial={{ opacity: 0, scale: 0.6 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ delay: 0.6, type: "spring", stiffness: 160, damping: 12 }}
              data-testid="prize-name"
            >
              {giftName}
            </motion.p>
            {winner.giftDescription && (
              <motion.p className="mt-[1.2vmin] line-clamp-2 max-w-[80vmin] text-[clamp(0.9rem,2.4vmin,1.8rem)] text-white/75" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 1 }}>
                {winner.giftDescription}
              </motion.p>
            )}
            <motion.button
              type="button"
              onClick={() => setStage(suspense ? "shuffle" : "winner")}
              className="gold-button mt-[4vmin] inline-flex items-center gap-2 rounded-full px-[5vmin] py-[1.8vmin] text-[clamp(1rem,3vmin,2.2rem)] font-black tracking-wider"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ delay: 1.2 }}
              data-testid="reveal-winner"
            >
              REVEAL THE WINNER <ArrowRight className="size-[1em]" />
            </motion.button>
          </motion.div>
        )}

        {stage === "shuffle" && (
          <motion.div key="shuffle" className="relative flex w-full flex-col items-center text-center" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, transition: { duration: 0.25 } }}>
            <div className="mb-[2vmin] flex items-center gap-[2vmin]">
              {giftImage("clamp(70px, 12vmin, 150px)")}
              <p className="font-display text-gold text-left text-[clamp(1.2rem,4vmin,3.2rem)] font-black">{giftName}</p>
            </div>
            <p className="font-display text-glow text-[clamp(1.6rem,6vmin,5rem)] font-black tracking-wide text-white">AND THE WINNER IS…</p>
            <div className="glass mt-[4vmin] flex h-[18vmin] min-h-24 w-[min(92vw,140vmin)] items-center justify-center overflow-hidden rounded-[3vmin] border-2 border-[color:var(--ev-primary)]/60">
              <motion.p
                key={rouletteName}
                initial={{ y: "60%", opacity: 0.3 }}
                animate={{ y: 0, opacity: 1 }}
                transition={{ duration: 0.06 }}
                className="truncate px-[3vmin] text-[clamp(2rem,9vmin,8rem)] font-black text-white"
                data-testid="roulette-name"
              >
                {rouletteName.toUpperCase()}
              </motion.p>
            </div>
          </motion.div>
        )}

        {stage === "winner" && (
          <motion.div key="winner" className="relative flex max-h-full w-full max-w-[min(1500px,96vw)] flex-col items-center text-center" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
            <motion.p
              className="font-display text-gold text-glow text-[clamp(1.8rem,7vmin,6rem)] leading-none font-black tracking-wide"
              initial={{ scale: 2.6, opacity: 0, filter: "blur(16px)" }}
              animate={{ scale: 1, opacity: 1, filter: "blur(0px)" }}
              transition={{ type: "spring", stiffness: 120, damping: 14 }}
            >
              CONGRATULATIONS!
            </motion.p>
            <h2 className="mt-[2vmin] text-[clamp(2.2rem,10vmin,9rem)] leading-[1.05] font-black text-white drop-shadow-[0_6px_30px_rgba(0,0,0,0.6)]" data-testid="winner-name">
              {name.split("").map((ch, i) => (
                <motion.span
                  key={i}
                  className="inline-block"
                  initial={{ y: 70, opacity: 0, rotateX: -90 }}
                  animate={{ y: 0, opacity: 1, rotateX: 0 }}
                  transition={{ delay: 0.4 + i * 0.03, type: "spring", stiffness: 200, damping: 16 }}
                >
                  {ch === " " ? " " : ch}
                </motion.span>
              ))}
            </h2>
            {winner.department && (
              <p className="mt-[0.8vmin] text-[clamp(0.9rem,2.6vmin,2rem)] font-medium tracking-[0.25em] text-[var(--ev-accent)] uppercase">{winner.department}</p>
            )}
            <motion.div className="mt-[3vmin] flex flex-wrap items-center justify-center gap-[3vmin]" initial={{ opacity: 0, y: 30 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.9 }}>
              {giftImage("clamp(110px, 22vmin, 280px)")}
              <div className="text-left">
                <p className="text-[clamp(0.9rem,2.6vmin,2rem)] font-semibold tracking-[0.5em] text-[var(--ev-accent)]">HAS WON</p>
                <p className="font-display text-gold text-glow text-[clamp(1.6rem,6vmin,5rem)] leading-tight font-black" data-testid="gift-name">
                  {giftName}
                </p>
                {winner.giftDescription && <p className="line-clamp-2 max-w-[60vmin] text-[clamp(0.85rem,2vmin,1.5rem)] text-white/70">{winner.giftDescription}</p>}
              </div>
            </motion.div>
            <motion.div className="mt-[4vmin] flex flex-wrap items-center justify-center gap-4" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 1.5 }}>
              <button
                type="button"
                onClick={() => setStage("prize")}
                disabled={busy}
                className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-5 py-3 text-[clamp(0.85rem,1.8vmin,1.2rem)] text-white/80 hover:bg-white/20"
              >
                <RotateCcw className="size-4" /> Replay reveal
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  try {
                    await onContinue();
                  } finally {
                    setBusy(false);
                  }
                }}
                className="gold-button rounded-full px-[6vmin] py-[2vmin] text-[clamp(1.1rem,3.4vmin,2.6rem)] font-black tracking-wider disabled:opacity-60"
                data-testid="continue"
              >
                {busy ? "…" : "CONTINUE"}
              </button>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}
