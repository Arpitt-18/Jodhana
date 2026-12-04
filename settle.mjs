import ts from 'typescript'; import fs from 'fs';
const js = ts.transpileModule(fs.readFileSync('src/lib/multi/engine.ts','utf8'),
  { compilerOptions:{ module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
fs.writeFileSync('/tmp/s.mjs', js);
const E = await import('/tmp/s.mjs');

const MAX = 24, RUNS = 300;
const leaderRight = Array(MAX + 1).fill(0);   // leader at round R == final winner
const leadAt = Array(MAX + 1).fill(0);        // average top score at round R
const gapAt = Array(MAX + 1).fill(0);         // average top-vs-second gap at round R

for (let r = 0; r < RUNS; r += 1) {
  let s = E.createGame('S' + r, [{uid:'b1',name:'1'},{uid:'b2',name:'2'},{uid:'b3',name:'3'}], { rounds: MAX });
  const snapshots = new Map();
  let lastRound = 0;
  let g = 0;
  while (!s.finished && g < 600) {
    if (s.round !== lastRound) {
      lastRound = s.round;
      const sc = s.players.map(p => ({ uid: p.uid, v: E.scoreOf(s, p.uid) })).sort((a,b)=>b.v-a.v);
      snapshots.set(s.round, sc);
    }
    const u = E.currentUid(s); if (!u) break;
    const me = E.playerOf(s, u);
    const grp = new Map(); for (const c of me.hand) { if (!grp.has(c.kind)) grp.set(c.kind, []); grp.get(c.kind).push(c); }
    let nx = null;
    for (const [k, cs] of grp) { if (k !== 'ghee' && cs.length >= 2 && E.priceTier(s, k) === 1 && E.canSell(s, u, k, cs.map(c=>c.id))) { nx = E.sell(s, u, k, cs.map(c=>c.id)); break; } }
    if (!nx) { const aff = s.bazaar.filter(c => c.kind !== 'ghee' && E.priceOf(s, c.kind) <= me.coins);
      if (aff.length) { const b = aff.map(c => ({ c, m: E.PRICES[c.kind][1] - E.priceOf(s, c.kind) })).sort((a,b)=>b.m-a.m)[0].c; nx = E.buy(s, u, [b.id]); } }
    if (!nx) { for (const [k, cs] of grp) if (k !== 'ghee' && E.canSell(s, u, k, [cs[0].id])) { nx = E.sell(s, u, k, [cs[0].id]); break; } }
    if (!nx) break;
    s = nx; g += 1;
  }
  const finalSc = s.players.map(p => ({ uid: p.uid, v: E.scoreOf(s, p.uid) })).sort((a,b)=>b.v-a.v);
  const finalWinner = finalSc[0].uid;
  for (const [round, sc] of snapshots) {
    if (round > MAX) continue;
    if (sc[0].uid === finalWinner) leaderRight[round] += 1;
    leadAt[round] += sc[0].v;
    gapAt[round] += sc[0].v - sc[1].v;
  }
}

console.log(`\n=== ${RUNS} games of 24 rounds · when does the result settle? ===\n`);
console.log('round'.padStart(6), 'leader wins%'.padStart(14), 'avg top'.padStart(9), 'avg gap'.padStart(9));
for (let R = 2; R <= MAX; R += 2) {
  console.log(String(R).padStart(6),
    ((leaderRight[R] / RUNS) * 100).toFixed(1).padStart(14),
    (leadAt[R] / RUNS).toFixed(1).padStart(9),
    (gapAt[R] / RUNS).toFixed(1).padStart(9));
}
