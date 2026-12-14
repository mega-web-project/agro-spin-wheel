import confetti from "canvas-confetti";

let enabled = true;
export function setConfettiEnabled(v: boolean) {
  enabled = v;
}

const reduceMotion = () =>
  typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

export function burst(colors: string[]) {
  if (!enabled || reduceMotion()) return;
  confetti({ particleCount: 160, spread: 100, startVelocity: 55, origin: { y: 0.55 }, colors, zIndex: 9999, scalar: 1.2 });
}

/** Side cannons for a few seconds. */
export function celebrate(colors: string[], durationMs = 2600) {
  if (!enabled || reduceMotion()) return;
  const end = Date.now() + durationMs;
  const frame = () => {
    confetti({ particleCount: 6, angle: 60, spread: 70, origin: { x: 0, y: 0.75 }, colors, zIndex: 9999, startVelocity: 65 });
    confetti({ particleCount: 6, angle: 120, spread: 70, origin: { x: 1, y: 0.75 }, colors, zIndex: 9999, startVelocity: 65 });
    if (Date.now() < end) requestAnimationFrame(frame);
  };
  frame();
}

export function goldRain(colors: string[]) {
  if (!enabled || reduceMotion()) return;
  confetti({ particleCount: 220, spread: 160, startVelocity: 35, gravity: 0.7, ticks: 320, origin: { y: 0 }, colors, shapes: ["star", "circle"], zIndex: 9999, scalar: 1.3 });
}
