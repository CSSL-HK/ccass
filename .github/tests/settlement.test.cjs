// Exercise the exact functions shipped with the page. All holdings and quotes
// used in these tests are synthetic. Tests never contact the shared watchlist.
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {resolve} = require('node:path');
const html = readFileSync(resolve(__dirname, '../../index.html'), 'utf8');
const script = html.split('<script>')[1].split('</script>')[0];
const entry = script.indexOf("all('#views button').forEach(b=>b.onclick=");
assert.ok(entry > 0, 'Missing application entry point');
new Function(script);

function app(now = '2026-12-24T08:30:00Z') {
  class Clock extends Date { static now() { return Date.parse(now) } }
  const document = {querySelectorAll:()=>[],getElementById:()=>({})};
  const location = {search:'?lang=en&names=short', href:'https://example.org/ccass/'};
  const source = script.slice(0,entry) + '\n' + String.raw`
    view='analysis';
    const files=[];
    download=(text,mime,name)=>files.push({name,text});
    return {classifySeat,compare,movementGroups,localizedRow,nameMatches,marketTotals,
      analysisTarget,analysisBase,settlementSessions,settlementForTrade,tradesForHolding,
      settlementReport,linkFor,exportLedger,files,parseLine,seatDirectory,
      mock(get,series){
        holdings=get;fetchDays=async()=>[];loadTencent=series;
      },
      mode(x,language){seatMode=x;lang=language}
    };
  `;
  return new Function('document','location','localStorage','fetch','Date',source)(
    document,location,{getItem:()=>null},()=>{throw Error('Unexpected network call')},Clock
  );
}
const q={basis:'trade',mode:'prev',start:'',date:'2026-12-18',code:'00700'};
const co={code:q.code,first:'2020-01-02',currency:'HKD'};
const due='2026-12-22', base='2026-12-21';
const stock=(id,full,value)=>({key:id,id,full,value});
const snapshot=(date,rows)=>({date,rows:new Map(rows.map(r=>[r.key,r])),total:rows.reduce((v,r)=>v+r.value,0),issued:5000});
const quote=(date,v,price)=>({date,o:price,l:price-1,h:price+1,c:price,v,turnover:v*price,vwap:price});
const opening=snapshot(base,[stock('C00019','THE HONGKONG AND SHANGHAI BANKING',250),stock('A00003','Connect',200),stock('B00001','Broker',100),stock('A00005','Other',15)]);
const closing=snapshot(due,[stock('C00019','THE HONGKONG AND SHANGHAI BANKING',150),stock('A00003','Connect',240),stock('A00004','Connect',30),stock('B00002','Broker',140),stock('A00005','Other',10)]);

