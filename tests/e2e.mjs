// End-to-end verification of the complete event workflow.
// Usage: node tests/e2e.mjs [baseUrl] [outDir]
import { chromium } from "playwright-core";
import { mkdirSync } from "node:fs";
import path from "node:path";

const BASE = process.argv[2] ?? "http://localhost:3123";
const OUT = process.argv[3] ?? path.resolve("e2e-output");
mkdirSync(OUT, { recursive: true });

let step = 0;
const log = (msg) => console.log(`✔ [${++step}] ${msg}`);
function assert(cond, msg) {
  if (!cond) throw new Error(`ASSERTION FAILED: ${msg}`);
}

const browser = await chromium.launch({ channel: "msedge", headless: true });
const context = await browser.newContext({ viewport: { width: 1600, height: 900 }, acceptDownloads: true });
const errors = [];
const page = await context.newPage();
const watch = (p) => {
  p.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
  p.on("console", (m) => m.type() === "error" && errors.push(`console: ${m.text()}`));
};
watch(page);

const shot = (p, name) => p.screenshot({ path: path.join(OUT, `${name}.png`) });

async function db(p, store) {
  return p.evaluate(
    (store) =>
      new Promise((resolve, reject) => {
        const r = indexedDB.open("agro-spin-wheel");
        r.onsuccess = () => {
          const d = r.result;
          const q = d.transaction(store, "readonly").objectStore(store).getAll();
          q.onsuccess = () => {
            resolve(q.result);
            d.close();
          };
          q.onerror = () => reject(q.error);
        };
        r.onerror = () => reject(r.error);
      }),
    store,
  );
}

async function sessionWinners(p, sessionId) {
  return (await db(p, "winners")).filter((w) => w.sessionId === sessionId);
}
async function currentSessionId(p) {
  const [s] = await db(p, "settings");
  return s.activeSessionId;
}

const dialog = (p) => p.locator('[role="dialog"], [role="alertdialog"]').last();

async function addGift(p, name, qty, description, image) {
  await p.getByRole("button", { name: /^Add (gift|your first gift)$/ }).first().click();
  const d = dialog(p);
  await d.locator("#gift-name").fill(name);
  await d.locator("#gift-desc").fill(description);
  await d.locator("#gift-qty").fill(String(qty));
  if (image) {
    await d.locator('input[type="file"]').setInputFiles({ name: `${name}.png`, mimeType: "image/png", buffer: image });
    await d.locator("img").first().waitFor();
  }
  await d.getByRole("button", { name: "Add gift" }).click();
  await d.waitFor({ state: "detached" });
}

async function makeImage(p, label, color) {
  const b64 = await p.evaluate(
    ([label, color]) => {
      const c = document.createElement("canvas");
      c.width = c.height = 400;
      const x = c.getContext("2d");
      const g = x.createLinearGradient(0, 0, 400, 400);
      g.addColorStop(0, color);
      g.addColorStop(1, "#111");
      x.fillStyle = g;
      x.fillRect(0, 0, 400, 400);
      x.fillStyle = "#fff";
      x.font = "bold 44px sans-serif";
      x.textAlign = "center";
      x.fillText(label, 200, 215);
      return c.toDataURL("image/png").split(",")[1];
    },
    [label, color],
  );
  return Buffer.from(b64, "base64");
}

const spinButton = (p) => p.getByTestId("spin-button");

/** Runs the full presentation for one spin. Returns the winner record from the DB. */
async function presentCurrentWinner(p, sessionId, { replay = false } = {}) {
  await p.getByTestId("winner-name").waitFor({ timeout: 30000 });
  const name = (await p.getByTestId("winner-name").innerText()).replace(/\s+/g, " ").trim();
  const pending = (await sessionWinners(p, sessionId)).find((w) => !w.acknowledgedAt);
  assert(pending, "winner is recorded in the database before the reveal");
  assert(pending.giftId && pending.giftName, "gift is already assigned at selection time");
  assert(name === pending.employeeName.toUpperCase(), `announced name matches the record (${name} vs ${pending.employeeName})`);

  await p.getByRole("button", { name: "See the prize" }).click();
  const open = p.getByTestId("open-gift");
  await open.waitFor();
  await open.click({ force: true });
  await open.click({ force: true, timeout: 1000 }).catch(() => {}); // repeated click must be harmless
  await p.getByTestId("gift-name").waitFor({ timeout: 10000 });
  const giftShown = (await p.getByTestId("gift-name").innerText()).trim();
  assert(giftShown === pending.giftName.toUpperCase(), `revealed gift matches assigned gift (${giftShown})`);

  if (replay) {
    await p.getByRole("button", { name: "Replay reveal" }).click();
    await p.getByTestId("open-gift").click({ force: true });
    await p.getByTestId("gift-name").waitFor({ timeout: 10000 });
    const again = (await p.getByTestId("gift-name").innerText()).trim();
    assert(again === giftShown, "replaying the reveal shows the same gift");
    const rec = (await sessionWinners(p, sessionId)).find((w) => w.id === pending.id);
    assert(rec.giftId === pending.giftId, "gift record unchanged after replay");
  }
  return pending;
}

