// Optional real-cloud smoke test. Uses only records with its unique test code.
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { neon } from '@neondatabase/serverless';
import { connectPostgres } from './storage.mjs';

test('live Neon storage: create, join, revision conflict, fresh connection', {
  skip: !process.env.TEST_DATABASE_URL && 'Set TEST_DATABASE_URL to a dedicated Neon test database with schema.sql applied.'
}, async () => {
  const url=process.env.TEST_DATABASE_URL, sql=neon(url);
  const store=await connectPostgres(url), code='smoke-'+randomUUID();
  const trip={code,revision:0,name:'Temporary connection check',members:[{id:'admin'}]};
  const token=randomUUID(), memberToken=randomUUID();
  try {
    await store.create(trip,token,'admin');
    assert.equal((await store.findSession(token)).code,code);
    await store.join({...trip,revision:1,members:[...trip.members,{id:'member'}]},0,memberToken,'member');
    assert.equal((await store.findSession(memberToken)).member,'member');
    await assert.rejects(store.save({...trip,revision:1},0),{status:409});
    const fresh=await connectPostgres(url);
    assert.equal((await fresh.findTrip(code)).members.length,2);
  } finally {
    // schema.sql cascades deletion to this test trip's sessions only.
    await sql.query('DELETE FROM trips WHERE code=$1',[code]);
  }
});
