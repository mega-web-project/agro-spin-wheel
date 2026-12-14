import { getDb } from "./db";
import type { AppSettings } from "./types";

export const WHEEL_PALETTES: Record<string, { label: string; colors: string[] }> = {
  royal: { label: "Royal Gala", colors: ["#6d28d9", "#d4a017", "#1d4ed8", "#9333ea", "#b8860b", "#0ea5e9"] },
  carnival: { label: "Carnival", colors: ["#e11d48", "#f59e0b", "#10b981", "#3b82f6", "#a855f7", "#f97316"] },
  emerald: { label: "Emerald Harvest", colors: ["#065f46", "#d4a017", "#047857", "#15803d", "#ca8a04", "#0f766e"] },
  sunset: { label: "Sunset", colors: ["#7c2d12", "#ea580c", "#be123c", "#f59e0b", "#9d174d", "#c2410c"] },
  midnight: { label: "Midnight Neon", colors: ["#1e1b4b", "#06b6d4", "#4c1d95", "#22d3ee", "#312e81", "#a855f7"] },
};

export const DEFAULT_SETTINGS: AppSettings = {
  key: "app",
  eventName: "Employee Lucky Draw",
  companyName: "Your Company",
  subtitle: "Annual Staff Appreciation Night",
  primaryColor: "#d4a017",
  secondaryColor: "#7c3aed",
  accentColor: "#22d3ee",
  wheelPalette: WHEEL_PALETTES.royal.colors,
  backgroundStyle: "aurora",
  wheelMode: "gifts",
  soundEnabled: true,
  confettiEnabled: true,
  mysteryRevealEnabled: true,
  spinDurationSeconds: 8,
};

export async function getSettings(): Promise<AppSettings> {
  const s = await getDb().settings.get("app");
  return { ...DEFAULT_SETTINGS, ...(s ?? {}) };
}

export async function updateSettings(patch: Partial<Omit<AppSettings, "key">>) {
  const db = getDb();
  await db.transaction("rw", db.settings, async () => {
    const current = await db.settings.get("app");
    await db.settings.put({ ...DEFAULT_SETTINGS, ...(current ?? {}), ...patch, key: "app" });
  });
}

export async function hashPin(pin: string): Promise<string> {
  const data = new TextEncoder().encode(`agro-spin-wheel:${pin}`);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}