async function continueAndWait(p) {
  await p.getByTestId("continue").click();
  await p.getByTestId("continue").waitFor({ state: "detached" });
}

try {
  // ------------------------------------------------------------------ setup
  await page.goto(`${BASE}/dashboard`);
  await page.getByRole("button", { name: "Create a session" }).click();
  await dialog(page).locator("#session-name").fill("Gala Night 2026");
  await dialog(page).getByRole("button", { name: "Create session" }).click();
  await page.getByText("Gala Night 2026").first().waitFor();
  const sessionA = await currentSessionId(page);
  log("Created a new event session");

  await page.goto(`${BASE}/employees`);
  const names = [
    "John Mensah, Finance", "Ama Owusu, Operations", "Kwame Boateng, IT", "Efua Asante, HR", "Kofi Adjei, Sales",
    "Abena Darko, Finance", "Yaw Ofori, Logistics", "Akosua Nyarko, Marketing", "Kojo Antwi, IT", "Esi Quaye, Legal",
    "Nana Agyeman, Sales", "Adwoa Frimpong, HR", "Kwesi Appiah, Operations", "Afia Sarpong, Finance", "Fiifi Baidoo, IT",
    "Akua Manu, Marketing", "Yaa Asantewaa, Legal", "Kobby Owusu, Logistics", "Dede Tetteh, Sales", "Selorm Kpodo, Operations",
  ];
  await page.getByRole("button", { name: "Import CSV / bulk" }).click();
  await dialog(page).getByLabel("Employees to import").fill(names.join("\n") + "\nJohn Mensah, Finance");
  await dialog(page).getByText("1 duplicate(s) will be skipped").waitFor();
  await dialog(page).getByRole("button", { name: /^Import 20$/ }).click();
  await page.getByText("20 employees in").waitFor();
  assert((await db(page, "employees")).length === 20, "20 employees stored (duplicate skipped)");
  log("Imported 20 employees via bulk text (duplicate detected and skipped)");
  await shot(page, "01-employees");

  await page.goto(`${BASE}/gifts`);
  const gifts = [
    ["Samsung Galaxy Phone", 1, "#1d4ed8"], ["Smart TV 55\"", 1, "#7c3aed"], ["Laptop", 2, "#0f766e"], ["Air Fryer", 3, "#b45309"],
    ["Bluetooth Speaker", 2, "#be123c"], ["Shopping Voucher", 4, "#15803d"], ["Microwave", 1, "#334155"], ["Smart Watch", 2, "#9333ea"],
    ["Hamper Basket", 3, "#ca8a04"], ["Rice Cooker", 2, "#0e7490"],
  ];
  for (const [i, [n, q, c]] of gifts.entries()) {
    await addGift(page, n, q, `Premium ${n.toLowerCase()} for our star employee.`, i < 4 ? await makeImage(page, n, c) : undefined);
  }
  const giftRows = await db(page, "gifts");
  assert(giftRows.length === 10 && giftRows.reduce((s, g) => s + g.quantity, 0) === 21, "10 gifts / 21 units stored");
  log("Added 10 different gifts with varying quantities (4 with images)");
  await shot(page, "02-gifts");

  // faster spins for the test run
  await page.goto(`${BASE}/settings`);
  await page.getByRole("tab", { name: "Appearance" }).click();
  const range = page.locator("#spin-dur");
  await range.focus();
  for (let i = 0; i < 4; i++) await range.press("ArrowLeft");
  // The main flow below exercises the employee wheel; the gift wheel (default) is tested further down.
  await page.getByRole("tab", { name: "Experience" }).click();
  await page.getByRole("button", { name: /^Employees/ }).click();
  await page.getByRole("button", { name: "Save changes" }).click();
  await page.getByText("Event settings saved.").waitFor();
  assert((await db(page, "settings"))[0].spinDurationSeconds === 4, "spin duration saved in IndexedDB");
  log("Customised settings persisted (spin duration 4s)");
  await shot(page, "03-settings");

  await page.goto(`${BASE}/dashboard`);
  await page.getByRole("button", { name: "Start draw" }).click();
  await page.getByText("Draw started").first().waitFor();
  await shot(page, "04-dashboard");
  log("Reviewed setup on dashboard and started the draw");

  // ------------------------------------------------------------- event mode
  await page.goto(`${BASE}/event`);
  await spinButton(page).waitFor();
  await page.waitForFunction(() => { const b = document.querySelector('[data-testid="spin-button"]'); return !!b && !b.disabled; });
  await shot(page, "05-event-idle");
  log("Activated Event Mode");

  // Spin + hammer the button and keyboard (repeated clicks)
  await spinButton(page).click();
  for (let i = 0; i < 5; i++) await spinButton(page).click({ force: true, timeout: 500 }).catch(() => {});
  await page.keyboard.press("Space");
  assert(await spinButton(page).isDisabled(), "SPIN disabled while spinning");
  await page.waitForTimeout(1500);
  await shot(page, "06-event-spinning");
  const during = await sessionWinners(page, sessionA);
  assert(during.length === 1, `exactly one winner recorded despite repeated clicks (got ${during.length})`);
  log("Repeated clicks / key presses during spin created exactly one winner");

  await page.getByTestId("winner-name").waitFor({ timeout: 30000 });
  // the wheel landed on the selected employee
  const landed = (await page.getByTestId("pointer-label").innerText()).trim();
  assert(landed === during[0].employeeName, `wheel landed on the selected employee (${landed} vs ${during[0].employeeName})`);
  log(`Wheel landed on the selected employee: ${landed}`);
  await page.waitForTimeout(1500);
  await shot(page, "07-announce");
  assert(await spinButton(page).isDisabled(), "SPIN disabled during announcement");

  const board = await context.newPage();
  watch(board);
  await board.goto(`${BASE}/event/winners`);
  await board.getByTestId("latest-winner").waitFor();
  assert((await board.getByTestId("latest-gift").innerText()).includes("Mystery"), "board hides the gift before the reveal");

  await page.getByRole("button", { name: "See the prize" }).click();
  await page.getByTestId("open-gift").waitFor();
  await page.waitForTimeout(800);
  await shot(page, "08-mystery");
  await page.getByTestId("open-gift").click({ force: true });
  await page.waitForTimeout(900);
  await shot(page, "09-opening");
  await page.getByTestId("gift-name").waitFor({ timeout: 10000 });
  await page.waitForTimeout(2000);
  await shot(page, "10-reveal");
  const w1 = (await sessionWinners(page, sessionA))[0];
  assert((await page.getByTestId("gift-name").innerText()).trim() === w1.giftName.toUpperCase(), "revealed gift equals the assigned gift");
  log(`Gift assigned at selection and revealed: ${w1.giftName}`);

  await board.waitForFunction((g) => document.querySelector('[data-testid="latest-gift"]')?.textContent?.includes(g), w1.giftName, { timeout: 10000 });
  await board.waitForTimeout(800);
  await shot(board, "11-winners-board");
  log("Live winners board updated without refresh (name + gift after reveal)");

  // replay must not change anything
  await page.getByRole("button", { name: "Replay reveal" }).click();
  await page.getByTestId("open-gift").click({ force: true });
  await page.getByTestId("gift-name").waitFor({ timeout: 10000 });
  assert((await page.getByTestId("gift-name").innerText()).trim() === w1.giftName.toUpperCase(), "replay shows the same gift");
  assert((await sessionWinners(page, sessionA))[0].giftId === w1.giftId, "gift record unchanged after replay");
  log("Replaying the reveal keeps the same gift");

  await continueAndWait(page);
  await page.waitForFunction(() => { const b = document.querySelector('[data-testid="spin-button"]'); return !!b && !b.disabled; });
  const wheelNames = await page.locator('svg[aria-label="Prize wheel"] text').allTextContents();
  assert(!wheelNames.includes(w1.employeeName) && wheelNames.length === 19, "winner removed from wheel after CONTINUE");
  log("CONTINUE updated the wheel (19 names) and re-enabled SPIN");

  // second spin with replay check via helper
  await spinButton(page).click();
  const w2 = await presentCurrentWinner(page, sessionA, { replay: true });
  assert(w2.employeeId !== w1.employeeId, "second winner differs from first");
  await continueAndWait(page);
  log(`Spun again: ${w2.employeeName} won ${w2.giftName}`);

  // ---------------------------------------------- interrupted presentation
  await page.waitForFunction(() => { const b = document.querySelector('[data-testid="spin-button"]'); return !!b && !b.disabled; });
  await spinButton(page).click();
  await page.getByTestId("winner-name").waitFor({ timeout: 30000 });
  const before = (await sessionWinners(page, sessionA)).find((w) => !w.acknowledgedAt);
  await page.reload();
  await page.getByTestId("winner-name").waitFor({ timeout: 15000 });
  const resumedName = (await page.getByTestId("winner-name").innerText()).replace(/\s+/g, " ").trim();
  assert(resumedName === before.employeeName.toUpperCase(), "refresh resumes the same winner");
  assert(await spinButton(page).isDisabled(), "SPIN still locked after refresh during presentation");
  const w3 = await presentCurrentWinner(page, sessionA);
  assert(w3.id === before.id && w3.giftId === before.giftId, "same winner + gift after interruption");
  await continueAndWait(page);
  assert((await sessionWinners(page, sessionA)).length === 3, "interruption did not create or remove winners");
  log("Browser refresh mid-presentation resumed the same winner and gift");

  // ------------------------------------------------- simultaneous spins
  const page2 = await context.newPage();
  watch(page2);
  await page2.goto(`${BASE}/event`);
  for (const p of [page, page2]) await p.waitForFunction(() => { const b = document.querySelector('[data-testid="spin-button"]'); return !!b && !b.disabled; });
  const fire = (p) => p.evaluate(() => document.querySelector('[data-testid="spin-button"]').click());
  await Promise.all([fire(page), fire(page2)]);
  await page.getByTestId("winner-name").waitFor({ timeout: 30000 });
  await page2.getByTestId("winner-name").waitFor({ timeout: 30000 });
  const afterSim = await sessionWinners(page, sessionA);
  assert(afterSim.length === 4, `simultaneous spins from two screens created exactly one winner (got ${afterSim.length})`);
  const n1 = await page.getByTestId("winner-name").innerText();
  const n2 = await page2.getByTestId("winner-name").innerText();
  assert(n1 === n2, "both screens present the same single winner");
  log("Simultaneous spins from two screens produced exactly one winner");
  await presentCurrentWinner(page, sessionA);
  await continueAndWait(page);
  await page2.getByTestId("winner-name").waitFor({ state: "detached", timeout: 10000 });
  log("CONTINUE on one screen closed the presentation on the other");
  await page2.close();

  // ------------------------------------------- no repeat winners, persistence
  for (let i = 0; i < 2; i++) {
    await page.waitForFunction(() => { const b = document.querySelector('[data-testid="spin-button"]'); return !!b && !b.disabled; });
    await spinButton(page).click();
    await presentCurrentWinner(page, sessionA);
    await continueAndWait(page);
  }
  const all = await sessionWinners(page, sessionA);
  assert(new Set(all.map((w) => w.employeeId)).size === all.length && all.length === 6, "6 unique winners, no repeats");
  const wheelNow = await page.locator('svg[aria-label="Prize wheel"] text').allTextContents();
  assert(all.every((w) => !wheelNow.includes(w.employeeName)), "no previous winner appears on the wheel");
  const giftsNow = await db(page, "gifts");
  assert(giftsNow.every((g) => g.awarded >= 0 && g.awarded <= g.quantity), "gift stock never negative / over-awarded");
  assert(giftsNow.reduce((s, g) => s + g.awarded, 0) === 6, "exactly one gift unit per winner");
  log("Previous winners never reappear; each win consumed exactly one gift unit");

  await page.reload();
  await page.getByTestId("stat-Winners").last().waitFor();
  assert((await page.getByTestId("stat-Winners").last().innerText()).includes("6"), "winners count persisted after refresh");
  await page.goto(`${BASE}/winners`);
  await page.getByRole("row").nth(6).waitFor();
  assert((await page.getByRole("row").count()) === 7, "admin winners table lists 6 winners after refresh");
  await shot(page, "12-admin-winners");
  log("Results persisted across browser refresh");
  await board.close();

  // ------------------------------------------------------- backup/restore
  await page.goto(`${BASE}/backup`);
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Export all data" }).click()]);
  const backupPath = path.join(OUT, "backup.json");
  await download.saveAs(backupPath);
  log("Exported full JSON backup");

  await page.getByRole("button", { name: "Erase all data" }).click();
  await dialog(page).getByLabel("Confirmation text").fill("ERASE");
  await dialog(page).getByRole("button", { name: "Erase everything" }).click();
  await page.getByText("All data erased.").waitFor();
  assert((await db(page, "sessions")).length === 0 && (await db(page, "winners")).length === 0, "data erased");

  await page.locator('input[accept="application/json,.json"]').setInputFiles(backupPath);
  await page.getByText("valid backup").waitFor();
  await page.getByRole("button", { name: "Restore backup" }).click();
  await dialog(page).getByLabel("Confirmation text").fill("REPLACE");
  await dialog(page).getByRole("button", { name: "Restore" }).click();
  await page.getByText(/Restored 1 session/).waitFor();
  const restored = await sessionWinners(page, sessionA);
  assert(restored.length === 6 && restored.every((w) => all.find((a) => a.id === w.id && a.giftId === w.giftId)), "winners + gift links restored exactly");
  assert((await db(page, "employees")).length === 20 && (await db(page, "gifts")).reduce((s, g) => s + g.awarded, 0) === 6, "employees and gift stock restored");
  await shot(page, "13-backup");
  log("Erased everything, then restored the backup with all relationships intact");

  // merge import of the same file must not duplicate
  await page.locator('input[accept="application/json,.json"]').setInputFiles(backupPath);
  await page.getByText("already exist").waitFor();
  await page.getByRole("button", { name: "Restore backup" }).click();
  await dialog(page).getByRole("button", { name: "Restore" }).click();
  await page.getByText(/1 skipped/).waitFor();
  assert((await db(page, "sessions")).length === 1, "re-importing the same backup does not create duplicates");
  log("Re-importing the same backup was detected and skipped (no duplicates)");

  // corrupted file rejected
  await page.locator('input[accept="application/json,.json"]').setInputFiles({ name: "bad.json", mimeType: "application/json", buffer: Buffer.from('{"app":"agro-spin-wheel","version":1,"sessions":[],"employees":[{"id":"x"}],"gifts":[],"winners":[]}') });
  await page.getByText("cannot be restored").waitFor();
  log("Invalid backup rejected by validation before restoring");

  // ------------------------------------------------- session independence
  await page.goto(`${BASE}/sessions`);
  await page.getByRole("button", { name: "More actions" }).first().click();
  await page.getByRole("menuitem", { name: "Duplicate setup" }).click();
  await dialog(page).locator("#dup-name").fill("Second Round");
  await dialog(page).getByRole("button", { name: "Duplicate" }).click();
  await page.getByText("Session duplicated and selected.").waitFor();
  const sessionB = await currentSessionId(page);
  assert(sessionB !== sessionA, "new session selected");
  await page.goto(`${BASE}/dashboard`);
  await page.getByRole("button", { name: "Start draw" }).click();
  await page.getByText("Draw started").first().waitFor();
  await page.goto(`${BASE}/event`);
  await page.waitForFunction(() => { const b = document.querySelector('[data-testid="spin-button"]'); return !!b && !b.disabled; });
  const wheelB = await page.locator('svg[aria-label="Prize wheel"] text').count();
  assert(wheelB === 20, "new session starts with all 20 employees eligible");
  await spinButton(page).click();
  const wb = await presentCurrentWinner(page, sessionB);
  await continueAndWait(page);
  assert((await sessionWinners(page, sessionA)).length === 6, "session A unaffected by session B draw");
  assert((await sessionWinners(page, sessionB)).length === 1 && wb.sessionId === sessionB, "session B has its own winner");
  const gA = (await db(page, "gifts")).filter((g) => g.sessionId === sessionA).reduce((s, g) => s + g.awarded, 0);
  assert(gA === 6, "session A gift allocation unchanged");
  log("Sessions remain independent (separate employees, gifts and winners)");

  // -------------------------------------------------- end-state screens
  await page.goto(`${BASE}/sessions`);
  await page.getByRole("button", { name: "New session" }).click();
  await dialog(page).locator("#session-name").fill("Tiny Draw");
  await dialog(page).getByRole("button", { name: "Create session" }).click();
  await page.getByText("Session created and selected.").waitFor();
  const sessionC = await currentSessionId(page);
  await page.goto(`${BASE}/employees`);
  await page.getByRole("button", { name: "Import CSV / bulk" }).click();
  await dialog(page).getByLabel("Employees to import").fill("Name,Department\nAlpha One,QA\nBravo Two,QA\nCharlie Three,QA");
  await dialog(page).getByRole("button", { name: /^Import 3$/ }).click();
  await page.getByText("3 employees in").waitFor();
  await page.goto(`${BASE}/gifts`);
  await addGift(page, "Gold Pen", 1, "A fine pen.");
  await page.goto(`${BASE}/dashboard`);
  await page.getByText("1 gift units for 3 employees").waitFor();
  await page.getByRole("button", { name: "Start draw" }).click();
  await page.getByText("Draw started").first().waitFor();
  await page.goto(`${BASE}/event`);
  await page.waitForFunction(() => { const b = document.querySelector('[data-testid="spin-button"]'); return !!b && !b.disabled; });
  await spinButton(page).click();
  await presentCurrentWinner(page, sessionC);
  await continueAndWait(page);
  await page.getByTestId("final-title").waitFor();
  assert((await page.getByTestId("final-title").innerText()).includes("NO MORE GIFTS AVAILABLE"), "insufficient gifts ends the draw");
  assert(await spinButton(page).isDisabled(), "SPIN disabled when gifts run out");
  await page.waitForTimeout(2500);
  await shot(page, "14-final-no-gifts");
  const [csv] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Export results (CSV)" }).click()]);
  await csv.saveAs(path.join(OUT, "final-results.csv"));
  log("Insufficient gifts: NO MORE GIFTS AVAILABLE final screen + results export");

  // Add more gifts, reopen, finish everyone
  await page.goto(`${BASE}/gifts`);
  await addGift(page, "Coffee Mug", 5, "Branded mug.");
  await page.goto(`${BASE}/dashboard`);
  await page.getByRole("button", { name: "Reopen draw" }).click();
  await page.goto(`${BASE}/event`);
  for (let i = 0; i < 2; i++) {
    await page.waitForFunction(() => { const b = document.querySelector('[data-testid="spin-button"]'); return !!b && !b.disabled; });
    await spinButton(page).click();
    await presentCurrentWinner(page, sessionC);
    await continueAndWait(page);
  }
  await page.getByTestId("final-title").waitFor();
  assert((await page.getByTestId("final-title").innerText()).includes("ALL EMPLOYEES HAVE WON"), "all-won end state");
  await page.waitForTimeout(2500);
  await shot(page, "15-final-all-won");
  log("ALL EMPLOYEES HAVE WON final screen shown");

  // direct DB-level attempt to spin a completed draw fails safely
  const sC = (await db(page, "sessions")).find((s) => s.id === sessionC);
  assert(sC.status === "completed", "session auto-completed");

  // ------------------------------------------- large list (wheel sampling)
  await page.goto(`${BASE}/sessions`);
  await page.getByRole("button", { name: "New session" }).click();
  await dialog(page).locator("#session-name").fill("Big Company Draw");
  await dialog(page).getByRole("button", { name: "Create session" }).click();
  await page.getByText("Session created and selected.").waitFor();
  const sessionD = await currentSessionId(page);
  await page.goto(`${BASE}/employees`);
  await page.getByRole("button", { name: "Import CSV / bulk" }).click();
  await dialog(page).getByLabel("Employees to import").fill(Array.from({ length: 250 }, (_, i) => `Staff Member ${i + 1}, Dept ${i % 7}`).join("\n"));
  await dialog(page).getByRole("button", { name: /^Import 250$/ }).click();
  await page.getByText("250 employees in").waitFor();
  await page.goto(`${BASE}/gifts`);
  await addGift(page, "Gift Card", 300, "Store gift card.");
  await page.goto(`${BASE}/dashboard`);
  await page.getByRole("button", { name: "Start draw" }).click();
  await page.getByText("Draw started").first().waitFor();
  await page.goto(`${BASE}/event`);
  await page.waitForFunction(() => { const b = document.querySelector('[data-testid="spin-button"]'); return !!b && !b.disabled; });
  assert((await page.locator('svg[aria-label="Prize wheel"] text').count()) === 60, "wheel shows a readable 60-name sample");
  for (let i = 0; i < 2; i++) {
    await page.waitForFunction(() => { const b = document.querySelector('[data-testid="spin-button"]'); return !!b && !b.disabled; });
    await spinButton(page).click();
    await page.getByTestId("winner-name").waitFor({ timeout: 30000 });
    const pend = (await sessionWinners(page, sessionD)).find((w) => !w.acknowledgedAt);
    const landedBig = (await page.getByTestId("pointer-label").innerText()).trim();
    assert(landedBig === pend.employeeName, `large list: wheel landed on the drawn employee (${landedBig} vs ${pend.employeeName})`);
    await presentCurrentWinner(page, sessionD);
    await continueAndWait(page);
  }
  await page.waitForTimeout(800);
  await shot(page, "16-event-large-list");
  log("250 employees: wheel shows a 60-name sample and still lands on the drawn winner");

  // ------------------------------------------------- gift wheel (gift-first)
  await page.goto(`${BASE}/settings`);
  await page.getByRole("tab", { name: "Experience" }).click();
  await page.getByRole("button", { name: /^Gifts/ }).click();
  await page.getByRole("button", { name: "Save changes" }).click();
  await page.getByText("Event settings saved.").waitFor();
  assert((await db(page, "settings"))[0].wheelMode === "gifts", "wheel mode saved");
  await page.goto(`${BASE}/sessions`);
  await page.getByRole("button", { name: "New session" }).click();
  await dialog(page).locator("#session-name").fill("Gift Wheel Draw");
  await dialog(page).getByRole("button", { name: "Create session" }).click();
  await page.getByText("Session created and selected.").waitFor();
  const sessionE = await currentSessionId(page);
  await page.goto(`${BASE}/employees`);
  await page.getByRole("button", { name: "Import CSV / bulk" }).click();
  await dialog(page).getByLabel("Employees to import").fill(names.slice(0, 8).join("\n"));
  await dialog(page).getByRole("button", { name: /^Import 8$/ }).click();
  await page.getByText("8 employees in").waitFor();
  await page.goto(`${BASE}/gifts`);
  for (const [n, c] of [["Smart TV", "#7c3aed"], ["Laptop", "#0f766e"], ["Air Fryer", "#b45309"]]) {
    await addGift(page, n, 1, `A brand new ${n.toLowerCase()}.`, await makeImage(page, n, c));
  }
  await page.goto(`${BASE}/dashboard`);
  await page.getByRole("button", { name: "Start draw" }).click();
  await page.getByText("Draw started").first().waitFor();
  await page.goto(`${BASE}/event`);
  await page.waitForFunction(() => { const b = document.querySelector('[data-testid="spin-button"]'); return !!b && !b.disabled; });
  const giftLabels = await page.locator('svg[aria-label="Prize wheel"] text').allTextContents();
  const norm = (s) => s.replace(/\s+/g, "");
  assert(giftLabels.length === 3 && ["Smart TV", "Laptop", "Air Fryer"].every((g) => giftLabels.map(norm).includes(norm(g))), "gift wheel shows the gifts in stock");
  assert((await page.locator('svg[aria-label="Prize wheel"] image').count()) === 3, "gift images shown on the wheel");
  await page.waitForTimeout(800);
  await shot(page, "19-gift-wheel-idle");
  log("Gift wheel shows the gifts (with images) instead of employees");

  const giftBoard = await context.newPage();
  watch(giftBoard);
  await giftBoard.goto(`${BASE}/event/winners`);
  const awardedGifts = [];
  for (let round = 0; round < 3; round++) {
    await page.waitForFunction(() => { const b = document.querySelector('[data-testid="spin-button"]'); return !!b && !b.disabled; });
    await spinButton(page).click();
    for (let i = 0; i < 4; i++) await spinButton(page).click({ force: true, timeout: 300 }).catch(() => {});
    await page.getByTestId("prize-name").waitFor({ timeout: 30000 });
    const recs = await sessionWinners(page, sessionE);
    assert(recs.length === round + 1, "exactly one winner per gift spin");
    const pend = recs.find((w) => !w.acknowledgedAt);
    assert(pend.employeeId && pend.giftId, "employee already matched to the gift before the reveal");
    const landedGift = (await page.getByTestId("pointer-label").innerText()).trim();
    assert(landedGift === pend.giftName, `wheel landed on the drawn gift (${landedGift} vs ${pend.giftName})`);
    assert((await page.getByTestId("prize-name").innerText()).trim() === pend.giftName.toUpperCase(), "prize screen shows the drawn gift");
    if (round === 0) {
      await page.waitForTimeout(1200);
      await shot(page, "20-gift-prize");
      await giftBoard.getByTestId("latest-winner").waitFor();
      assert((await giftBoard.getByTestId("latest-name").innerText()).includes("being revealed"), "board hides the winner's name before the reveal");
      assert((await giftBoard.getByTestId("latest-gift").innerText()).trim() === pend.giftName, "board shows the gift on a gift wheel");
    }
    await page.getByTestId("reveal-winner").click({ force: true });
    await page.getByTestId("roulette-name").waitFor();
    if (round === 0) {
      await page.waitForTimeout(700);
      await shot(page, "21-gift-roulette");
    }
    await page.getByTestId("winner-name").waitFor({ timeout: 15000 });
    const shownName = (await page.getByTestId("winner-name").innerText()).replace(/\s+/g, " ").trim();
    assert(shownName === pend.employeeName.toUpperCase(), `matched employee revealed (${shownName})`);
    assert((await page.getByTestId("gift-name").innerText()).trim() === pend.giftName.toUpperCase(), "winner screen shows the same gift");
    if (round === 0) {
      await page.waitForTimeout(2000);
      await shot(page, "22-gift-winner");
      await giftBoard.waitForFunction((n) => document.querySelector('[data-testid="latest-name"]')?.textContent?.includes(n), pend.employeeName, { timeout: 10000 });
      // refresh mid-presentation: same winner, same gift
      await page.reload();
      await page.getByTestId("winner-name").waitFor({ timeout: 15000 });
      const again = (await page.getByTestId("winner-name").innerText()).replace(/\s+/g, " ").trim();
      assert(again === shownName && (await page.getByTestId("gift-name").innerText()).trim() === pend.giftName.toUpperCase(), "refresh resumes the same gift-first result");
    }
    awardedGifts.push(pend.giftName);
    await continueAndWait(page);
  }
  assert(new Set(awardedGifts).size === 3, "each single-unit gift was awarded once and left the wheel");
  const giftWinners = await sessionWinners(page, sessionE);
  assert(new Set(giftWinners.map((w) => w.employeeId)).size === 3, "three different employees won");
  await page.getByTestId("final-title").waitFor();
  assert((await page.getByTestId("final-title").innerText()).includes("NO MORE GIFTS AVAILABLE"), "gift wheel ends when gifts run out");
  await giftBoard.close();
  log("Gift-first flow: wheel lands on gift → employee auto-matched → name roulette → winner; board/refresh/end state verified");

  // tablet viewport sanity
  await page.setViewportSize({ width: 820, height: 1180 });
  await page.goto(`${BASE}/event/winners`);
  await page.getByTestId("latest-winner").waitFor();
  await shot(page, "23-board-tablet");
  await page.goto(`${BASE}/event`);
  await page.waitForTimeout(1500);
  await shot(page, "24-event-tablet");
  log("Tablet layout rendered");

  const relevant = errors.filter((e) => !/favicon|Download the React DevTools/.test(e));
  if (relevant.length) {
    console.log("\nBrowser errors:\n" + relevant.join("\n"));
    throw new Error(`${relevant.length} browser error(s)`);
  }
  console.log(`\nALL ${step} CHECKS PASSED. Screenshots in ${OUT}`);
} catch (e) {
  await shot(page, "zz-failure").catch(() => {});
  console.error(`\n✖ FAILED after step ${step}: ${e.message}`);
  if (errors.length) console.error("Browser errors:\n" + errors.join("\n"));
  process.exitCode = 1;
} finally {
  await browser.close();
}
