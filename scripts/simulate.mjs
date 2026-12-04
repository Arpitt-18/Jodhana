/**
 * जोधाणा बाज़ार - balance simulator.
 *
 * Runs N three-player games with simple bots and prints aggregate stats:
 * runtime, round count, winning margin, stagnation, and per-good throughput.
 *
 *   node scripts/simulate.mjs 200
 *
 * Bots are deliberately plain: sell a dear pair, otherwise buy the card with
 * the best margin you can afford, otherwise sell a single card, otherwise pass.
 */
import ts from 'typescript';
import fs from 'node:fs';
import path from 'node:path';

const ENGINE = path.resolve('src/lib/multi/engine.ts');
const js = ts.transpileModule(fs.readFileSync(ENGINE, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 }
}).outputText;
fs.writeFileSync('/tmp/jodhana-engine.mjs', js);
const E = await import('/tmp/jodhana-engine.mjs');

const RUNS = Number(process.argv[2] ?? 200);
const END_MODE = process.argv[3] === 'deck' ? 'deck' : 'rounds';
const ROUNDS = 12;

const GOODS = ['diamond', 'gold', 'silver', 'cloth', 'spice', 'leather'];
const NAMES = {
  diamond: 'सोना', gold: 'चाँदी', silver: 'छित्तर',
  cloth: 'बंधेज', spice: 'मिर्ची', leather: 'नमकीन'
};

function code(n) {
  const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  let out = '';
  for (let i = 0; i < 5; i += 1) out += A[Math.floor(Math.random() * 26)];
  return out + n;
}

/** One decision for the player whose turn it is. Returns the next state, or null to pass. */
function step(state, uid, stats) {
  const me = E.playerOf(state, uid);
  if (!me) return null;

  // group the hand by kind
  const groups = new Map();
  for (const card of me.hand) {
    if (!groups.has(card.kind)) groups.set(card.kind, []);
    groups.get(card.kind).push(card);
  }

  // 1. sell a pair or more when that good is dear
  for (const [kind, cards] of groups) {
    if (cards.length < 2) continue;
    if (E.priceTier(state, kind) !== 1) continue;
    if (E.canSell(state, uid, kind, cards.map((c) => c.id))) {
      stats.sales += 1;
      stats.moved[kind] = (stats.moved[kind] ?? 0) + cards.length;
      return E.sell(state, uid, kind, cards.map((c) => c.id));
    }
  }

  // 2. buy the best margin you can afford
  const affordable = state.bazaar.filter(
    (card) => card.kind !== 'ghee' && E.priceOf(state, card.kind) <= me.coins
  );
  if (affordable.length > 0) {
    const best = affordable
      .map((card) => ({ card, margin: E.PRICES[card.kind][1] - E.priceOf(state, card.kind) }))
      .sort((a, b) => b.margin - a.margin)[0].card;
    stats.buys += 1;
    stats.moved[best.kind] = (stats.moved[best.kind] ?? 0) + 1;
    return E.buy(state, uid, [best.id]);
  }

  // 3. otherwise sell anything that fits
  for (const [kind, cards] of groups) {
    if (E.canSell(state, uid, kind, [cards[0].id])) {
      stats.sales += 1;
      stats.moved[kind] = (stats.moved[kind] ?? 0) + 1;
      return E.sell(state, uid, kind, [cards[0].id]);
    }
  }

  return null; // nothing legal - a stagnation turn
}

const results = [];
const movedTotals = Object.fromEntries(GOODS.map((g) => [g, 0]));
let stagnations = 0;
let gamesWithStagnation = 0;
let totalTurns = 0;
let totalMs = 0;
let unfinished = 0;

for (let run = 0; run < RUNS; run += 1) {
  const seats = [
    { uid: 'b1', name: 'B1' },
    { uid: 'b2', name: 'B2' },
    { uid: 'b3', name: 'B3' }
  ];
  const stats = { buys: 0, sales: 0, moved: {} };
  const t0 = performance.now();

  let state = E.createGame(code(run), seats, { endMode: END_MODE, rounds: ROUNDS });
  let guard = 0;
  let stalled = 0;

  while (!state.finished && guard < 2000) {
    const uid = E.currentUid(state);
    if (!uid) break;
    const next = step(state, uid, stats);
    if (next === null) {
      stalled += 1;
      // nothing legal: hand the turn on by selling nothing is impossible,
      // so nudge the market by buying the cheapest card if we can afford it
      const me = E.playerOf(state, uid);
      const cheapest = [...state.bazaar].sort(
        (a, b) => E.priceOf(state, a.kind) - E.priceOf(state, b.kind)
      )[0];
      if (cheapest && me && E.priceOf(state, cheapest.kind) <= me.coins) {
        state = E.buy(state, uid, [cheapest.id]);
      } else {
        break; // genuinely deadlocked
      }
    } else {
      state = next;
    }
    guard += 1;
  }

  const ms = performance.now() - t0;
  totalMs += ms;
  totalTurns += guard;

  const scores = state.players
    .map((p) => ({ uid: p.uid, score: E.scoreOf(state, p.uid) }))
    .sort((a, b) => b.score - a.score);

  if (!state.finished) unfinished += 1;
  if (stalled > 0) { gamesWithStagnation += 1; }
  stagnations += stalled;

  for (const g of GOODS) movedTotals[g] += stats.moved[g] ?? 0;

  results.push({
    ms,
    rounds: state.round,
    finished: state.finished,
    turns: guard,
    stalled,
    top: scores[0].score,
    second: scores[1].score,
    margin: scores[0].score - scores[1].score,
    buys: stats.buys,
    sales: stats.sales
  });
}

const avg = (fn) => results.reduce((s, r) => s + fn(r), 0) / results.length;
const pct = (p) => {
  const v = [...results].map((r) => r.margin).sort((a, b) => a - b);
  return v[Math.min(v.length - 1, Math.floor(v.length * p))];
};

console.log(`\n=== जोधाणा बाज़ार · ${RUNS} games · 3 bots · ${END_MODE} mode ===\n`);
console.log(`runtime      avg ${avg((r) => r.ms).toFixed(1)} ms/game   total ${(totalMs / 1000).toFixed(2)} s`);
console.log(`turns        avg ${(totalTurns / RUNS).toFixed(1)} per game   avg ${avg((r) => r.rounds).toFixed(1)} rounds`);
console.log(`buys/sales   avg ${avg((r) => r.buys).toFixed(1)} buys · ${avg((r) => r.sales).toFixed(1)} sales per game`);
console.log(`final score  avg winner ${avg((r) => r.top).toFixed(1)} · runner-up ${avg((r) => r.second).toFixed(1)}`);
console.log(`win margin   avg ${avg((r) => r.margin).toFixed(2)}   median ${pct(0.5)}   p10 ${pct(0.1)}   p90 ${pct(0.9)}`);
console.log(`ties         ${results.filter((r) => r.margin === 0).length} of ${RUNS}`);
console.log(`unfinished   ${unfinished} of ${RUNS}`);
console.log(`stagnation   ${stagnations} turns across ${gamesWithStagnation} games`);
console.log('\nper-good throughput (cards moved across all games):');
const totalMoved = Object.values(movedTotals).reduce((a, b) => a + b, 0);
for (const g of GOODS) {
  const n = movedTotals[g];
  console.log(
    `  ${NAMES[g].padEnd(10)} ${String(n).padStart(6)} cards   ${((n / totalMoved) * 100).toFixed(1)}%   avg ${(n / RUNS).toFixed(1)}/game`
  );
}
console.log('');
