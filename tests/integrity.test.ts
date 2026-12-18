import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";
import { SpinWheelDB, setDb, getDb } from "../src/lib/db";
import { acknowledgeWinner, drawWinner, DrawError, loadDrawState, markRevealed } from "../src/lib/draw";
import {
  addGift,
  bulkAddEmployees,
  bulkAddGifts,
  createSession,
  deleteEmployees,
  deleteGift,
  duplicateSession,
  setSessionStatus,
  updateGift,
} from "../src/lib/data";
import { exportAll, exportSession, restoreBackup, validateBackup } from "../src/lib/backup";
import { parseEmployees, parseGifts } from "../src/lib/csv";

let n = 0;
beforeEach(async () => {
  setDb(new SpinWheelDB(`test-${++n}`));
  await getDb().open();
});

async function setup(employees = 20, gifts: number[] = [1, 2, 3, 1, 2, 1, 1, 3, 2, 4]) {
  const s = await createSession({ name: "Gala" });
  await bulkAddEmployees(
    s.id,
    Array.from({ length: employees }, (_, i) => ({ name: `Employee ${i + 1}`, department: i % 2 ? "Finance" : "Ops" })),
  );
  for (const [i, q] of gifts.entries()) await addGift(s.id, { name: `Gift ${i + 1}`, quantity: q });
  await setSessionStatus(s.id, "active");
  return s;
}

const code = async (p: Promise<unknown>) => {
  try {
    await p;
    return "OK";
  } catch (e) {
    return e instanceof DrawError ? e.code : (e as Error).message;
  }
};

