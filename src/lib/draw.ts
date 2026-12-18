import { getDb, uid } from "./db";
import { isAirConditionGift } from "./data";
import { randomInt } from "./random";
import type { DrawSession, Employee, Gift, Winner } from "./types";

export type DrawErrorCode =
  | "NO_SESSION"
  | "SESSION_NOT_ACTIVE"
  | "PENDING_REVEAL"
  | "NO_ELIGIBLE"
  | "NO_GIFTS";

export class DrawError extends Error {
  constructor(
    public code: DrawErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "DrawError";
  }
}

export type EndReason = "ALL_WON" | "NO_GIFTS" | null;

export interface DrawState {
  session: DrawSession | undefined;
  employees: Employee[];
  gifts: Gift[];
  winners: Winner[];
  eligible: Employee[];
  totalEmployees: number;
  winnersCount: number;
  remainingEmployees: number;
  giftUnitsTotal: number;
  giftUnitsRemaining: number;
  giftTypesRemaining: number;
  pendingWinner: Winner | undefined;
  endReason: EndReason;
}

export function computeEndReason(eligibleCount: number, giftUnitsRemaining: number, totalEmployees: number): EndReason {
  if (totalEmployees > 0 && eligibleCount === 0) return "ALL_WON";
  if (giftUnitsRemaining <= 0) return "NO_GIFTS";
  return null;
}

/** Reads everything needed to render a session's draw. Safe inside liveQuery. */
export async function loadDrawState(sessionId: string | undefined): Promise<DrawState> {
  const db = getDb();
  const session = sessionId ? await db.sessions.get(sessionId) : undefined;
  const [employees, gifts, winners] = session
    ? await Promise.all([
        db.employees.where("sessionId").equals(session.id).sortBy("createdAt"),
        db.gifts.where("sessionId").equals(session.id).sortBy("createdAt"),
        db.winners.where("sessionId").equals(session.id).sortBy("drawNumber"),
      ])
    : [[], [], []];
  const won = new Set(winners.map((w) => w.employeeId));
  const eligible = employees.filter((e) => !won.has(e.id));
  const giftUnitsTotal = gifts.reduce((s, g) => s + g.quantity, 0);
  const giftUnitsRemaining = gifts.reduce((s, g) => s + Math.max(0, g.quantity - g.awarded), 0);
  return {
    session,
    employees,
    gifts,
    winners,
    eligible,
    totalEmployees: employees.length,
    winnersCount: winners.length,
    remainingEmployees: eligible.length,
    giftUnitsTotal,
    giftUnitsRemaining,
    giftTypesRemaining: gifts.filter((g) => g.quantity - g.awarded > 0).length,
    pendingWinner: winners.find((w) => !w.acknowledgedAt),
    endReason: session ? computeEndReason(eligible.length, giftUnitsRemaining, employees.length) : null,
  };
}

/**
 * Selects a winner and assigns a gift in ONE atomic IndexedDB transaction.
 *
 * - IndexedDB serialises overlapping read-write transactions, so two draws
 *   (double clicks, two tabs) can never interleave.
 * - A draw is refused while a previous winner is still unacknowledged, so a
 *   second request that queues behind the first one fails cleanly.
 * - Any thrown error aborts the transaction: no partial winner/gift writes.
 */
export interface DrawOptions {
  /**
   * How the gift is chosen:
   * - "unit" (default): every remaining gift unit is equally likely (quantities act as weights).
   * - "type": every gift type that still has stock is equally likely — matches a wheel with one
   *   equal slice per gift. The employee is always chosen uniformly from all eligible employees.
   */
  giftPick?: "unit" | "type";
}

