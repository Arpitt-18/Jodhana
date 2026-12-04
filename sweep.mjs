import ts from 'typescript'; import fs from 'fs';
const SRC = fs.readFileSync('src/lib/multi/engine.ts','utf8');
const OLD = "  const fee = kind === 'leather' ? 0 : 1;";
if (!SRC.includes(OLD)) { console.log('ANCHOR MISSING'); process.exit(1); }

const feeMap = (m, perCard) => `  const fee = (${JSON.stringify(m)}[kind] ?? 0)${perCard ? ' * sold.length' : ''};`;
const schemes = {
  'flat 1 (current)':       { leather:0, cloth:1, spice:1, gold:1, diamond:1, silver:1 },
  'A 1/1/1/2/2/3':          { leather:0, cloth:1, spice:1, gold:2, diamond:2, silver:3 },
  'B 1/1/1/2/3/3':          { leather:0, cloth:1, spice:1, gold:2, diamond:3, silver:3 },
  'C 1/1/1/1/2/2':          { leather:0, cloth:1, spice:1, gold:1, diamond:2, silver:2 },
  'D per card, flat 1':     { leather:0, cloth:1, spice:1, gold:1, diamond:1, silver:1 },
};

function load(tag, body) {
  const src = body ? SRC.replace(OLD, body) : SRC;
  if (body && src === SRC) throw new Error('replace failed ' + tag);
  const js = ts.transpileModule(src, { compilerOptions:{ module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
  const p = `/tmp/f-${tag}.mjs`; fs.writeFileSync(p, js); return import(p);
}

function play(E, greedy, runs) {
  let top=0, table=0, sales=0, ties=0, n=0;
  for (let r=0;r<runs;r++){
    let s = E.createGame('F'+r, [{uid:'b1',name:'1'},{uid:'b2',name:'2'},{uid:'b3',name:'3'}]);
    let g=0;
    while(!s.finished && g<400){
      const u=E.currentUid(s); if(!u) break;
      const me=E.playerOf(s,u);
      const grp=new Map(); for(const c of me.hand){ if(!grp.has(c.kind))grp.set(c.kind,[]); grp.get(c.kind).push(c); }
      let nx=null;
      for(const [k,cs] of grp){ if(k!=='ghee' && cs.length>=2 && E.priceTier(s,k)===1 && E.canSell(s,u,k,cs.map(c=>c.id))){ nx=E.sell(s,u,k,cs.map(c=>c.id)); sales++; break; } }
      if(!nx && greedy){
        const by=new Map(); for(const c of s.bazaar){ if(c.kind==='ghee')continue; if(!by.has(c.kind))by.set(c.kind,[]); by.get(c.kind).push(c); }
        for(const [k,cs] of by){ const th=E.cheapThreshold(k);
          if(cs.length>=th && cs.length<=th+1){ const cost=cs.reduce((t,c)=>t+E.priceOf(s,c.kind),0);
            if(cost<=me.coins){ nx=E.buy(s,u,cs.map(c=>c.id)); break; } } }
      }
      if(!nx){ const aff=s.bazaar.filter(c=>c.kind!=='ghee' && E.priceOf(s,c.kind)<=me.coins);
        if(aff.length){ const b=aff.map(c=>({c,m:E.PRICES[c.kind][1]-E.priceOf(s,c.kind)})).sort((a,b)=>b.m-a.m)[0].c; nx=E.buy(s,u,[b.id]); } }
      if(!nx){ for(const [k,cs] of grp) if(k!=='ghee' && E.canSell(s,u,k,[cs[0].id])){ nx=E.sell(s,u,k,[cs[0].id]); sales++; break; } }
      if(!nx) break;
      s=nx; g++;
    }
    const sc=s.players.map(p=>E.scoreOf(s,p.uid)).sort((a,b)=>b-a);
    top+=sc[0]; table+=s.players.reduce((t,p)=>t+p.coins,0);
    if (sc[0]===sc[1]) ties++;
    n++;
  }
  return { top: top/n, table: table/n, sales: sales/n, ties };
}

const RUNS=150;
console.log(`\n=== dalal sweep · ${RUNS} games per scheme · 3 players · start 24 each ===\n`);
console.log('scheme'.padEnd(22), 'normal'.padStart(8), 'greedy'.padStart(8), 'gap'.padStart(6), 'ties'.padStart(6), 'sales'.padStart(7), 'coins'.padStart(7));
for (const [label, m] of Object.entries(schemes)) {
  const perCard = label.startsWith('D ');
  const E = await load(label.replace(/\W+/g,'_'), feeMap(m, perCard));
  const nrm = play(E, false, RUNS), grd = play(E, true, RUNS);
  console.log(label.padEnd(22), nrm.top.toFixed(1).padStart(8), grd.top.toFixed(1).padStart(8),
    (grd.top-nrm.top).toFixed(1).padStart(6), String(nrm.ties).padStart(6),
    nrm.sales.toFixed(1).padStart(7), nrm.table.toFixed(0).padStart(7));
}