describe("draw integrity", () => {
  it("records winner and decrements exactly one gift atomically", async () => {
    const s = await setup();
    const w = await drawWinner(s.id);
    const st = await loadDrawState(s.id);
    expect(st.winnersCount).toBe(1);
    expect(st.giftUnitsRemaining).toBe(st.giftUnitsTotal - 1);
    expect(st.gifts.find((g) => g.id === w.giftId)!.awarded).toBe(1);
    expect(st.pendingWinner?.id).toBe(w.id);
  });

  it("gift-first mode: picks among gift types with stock and still one unit + one unique employee", async () => {
    const s = await setup(30, [1, 25]);
    const counts = new Map<string, number>();
    const seen = new Set<string>();
    for (let i = 0; i < 26; i++) {
      const w = await drawWinner(s.id, { giftPick: "type" });
      expect(seen.has(w.employeeId)).toBe(false);
      seen.add(w.employeeId);
      counts.set(w.giftName, (counts.get(w.giftName) ?? 0) + 1);
      await acknowledgeWinner(w.id);
    }
    const st = await loadDrawState(s.id);
    expect(counts.get("Gift 1")).toBe(1);
    expect(counts.get("Gift 2")).toBe(25);
    expect(st.giftUnitsRemaining).toBe(0);
    expect(st.endReason).toBe("NO_GIFTS");
    expect(await code(drawWinner(s.id, { giftPick: "type" }))).toMatch(/NO_GIFTS|SESSION_NOT_ACTIVE/);
  });

  it("reserves AIR CONDITION until all other gift stock is awarded", async () => {
    for (const giftPick of ["type", "unit"] as const) {
      const s = await createSession({ name: `Final prize ${giftPick}` });
      await bulkAddEmployees(s.id, [{ name: "Employee 1" }, { name: "Employee 2" }]);
      await addGift(s.id, { name: "AIR CONDITION", quantity: 1 });
      await addGift(s.id, { name: "Coffee Maker", quantity: 1 });
      await setSessionStatus(s.id, "active");

      const first = await drawWinner(s.id, { giftPick });
      expect(first.giftName).toBe("Coffee Maker");
      await acknowledgeWinner(first.id);

      const last = await drawWinner(s.id, { giftPick });
      expect(last.giftName).toBe("AIR CONDITION");
    }
  });

  it("refuses a new draw until the previous winner is acknowledged", async () => {
    const s = await setup();
    await drawWinner(s.id);
    expect(await code(drawWinner(s.id))).toBe("PENDING_REVEAL");
  });

  it("serialises simultaneous spin requests: exactly one succeeds", async () => {
    const s = await setup();
    const results = await Promise.allSettled(Array.from({ length: 10 }, () => drawWinner(s.id)));
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const st = await loadDrawState(s.id);
    expect(st.winnersCount).toBe(1);
    expect(st.giftUnitsTotal - st.giftUnitsRemaining).toBe(1);
  });

  it("never picks the same employee twice and never over-awards gifts", async () => {
    const s = await setup(20);
    const seen = new Set<string>();
    for (;;) {
      const r = await code(
        drawWinner(s.id).then(async (w) => {
          expect(seen.has(w.employeeId)).toBe(false);
          seen.add(w.employeeId);
          await markRevealed(w.id);
          await acknowledgeWinner(w.id);
        }),
      );
      if (r !== "OK") {
        // 20 gift units for 20 employees
        expect(["NO_ELIGIBLE", "NO_GIFTS", "SESSION_NOT_ACTIVE"]).toContain(r);
        break;
      }
    }
    const st = await loadDrawState(s.id);
    expect(seen.size).toBe(20);
    expect(st.gifts.every((g) => g.awarded <= g.quantity && g.awarded >= 0)).toBe(true);
    expect(st.session?.status).toBe("completed");
    expect(st.endReason).toBe("ALL_WON");
  });

  it("stops with NO_GIFTS when gifts run out before employees", async () => {
    const s = await setup(10, [2, 1]);
    for (let i = 0; i < 3; i++) {
      const w = await drawWinner(s.id);
      await acknowledgeWinner(w.id);
    }
    const st = await loadDrawState(s.id);
    expect(st.endReason).toBe("NO_GIFTS");
    expect(st.remainingEmployees).toBe(7);
    await setSessionStatus(s.id, "active");
    expect(await code(drawWinner(s.id))).toBe("NO_GIFTS");
    expect((await loadDrawState(s.id)).winnersCount).toBe(3);
  });

  it("requires an active session", async () => {
    const s = await setup();
    await setSessionStatus(s.id, "paused");
    expect(await code(drawWinner(s.id))).toBe("SESSION_NOT_ACTIVE");
  });

  it("revealing or acknowledging never changes the assigned gift", async () => {
    const s = await setup();
    const w = await drawWinner(s.id);
    await markRevealed(w.id);
    await markRevealed(w.id);
    await acknowledgeWinner(w.id);
    await acknowledgeWinner(w.id);
    const after = await getDb().winners.get(w.id);
    expect(after!.giftId).toBe(w.giftId);
    const st = await loadDrawState(s.id);
    expect(st.giftUnitsTotal - st.giftUnitsRemaining).toBe(1);
  });

  it("blocks deleting awarded gifts/winning employees and lowering quantity below awarded", async () => {
    const s = await setup(5, [1]);
    const w = await drawWinner(s.id);
    expect(await code(deleteGift(w.giftId))).toMatch(/already been awarded/);
    expect(await code(updateGift(w.giftId, { name: "x", quantity: 0 }))).toMatch(/whole number/);
    const r = await deleteEmployees([w.employeeId]);
    expect(r).toEqual({ deleted: 0, blocked: 1 });
  });

  it("aborts the whole transaction on failure (no partial writes)", async () => {
    const s = await setup(3, [5]);
    const db = getDb();
    const w = await drawWinner(s.id);
    await acknowledgeWinner(w.id);
    // Force a duplicate-win constraint failure by inserting a conflicting record manually.
    const g = (await db.gifts.toArray())[0];
    await expect(
      db.transaction("rw", [db.gifts, db.winners], async () => {
        await db.gifts.update(g.id, { awarded: g.awarded + 1 });
        await db.winners.add({ ...w, id: "dup" });
      }),
    ).rejects.toThrow();
    expect((await db.gifts.get(g.id))!.awarded).toBe(1);
    expect(await db.winners.count()).toBe(1);
  });

  it("keeps sessions independent", async () => {
    const a = await setup(5, [5]);
    const b = await duplicateSession(a.id, "Second", { employees: true, gifts: true });
    await setSessionStatus(b.id, "active");
    const wa = await drawWinner(a.id);
    await acknowledgeWinner(wa.id);
    const sb = await loadDrawState(b.id);
    expect(sb.winnersCount).toBe(0);
    expect(sb.remainingEmployees).toBe(5);
    expect(sb.giftUnitsRemaining).toBe(5);
    const wb = await drawWinner(b.id);
    expect(wb.sessionId).toBe(b.id);
    expect((await loadDrawState(a.id)).winnersCount).toBe(1);
  });
});

