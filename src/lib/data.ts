import { getDb, uid } from "./db";
import { updateSettings } from "./settings";
import type { DrawSession, Employee, Gift, SessionStatus } from "./types";

export class DataError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DataError";
  }
}

const clean = (v?: string) => {
  const t = v?.trim();
  return t ? t : undefined;
};
export const normalizeName = (s: string) => s.trim().replace(/\s+/g, " ").toLowerCase();
export const isAirConditionGift = (name: string) => normalizeName(name) === "air condition";

/* ----------------------------- Sessions ----------------------------- */

export async function createSession(input: { name: string; description?: string }, makeActive = true) {
  const name = input.name.trim();
  if (!name) throw new DataError("Session name is required.");
  const now = Date.now();
  const session: DrawSession = {
    id: uid(),
    name,
    description: clean(input.description),
    status: "draft",
    createdAt: now,
    updatedAt: now,
  };
  await getDb().sessions.add(session);
  if (makeActive) await updateSettings({ activeSessionId: session.id });
  return session;
}

export async function updateSession(id: string, patch: { name?: string; description?: string }) {
  const name = patch.name?.trim();
  if (patch.name !== undefined && !name) throw new DataError("Session name is required.");
  await getDb().sessions.update(id, {
    ...(name ? { name } : {}),
    ...(patch.description !== undefined ? { description: clean(patch.description) } : {}),
    updatedAt: Date.now(),
  });
}

const TRANSITIONS: Record<SessionStatus, SessionStatus[]> = {
  draft: ["active"],
  active: ["paused", "completed"],
  paused: ["active", "completed"],
  completed: ["active"],
};

export async function setSessionStatus(id: string, status: SessionStatus) {
  const db = getDb();
  await db.transaction("rw", db.sessions, async () => {
    const s = await db.sessions.get(id);
    if (!s) throw new DataError("Session not found.");
    if (s.status === status) return;
    if (!TRANSITIONS[s.status].includes(status))
      throw new DataError(`Cannot change a ${s.status} session to ${status}.`);
    const now = Date.now();
    await db.sessions.update(id, {
      status,
      updatedAt: now,
      ...(status === "active" && !s.startedAt ? { startedAt: now } : {}),
      ...(status === "completed" ? { completedAt: now } : {}),
    });
  });
}

export async function deleteSession(id: string) {
  const db = getDb();
  await db.transaction("rw", [db.sessions, db.employees, db.gifts, db.winners, db.settings], async () => {
    await db.winners.where("sessionId").equals(id).delete();
    await db.gifts.where("sessionId").equals(id).delete();
    await db.employees.where("sessionId").equals(id).delete();
    await db.sessions.delete(id);
    const settings = await db.settings.get("app");
    if (settings?.activeSessionId === id) await db.settings.update("app", { activeSessionId: undefined });
  });
}

/** Copies employees and/or gifts into a fresh draft session. Winners are never copied. */
export async function duplicateSession(
  sourceId: string,
  name: string,
  opts: { employees: boolean; gifts: boolean },
) {
  const db = getDb();
  return db.transaction("rw", [db.sessions, db.employees, db.gifts], async () => {
    const src = await db.sessions.get(sourceId);
    if (!src) throw new DataError("Session not found.");
    const now = Date.now();
    const session: DrawSession = { id: uid(), name: name.trim() || `${src.name} (copy)`, description: src.description, status: "draft", createdAt: now, updatedAt: now };
    await db.sessions.add(session);
    if (opts.employees) {
      const emps = await db.employees.where("sessionId").equals(sourceId).toArray();
      await db.employees.bulkAdd(emps.map((e, i) => ({ ...e, id: uid(), sessionId: session.id, createdAt: now + i })));
    }
    if (opts.gifts) {
      const gifts = await db.gifts.where("sessionId").equals(sourceId).toArray();
      await db.gifts.bulkAdd(gifts.map((g, i) => ({ ...g, id: uid(), sessionId: session.id, awarded: 0, createdAt: now + i })));
    }
    return session;
  });
}

/* ----------------------------- Employees ----------------------------- */

export interface EmployeeInput {
  name: string;
  department?: string;
  employeeCode?: string;
  email?: string;
}

function duplicateKey(e: { name: string; employeeCode?: string }) {
  return e.employeeCode?.trim() ? `code:${e.employeeCode.trim().toLowerCase()}` : `name:${normalizeName(e.name)}`;
}

export async function addEmployee(sessionId: string, input: EmployeeInput) {
  const { added, skipped } = await bulkAddEmployees(sessionId, [input]);
  if (skipped.length) throw new DataError(`${input.name.trim()} already exists in this session.`);
  return added[0];
}

/** Adds employees, skipping blanks and duplicates (by employee code, or by name when no code). */
export async function bulkAddEmployees(sessionId: string, rows: EmployeeInput[]) {
  const db = getDb();
  return db.transaction("rw", [db.sessions, db.employees], async () => {
    if (!(await db.sessions.get(sessionId))) throw new DataError("Session not found.");
    const existing = await db.employees.where("sessionId").equals(sessionId).toArray();
    const keys = new Set(existing.map(duplicateKey));
    const now = Date.now();
    const added: Employee[] = [];
    const skipped: EmployeeInput[] = [];
    rows.forEach((r, i) => {
      const name = r.name?.trim().replace(/\s+/g, " ");
      if (!name) return;
      const e: Employee = {
        id: uid(),
        sessionId,
        name,
        department: clean(r.department),
        employeeCode: clean(r.employeeCode),
        email: clean(r.email),
        createdAt: now + i,
      };
      const k = duplicateKey(e);
      if (keys.has(k)) {
        skipped.push(r);
        return;
      }
      keys.add(k);
      added.push(e);
    });
    if (added.length) await db.employees.bulkAdd(added);
    return { added, skipped };
  });
}

