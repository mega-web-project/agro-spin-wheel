"use client";

import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowRight, Gift as GiftIcon, RotateCcw, Sparkles } from "lucide-react";
import { burst, celebrate, goldRain } from "@/lib/confetti";
import { markRevealed } from "@/lib/draw";
import { playFanfare, playReveal, playSuspense } from "@/lib/sound";
import type { AppSettings, Gift, Winner } from "@/lib/types";
import { cn } from "@/lib/utils";

export type RevealStage = "announce" | "mystery" | "opening" | "reveal";

/**
 * Presentation-only sequence. The winner and gift were already committed to the
 * database before this component mounts; nothing here can change them.
 */
export function WinnerReveal({
  winner,
  gift,
  settings,
  initialStage = "announce",
  onContinue,
}: {
  winner: Winner;
  gift: Gift | undefined;
  settings: AppSettings;
  initialStage?: RevealStage;
  onContinue: () => Promise<void>;
}) {
  const [stage, setStage] = useState<RevealStage>(initialStage);
  const [busy, setBusy] = useState(false);
  const colors = [settings.primaryColor, settings.secondaryColor, settings.accentColor, "#ffffff"];
  const mystery = settings.mysteryRevealEnabled;
  // Latest settings for effects, without re-triggering stage effects when settings change.
  const live = useRef({ colors, mystery });
  useEffect(() => {
    live.current = { colors, mystery };
  });

  // Stage side-effects (sound/confetti) — run once per stage entry.
  useEffect(() => {
    const { colors: c, mystery: m } = live.current;
    if (stage === "announce") {
      playFanfare();
      burst(c);
      celebrate(c);
      const t = setTimeout(() => setStage(m ? "mystery" : "reveal"), 4200);
      return () => clearTimeout(t);
    }
    if (stage === "opening") {
      playSuspense();
      const t = setTimeout(() => setStage("reveal"), 1700);
      return () => clearTimeout(t);
    }
    if (stage === "reveal") {
      playReveal();
      goldRain(c);
      setTimeout(() => burst(c), 350);
      // Presentation bookkeeping only; failures must not affect the committed result.
      markRevealed(winner.id).catch(() => {});
    }
  }, [stage, winner.id]);

  const next = () => setStage(mystery ? "mystery" : "reveal");
  const name = winner.employeeName.toUpperCase();

  return (
    <motion.div
      className="fixed inset-0 z-50 flex items-center justify-center overflow-hidden px-[4vmin] py-[3vmin]"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      role="dialog"
      aria-modal
      aria-label="Winner announcement"
    >
      <div className="absolute inset-0 bg-[#05020d]/85 backdrop-blur-md" />
      <Rays />

      <AnimatePresence mode="wait">
        {stage === "announce" && (
          <motion.div key="announce" className="relative text-center" exit={{ opacity: 0, scale: 0.9, transition: { duration: 0.4 } }}>
            <motion.p
              className="font-display text-gold text-glow text-[clamp(2.2rem,9vmin,8rem)] leading-none font-black tracking-wide"
              initial={{ scale: 3, opacity: 0, filter: "blur(20px)" }}
              animate={{ scale: 1, opacity: 1, filter: "blur(0px)" }}
              transition={{ type: "spring", stiffness: 120, damping: 14 }}
            >
              CONGRATULATIONS!
            </motion.p>
            <motion.div
              className="mx-auto my-[3vmin] h-[3px] w-[40vmin] rounded-full"
              style={{ background: "linear-gradient(90deg, transparent, var(--ev-primary), transparent)" }}
              initial={{ scaleX: 0 }}
              animate={{ scaleX: 1 }}
              transition={{ delay: 0.5, duration: 0.6 }}
            />
            <h2 className="text-[clamp(2.4rem,11vmin,10rem)] leading-[1.05] font-black text-white drop-shadow-[0_6px_30px_rgba(0,0,0,0.6)]" data-testid="winner-name">
              {name.split("").map((ch, i) => (
                <motion.span
                  key={i}
                  className="inline-block"
                  initial={{ y: 80, opacity: 0, rotateX: -90 }}
                  animate={{ y: 0, opacity: 1, rotateX: 0 }}
                  transition={{ delay: 0.7 + i * 0.035, type: "spring", stiffness: 200, damping: 16 }}
                >
                  {ch === " " ? " " : ch}
                </motion.span>
              ))}
            </h2>
            {winner.department && (
              <motion.p
                className="mt-[2vmin] text-[clamp(1rem,3.2vmin,2.4rem)] font-medium tracking-[0.25em] text-[var(--ev-accent)] uppercase"
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 1.3 }}
              >
                {winner.department}
              </motion.p>
            )}
            <motion.button
              type="button"
              onClick={next}
              className="mt-[5vmin] inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-6 py-3 text-[clamp(0.9rem,2vmin,1.4rem)] font-semibold text-white/90 backdrop-blur hover:bg-white/20"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ delay: 1.8 }}
            >
              {mystery ? "See the prize" : "Reveal the gift"} <ArrowRight className="size-5" />
            </motion.button>
          </motion.div>
        )}

        {(stage === "mystery" || stage === "opening") && (
          <motion.div
            key="mystery"
            className="relative flex flex-col items-center text-center"
            initial={{ opacity: 0, y: 40 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, scale: 1.1, transition: { duration: 0.35 } }}
          >
            <p className="text-[clamp(1.2rem,4.5vmin,3.6rem)] font-black tracking-wide text-white">{name}</p>
            <p className="font-display text-gold text-glow mt-[1vmin] text-[clamp(1.4rem,5.5vmin,4.6rem)] font-black">YOU HAVE WON A SPECIAL GIFT!</p>
            <div className="my-[4vmin]">
              <GiftBox opening={stage === "opening"} />
            </div>
            <motion.button
              type="button"
              disabled={stage === "opening"}
              onClick={() => setStage("opening")}
              className="gold-button animate-pulse-ring rounded-full px-[6vmin] py-[2.2vmin] text-[clamp(1.2rem,4vmin,3rem)] font-black tracking-wider disabled:opacity-60"
              animate={stage === "opening" ? { scale: 0.9, opacity: 0 } : { scale: [1, 1.06, 1] }}
              transition={stage === "opening" ? { duration: 0.3 } : { repeat: Infinity, duration: 1.4 }}
              data-testid="open-gift"
            >
              <Sparkles className="mr-2 inline size-[0.9em]" />
              OPEN YOUR GIFT
            </motion.button>
          </motion.div>
        )}

        {stage === "reveal" && (
          <motion.div key="reveal" className="relative flex max-h-full w-full max-w-[min(1400px,96vw)] flex-col items-center text-center" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
            <motion.div
              className="relative mb-[3vmin]"
              initial={{ scale: 0, rotate: -12 }}
              animate={{ scale: 1, rotate: 0 }}
              transition={{ type: "spring", stiffness: 140, damping: 12 }}
            >
              <div className="absolute inset-[-12%] rounded-full blur-3xl" style={{ background: "radial-gradient(circle, var(--ev-primary), transparent 70%)", opacity: 0.55 }} />
              <div className="relative flex size-[clamp(160px,36vmin,440px)] items-center justify-center overflow-hidden rounded-[2.2vmin] border-[0.5vmin] border-[color:var(--ev-primary)] bg-white shadow-[0_0_80px_rgba(255,200,80,0.45)]">
                {gift?.image ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={gift.image} alt={winner.giftName} className="size-full object-contain p-[2vmin]" />
                ) : (
                  <div className="flex size-full items-center justify-center bg-gradient-to-br from-violet-700 to-fuchsia-600">
                    <GiftIcon className="size-1/2 text-amber-300" />
                  </div>
                )}
                <div className="animate-shimmer pointer-events-none absolute inset-0" />
              </div>
            </motion.div>
            <motion.p
              className="text-[clamp(1.6rem,6.5vmin,5.5rem)] leading-tight font-black text-white"
              initial={{ opacity: 0, y: 30 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.3 }}
            >
              {name}
            </motion.p>
            <motion.p
              className="my-[0.8vmin] text-[clamp(0.9rem,2.6vmin,2rem)] font-semibold tracking-[0.5em] text-[var(--ev-accent)]"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ delay: 0.6 }}
            >
              HAS WON
            </motion.p>
            <motion.p
              className="font-display text-gold text-glow text-[clamp(1.8rem,7.5vmin,6.5rem)] leading-tight font-black"
              initial={{ opacity: 0, scale: 0.6 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ delay: 0.9, type: "spring", stiffness: 160, damping: 12 }}
              data-testid="gift-name"
            >
              {winner.giftName.toUpperCase()}
            </motion.p>
            {winner.giftDescription && (
              <motion.p
                className="mt-[1.5vmin] line-clamp-3 max-w-[80vmin] text-[clamp(0.9rem,2.4vmin,1.8rem)] text-white/75"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ delay: 1.3 }}
              >
                {winner.giftDescription}
              </motion.p>
            )}
            <motion.div className="mt-[4vmin] flex flex-wrap items-center justify-center gap-4" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 1.6 }}>
              {mystery && (
                <button
                  type="button"
                  onClick={() => setStage("mystery")}
                  disabled={busy}
                  className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-5 py-3 text-[clamp(0.85rem,1.8vmin,1.2rem)] text-white/80 hover:bg-white/20"
                >
                  <RotateCcw className="size-4" /> Replay reveal
                </button>
              )}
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

