import ts from 'typescript'; import fs from 'fs';
const SRC = fs.readFileSync('src/lib/multi/engine.ts','utf8');

function load(name, mutate) {
  const code = mutate ? mutate(SRC) : SRC;
  const js = ts.transpileModule(code, { compilerOptions:{ module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
  const p = `/tmp/v-${name}.mjs`; fs.writeFileSync(p, js);
  return import(p);
}

const preSale = (s) => s.replace(
  "  next.bazaar.push(...sold);\n  // price is read *after* the cards land, so your own sale moves your price\n  const unit = priceOf(next, kind);",
  "  // price is read *before* the cards land\n  const unit = priceOf(next, kind);\n  next.bazaar.push(...sold);");

const cheaperGold = (s) => preSale(s).replace("diamond: [5, 8]", "diamond: [3, 6]");

const GOODS=['diamond','gold','silver','cloth','spice','leather'];
const NAMES={diamond:'सोना',gold:'चाँदी',silver:'छित्तर',cloth:'बंधेज',spice:'मिर्ची',leather:'नमकीन'};

function run(E, runs) {
  let coinsTot=0, liqTop=0, rawTop=0, n=0, tiesRaw=0, tiesLiq=0, maxCoins=0;
  const marginsRaw=[], marginsLiq=[];
  const moved=Object.fromEntries(GOODS.map(g=>[g,0]));
  for (let r=0;r<runs;r++){
    let s = E.createGame('V'+r, [{uid:'b1',name:'1'},{uid:'b2',name:'2'},{uid:'b3',name:'3'}], {endMode:'rounds',rounds:12});
    let g=0;
    while(!s.finished && g<300){
      const uid=E.currentUid(s); if(!uid) break;
      const me=E.playerOf(s,uid);
      const grp=new Map(); for(const c of me.hand){ if(!grp.has(c.kind))grp.set(c.kind,[]); grp.get(c.kind).push(c); }
      let next=null;
      for(const [k,cs] of grp){ if(cs.length>=2 && E.priceTier(s,k)===1 && E.canSell(s,uid,k,cs.map(c=>c.id))){ next=E.sell(s,uid,k,cs.map(c=>c.id)); moved[k]+=cs.length; break; } }
      if(!next){ const aff=s.bazaar.filter(c=>E.priceOf(s,c.kind)<=me.coins);
        if(aff.length){ const best=aff.map(c=>({c,m:E.PRICES[c.kind][1]-E.priceOf(s,c.kind)})).sort((a,b)=>b.m-a.m)[0].c; next=E.buy(s,uid,[best.id]); moved[best.kind]+=1; } }
      if(!next){ for(const [k,cs] of grp){ if(E.canSell(s,uid,k,[cs[0].id])){ next=E.sell(s,uid,k,[cs[0].id]); moved[k]+=1; break; } } }
      if(!next) break;
      s=next; g++;
    }
    const raw = s.players.map(p=>E.scoreOf(s,p.uid)).sort((a,b)=>b-a);
    const liq = s.players.map(p=>({s:E.scoreOf(s,p.uid)+p.hand.reduce((t,c)=>t+E.priceOf(s,c.kind),0)})).map(o=>o.s).sort((a,b)=>b-a);
    coinsTot += s.players.reduce((t,p)=>t+p.coins,0);
    rawTop += raw[0]; liqTop += liq[0];
    marginsRaw.push(raw[0]-raw[1]); marginsLiq.push(liq[0]-liq[1]);
    if (raw[0]===raw[1]) tiesRaw++;
    if (liq[0]===liq[1]) tiesLiq++;
    maxCoins = Math.max(maxCoins, ...s.players.map(p=>p.coins));
    n++;
  }
  const med = (a)=>{const v=[...a].sort((x,y)=>x-y);return v[Math.floor(v.length/2)];};
  const avg = (a)=>a.reduce((x,y)=>x+y,0)/a.length;
  return { n, coins: coinsTot/n, rawTop: rawTop/n, liqTop: liqTop/n,
           medRaw: med(marginsRaw), medLiq: med(marginsLiq),
           tiesRaw, tiesLiq, maxCoins, moved,
           totalMoved: Object.values(moved).reduce((a,b)=>a+b,0) };
}

const RUNS = Number(process.argv[2] ?? 300);
const variants = [
  ['A · sell at post-sale price (current)', null],
  ['B · sell at pre-sale price', preSale],
  ['C · pre-sale price + सोना at 3/6', cheaperGold]
];
const out = [];
for (const [label, fn] of variants) {
  const E = await load(label.replace(/\W+/g,'_'), fn);
  out.push([label, run(E, RUNS)]);
}
console.log(`\n=== ${RUNS} games per variant, 3 bots, 12 rounds ===\n`);
for (const [label, r] of out) {
  console.log(`${label}`);
  console.log(`   table coins end ${r.coins.toFixed(1)} (start 36)  |  richest player ${r.maxCoins}`);
  console.log(`   winner: coins-only ${r.rawTop.toFixed(1)}  ·  with goods ${r.liqTop.toFixed(1)}`);
  console.log(`   margin: median ${r.medRaw} (coins) / ${r.medLiq} (with goods)  |  ties ${r.tiesRaw}/${r.n}`);
  console.log(`   movement: ${GOODS.map(g=>`${NAMES[g]} ${((r.moved[g]/r.totalMoved)*100).toFixed(0)}%`).join(' · ')}`);
  console.log('');
}
