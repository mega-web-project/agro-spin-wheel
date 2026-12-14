import Dexie, { type EntityTable } from "dexie";
import type { AppSettings, DrawSession, Employee, Gift, Winner } from "./types";

export class SpinWheelDB extends Dexie {
  sessions!: EntityTable<DrawSession, "id">;
  employees!: EntityTable<Employee, "id">;
  gifts!: EntityTable<Gift, "id">;
  winners!: EntityTable<Winner, "id">;
  settings!: EntityTable<AppSettings, "key">;

  constructor(name = "agro-spin-wheel") {
    super(name);
    this.version(1).stores({
      sessions: "id, status, createdAt",
      employees: "id, sessionId, [sessionId+employeeCode], createdAt",
      gifts: "id, sessionId, createdAt",
      // A unique compound index makes "one win per employee per session" a
      // database-level guarantee, not just an application check.
      winners: "id, sessionId, giftId, &[sessionId+employeeId], [sessionId+drawNumber], wonAt",
      settings: "key",
    });
  }
}

let instance: SpinWheelDB | null = null;

export function getDb(): SpinWheelDB {
  if (!instance) instance = new SpinWheelDB();
  return instance;
}

/** For tests: replace the database instance. */
export function setDb(db: SpinWheelDB) {
  instance = db;
}

export function uid(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}
