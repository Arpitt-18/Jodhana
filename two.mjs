import ts from 'typescript'; import fs from 'fs';
const js = ts.transpileModule(fs.readFileSync('src/lib/multi/engine.ts','utf8'),
  { compilerOptions:{ module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
fs.writeFileSync('/tmp/t.mjs', js);
const E = await import('/tmp/t.mjs');

function play(n, runs) {
  const seats = Array.from({length:n}, (_,i)=>({uid:'p'+i, name:'P'+i}));
  let top=0, sec=0, ties=0, coins=0, n_=0, stall=0;
  for (let r=0;r<runs;r++){
    let s = E.createGame('T'+r, seats);
    let g=0;
    while(!s.finished && g<400){
      const u=E.currentUid(s); if(!u) break;
      const me=E.playerOf(s,u);
      const grp=new Map(); for(const c of me.hand){ if(!grp.has(c.kind))grp.set(c.kind,[]); grp.get(c.kind).push(c); }
      let nx=null;
      for(const [k,cs] of grp){ if(k!=='ghee' && cs.length>=2 && E.canSell(s,u,k,cs.map(c=>c.id))){ nx=E.sell(s,u,k,cs.map(c=>c.id)); break; } }
      if(!nx){ const aff=s.bazaar.filter(c=>c.kind!=='ghee' && E.priceOf(s,c.kind)<=me.coins);
        if(aff.length){ const b=aff.map(c=>({c,m:E.PRICES[c.kind][1]-E.priceOf(s,c.kind)})).sort((a,b)=>b.m-a.m)[0].c; nx=E.buy(s,u,[b.id]); } }
      if(!nx){ for(const [k,cs] of grp) if(k!=='ghee' && E.canSell(s,u,k,[cs[0].id])){ nx=E.sell(s,u,k,[cs[0].id]); break; } }
      if(!nx) break;
      s=nx; g++;
    }
    const sc=s.players.map(p=>E.scoreOf(s,p.uid)).sort((a,b)=>b-a);
    top+=sc[0]; sec+=sc[1] ?? 0; coins+=s.players.reduce((t,p)=>t+p.coins,0);
    if (sc[0]===(sc[1]??0)) ties++;
    n_++;
  }
  return { top: top/n_, sec: sec/n_, ties, coins: coins/n_, start: E.SETUP[n].coins };
}

for (const n of [2,3,4]) {
  const r = play(n, 250);
  console.log(`${n} players | start ${r.start} | winner ${r.top.toFixed(1)} (${(r.top/r.start).toFixed(2)}x) | runner ${r.sec.toFixed(1)} | margin ${(r.top-r.sec).toFixed(1)} | ties ${r.ties}/250 | coins ${r.coins.toFixed(0)}`);
}