export async function drawWinner(sessionId: string, opts: DrawOptions = {}): Promise<Winner> {
  const db = getDb();
  return db.transaction("rw", [db.sessions, db.employees, db.gifts, db.winners], async () => {
    const session = await db.sessions.get(sessionId);
    if (!session) throw new DrawError("NO_SESSION", "The draw session no longer exists.");
    if (session.status !== "active")
      throw new DrawError("SESSION_NOT_ACTIVE", `The draw is ${session.status}. Start it from Admin Mode first.`);

    const winners = await db.winners.where("sessionId").equals(sessionId).toArray();
    if (winners.some((w) => !w.acknowledgedAt))
      throw new DrawError("PENDING_REVEAL", "The previous winner must be confirmed before the next spin.");

    const won = new Set(winners.map((w) => w.employeeId));
    const employees = await db.employees.where("sessionId").equals(sessionId).toArray();
    const eligible = employees.filter((e) => !won.has(e.id));
    if (eligible.length === 0) throw new DrawError("NO_ELIGIBLE", "All employees have already won.");

    const giftsInStock = (await db.gifts.where("sessionId").equals(sessionId).toArray()).filter(
      (g) => g.quantity - g.awarded > 0,
    );
    const otherGifts = giftsInStock.filter((g) => !isAirConditionGift(g.name));
    const gifts = otherGifts.length ? otherGifts : giftsInStock;
    const units = gifts.reduce((s, g) => s + (g.quantity - g.awarded), 0);
    if (units <= 0) throw new DrawError("NO_GIFTS", "No more gifts are available.");

    // Sort for a stable order, then pick uniformly at random.
    eligible.sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id));
    const employee = eligible[randomInt(eligible.length)];

    gifts.sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id));
    let gift = gifts[0];
    if (opts.giftPick === "type") {
      // One equal wheel slice per gift type with stock left; AIR CONDITION is reserved until last.
      gift = gifts[randomInt(gifts.length)];
    } else {
      // Each remaining gift UNIT is equally likely, so quantities act as weights.
      let ticket = randomInt(units);
      for (const g of gifts) {
        const rem = g.quantity - g.awarded;
        if (ticket < rem) {
          gift = g;
          break;
        }
        ticket -= rem;
      }
    }

    const fresh = await db.gifts.get(gift.id);
    if (!fresh || fresh.quantity - fresh.awarded <= 0) throw new DrawError("NO_GIFTS", "Gift stock changed. Try again.");
    await db.gifts.update(gift.id, { awarded: fresh.awarded + 1 });

    const winner: Winner = {
      id: uid(),
      sessionId,
      employeeId: employee.id,
      giftId: gift.id,
      drawNumber: winners.reduce((m, w) => Math.max(m, w.drawNumber), 0) + 1,
      employeeName: employee.name,
      department: employee.department,
      employeeCode: employee.employeeCode,
      giftName: gift.name,
      giftDescription: gift.description,
      wonAt: Date.now(),
    };
    // .add (not .put) + the unique [sessionId+employeeId] index rejects any duplicate win.
    await db.winners.add(winner);
    await db.sessions.update(sessionId, { updatedAt: Date.now() });
    return winner;
  });
}

/** Presentation bookkeeping only. Never touches the assigned gift. */
export async function markRevealed(winnerId: string) {
  const db = getDb();
  await db.transaction("rw", db.winners, async () => {
    const w = await db.winners.get(winnerId);
    if (w && !w.revealedAt) await db.winners.update(winnerId, { revealedAt: Date.now() });
  });
}

/**
 * CONTINUE: closes the presentation for this winner and unlocks the next spin.
 * If the draw is exhausted the session is marked completed.
 */
export async function acknowledgeWinner(winnerId: string) {
  const db = getDb();
  await db.transaction("rw", [db.sessions, db.employees, db.gifts, db.winners], async () => {
    const w = await db.winners.get(winnerId);
    if (!w) return;
    const now = Date.now();
    if (!w.acknowledgedAt) await db.winners.update(winnerId, { acknowledgedAt: now, revealedAt: w.revealedAt ?? now });
    const [employees, gifts, winners] = await Promise.all([
      db.employees.where("sessionId").equals(w.sessionId).count(),
      db.gifts.where("sessionId").equals(w.sessionId).toArray(),
      db.winners.where("sessionId").equals(w.sessionId).count(),
    ]);
    const units = gifts.reduce((s, g) => s + Math.max(0, g.quantity - g.awarded), 0);
    if (computeEndReason(employees - winners, units, employees)) {
      const s = await db.sessions.get(w.sessionId);
      if (s && s.status === "active") await db.sessions.update(s.id, { status: "completed", completedAt: now, updatedAt: now });
    }
  });
}
