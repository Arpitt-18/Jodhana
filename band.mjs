import ts from 'typescript'; import fs from 'fs';
const SRC = fs.readFileSync('src/lib/multi/engine.ts','utf8');
const OLD = `  leather: [2, 6],    // नमकीन
  cloth: [4, 10],     // बंधेज
  spice: [4, 10],     // मिर्ची
  gold: [8, 14],      // चाँदी
  diamond: [10, 16],  // सोना
  silver: [8, 18]     // छित्तर`;
if (!SRC.includes(OLD)) { console.log('ANCHOR MISSING'); process.exit(1); }

const mk = (rows) => rows.map(([a,b],i)=>`  ${['leather','cloth','spice','gold','diamond','silver'][i]}: [${a}, ${b}]`).join(',\n');
const V = {
  'wide  2/6 · 4/10 · 8/18': null,
  'mid   3/6 · 6/10 · 10/18': mk([[3,6],[6,10],[6,10],[10,14],[12,16],[10,18]]),
  'narrow 4/6 · 8/10 · 14/18': mk([[4,6],[8,10],[8,10],[12,14],[14,16],[14,18]]),
};

function load(tag, body) {
  const src = body ? SRC.replace(OLD, body) : SRC;
  if (body && src === SRC) throw new Error('replace failed');
  const js = ts.transpileModule(src, { compilerOptions:{ module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
  const p = `/tmp/b-${tag}.mjs`; fs.writeFileSync(p, js); return import(p);
}

function play(E, greedy, runs) {
  let top=0, n=0;
  for (let r=0;r<runs;r++){
    let s = E.createGame('B'+r, [{uid:'b1',name:'1'},{uid:'b2',name:'2'},{uid:'b3',name:'3'}]);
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
    top+=sc[0]; n++;
  }
  return top/n;
}

console.log(`\n=== 200 games · post-sale pricing · threshold 4 · start 24 ===\n`);
console.log('price band'.padEnd(30), 'normal'.padStart(8), 'greedy'.padStart(8), 'gap'.padStart(6), 'cheapest sale'.padStart(14));
for (const [label, body] of Object.entries(V)) {
  const E = await load(label.replace(/\W+/g,'_'), body);
  const nrm = play(E, false, 200), grd = play(E, true, 200);
  console.log(label.padEnd(30), nrm.toFixed(1).padStart(8), grd.toFixed(1).padStart(8),
              (grd-nrm).toFixed(1).padStart(6), String(E.PRICES.leather[0]).padStart(14));
}