export function Rays() {
  return (
    <div className="pointer-events-none absolute top-1/2 left-1/2 size-[180vmax] -translate-x-1/2 -translate-y-1/2 opacity-25">
      <div
        className="animate-rays size-full"
        style={{
          background:
            "repeating-conic-gradient(from 0deg, color-mix(in srgb, var(--ev-primary) 60%, transparent) 0deg 6deg, transparent 6deg 18deg)",
          maskImage: "radial-gradient(circle, black 0%, transparent 55%)",
          WebkitMaskImage: "radial-gradient(circle, black 0%, transparent 55%)",
        }}
      />
    </div>
  );
}

function GiftBox({ opening }: { opening: boolean }) {
  const size = "clamp(150px, 34vmin, 380px)";
  return (
    <motion.div
      className="relative"
      style={{ width: size, height: size }}
      animate={
        opening
          ? { rotate: [0, -6, 6, -8, 8, -10, 10, -4, 0], scale: [1, 1.03, 1.06, 1.08, 1.1, 1.1] }
          : { y: [0, -14, 0] }
      }
      transition={opening ? { duration: 1.2, ease: "easeInOut" } : { repeat: Infinity, duration: 2.4, ease: "easeInOut" }}
    >
      {/* glow */}
      <div className="absolute inset-[-20%] rounded-full blur-3xl" style={{ background: "radial-gradient(circle, var(--ev-primary), transparent 65%)", opacity: opening ? 0.9 : 0.5 }} />
      {/* light burst when opening */}
      <AnimatePresence>
        {opening && (
          <motion.div
            className="absolute top-[22%] left-1/2 h-[10%] w-[80%] -translate-x-1/2 rounded-full bg-white blur-xl"
            initial={{ opacity: 0, scaleY: 0.2 }}
            animate={{ opacity: [0, 0, 1], scaleY: [0.2, 0.2, 6] }}
            transition={{ duration: 1.6, times: [0, 0.75, 1] }}
          />
        )}
      </AnimatePresence>
      {/* body */}
      <div
        className="absolute inset-x-[6%] top-[34%] bottom-0 rounded-b-[6%] shadow-[0_30px_60px_rgba(0,0,0,0.6)]"
        style={{ background: "linear-gradient(135deg, #fff1b8 0%, var(--ev-primary) 35%, #8a5a00 100%)" }}
      >
        <div className="absolute inset-y-0 left-1/2 w-[16%] -translate-x-1/2" style={{ background: "linear-gradient(90deg, #4c1d95, var(--ev-secondary), #4c1d95)" }} />
        <div className="absolute inset-0 rounded-b-[6%] bg-[linear-gradient(180deg,rgba(0,0,0,0.25),transparent_30%)]" />
      </div>
      {/* lid */}
      <motion.div
        className="absolute inset-x-0 top-[22%] h-[16%] origin-bottom-left"
        animate={opening ? { y: ["0%", "0%", "-260%"], rotate: [0, 0, -28], x: ["0%", "0%", "-10%"], opacity: [1, 1, 0.9] } : {}}
        transition={{ duration: 1.6, times: [0, 0.72, 1], ease: "easeOut" }}
      >
        <div className="absolute inset-0 rounded-[6%] shadow-lg" style={{ background: "linear-gradient(135deg, #fff6d0 0%, var(--ev-primary) 40%, #9a6b00 100%)" }} />
        <div className="absolute inset-y-0 left-1/2 w-[16%] -translate-x-1/2" style={{ background: "linear-gradient(90deg, #4c1d95, var(--ev-secondary), #4c1d95)" }} />
        {/* bow */}
        <div className="absolute bottom-[90%] left-1/2 h-[140%] w-[70%] -translate-x-1/2">
          <div className="absolute bottom-0 left-[8%] h-full w-[44%] origin-bottom-right -rotate-[28deg] rounded-[50%_50%_10%_50%] border-[0.6vmin] border-[#4c1d95]" style={{ background: "var(--ev-secondary)" }} />
          <div className="absolute right-[8%] bottom-0 h-full w-[44%] origin-bottom-left rotate-[28deg] rounded-[50%_50%_50%_10%] border-[0.6vmin] border-[#4c1d95]" style={{ background: "var(--ev-secondary)" }} />
          <div className="absolute bottom-[-12%] left-1/2 size-[26%] -translate-x-1/2 rounded-full border-[0.5vmin] border-[#4c1d95] bg-[#a78bfa]" />
        </div>
      </motion.div>
      {/* sparkles */}
      {[...Array(6)].map((_, i) => (
        <motion.span
          key={i}
          className={cn("absolute text-[clamp(14px,3vmin,32px)] text-amber-200")}
          style={{ left: `${[2, 88, 12, 80, 50, 95][i]}%`, top: `${[20, 15, 70, 75, -5, 45][i]}%` }}
          animate={{ opacity: [0, 1, 0], scale: [0.5, 1.2, 0.5] }}
          transition={{ repeat: Infinity, duration: 1.8, delay: i * 0.3 }}
        >
          ✦
        </motion.span>
      ))}
    </motion.div>
  );
}
