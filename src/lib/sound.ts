/**
 * Synthesised sound effects (Web Audio API) so the app works offline with no audio assets.
 */
let ctx: AudioContext | null = null;
let enabled = true;

export function setSoundEnabled(v: boolean) {
  enabled = v;
}

function ac(): AudioContext | null {
  if (!enabled || typeof window === "undefined") return null;
  try {
    if (!ctx) {
      const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return null;
      ctx = new Ctor();
    }
    if (ctx.state === "suspended") void ctx.resume();
    return ctx;
  } catch {
    return null;
  }
}

/** Call from a user gesture so browsers allow audio later. */
export function unlockAudio() {
  ac();
}

function tone(freq: number, start: number, dur: number, type: OscillatorType = "sine", gain = 0.2) {
  const c = ac();
  if (!c) return;
  const t0 = c.currentTime + start;
  const osc = c.createOscillator();
  const g = c.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(gain, t0 + 0.015);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(g).connect(c.destination);
  osc.start(t0);
  osc.stop(t0 + dur + 0.05);
}

let lastTick = 0;
export function playTick() {
  const c = ac();
  if (!c) return;
  const now = performance.now();
  if (now - lastTick < 28) return; // avoid buzzing at high speed
  lastTick = now;
  const t0 = c.currentTime;
  const osc = c.createOscillator();
  const g = c.createGain();
  osc.type = "triangle";
  osc.frequency.setValueAtTime(1500, t0);
  osc.frequency.exponentialRampToValueAtTime(500, t0 + 0.04);
  g.gain.setValueAtTime(0.12, t0);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.05);
  osc.connect(g).connect(c.destination);
  osc.start(t0);
  osc.stop(t0 + 0.06);
}

export function playSpinStart() {
  [220, 277, 330, 440].forEach((f, i) => tone(f, i * 0.06, 0.25, "sawtooth", 0.06));
}

/** Triumphant fanfare for the winner announcement. */
export function playFanfare() {
  const notes: [number, number, number][] = [
    [523.25, 0, 0.18],
    [659.25, 0.15, 0.18],
    [783.99, 0.3, 0.18],
    [1046.5, 0.45, 0.6],
  ];
  notes.forEach(([f, s, d]) => {
    tone(f, s, d, "square", 0.07);
    tone(f / 2, s, d, "triangle", 0.1);
  });
  [523.25, 659.25, 783.99, 1046.5].forEach((f) => tone(f, 0.95, 1.2, "sine", 0.08));
}

/** Rising drum-roll-ish shimmer while the gift box shakes. */
export function playSuspense() {
  for (let i = 0; i < 14; i++) tone(180 + i * 18, i * 0.07, 0.08, "square", 0.04);
}

/** Sparkly chime for the gift reveal. */
export function playReveal() {
  const arp = [784, 988, 1175, 1568, 1976, 2349];
  arp.forEach((f, i) => tone(f, i * 0.07, 0.5, "sine", 0.1));
  [392, 494, 587].forEach((f) => tone(f, 0.45, 1.4, "triangle", 0.09));
}

export function playFinale() {
  playFanfare();
  setTimeout(playReveal, 900);
}
