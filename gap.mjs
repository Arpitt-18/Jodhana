import ts from 'typescript'; import fs from 'fs';
const js = ts.transpileModule(fs.readFileSync('src/lib/multi/engine.ts','utf8'),
  { compilerOptions:{ module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
fs.writeFileSync('/tmp/g.mjs', js);
const E = await import('/tmp/g.mjs');

function play(greedy, runs) {
  let top=0, best=0, n=0;
  for (let r=0;r<runs;r++){
    let s = E.createGame('G'+r, [{uid:'b1',name:'1'},{uid:'b2',name:'2'},{uid:'b3',name:'3'}]);
    let g=0;
    while(!s.finished && g<400){
      const u=E.currentUid(s); if(!u) break;
      const me=E.playerOf(s,u);
      const grp=new Map(); for(const c of me.hand){ if(!grp.has(c.kind))grp.set(c.kind,[]); grp.get(c.kind).push(c); }
      let nx=null;
      for(const [k,cs] of grp){ if(k!=='ghee' && cs.length>=2 && E.priceTier(s,k)===1 && E.canSell(s,u,k,cs.map(c=>c.id))){ nx=E.sell(s,u,k,cs.map(c=>c.id)); break; } }
      if(!nx && greedy){
        const by=new Map(); for(const c of s.bazaar){ if(c.kind==='ghee')continue; if(!by.has(c.kind))by.set(c.kind,[]); by.get(c.kind).push(c); }
        for(const [k,cs] of by){ const th=E.cheapThreshold(k);
          if(cs.length>=th && cs.length<=th+1){ const cost=cs.reduce((t,c)=>t+E.priceOf(s,c.kind),0);
            if(cost<=me.coins){ nx=E.buy(s,u,cs.map(c=>c.id)); break; } } }
      }
      if(!nx){ const aff=s.bazaar.filter(c=>c.kind!=='ghee' && E.priceOf(s,c.kind)<=me.coins);
        if(aff.length){ const b=aff.map(c=>({c,m:E.PRICES[c.kind][1]-E.priceOf(s,c.kind)})).sort((a,b)=>b.m-a.m)[0].c; nx=E.buy(s,u,[b.id]); } }
      if(!nx){ for(const [k,cs] of grp) if(k!=='ghee' && E.canSell(s,u,k,[cs[0].id])){ nx=E.sell(s,u,k,[cs[0].id]); break; } }
      if(!nx) break;
      s=nx; g++;
    }
    const sc=s.players.map(p=>E.scoreOf(s,p.uid)).sort((a,b)=>b-a);
    top+=sc[0]; best=Math.max(best,sc[0]); n++;
  }
  return { avg: top/n, best };
}
const nrm = play(false, 200), grd = play(true, 200);
console.log(`normal ${nrm.avg.toFixed(1)} (best ${nrm.best}) | greedy ${grd.avg.toFixed(1)} (best ${grd.best}) | gap ${(grd.avg-nrm.avg).toFixed(1)}`);
