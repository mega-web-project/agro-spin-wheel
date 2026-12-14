# Employee Gift Spin Wheel

A corporate lucky-draw platform with an Admin Mode for organisers and a big-screen Event Mode with a spinning wheel, mystery gift reveal and live winners board. All data stays in the browser (IndexedDB via Dexie), so it works offline at the venue.

## Run

```bash
npm install
npm run build && npm start   # production (recommended for the event)
npm run dev                  # development
```

Open http://localhost:3000. Admin Mode starts at `/dashboard`; Event Mode is `/event`, the winners board is `/event/winners`. Open the board in a second window or screen. It updates live.

## Event workflow

1. **Draw Sessions**: create a session (each session has its own employees, gifts and winners).
2. **Employees**: add, or import a CSV or pasted list (duplicates are skipped).
3. **Gifts**: add gifts with image, description and quantity.
4. **Event Settings**: branding, colours, wheel palette, background, sound, confetti, mystery reveal, optional admin PIN.
5. **Dashboard**: review readiness, press **Start draw**, then **Launch Event Mode**.
6. During the event, press **SPIN** (or Space or Enter):
   - **Gift wheel (default):** the wheel lands on a gift, then "THIS PRIZE GOES TO…", a name roulette, CONGRATULATIONS with the matched employee, and **CONTINUE**.
   - **Employee wheel** (Event Settings → Experience): the wheel lands on an employee, then the announcement, **OPEN YOUR GIFT**, the reveal, and **CONTINUE**.
7. At the end the final screen shows all winners and offers CSV/JSON export.

## Data integrity

- `drawWinner()` (`src/lib/draw.ts`) picks the employee uniformly at random from everyone still eligible and assigns a gift (gift wheel: each gift type with stock is equally likely, one wheel slice each; employee wheel: weighted by remaining units) and writes the winner in **one read-write IndexedDB transaction**. Any failure aborts the whole transaction.
- A unique `[sessionId+employeeId]` index makes "one win per employee per session" a database rule.
- A new draw is refused while the previous winner is unconfirmed. This, together with IndexedDB's serialisation of read-write transactions, prevents concurrent spins (double clicks, two screens).
- The reveal is presentation only. A refresh resumes the same winner and gift, and replaying the reveal never changes it. If the event screen is closed mid-reveal, **Winners → Mark as presented** unlocks the next spin.
- Gifts with awarded units cannot be deleted, and their quantity cannot go below the awarded count.

## Backup & restore

Admin → **Backup & Restore**: export everything or one session to JSON. Imports are validated (schema, relationships, duplicate wins, stock) before anything changes. You can *add* to the existing data (existing sessions are skipped or imported as independent copies) or *replace* everything after a typed confirmation.

## Tests

```bash
npm test                                         # data-integrity unit tests (Vitest + fake-indexeddb)
npm start & npm run test:e2e -- http://localhost:3000   # full browser workflow (Playwright + Microsoft Edge)
```
