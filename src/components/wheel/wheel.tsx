"use client";

import { memo, useId, useMemo } from "react";
import { motion, type MotionValue } from "framer-motion";
import { cn } from "@/lib/utils";

export interface WheelEntry {
  id: string;
  label: string;
  /** Optional image (data URL) shown near the rim, e.g. a gift photo. */
  image?: string;
}

const R = 470; // segment radius inside a 1000x1000 viewBox
const HUB = 118;

/** Segment index under the top pointer for a given wheel rotation (degrees, clockwise). */
export function indexAtRotation(rotation: number, count: number) {
  if (count <= 0) return -1;
  const a = 360 / count;
  const theta = (((-rotation % 360) + 360) % 360) + 1e-9;
  return Math.min(count - 1, Math.floor(theta / a));
}

/**
 * Final rotation that lands segment `index` under the pointer.
 * `offset` in [-0.5, 0.5] moves the landing point within the segment (kept away from edges).
 */
export function targetRotation(current: number, index: number, count: number, spins: number, offset = 0) {
  const a = 360 / count;
  const theta = index * a + a / 2 + offset * a * 0.7;
  const delta = (((-theta - current) % 360) + 360) % 360;
  return current + spins * 360 + delta;
}

function luminance(hex: string) {
  const m = hex.replace("#", "").match(/.{1,2}/g);
  if (!m || m.length < 3) return 0;
  const [r, g, b] = m.slice(0, 3).map((x) => {
    const c = parseInt(x.length === 1 ? x + x : x, 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function segmentPath(i: number, n: number) {
  const a = (2 * Math.PI) / n;
  const s = -Math.PI / 2 + i * a;
  const e = s + a;
  const x1 = R * Math.cos(s);
  const y1 = R * Math.sin(s);
  const x2 = R * Math.cos(e);
  const y2 = R * Math.sin(e);
  return `M0 0 L${x1.toFixed(2)} ${y1.toFixed(2)} A${R} ${R} 0 ${a > Math.PI ? 1 : 0} 1 ${x2.toFixed(2)} ${y2.toFixed(2)} Z`;
}

/** Splits a label at the space closest to its middle. */
function splitInTwo(s: string): string[] {
  let best = -1;
  for (let i = 0; i < s.length; i++) if (s[i] === " " && (best < 0 || Math.abs(i - s.length / 2) < Math.abs(best - s.length / 2))) best = i;
  return best < 0 ? [s] : [s.slice(0, best), s.slice(best + 1)];
}

function truncate(s: string, max: number) {
  return s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s;
}

const Segments = memo(function Segments({ entries, palette }: { entries: WheelEntry[]; palette: string[] }) {
  const uid = useId().replace(/:/g, "");
  const n = entries.length;
  const colors = useMemo(() => {
    const p = palette.length ? palette : ["#6d28d9", "#d4a017"];
    return entries.map((_, i) => {
      let c = p[i % p.length];
      if (n > 1 && i === n - 1 && c === p[0]) c = p[(i + 1) % p.length] === p[0] ? p[Math.min(1, p.length - 1)] : p[(i + 1) % p.length];
      return c;
    });
  }, [entries, palette, n]);

  if (n === 0) {
    return (
      <g>
        <circle r={R} fill="#1a1033" />
        {Array.from({ length: 12 }, (_, i) => (
          <path key={i} d={segmentPath(i, 12)} fill={palette[i % palette.length] ?? "#333"} opacity={0.35} stroke="#000" strokeOpacity={0.2} />
        ))}
      </g>
    );
  }

  const a = 360 / n;
  const arcHeight = n === 1 ? 200 : 2 * 330 * Math.sin(((a / 2) * Math.PI) / 180);
  const maxChars = n > 40 ? 16 : 22;
  // Gift photos near the rim when there is room for them.
  const withImages = n <= 16 && entries.some((e) => e.image);
  const imgR = R - 110;
  const img = withImages ? Math.min(130, n === 1 ? 130 : 2 * imgR * Math.sin(((a / 2) * Math.PI) / 180) * 0.72) : 0;
  const textEnd = R - 34 - (img ? img + 16 : 0);
  const radialSpace = textEnd - HUB - 36; // keep labels clear of the gold hub ring

  return (
    <g>
      {n === 1 ? (
        <circle r={R} fill={colors[0]} />
      ) : (
        entries.map((e, i) => <path key={e.id} d={segmentPath(i, n)} fill={colors[i]} stroke="rgba(255,215,120,0.55)" strokeWidth={n > 60 ? 0.8 : 2} />)
      )}
      {/* subtle inner shading for depth */}
      <circle r={R} fill="url(#wheel-shade)" />
      {img > 0 && (
        <defs>
          <clipPath id={`${uid}-clip`} clipPathUnits="userSpaceOnUse">
            <circle r={img / 2} />
          </clipPath>
        </defs>
      )}
      {entries.map((e, i) => {
        const label = truncate(e.label, maxChars);
        // With gift photos the radial space is short, so wide slices get two-line labels instead.
        const lines = img > 0 && arcHeight > 120 && label.length > 7 && label.includes(" ") ? splitInTwo(label) : [label];
        const longest = Math.max(...lines.map((l) => l.length), 4);
        const size = Math.max(9, Math.min(46, (arcHeight * 0.62) / lines.length, radialSpace / (0.66 * longest)));
        const dark = luminance(colors[i]) > 0.45;
        return (
          <g key={e.id} transform={`rotate(${i * a + a / 2 - 90})`}>
            {img > 0 && (
              <g transform={`translate(${R - 34 - img / 2} 0) rotate(90)`}>
                <circle r={img / 2 + 4} fill="#fff" stroke="rgba(255,215,120,0.9)" strokeWidth={3} />
                {e.image ? (
                  <image href={e.image} x={-img / 2} y={-img / 2} width={img} height={img} clipPath={`url(#${uid}-clip)`} preserveAspectRatio="xMidYMid slice" />
                ) : (
                  <text textAnchor="middle" dominantBaseline="central" fontSize={img * 0.55}>🎁</text>
                )}
              </g>
            )}
            <text
              x={textEnd}
              y={0}
              textAnchor="end"
              dominantBaseline="central"
              fontSize={size}
              fontWeight={800}
              fill={dark ? "#1b1030" : "#fff"}
              style={{ paintOrder: "stroke", letterSpacing: "0.02em" }}
              stroke={dark ? "rgba(255,255,255,0.35)" : "rgba(0,0,0,0.35)"}
              strokeWidth={size > 20 ? 3 : 1.5}
            >
              {lines.length === 1
                ? label
                : lines.map((l, j) => (
                    <tspan key={j} x={textEnd} dy={j === 0 ? "-0.55em" : "1.1em"}>
                      {l}
                    </tspan>
                  ))}
            </text>
          </g>
        );
      })}
    </g>
  );
});

export function Wheel({
  entries,
  palette,
  rotation,
  hub,
  className,
  bulbs = true,
  idle,
}: {
  entries: WheelEntry[];
  palette: string[];
  rotation: MotionValue<number>;
  hub?: React.ReactNode;
  className?: string;
  bulbs?: boolean;
  /** Slow idle drift is handled by the parent; this only toggles the bulb chase. */
  idle?: boolean;
}) {
  const bulbCount = 28;
  return (
    <div className={cn("relative aspect-square select-none", className)}>
      {/* glow */}
      <div
        className="absolute inset-[4%] rounded-full blur-3xl"
        style={{ background: "radial-gradient(circle, color-mix(in srgb, var(--ev-secondary, #7c3aed) 70%, transparent), transparent 70%)" }}
      />
      {/* rotating disc */}
      <motion.div className="absolute inset-0" style={{ rotate: rotation }}>
        <svg viewBox="-500 -500 1000 1000" className="size-full drop-shadow-[0_20px_40px_rgba(0,0,0,0.6)]" role="img" aria-label="Prize wheel">
          <defs>
            <radialGradient id="wheel-shade">
              <stop offset="55%" stopColor="#000" stopOpacity="0" />
              <stop offset="100%" stopColor="#000" stopOpacity="0.28" />
            </radialGradient>
          </defs>
          <Segments entries={entries} palette={palette} />
        </svg>
      </motion.div>

      {/* static rim, bulbs and hub ring */}
      <svg viewBox="-500 -500 1000 1000" className="pointer-events-none absolute inset-0 size-full">
        <defs>
          <linearGradient id="rim-gold" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#fff1b8" />
            <stop offset="35%" stopColor="#d4a017" />
            <stop offset="65%" stopColor="#8a5a00" />
            <stop offset="100%" stopColor="#f6d77a" />
          </linearGradient>
          <radialGradient id="hub-grad">
            <stop offset="0%" stopColor="#2b1a52" />
            <stop offset="100%" stopColor="#0d0820" />
          </radialGradient>
        </defs>
        <circle r={R + 14} fill="none" stroke="url(#rim-gold)" strokeWidth={30} />
        <circle r={R + 30} fill="none" stroke="#000" strokeOpacity={0.4} strokeWidth={3} />
        {bulbs &&
          Array.from({ length: bulbCount }, (_, i) => {
            const ang = (i / bulbCount) * Math.PI * 2;
            return (
              <circle
                key={i}
                cx={(R + 14) * Math.cos(ang)}
                cy={(R + 14) * Math.sin(ang)}
                r={7.5}
                fill="#fffbe6"
                className={cn(idle !== false && "animate-bulb")}
                style={{ animationDelay: `${(i % 2) * 0.55}s`, filter: "drop-shadow(0 0 6px #ffd65a)" }}
              />
            );
          })}
        <circle r={HUB + 10} fill="url(#rim-gold)" />
        <circle r={HUB} fill="url(#hub-grad)" />
      </svg>

      {/* pointer */}
      <div className="absolute top-[-3.5%] left-1/2 z-10 w-[9%] -translate-x-1/2 drop-shadow-[0_6px_10px_rgba(0,0,0,0.6)]">
        <svg viewBox="0 0 100 130" className="w-full">
          <defs>
            <linearGradient id="ptr-gold" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#fff4c4" />
              <stop offset="50%" stopColor="#e0a915" />
              <stop offset="100%" stopColor="#7a4d00" />
            </linearGradient>
          </defs>
          <path d="M50 128 L8 40 A46 46 0 1 1 92 40 Z" fill="url(#ptr-gold)" stroke="#5a3a00" strokeWidth="3" />
          <circle cx="50" cy="42" r="18" fill="#7c3aed" stroke="#fff4c4" strokeWidth="4" />
          <circle cx="44" cy="36" r="5" fill="#fff" opacity="0.7" />
        </svg>
      </div>

      {/* hub content (e.g. SPIN button) */}
      <div className="absolute top-1/2 left-1/2 z-10 flex size-[23.6%] -translate-x-1/2 -translate-y-1/2 items-center justify-center">{hub}</div>
    </div>
  );
}
