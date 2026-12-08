import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { readFileSync, mkdtempSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { neonConfig } from '@neondatabase/serverless';
import { postgresStore, connectPostgres, getStore } from './storage.mjs';
import { createHandler } from './app.mjs';
import { createApi } from './api/index.mjs';

async function serve(handler) {
  const server = http.createServer(handler);
  await new Promise(r => server.listen(0,'127.0.0.1',r));
  const base = `http://127.0.0.1:${server.address().port}`;
  return {
    async call(route,body,token) {
      const res = await fetch(`${base}/api/index?route=${route}`, { method:body === undefined ? 'GET':'POST', headers:{ 'Content-Type':'application/json', Authorization:'Bearer '+(token || '') }, ...(body === undefined ? {} : {body:JSON.stringify(body)}) });
      return { status:res.status, ...await res.json() };
    },
    close: () => new Promise(r => { server.close(r); server.closeAllConnections(); })
  };
}

test('Vercel without DATABASE_URL fails clearly and never creates a SQLite fallback', async () => {
  const old = { VERCEL:process.env.VERCEL, DATABASE_URL:process.env.DATABASE_URL, DATA_DIR:process.env.DATA_DIR };
  const directory = join(mkdtempSync(join(tmpdir(),'tripsplit-vercel-')),'must-not-exist');
  process.env.VERCEL='1'; delete process.env.DATABASE_URL; process.env.DATA_DIR=directory;
  const server = await serve(createApi(createHandler(getStore)));
  try {
    const result = await server.call('health');
    assert.equal(result.status,503); assert.match(result.error,/DATABASE_URL/);
    assert.equal(existsSync(directory),false);
  } finally {
    await server.close();
    for(const [k,v] of Object.entries(old)) v === undefined ? delete process.env[k] : process.env[k]=v;
  }
});

test('Postgres SQL and Vercel request handling', async t => {
  // PGlite runs real PostgreSQL in WASM, not a SQL-string mock.
  const pg = new PGlite();
  await pg.exec(readFileSync(new URL('./schema.sql',import.meta.url),'utf8'));
  const query = async (sql,values) => (await pg.query(sql,values)).rows;
  const store = postgresStore(query);
  const originalFetch = neonConfig.fetchFunction;
  let server;
  try {
    await t.test('parameterized creates and failed session writes are atomic', async () => {
      const trip = { code:"demo'; DROP TABLE trips; --", revision:0, members:[] };
      await store.create(trip,'same-token','member');
      assert.equal((await store.findTrip(trip.code)).code,trip.code);
      await assert.rejects(store.create({...trip,code:'rolled-back'},'same-token','member'));
      assert.equal(await store.findTrip('rolled-back'),null);
      const changed = {...trip,revision:1,members:[{id:'new-member'}]};
      await assert.rejects(store.join(changed,0,'same-token','new-member'));
      assert.equal((await store.findTrip(trip.code)).revision,0);
      await assert.rejects(store.join(changed,9,'not-created','new-member'),{status:409});
      assert.equal(await store.findSession('not-created'),null);
    });
    await t.test('two concurrent writers cannot overwrite each other', async () => {
      const trip={code:'conflict-test',revision:0}; await store.create(trip,'concurrent-token','a');
      const results=await Promise.allSettled([
        store.save({...trip,revision:1,name:'first'},0),
        store.save({...trip,revision:1,name:'second'},0)
      ]);
      assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
      assert.equal(results.find(r=>r.status==='rejected').reason.status,409);
      assert.equal((await store.findTrip(trip.code)).revision,1);
    });
    await t.test('Neon driver serialization and result parsing against PostgreSQL', async () => {
      // Intercept only the transport; exercise the actual installed Neon driver.
      // No remote credentials or network requests are used by this test.
      neonConfig.fetchFunction=async (_url,options) => {
        assert.ok(options.signal instanceof AbortSignal);
        const payload=JSON.parse(options.body);
        const result=await pg.query(payload.query,payload.params);
        const fields=result.fields.map(f=>({name:f.name,dataTypeID:f.dataTypeID}));
        return new Response(JSON.stringify({fields,rows:result.rows.map(r=>fields.map(f=>r[f.name] === null ? null : String(r[f.name]))),rowCount:result.affectedRows ?? result.rows.length,command:'SELECT',rowAsArray:true}),{status:200,headers:{'Content-Type':'application/json'}});
      };
      const neonStore=await connectPostgres('postgresql://fake:fake@ep-demo.us-east-2.aws.neon.tech/neondb?sslmode=require');
      await neonStore.create({code:'neon-driver',revision:0},'driver-token','a');
      assert.equal((await neonStore.findTrip('neon-driver')).revision,0);
      assert.equal((await neonStore.findSession('driver-token')).member,'a');
      await neonStore.save({code:'neon-driver',revision:1},0);
      assert.equal((await neonStore.findTrip('neon-driver')).revision,1);
      neonConfig.fetchFunction=originalFetch;
    });
    await t.test('full browser API flow with Vercel-parsed JSON bodies', async () => {
      const api=createApi(createHandler(async()=>store));
      server=await serve(async(req,res)=>{
        // Reproduce Vercel's parsed-body helper instead of leaving a stream.
        if(req.method==='POST') { const chunks=[]; for await(const chunk of req)chunks.push(chunk); req.body=JSON.parse(Buffer.concat(chunks).toString()); }
        await api(req,res);
      });
      assert.deepEqual(await server.call('health'),{status:200,ok:true,database:'postgres'});
      const created=await server.call('create',{person:'Owner',name:'New trip',origin:'Delhi',destination:'Jaipur',start:'2026-12-07',end:'2026-12-12',currency:'INR',joinedAt:'2026-12-07T00:00:00Z'});
      assert.equal(created.status,201);
      assert.equal((await server.call('trip',undefined,created.token)).trip.name,'New trip');
      const token=(await server.call('demo',{})).token;
      let current=await server.call('trip',undefined,token);
      assert.equal(current.analysis.total,1260000);
      assert.deepEqual(current.analysis.people.map(p=>p.net),[490000,-170000,-290000,-30000]);
      const joined=await server.call('join',{code:current.trip.code,person:'Visitor'});
      assert.equal(joined.status,201);
      current=await server.call('trip',undefined,token);
      assert.equal((await server.call('action',{action:'close',revision:current.trip.revision},joined.token)).status,403);
      const neha=current.trip.members.find(m=>m.name==='Neha').id;
      const bill={action:'expense',revision:current.trip.revision,title:'Dinner',amount:'100.00',category:'food',at:'2026-12-08T12:00:00Z',payer:current.me,ids:[current.me,neha]};
      assert.equal((await server.call('action',bill,token)).status,400);
      assert.equal((await server.call('action',{...bill,override:true},joined.token)).status,403);
      current=await server.call('action',{...bill,override:true,exact:{[current.me]:'30', [neha]:'70'}},token);
      assert.equal(current.status,200); assert.equal(current.trip.expenses.at(-1).shares[1].amount,7000);
      assert.equal((await server.call('action',{action:'close',revision:bill.revision},token)).status,409);
      current=await server.call('action',{action:'member',revision:current.trip.revision,id:neha,joinedAt:'2026-12-10T00:00:00Z',leftAt:'2026-12-11T00:00:00Z'},token);
      assert.equal((await server.call('action',{...bill,revision:current.trip.revision,at:'2026-12-11T00:00:00Z'},token)).status,400);
      const stops=structuredClone(current.trip.stops); stops.splice(2,0,{name:'Ajmer',mode:'bus'});
      current=await server.call('action',{action:'route',revision:current.trip.revision,stops},joined.token);
      assert.equal(current.trip.stops[2].name,'Ajmer');
      // A separate handler/store sees the same database, like another instance.
      const fresh=postgresStore(query); assert.equal((await fresh.findTrip(current.trip.code)).stops[2].name,'Ajmer');
      current=await server.call('action',{action:'close',revision:current.trip.revision},token);
      assert.equal(current.trip.closed,true);
      assert.equal((await server.call('action',{...bill,revision:current.trip.revision,override:true},token)).status,400);
    });
    await t.test('database errors return 503 without exposing connection secrets', async () => {
      const broken=postgresStore(async()=>{throw Error('postgresql://user:PRIVATE_PASSWORD@db.example/db');});
      const unhealthy=await serve(createApi(createHandler(async()=>broken)));
      try {
        const result=await unhealthy.call('demo',{});
        assert.equal(result.status,503); assert.doesNotMatch(JSON.stringify(result),/PRIVATE_PASSWORD/);
        assert.equal((await unhealthy.call('health')).status,503);
      } finally { await unhealthy.close(); }
    });
  } finally { neonConfig.fetchFunction=originalFetch; await server?.close(); await pg.close(); }
});