describe("backup", () => {
  it("round-trips full backup with replace", async () => {
    const s = await setup(6, [2, 2]);
    const w = await drawWinner(s.id);
    await acknowledgeWinner(w.id);
    const json = JSON.parse(JSON.stringify(await exportAll()));
    const v = validateBackup(json);
    expect(v.ok).toBe(true);
    await getDb().winners.clear();
    await restoreBackup(v.backup!, "replace");
    const st = await loadDrawState(s.id);
    expect(st.winnersCount).toBe(1);
    expect(st.giftUnitsRemaining).toBe(3);
  });

  it("merge skips existing sessions or imports independent copies", async () => {
    const s = await setup(4, [4]);
    const file = validateBackup(JSON.parse(JSON.stringify(await exportSession(s.id)))).backup!;
    expect(await restoreBackup(file, "merge", "skip")).toEqual({ sessions: 0, skipped: 1, copied: 0 });
    expect(await getDb().sessions.count()).toBe(1);
    expect(await restoreBackup(file, "merge", "copy")).toEqual({ sessions: 0, skipped: 0, copied: 1 });
    expect(await getDb().sessions.count()).toBe(2);
    expect(await getDb().employees.count()).toBe(8);
  });

  it("rejects corrupted backups", async () => {
    const s = await setup(3, [1]);
    const w = await drawWinner(s.id);
    const json = JSON.parse(JSON.stringify(await exportAll()));
    json.winners.push({ ...w, id: "x2" });
    expect(validateBackup(json).ok).toBe(false);
    expect(validateBackup({ hello: 1 }).ok).toBe(false);
    const json2 = JSON.parse(JSON.stringify(await exportAll()));
    json2.winners[0].giftId = "missing";
    expect(validateBackup(json2).ok).toBe(false);
  });
});

describe("csv import", () => {
  it("parses CSV with header, quotes and bulk text", () => {
    const csv = 'Full Name,Department,Staff ID\n"Mensah, John",Finance,E1\nAma Owusu,"Ops ""North""",E2\n';
    expect(parseEmployees(csv)).toEqual([
      { name: "Mensah, John", department: "Finance", employeeCode: "E1", email: undefined },
      { name: "Ama Owusu", department: 'Ops "North"', employeeCode: "E2", email: undefined },
    ]);
    expect(parseEmployees("John Mensah\nAma Owusu\n\n").map((e) => e.name)).toEqual(["John Mensah", "Ama Owusu"]);
  });

  it("parses rows copied from the Excel template (tab-separated)", () => {
    const pasted = "Name\tDepartment\tEmployee ID\tEmail\r\nJohn Mensah\tFinance\tEMP-001\tjohn@example.com\r\nAma Owusu\t\t00123\t\r\n";
    expect(parseEmployees(pasted)).toEqual([
      { name: "John Mensah", department: "Finance", employeeCode: "EMP-001", email: "john@example.com" },
      { name: "Ama Owusu", department: "", employeeCode: "00123", email: undefined },
    ]);
  });

  it("dedupes on import", async () => {
    const s = await createSession({ name: "x" });
    const r = await bulkAddEmployees(s.id, [{ name: "A  b" }, { name: "a b" }, { name: "C", employeeCode: "1" }, { name: "D", employeeCode: "1" }]);
    expect(r.added).toHaveLength(2);
    expect(r.skipped).toHaveLength(2);
  });

  it("parses and bulk imports gifts", async () => {
    const csv = 'Gift Name,Description,Quantity\r\n"Phone, Pro","256 GB",2\r\nHeadphones,Noise cancelling,5\r\n';
    expect(parseGifts(csv)).toEqual([
      { name: "Phone, Pro", description: "256 GB", quantity: 2 },
      { name: "Headphones", description: "Noise cancelling", quantity: 5 },
    ]);
    expect(parseGifts("Power Bank\nWater Bottle, Bottle, 3")).toEqual([
      { name: "Power Bank", description: undefined, quantity: 1 },
      { name: "Water Bottle", description: "Bottle", quantity: 3 },
    ]);

    const s = await createSession({ name: "gifts" });
    const r = await bulkAddGifts(s.id, [
      { name: "Phone", description: "New", quantity: 2 },
      { name: " phone ", quantity: 3 },
      { name: "Headphones", quantity: 5 },
    ]);
    expect(r.added).toHaveLength(2);
    expect(r.skipped).toHaveLength(1);
  });
});