export async function updateEmployee(id: string, input: EmployeeInput) {
  const db = getDb();
  await db.transaction("rw", db.employees, async () => {
    const e = await db.employees.get(id);
    if (!e) throw new DataError("Employee not found.");
    const name = input.name.trim().replace(/\s+/g, " ");
    if (!name) throw new DataError("Name is required.");
    const next = { ...e, name, department: clean(input.department), employeeCode: clean(input.employeeCode), email: clean(input.email) };
    const others = (await db.employees.where("sessionId").equals(e.sessionId).toArray()).filter((o) => o.id !== id);
    if (others.some((o) => duplicateKey(o) === duplicateKey(next)))
      throw new DataError("Another employee with the same name or code already exists.");
    await db.employees.put(next);
  });
}

export async function deleteEmployees(ids: string[]) {
  const db = getDb();
  return db.transaction("rw", [db.employees, db.winners], async () => {
    let blocked = 0;
    const deletable: string[] = [];
    for (const id of ids) {
      const e = await db.employees.get(id);
      if (!e) continue;
      const won = await db.winners.where("[sessionId+employeeId]").equals([e.sessionId, id]).count();
      if (won) blocked++;
      else deletable.push(id);
    }
    await db.employees.bulkDelete(deletable);
    return { deleted: deletable.length, blocked };
  });
}

/* ------------------------------- Gifts ------------------------------- */

export interface GiftInput {
  name: string;
  description?: string;
  image?: string;
  quantity: number;
}

function validateQuantity(q: number) {
  if (!Number.isInteger(q) || q < 1 || q > 100000) throw new DataError("Quantity must be a whole number of at least 1.");
}

function giftDuplicateKey(g: { name: string }) {
  return normalizeName(g.name);
}

export async function bulkAddGifts(sessionId: string, rows: GiftInput[]) {
  const db = getDb();
  return db.transaction("rw", [db.sessions, db.gifts], async () => {
    if (!(await db.sessions.get(sessionId))) throw new DataError("Session not found.");
    const existing = await db.gifts.where("sessionId").equals(sessionId).toArray();
    const keys = new Set(existing.map(giftDuplicateKey));
    const now = Date.now();
    const added: Gift[] = [];
    const skipped: GiftInput[] = [];
    for (const [i, r] of rows.entries()) {
      const name = r.name?.trim().replace(/\s+/g, " ");
      if (!name) continue;
      validateQuantity(r.quantity);
      const gift: Gift = {
        id: uid(),
        sessionId,
        name,
        description: clean(r.description),
        image: r.image,
        quantity: r.quantity,
        awarded: 0,
        createdAt: now + i,
      };
      const k = giftDuplicateKey(gift);
      if (keys.has(k)) {
        skipped.push(r);
        continue;
      }
      keys.add(k);
      added.push(gift);
    }
    if (added.length) await db.gifts.bulkAdd(added);
    return { added, skipped };
  });
}

export async function addGift(sessionId: string, input: GiftInput) {
  const name = input.name.trim();
  if (!name) throw new DataError("Gift name is required.");
  validateQuantity(input.quantity);
  const gift: Gift = {
    id: uid(),
    sessionId,
    name,
    description: clean(input.description),
    image: input.image,
    quantity: input.quantity,
    awarded: 0,
    createdAt: Date.now(),
  };
  const db = getDb();
  await db.transaction("rw", [db.sessions, db.gifts], async () => {
    if (!(await db.sessions.get(sessionId))) throw new DataError("Session not found.");
    await db.gifts.add(gift);
  });
  return gift;
}

export async function updateGift(id: string, input: GiftInput) {
  const db = getDb();
  await db.transaction("rw", db.gifts, async () => {
    const g = await db.gifts.get(id);
    if (!g) throw new DataError("Gift not found.");
    const name = input.name.trim();
    if (!name) throw new DataError("Gift name is required.");
    validateQuantity(input.quantity);
    if (input.quantity < g.awarded)
      throw new DataError(`${g.awarded} unit(s) were already awarded. Quantity cannot be lower than that.`);
    await db.gifts.put({ ...g, name, description: clean(input.description), image: input.image, quantity: input.quantity });
  });
}

export async function deleteGift(id: string) {
  const db = getDb();
  await db.transaction("rw", [db.gifts, db.winners], async () => {
    const g = await db.gifts.get(id);
    if (!g) return;
    const awarded = await db.winners.where("giftId").equals(id).count();
    if (awarded > 0 || g.awarded > 0)
      throw new DataError("This gift has already been awarded and is part of the winners record. Reduce its quantity instead.");
    await db.gifts.delete(id);
  });
}

/** Wipes every table. Used by "Replace all data" restore and the reset action. */
export async function clearAllData() {
  const db = getDb();
  await db.transaction("rw", [db.sessions, db.employees, db.gifts, db.winners, db.settings], async () => {
    await Promise.all([db.sessions.clear(), db.employees.clear(), db.gifts.clear(), db.winners.clear(), db.settings.clear()]);
  });
}
