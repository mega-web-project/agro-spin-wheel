import { getDb, uid } from "./db";
import { DEFAULT_SETTINGS } from "./settings";
import type { AppSettings, DrawSession, Employee, Gift, Winner } from "./types";

export const BACKUP_APP_ID = "agro-spin-wheel";
export const BACKUP_VERSION = 1;

export interface BackupFile {
  app: typeof BACKUP_APP_ID;
  version: number;
  scope: "full" | "session";
  exportedAt: string;
  settings?: AppSettings;
  sessions: DrawSession[];
  employees: Employee[];
  gifts: Gift[];
  winners: Winner[];
}

export async function exportAll(): Promise<BackupFile> {
  const db = getDb();
  return db.transaction("r", [db.sessions, db.employees, db.gifts, db.winners, db.settings], async () => ({
    app: BACKUP_APP_ID,
    version: BACKUP_VERSION,
    scope: "full" as const,
    exportedAt: new Date().toISOString(),
    settings: await db.settings.get("app"),
    sessions: await db.sessions.toArray(),
    employees: await db.employees.toArray(),
    gifts: await db.gifts.toArray(),
    winners: await db.winners.toArray(),
  }));
}

export async function exportSession(sessionId: string): Promise<BackupFile> {
  const db = getDb();
  return db.transaction("r", [db.sessions, db.employees, db.gifts, db.winners], async () => {
    const session = await db.sessions.get(sessionId);
    if (!session) throw new Error("Session not found.");
    return {
      app: BACKUP_APP_ID,
      version: BACKUP_VERSION,
      scope: "session" as const,
      exportedAt: new Date().toISOString(),
      sessions: [session],
      employees: await db.employees.where("sessionId").equals(sessionId).toArray(),
      gifts: await db.gifts.where("sessionId").equals(sessionId).toArray(),
      winners: await db.winners.where("sessionId").equals(sessionId).toArray(),
    };
  });
}

/* ----------------------------- Validation ----------------------------- */

export interface ValidationResult {
  ok: boolean;
  errors: string[];
  warnings: string[];
  backup?: BackupFile;
  summary?: { sessions: number; employees: number; gifts: number; winners: number; hasSettings: boolean };
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const isStr = (v: unknown): v is string => typeof v === "string" && v.length > 0;
const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const optStr = (v: unknown) => v === undefined || v === null || typeof v === "string";
const STATUSES = ["draft", "active", "paused", "completed"];

export function validateBackup(raw: unknown): ValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  const fail = () => ({ ok: false, errors, warnings });

  if (!isObj(raw)) {
    errors.push("The file is not a valid backup (expected a JSON object).");
    return fail();
  }
  if (raw.app !== BACKUP_APP_ID) errors.push("This file was not exported by the Employee Gift Spin Wheel.");
  if (!isNum(raw.version) || raw.version > BACKUP_VERSION) errors.push(`Unsupported backup version: ${String(raw.version)}.`);
  for (const k of ["sessions", "employees", "gifts", "winners"]) if (!Array.isArray(raw[k])) errors.push(`Missing "${k}" list.`);
  if (errors.length) return fail();

  const sessions = raw.sessions as DrawSession[];
  const employees = raw.employees as Employee[];
  const gifts = raw.gifts as Gift[];
  const winners = raw.winners as Winner[];
  const cap = (list: string[], msg: string) => list.length < 25 && list.push(msg);

  const ids = new Set<string>();
  const unique = (id: unknown, label: string) => {
    if (!isStr(id)) return cap(errors, `${label} has no id.`);
    if (ids.has(id)) cap(errors, `Duplicate record id ${id}.`);
    ids.add(id);
  };

  const sessionIds = new Set<string>();
  sessions.forEach((s, i) => {
    unique(s?.id, `Session #${i + 1}`);
    if (!isStr(s?.name)) cap(errors, `Session #${i + 1} has no name.`);
    if (!STATUSES.includes(s?.status)) cap(errors, `Session "${s?.name}" has an invalid status.`);
    if (!isNum(s?.createdAt)) cap(errors, `Session "${s?.name}" has an invalid creation date.`);
    sessionIds.add(s?.id);
  });

