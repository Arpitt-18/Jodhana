/**
 * Summarise collected telemetry.
 *
 * Export the `telemetry` collection from the Firebase console as JSON (the
 * console's export gives you one file, or an array of documents), then:
 *
 *   node scripts/telemetry-report.mjs telemetry.json
 *
 * The script accepts either a bare array of records, an array of
 * { data: {...} } wrappers, or a single record.
 */
import fs from 'node:fs';

const path = process.argv[2];
if (!path) {
  console.error('usage: node scripts/telemetry-report.mjs <export.json>');
  process.exit(1);
}

const raw = JSON.parse(fs.readFileSync(path, 'utf8'));
const list = (Array.isArray(raw) ? raw : [raw])
  .map((row) => (row && typeof row === 'object' && 'data' in row ? row.data : row))
  .filter((row) => row && row.v === 1 && Array.isArray(row.seats));

if (list.length === 0) {
  console.error('no telemetry records found in that file');
  process.exit(1);
}

const n = list.length;
const avg = (fn) => list.reduce((sum, r) => sum + fn(r), 0) / n;
const pct = (fn) => (list.filter(fn).length / n) * 100;
const sorted = (fn) => {
  const v = list.map(fn).sort((a, b) => a - b);
  return { p10: v[Math.floor(v.length * 0.1)], median: v[Math.floor(v.length * 0.5)], p90: v[Math.floor(v.length * 0.9)] };
};

console.log(`\n=== telemetry · ${n} finished games ===\n`);
console.log(`players       ${avg((r) => r.players).toFixed(2)} per game`);
console.log(`duration      avg ${(avg((r) => r.durationMs) / 60000).toFixed(1)} min`);
console.log(`rounds        avg ${avg((r) => r.roundReached).toFixed(1)} of ${avg((r) => r.rounds).toFixed(0)}`);
console.log(`winner score  avg ${avg((r) => Math.max(...r.seats.map((s) => s.score))).toFixed(1)}`);
console.log(`margin        avg ${avg((r) => r.margin).toFixed(2)}  median ${sorted((r) => r.margin).median}`);
console.log(`ties          ${pct((r) => r.tie).toFixed(1)}%`);
console.log(`dalal paid    avg ${avg((r) => r.dalalPaid).toFixed(1)} coins per game`);

console.log('\nactions per game');
const actionKeys = [...new Set(list.flatMap((r) => Object.keys(r.actions ?? {})))].sort();
for (const key of actionKeys) {
  const total = list.reduce((sum, r) => sum + (r.actions[key] ?? 0), 0);
  console.log(`  ${key.padEnd(18)} ${(total / n).toFixed(2)}`);
}

console.log('\ngoods moved per game (cards)');
const goods = {};
for (const r of list) {
  for (const [kind, m] of Object.entries(r.goods ?? {})) {
    goods[kind] ??= { bought: 0, sold: 0, bartered: 0 };
    goods[kind].bought += m.bought ?? 0;
    goods[kind].sold += m.sold ?? 0;
    goods[kind].bartered += m.bartered ?? 0;
  }
}
for (const [kind, m] of Object.entries(goods).sort((a, b) => (b[1].bought + b[1].sold) - (a[1].bought + a[1].sold))) {
  console.log(`  ${kind.padEnd(10)} bought ${(m.bought / n).toFixed(2).padStart(5)}  sold ${(m.sold / n).toFixed(2).padStart(5)}  bartered ${(m.bartered / n).toFixed(2)}`);
}

console.log('\nseat performance');
const maxSeats = Math.max(...list.map((r) => r.seats.length));
for (let seat = 0; seat < maxSeats; seat += 1) {
  const games = list.filter((r) => r.seats.length === maxSeats && r.seats[seat]);
  if (games.length === 0) continue;
  const wins = games.filter((r) => r.winnerSeat === seat).length;
  const score = games.reduce((sum, r) => sum + r.seats[seat].score, 0) / games.length;
  console.log(`  seat ${seat}: win ${((wins / games.length) * 100).toFixed(1).padStart(5)}%  avg score ${score.toFixed(1)}`);
}

console.log('\nfirst-move advantage (round one opener)');
const openers = list.filter((r) => r.seats[r.winnerSeat]);
console.log(`  winner was seat 0: ${pct((r) => r.winnerSeat === 0).toFixed(1)}%  (fair share ${(100 / avg((r) => r.players)).toFixed(1)}%)`);
console.log('');
