import ts from 'typescript'; import fs from 'fs';
const SRC = fs.readFileSync('src/lib/multi/engine.ts','utf8');
const OLD = `export const PRICES: Record<MultiKind, [number, number]> = {
  leather: [2, 6],    // नमकीन
  cloth: [4, 10],     // बंधेज
  spice: [4, 10],     // मिर्ची
  gold: [8, 14],      // चाँदी
  diamond: [10, 16],  // सोना
  silver: [8, 18]     // छित्तर
};`;

const table = (rows) => `export const PRICES: Record<MultiKind, [number, number]> = {
  leather: [${rows[0][0]}, ${rows[0][1]}],
  cloth: [${rows[1][0]}, ${rows[1][1]}],
  spice: [${rows[2][0]}, ${rows[2][1]}],
  gold: [${rows[3][0]}, ${rows[3][1]}],
  diamond: [${rows[4][0]}, ${rows[4][1]}],
  silver: [${rows[5][0]}, ${rows[5][1]}]
};`;

const V = {
  'current 2/6 · 4/10 · 10/16': null,
  'cheap +2   4/6 · 6/10 · 12/16': table([[4,6],[6,10],[6,10],[10,14],[12,16],[10,18]]),
  'dear -2    2/4 · 4/8 · 10/14': table([[2,4],[4,8],[4,8],[6,12],[8,14],[6,16]]),
  'both close 4/6 · 8/10 · 14/16': table([[4,6],[8,10],[8,10],[12,14],[14,16],[16,18]]),
};

function load(tag, prices) {
  const src = prices ? SRC.replace(OLD, prices) : SRC;
  const js = ts.transpileModule(src, { compilerOptions:{ module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
  const p = `/tmp/p-${tag}.mjs`; fs.writeFileSync(p, js); return import(p);
}

function play(E, greedy, runs) {
  let top=0, table_=0, n=0;
  for (let r=0;r<runs;r++){
    let s = E.createGame('P'+r, [{uid:'b1',name:'1'},{uid:'b2',name:'2'},{uid:'b3',name:'3'}]);
    let g=0;
    while(!s.finished && g<400){
      const u=E.currentUid(s); if(!u) break;
      const me=E.playerOf(s,u);
      const grp=new Map(); for(const c of me.hand){ if(!grp.has(c.kind))grp.set(c.kind,[]); grp.get(c.kind).push(c); }
      let nx=null;
      for(const [k,cs] of grp){ if(cs.length>=2 && E.priceTier(s,k)===1 && E.canSell(s,u,k,cs.map(c=>c.id))){ nx=E.sell(s,u,k,cs.map(c=>c.id)); break; } }
      if(!nx && greedy){
        const by=new Map(); for(const c of s.bazaar){ if(!by.has(c.kind))by.set(c.kind,[]); by.get(c.kind).push(c); }
        for(const [k,cs] of by){ const th=E.cheapThreshold(k);
          if(cs.length>=th && cs.length<=th+1){ const cost=cs.reduce((t,c)=>t+E.priceOf(s,c.kind),0);
            if(cost<=me.coins){ nx=E.buy(s,u,cs.map(c=>c.id)); break; } } }
      }
      if(!nx){ const aff=s.bazaar.filter(c=>E.priceOf(s,c.kind)<=me.coins);
        if(aff.length){ const b=aff.map(c=>({c,m:E.PRICES[c.kind][1]-E.priceOf(s,c.kind)})).sort((a,b)=>b.m-a.m)[0].c; nx=E.buy(s,u,[b.id]); } }
      if(!nx){ for(const [k,cs] of grp) if(E.canSell(s,u,k,[cs[0].id])){ nx=E.sell(s,u,k,[cs[0].id]); break; } }
      if(!nx) break;
      s=nx; g++;
    }
    const sc=s.players.map(p=>E.scoreOf(s,p.uid)).sort((a,b)=>b-a);
    top+=sc[0]; table_+=s.players.reduce((t,p)=>t+p.coins,0); n++;
  }
  return { avg: top/n, table: table_/n };
}

const RUNS=200;
console.log(`\n=== ${RUNS} games · post-sale pricing · threshold 4 · start 24 ===\n`);
console.log('prices'.padEnd(32), 'normal'.padStart(8), 'greedy'.padStart(8), 'gap'.padStart(6), 'coins'.padStart(7));
for (const [label, prices] of Object.entries(V)) {
  const E = await load(label.replace(/\W+/g,'_'), prices);
  const nrm = play(E, false, RUNS);
  const grd = play(E, true, RUNS);
  console.log(label.padEnd(32), nrm.avg.toFixed(1).padStart(8), grd.avg.toFixed(1).padStart(8),
              (grd.avg-nrm.avg).toFixed(1).padStart(6), nrm.table.toFixed(0).padStart(7));
}