  const employeeById = new Map<string, Employee>();
  employees.forEach((e, i) => {
    unique(e?.id, `Employee #${i + 1}`);
    if (!isStr(e?.name)) cap(errors, `Employee #${i + 1} has no name.`);
    if (!sessionIds.has(e?.sessionId)) cap(errors, `Employee "${e?.name}" belongs to an unknown session.`);
    if (!optStr(e?.department) || !optStr(e?.employeeCode) || !optStr(e?.email)) cap(errors, `Employee "${e?.name}" has invalid fields.`);
    employeeById.set(e?.id, e);
  });

  const giftById = new Map<string, Gift>();
  gifts.forEach((g, i) => {
    unique(g?.id, `Gift #${i + 1}`);
    if (!isStr(g?.name)) cap(errors, `Gift #${i + 1} has no name.`);
    if (!sessionIds.has(g?.sessionId)) cap(errors, `Gift "${g?.name}" belongs to an unknown session.`);
    if (!isNum(g?.quantity) || !Number.isInteger(g.quantity) || g.quantity < 0) cap(errors, `Gift "${g?.name}" has an invalid quantity.`);
    if (g?.image !== undefined && (typeof g.image !== "string" || !g.image.startsWith("data:image/")))
      cap(errors, `Gift "${g?.name}" has an invalid image.`);
    giftById.set(g?.id, g);
  });

  const awardedCount = new Map<string, number>();
  const winKeys = new Set<string>();
  winners.forEach((w, i) => {
    unique(w?.id, `Winner #${i + 1}`);
    if (!sessionIds.has(w?.sessionId)) cap(errors, `Winner #${i + 1} belongs to an unknown session.`);
    const e = employeeById.get(w?.employeeId);
    const g = giftById.get(w?.giftId);
    if (!e) cap(errors, `Winner "${w?.employeeName}" refers to a missing employee.`);
    else if (e.sessionId !== w.sessionId) cap(errors, `Winner "${w?.employeeName}" refers to an employee of another session.`);
    if (!g) cap(errors, `Winner "${w?.employeeName}" refers to a missing gift.`);
    else if (g.sessionId !== w.sessionId) cap(errors, `Winner "${w?.employeeName}" refers to a gift of another session.`);
    if (!isNum(w?.wonAt) || !isNum(w?.drawNumber)) cap(errors, `Winner "${w?.employeeName}" has invalid draw data.`);
    const key = `${w?.sessionId}|${w?.employeeId}`;
    if (winKeys.has(key)) cap(errors, `"${w?.employeeName}" won more than once in the same session.`);
    winKeys.add(key);
    awardedCount.set(w?.giftId, (awardedCount.get(w?.giftId) ?? 0) + 1);
  });

  gifts.forEach((g) => {
    const used = awardedCount.get(g?.id) ?? 0;
    if (used > (g?.quantity ?? 0)) cap(errors, `Gift "${g?.name}" was awarded ${used} times but only ${g?.quantity} exist.`);
    if (g?.awarded !== used) cap(warnings, `Gift "${g?.name}" award count will be recalculated from the winners list (${used}).`);
  });
  if (winners.some((w) => !w?.acknowledgedAt))
    warnings.push("A winner was not yet confirmed on screen when this backup was taken; it will resume on the event screen.");

  const backup: BackupFile = {
    app: BACKUP_APP_ID,
    version: raw.version as number,
    scope: raw.scope === "session" ? "session" : "full",
    exportedAt: String(raw.exportedAt ?? ""),
    settings: isObj(raw.settings) ? ({ ...DEFAULT_SETTINGS, ...(raw.settings as object), key: "app" } as AppSettings) : undefined,
    sessions,
    employees,
    gifts: gifts.map((g) => ({ ...g, awarded: awardedCount.get(g.id) ?? 0 })),
    winners,
  };
  return {
    ok: errors.length === 0,
    errors,
    warnings,
    backup: errors.length ? undefined : backup,
    summary: { sessions: sessions.length, employees: employees.length, gifts: gifts.length, winners: winners.length, hasSettings: !!backup.settings },
  };
}