test('Hong Kong holidays, combined settlement days, both date inputs and period boundaries',()=>{
  const a=app();
  assert.equal(a.analysisTarget(q),due);
  assert.equal(a.analysisTarget({...q,basis:'holding',date:due}),due);
  assert.equal(a.analysisBase(q,due),base);
  assert.equal(a.analysisBase({...q,mode:'week'},due),'2026-12-15');
  assert.equal(a.analysisBase({...q,mode:'month'},due),'2026-11-20');
  assert.equal(a.analysisBase({...q,mode:'custom',start:'2026-12-11'},due),'2026-12-15');
  assert.throws(()=>a.analysisTarget({...q,date:'2026-12-25'}));
  assert.equal(a.analysisTarget({...q,basis:'holding',date:'2026-12-25'}),'2026-12-23');
  assert.deepEqual(a.settlementSessions(base,due),[{t:q.date,due}]);
  assert.deepEqual(a.settlementSessions('2026-12-28','2026-12-29').map(x=>x.t),['2026-12-23','2026-12-24']);
  assert.equal(a.settlementForTrade('2026-12-29'),'2027-01-04');
  assert.deepEqual(a.tradesForHolding('2026-02-23'),['2026-02-13','2026-02-16']);
  assert.equal(a.settlementForTrade('2027-02-04'),'2027-02-10');
  const link=new URL(a.linkFor({...q,mode:'custom',start:'2026-12-11'}));
  for(const [key,value] of Object.entries({view:'analysis',basis:'trade',start:'2026-12-11',date:q.date,names:'short'}))
    assert.equal(link.searchParams.get(key),value);
});
test('Scenario categories reconcile to CCASS including arrivals, exits and other accounts',()=>{
  const a=app();
  const g=a.movementGroups(a.compare(opening,closing,co,q));
  assert.deepEqual(g.list.map(r=>[r.type,r.net]),[['south',70],['custodian',-100],['broker',40],['other',-5]]);
  assert.deepEqual([g.up,g.down,g.net],[210,205,5]);
  assert.equal(g.net,closing.total-opening.total);
  assert.equal(a.classifySeat({id:'B00001',full:'HSBC Securities'}),'broker');
  assert.equal(a.classifySeat({id:'C00019',full:'Unknown institution'}),'other');
  assert.equal(a.classifySeat({id:'C00033',full:'Bank of China (Hong Kong)'}),'other');
  assert.equal(a.classifySeat({id:'C00100',full:'JPMorgan Chase Bank, N.A.'}),'custodian');
  assert.equal(a.classifySeat({anon:true}),'other');
  assert.throws(()=>a.compare(opening,{...closing,total:2},co,q));
});
test('Source names, expanded names and bilingual search stay in sync',()=>{
  const a=app();
  const h={id:'C00019',full:'THE HONGKONG AND SHANGHAI BANKING'};
  for(const [lang,mode,name] of [['en','short','HSBC'],['zh','short','汇丰银行'],['zh','full','香港上海汇丰银行有限公司'],['en','full','The Hongkong and Shanghai Banking Corporation Limited']]){
    a.mode(mode,lang);a.localizedRow(h);
    assert.equal(h.name,name);
    for(const term of ['C00019','HSBC','汇丰','滙豐','BANKING CORPORATION'])assert.ok(a.nameMatches(h,term));
    assert.equal(a.classifySeat(h),'custodian');
  }
  for(const [id,[zh,en,,long]] of a.seatDirectory){
    const row={id,full:long};a.localizedRow(row);
    assert.equal(row.name,long);assert.ok(a.nameMatches(row,zh)&&a.nameMatches(row,en));
  }
});
test('Weighted VWAP, combined dates and no substitution for a missing market session',()=>{
  const a=app();
  const dates=a.settlementSessions('2026-12-28','2026-12-29');
  const bars=[quote('2026-12-22',200,9),quote('2026-12-23',100,10),quote('2026-12-24',300,14)];
  const p=a.marketTotals(dates,bars);
  assert.deepEqual([p.v,p.amount,p.vwap,p.open,p.close],[400,5200,13,10,14]);
  const missing=a.marketTotals(dates,[bars[0],bars[2]]);
  assert.deepEqual([missing.count,missing.v,missing.vwap,missing.amount,missing.change],[1,null,null,null,null]);
  assert.equal(a.marketTotals(dates,[bars[1],{...bars[2],turnover:null}]).vwap,null);
});
test('Analysis exports a separate row per settlement, and mismatches never produce candidates',async()=>{
  const a=app();
  const series=async(c,params)=>{
    assert.equal(params.code,co.code);
    return [quote(q.date,100,23)]
  };
  const get=async(dateQuery=q,target=due)=>a.settlementReport(co,dateQuery,target,null,new AbortController().signal,()=>{});
  a.mock(async(c,d)=>d===due?closing:opening,series);
  const good=await get();
  assert.equal(good.moves.net,5);
  assert.equal(good.market.vwap,23);
  assert.equal(good.ledger.at(-1).delta,5);
  assert.equal(good.ledger[0].delta,null);
  a.exportLedger(good);
  const rows=a.files[0].text.slice(1).split('\r\n').map(a.parseLine);
  assert.ok(rows.every(r=>r.length===rows[0].length));
  assert.equal(rows.filter(r=>r[1]==='CCASS'&&r[3]===due).length,1);
  a.mock(async()=>opening,series);
  for(const request of [q,{...q,basis:'holding',date:due}]){
    const stale=await get(request);
    assert.equal(stale.reason,'unpublished');assert.equal(stale.moves,null);
    assert.equal(stale.market.vwap,23);
  }
  a.mock(async()=>closing,series);
  const missing=await get();
  assert.equal(missing.reason,'noBase');assert.equal(missing.moves,null);
  await assert.rejects(()=>get({...q,date:'2026-12-24',mode:'custom',start:'2026-12-23'},'2026-12-29'));
});

test('Pending trades show quotes, never inferred trades. Shared dates settle exactly once.', async()=>{
  for(const now of ['2026-12-24T08:30:00Z','2026-12-30T08:30:00Z']){
    const a=app(now),settlement='2026-12-29';
    const query={...q,date:'2026-12-23'};
    const calls=[];
    a.mock(async(c,d)=>{
      calls.push(d);
      return {...(d===settlement?closing:opening),date:d}
    }, async()=>[quote('2026-12-23',50,12),quote('2026-12-24',150,20)]);
    const report=await a.settlementReport(co,query,settlement,null,new AbortController().signal,()=>{});
    assert.equal(report.market.vwap,18);
    if(now.startsWith('2026-12-24')){
      assert.equal(report.reason,'pending');
      assert.equal(report.moves,null);
      assert.deepEqual(calls,[]);
    }else{
      assert.equal(report.moves.net,5);
      assert.equal(report.sessions.length,2);
      assert.equal(report.ledger.filter(r=>r.date===settlement).length,1);
    }
  }
});
