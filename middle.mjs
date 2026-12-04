import ts from 'typescript'; import fs from 'fs';
const SRC = fs.readFileSync('src/lib/multi/engine.ts','utf8');
const ANCHOR = "  next.bazaar.push(...sold);\n  const unit = priceOf(next, kind);";

function load(tag, mutate) {
  const js = ts.transpileModule(mutate ? mutate(SRC) : SRC,
    { compilerOptions:{ module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
  const p = `/tmp/m-${tag}.mjs`; fs.writeFileSync(p, js); return import(p);
}

const V = {
  'post (current)': (s) => s,
  'average of pre+post': (s) => s.replace(ANCHOR,
    "  const preUnit = priceOf(next, kind);\n  next.bazaar.push(...sold);\n  const postUnit = priceOf(next, kind);\n  const unit = (preUnit + postUnit) / 2;"),
  'first card pre, rest post': (s) => s.replace(ANCHOR,
    "  const preUnit = priceOf(next, kind);\n  next.bazaar.push(...sold);\n  const postUnit = priceOf(next, kind);\n  const unit = sold.length > 0 ? (preUnit + postUnit * (sold.length - 1)) / sold.length : postUnit;"),
  'pre minus one coin': (s) => s.replace(ANCHOR,
    "  const preUnit = priceOf(next, kind);\n  next.bazaar.push(...sold);\n  const unit = Math.max(1, preUnit - 1);"),
};

function play(E, greedy, runs) {
  let top=0, best=0, n=0;
  for (let r=0;r<runs;r++){
    let s = E.createGame('M'+r, [{uid:'b1',name:'1'},{uid:'b2',name:'2'},{uid:'b3',name:'3'}]);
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
    top+=sc[0]; best=Math.max(best,sc[0]); n++;
  }
  return { avg: top/n, best };
}

const RUNS=200;
console.log(`\n=== ${RUNS} games per rule · 12 rounds · start 24 coins ===\n`);
console.log('rule'.padEnd(28), 'normal bot'.padStart(12), 'greedy bot'.padStart(12), 'gap'.padStart(7));
for (const [label, fn] of Object.entries(V)) {
  const E = await load(label.replace(/\W+/g,'_'), fn);
  const nrm = play(E, false, RUNS);
  const grd = play(E, true, RUNS);
  console.log(label.padEnd(28), nrm.avg.toFixed(1).padStart(12), grd.avg.toFixed(1).padStart(12), (grd.avg-nrm.avg).toFixed(1).padStart(7));
}
