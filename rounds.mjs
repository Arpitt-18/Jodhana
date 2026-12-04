import ts from 'typescript'; import fs from 'fs';
const js = ts.transpileModule(fs.readFileSync('src/lib/multi/engine.ts','utf8'),
  { compilerOptions:{ module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
fs.writeFileSync('/tmp/r.mjs', js);
const E = await import('/tmp/r.mjs');

function play(rounds, runs) {
  let top=0, sec=0, ties=0, coins=0, n=0, turns=0;
  for (let r=0;r<runs;r++){
    let s = E.createGame('R'+r, [{uid:'b1',name:'1'},{uid:'b2',name:'2'},{uid:'b3',name:'3'}], { rounds });
    let g=0;
    while(!s.finished && g<600){
      const u=E.currentUid(s); if(!u) break;
      const me=E.playerOf(s,u);
      const grp=new Map(); for(const c of me.hand){ if(!grp.has(c.kind))grp.set(c.kind,[]); grp.get(c.kind).push(c); }
      let nx=null;
      for(const [k,cs] of grp){ if(k!=='ghee' && cs.length>=2 && E.priceTier(s,k)===1 && E.canSell(s,u,k,cs.map(c=>c.id))){ nx=E.sell(s,u,k,cs.map(c=>c.id)); break; } }
      if(!nx){ const aff=s.bazaar.filter(c=>c.kind!=='ghee' && E.priceOf(s,c.kind)<=me.coins);
        if(aff.length){ const b=aff.map(c=>({c,m:E.PRICES[c.kind][1]-E.priceOf(s,c.kind)})).sort((a,b)=>b.m-a.m)[0].c; nx=E.buy(s,u,[b.id]); } }
      if(!nx){ for(const [k,cs] of grp) if(k!=='ghee' && E.canSell(s,u,k,[cs[0].id])){ nx=E.sell(s,u,k,[cs[0].id]); break; } }
      if(!nx) break;
      s=nx; g++;
    }
    const sc=s.players.map(p=>E.scoreOf(s,p.uid)).sort((a,b)=>b-a);
    top+=sc[0]; sec+=sc[1]; coins+=s.players.reduce((t,p)=>t+p.coins,0);
    if (sc[0]===sc[1]) ties++;
    turns+=g; n++;
  }
  return { top: top/n, sec: sec/n, ties, coins: coins/n, turns: turns/n };
}

const RUNS=250;
console.log(`\n=== rounds sweep · ${RUNS} games each · 3 players · start 24 coins ===\n`);
console.log('rounds'.padStart(6), 'winner'.padStart(8), 'gain'.padStart(7), 'runner'.padStart(8), 'margin'.padStart(8), 'ties'.padStart(6), 'coins'.padStart(7), 'turns'.padStart(7));
let prev = null;
for (const R of [4,6,8,10,12,14,16,20,24]) {
  const r = play(R, RUNS);
  const gain = prev === null ? 0 : r.top - prev;
  console.log(String(R).padStart(6), r.top.toFixed(1).padStart(8), (prev===null?'-':gain.toFixed(1)).padStart(7),
    r.sec.toFixed(1).padStart(8), (r.top-r.sec).toFixed(1).padStart(8),
    String(r.ties).padStart(6), r.coins.toFixed(0).padStart(7), r.turns.toFixed(0).padStart(7));
  prev = r.top;
}
