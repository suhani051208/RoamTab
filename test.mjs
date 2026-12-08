import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { cents, split, eligible, analyze, settle } from './money.mjs';

test('decimal money parsing rejects precision loss and invalid amounts', () => {
  assert.equal(cents('12.30'),1230); assert.equal(cents('0.01'),1);
  for (const value of ['0','-1','1.005','abc','Infinity']) assert.throws(() => cents(value));
});
test('equal split conserves every cent', () => {
  assert.deepEqual(split(10000,['a','b','c']).map(x => x.amount),[3334,3333,3333]);
  for (let total = 1; total < 1000; total++) assert.equal(split(total,['a','b','c']).reduce((s,x) => s+x.amount,0),total);
});
test('exact split validates totals and unique participants', () => {
  assert.deepEqual(split(100,['a','b'],{a:'0.30',b:'0.70'}).map(x => x.amount),[30,70]);
  assert.throws(() => split(100,['a','b'],{a:'0.30',b:'0.60'}));
  assert.throws(() => split(100,['a','a']));
});
test('join boundary is inclusive, leaving boundary is exclusive', () => {
  const m = { joinedAt:'2026-12-09T00:00:00.000Z', leftAt:'2026-12-11T00:00:00.000Z' };
  assert.equal(eligible(m,'2026-12-08T00:00:00.000Z'),false);
  assert.equal(eligible(m,m.joinedAt),true); assert.equal(eligible(m,m.leftAt),false);
});
test('payer own share is consumed without creating a self debt', () => {
  const a = analyze({members:[{id:'a'},{id:'b'}], expenses:[{payer:'a',amount:100,shares:split(100,['a','b']),category:'food',at:'2026-12-07'}]});
  assert.deepEqual(a.payments,[{from:'b',to:'a',amount:50}]);
});
test('circular debts cancel to no payments', () => {
  const ids = ['a','b','c']; const a = analyze({ members:ids.map(id => ({id})), expenses:ids.map((id,i) => ({ payer:id,amount:100,shares:[{id:ids[(i+1)%3],amount:100}], category:'food', at:'2026-12-07' })) });
  assert.deepEqual(a.payments,[]);
});
test('exact settlement beats a greedy counterexample and conserves balances', () => {
  const people = [8,7,6,-9,-8,-4].map((net,i) => ({id:String(i),net}));
  const result = settle(people); assert.equal(result.length,4);
  const balances = Object.fromEntries(people.map(p => [p.id,p.net]));
  for (const p of result) { balances[p.from] += p.amount; balances[p.to] -= p.amount; assert.ok(p.amount > 0); }
  assert.ok(Object.values(balances).every(v => v === 0));
});
test('shared API: demo, roles, participation, conflicts, route, persistence and closing', async () => {
  const data = mkdtempSync(join(tmpdir(),'tripsplit-test-'));
  let child, base;
  async function start() {
    child = spawn(process.execPath,['server.mjs'],{ cwd:new URL('.',import.meta.url), env:{...process.env,DATABASE_URL:'',VERCEL:'',PORT:'0',DATA_DIR:data},stdio:['ignore','pipe','pipe'] });
    base = await new Promise((resolve,reject) => { const timeout = setTimeout(() => reject(Error('Server startup timeout')),10000); child.once('error',reject); child.stdout.on('data', chunk => { const match = chunk.toString().match(/http:\/\/[^\s]+/); if(match) { clearTimeout(timeout); resolve(match[0]); } }); });
  }
  async function stop() { if(child && child.exitCode === null) { const exited = new Promise(r => child.once('exit',r)); child.kill(); await exited; } }
  async function call(path,body,token) { const res = await fetch(base+'/api/'+path,{method:body ? 'POST':'GET',headers:{'Content-Type':'application/json',Authorization:'Bearer '+(token || '')},...(body ? {body:JSON.stringify(body)}:{})}); return { status:res.status, ...await res.json() }; }
  try {
    await start();
    assert.equal((await call('trip')).status,401);
    const admin = (await call('demo',{})).token;
    let current = await call('trip',null,admin);
    assert.equal(current.analysis.total,1260000);
    assert.deepEqual(current.analysis.people.map(p => p.net),[490000,-170000,-290000,-30000]);
    assert.equal(current.analysis.payments.length,3);
    assert.ok(current.analysis.payments.every(p => p.to === current.me));
    const member = (await call('join',{code:current.trip.code,person:'Visitor'})).token;
    current = await call('trip',null,admin);
    const revision = current.trip.revision;
    assert.equal((await call('action',{action:'close',revision},member)).status,403);
    const neha = current.trip.members.find(m => m.name === 'Neha').id;
    const expense = {action:'expense',revision,title:'Earlier dinner',amount:'100',category:'food',payer:current.me,ids:[neha],at:'2026-12-08T12:00:00Z'};
    assert.equal((await call('action',expense,admin)).status,400);
    assert.equal((await call('action',{...expense,override:true},member)).status,403);
    current = await call('action',{...expense,override:true},admin); assert.equal(current.status,200);
    assert.equal((await call('action',{action:'close',revision},admin)).status,409);
    current = await call('action',{action:'member',revision:current.trip.revision,id:neha,joinedAt:'2026-12-10T00:00:00Z',leftAt:'2026-12-11T00:00:00Z'},admin);
    assert.equal((await call('action',{...expense,revision:current.trip.revision,at:'2026-12-11T00:00:00Z'},admin)).status,400);
    const stops = structuredClone(current.trip.stops); stops.splice(2,0,{name:'Ajmer',mode:'bus'});
    current = await call('action',{action:'route',revision:current.trip.revision,stops},member); assert.equal(current.status,200);
    assert.equal((await call('trip',null,admin)).trip.stops[2].name,'Ajmer');
    await stop(); await start(); current = await call('trip',null,admin); assert.equal(current.trip.stops[2].name,'Ajmer');
    current = await call('action',{action:'close',revision:current.trip.revision},admin); assert.equal(current.trip.closed,true);
    assert.equal((await call('action',{...expense,revision:current.trip.revision,override:true},admin)).status,400);
  } finally { await stop(); }
});
