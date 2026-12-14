import { memo } from "react";
import type { BackgroundStyle } from "@/lib/types";

/** Deterministic PRNG so server and client render identical star fields. */
function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const STARS = (() => {
  const r = mulberry32(42);
  return Array.from({ length: 90 }, () => ({
    x: r() * 100,
    y: r() * 100,
    s: 1 + r() * 2.5,
    d: r() * 3,
    dur: 2 + r() * 3,
  }));
})();

export const EventBackground = memo(function EventBackground({ style, compact }: { style: BackgroundStyle; compact?: boolean }) {
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden>
      <div
        className="absolute inset-0"
        style={{
          background:
            "radial-gradient(ellipse at 50% 30%, color-mix(in srgb, var(--ev-secondary) 35%, #0b0618) 0%, #07040f 60%, #030208 100%)",
        }}
      />
      {style === "aurora" && (
        <>
          <div className="animate-aurora absolute -top-1/4 -left-1/4 h-[70%] w-[70%] rounded-full opacity-50 blur-[100px]" style={{ background: "var(--ev-secondary)" }} />
          <div
            className="animate-aurora absolute -right-1/4 -bottom-1/4 h-[70%] w-[70%] rounded-full opacity-40 blur-[110px]"
            style={{ background: "var(--ev-accent)", animationDelay: "-8s" }}
          />
          <div
            className="animate-aurora absolute top-1/3 left-1/3 h-[45%] w-[45%] rounded-full opacity-25 blur-[100px]"
            style={{ background: "var(--ev-primary)", animationDelay: "-15s" }}
          />
        </>
      )}
      {(style === "starfield" || style === "aurora") &&
        STARS.slice(0, style === "aurora" ? 40 : compact ? 50 : 90).map((s, i) => (
          <span
            key={i}
            className="animate-twinkle absolute rounded-full bg-white"
            style={{ left: `${s.x}%`, top: `${s.y}%`, width: s.s, height: s.s, animationDelay: `${s.d}s`, animationDuration: `${s.dur}s`, boxShadow: "0 0 6px #fff" }}
          />
        ))}
      {style === "starfield" && (
        <div className="absolute inset-x-0 bottom-0 h-1/2" style={{ background: "radial-gradient(ellipse at 50% 100%, color-mix(in srgb, var(--ev-accent) 25%, transparent), transparent 70%)" }} />
      )}
      {style === "spotlight" && (
        <>
          {[
            { left: "15%", color: "var(--ev-primary)", delay: "0s" },
            { left: "50%", color: "var(--ev-accent)", delay: "-4s" },
            { left: "85%", color: "var(--ev-secondary)", delay: "-8s" },
          ].map((b, i) => (
            <div
              key={i}
              className="animate-beam absolute top-0 h-[140%] w-[22%] -translate-x-1/2 opacity-30 blur-2xl"
              style={{ left: b.left, background: `linear-gradient(180deg, ${b.color}, transparent 80%)`, clipPath: "polygon(45% 0, 55% 0, 100% 100%, 0 100%)", animationDelay: b.delay }}
            />
          ))}
        </>
      )}
      {!compact && (
        <div
          className="absolute inset-0 opacity-[0.07]"
          style={{ backgroundImage: "radial-gradient(rgba(255,255,255,0.8) 1px, transparent 1px)", backgroundSize: "28px 28px" }}
        />
      )}
    </div>
  );
});
