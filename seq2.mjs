import ts from 'typescript'; import fs from 'fs';
const SRC = fs.readFileSync('src/lib/multi/engine.ts','utf8');
const OLD = `  // price is read *after* your cards land: your own sale cannot make you money
  next.bazaar.push(...sold);
  const unit = priceOf(next, kind);
  // every card pays the post-sale unit price
  const received = Math.max(1, unit * sold.length);`;
if (!SRC.includes(OLD)) { console.log('ANCHOR MISSING'); process.exit(1); }

const V = {
  'A post-sale, one price for all': null,
  'B sequential per card': `  let received = 0;
  for (const card of sold) {
    received += priceOf(next, kind);
    next.bazaar.push(card);
  }
  received = Math.max(1, received);`,
  'C average of pre and post': `  const preUnit = priceOf(next, kind);
  next.bazaar.push(...sold);
  const postUnit = priceOf(next, kind);
  const received = Math.max(1, Math.round(((preUnit + postUnit) / 2) * sold.length));`,
  'D first card pre, rest post': `  const preUnit = priceOf(next, kind);
  next.bazaar.push(...sold);
  const postUnit = priceOf(next, kind);
  const received = Math.max(1, preUnit + postUnit * (sold.length - 1));`,
  'E post-sale +1 per card': `  next.bazaar.push(...sold);
  const unit = priceOf(next, kind);
  const received = Math.max(1, (unit + 1) * sold.length);`,
  'F post-sale +2 per card': `  next.bazaar.push(...sold);
  const unit = priceOf(next, kind);
  const received = Math.max(1, (unit + 2) * sold.length);`,
};

function load(tag, body) {
  const src = body ? SRC.replace(OLD, body) : SRC;
  if (body && src === SRC) throw new Error('replace failed: ' + tag);
  const js = ts.transpileModule(src, { compilerOptions:{ module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
  const p = `/tmp/q-${tag}.mjs`; fs.writeFileSync(p, js); return import(p);
}

function play(E, greedy, runs) {
  let top=0, n=0;
  for (let r=0;r<runs;r++){
    let s = E.createGame('Q'+r, [{uid:'b1',name:'1'},{uid:'b2',name:'2'},{uid:'b3',name:'3'}]);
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

console.log(`\n=== 200 games · threshold 4 · start 24 coins ===\n`);
console.log('rule'.padEnd(32), 'normal'.padStart(8), 'greedy'.padStart(8), 'gap'.padStart(6));
for (const [label, body] of Object.entries(V)) {
  const E = await load(label.replace(/\W+/g,'_'), body);
  const nrm = play(E, false, 200), grd = play(E, true, 200);
  console.log(label.padEnd(32), nrm.toFixed(1).padStart(8), grd.toFixed(1).padStart(8), (grd-nrm).toFixed(1).padStart(6));
}