/* ------------------------------- Restore ------------------------------- */

export interface RestorePlan {
  newSessions: DrawSession[];
  conflicting: DrawSession[];
}

export async function planMerge(backup: BackupFile): Promise<RestorePlan> {
  const existing = new Set((await getDb().sessions.toArray()).map((s) => s.id));
  return {
    newSessions: backup.sessions.filter((s) => !existing.has(s.id)),
    conflicting: backup.sessions.filter((s) => existing.has(s.id)),
  };
}

/**
 * mode "replace": wipes everything and restores the backup exactly.
 * mode "merge": adds sessions that do not exist yet. Sessions that already
 *   exist are skipped, or imported as independent copies with fresh ids when
 *   `conflicts === "copy"`. Never overwrites existing records.
 * Runs as one transaction: either everything is restored or nothing is.
 */
export async function restoreBackup(
  backup: BackupFile,
  mode: "replace" | "merge",
  conflicts: "skip" | "copy" = "skip",
) {
  const db = getDb();
  return db.transaction("rw", [db.sessions, db.employees, db.gifts, db.winners, db.settings], async () => {
    if (mode === "replace") {
      await Promise.all([db.sessions.clear(), db.employees.clear(), db.gifts.clear(), db.winners.clear()]);
      if (backup.settings) {
        await db.settings.clear();
        await db.settings.put(backup.settings);
      }
      await db.sessions.bulkAdd(backup.sessions);
      await db.employees.bulkAdd(backup.employees);
      await db.gifts.bulkAdd(backup.gifts);
      await db.winners.bulkAdd(backup.winners);
      return { sessions: backup.sessions.length, skipped: 0, copied: 0 };
    }

    const existing = new Set((await db.sessions.toArray()).map((s) => s.id));
    let imported = 0;
    let skipped = 0;
    let copied = 0;
    for (const s of backup.sessions) {
      const clash = existing.has(s.id);
      if (clash && conflicts === "skip") {
        skipped++;
        continue;
      }
      const remap = new Map<string, string>();
      const id = (old: string) => (clash ? (remap.get(old) ?? remap.set(old, uid()).get(old)!) : old);
      const sid = id(s.id);
      await db.sessions.add({ ...s, id: sid, name: clash ? `${s.name} (restored)` : s.name });
      await db.employees.bulkAdd(backup.employees.filter((e) => e.sessionId === s.id).map((e) => ({ ...e, id: id(e.id), sessionId: sid })));
      await db.gifts.bulkAdd(backup.gifts.filter((g) => g.sessionId === s.id).map((g) => ({ ...g, id: id(g.id), sessionId: sid })));
      await db.winners.bulkAdd(
        backup.winners
          .filter((w) => w.sessionId === s.id)
          .map((w) => ({ ...w, id: id(w.id), sessionId: sid, employeeId: id(w.employeeId), giftId: id(w.giftId) })),
      );
      if (clash) copied++;
      else imported++;
    }
    return { sessions: imported, skipped, copied };
  });
}

/* ------------------------------- Helpers ------------------------------- */

export function downloadFile(filename: string, content: string, type = "application/json") {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const slugify = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "")
    .slice(0, 40) || "session";

export const stamp = () => new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-");

function csvCell(v: unknown) {
  const s = v === undefined || v === null ? "" : String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function winnersToCsv(winners: Winner[]) {
  const header = ["Draw #", "Employee", "Employee code", "Department", "Gift", "Gift description", "Won at"];
  const rows = winners
    .slice()
    .sort((a, b) => a.drawNumber - b.drawNumber)
    .map((w) => [w.drawNumber, w.employeeName, w.employeeCode, w.department, w.giftName, w.giftDescription, new Date(w.wonAt).toLocaleString()]);
  return [header, ...rows].map((r) => r.map(csvCell).join(",")).join("\r\n");
}
