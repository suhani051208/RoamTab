import { randomBytes, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { cents, split, eligible, analyze } from './money.mjs';
import { getStore } from './storage.mjs';

const root = fileURLToPath(new URL('.', import.meta.url));
const id = () => randomUUID();
const text = (v, label, max = 120) => { if (typeof v !== 'string' || !v.trim() || v.length > max) throw Error(`${label} is required (maximum ${max} characters).`); return v.trim(); };
const time = v => { if (!v || !Number.isFinite(Date.parse(v))) throw Error('A valid date and time is required.'); return new Date(v).toISOString(); };
const date = v => { if (!/^\d{4}-\d{2}-\d{2}$/.test(v) || !Number.isFinite(Date.parse(v))) throw Error('Valid trip dates are required.'); return v; };
const modes = ['car/cab', 'bus', 'train', 'flight', 'bike/two-wheeler', 'walking'];
const categories = ['stay', 'food', 'transport', 'activities', 'shopping', 'other'];
const accessKey = () => randomBytes(32).toString('hex');
async function save(store, trip, previous) {
  trip.revision = previous + 1;
  await store.save(trip,previous);
}
function response(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(body));
}
export function createHandler(storeProvider = getStore) {
return async function handle(req, res) {
  try {
    const path = new URL(req.url, 'http://localhost').pathname;
    if (!path.startsWith('/api/')) {
      const files = { '/': ['index.html', 'text/html'], '/app.js': ['app.js', 'text/javascript'], '/style.css': ['style.css', 'text/css'], '/guide.html': ['guide.html', 'text/html'] };
      const entry = files[path];
      if (!entry || req.method !== 'GET') { res.writeHead(404); return res.end('Not found'); }
      res.writeHead(200, { 'Content-Type': `${entry[1]}; charset=utf-8`, 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' });
      return res.end(readFileSync(join(root, 'public', entry[0])));
    }
    let body = {};
    if (req.method === 'POST') {
      if (!req.headers['content-type']?.startsWith('application/json')) throw Error('JSON required.');
      if (req.body !== undefined) {
        const raw = typeof req.body === 'string' || Buffer.isBuffer(req.body) ? String(req.body) : JSON.stringify(req.body);
        if (Buffer.byteLength(raw) > 100000) throw Error('Request too large.');
        body = JSON.parse(raw);
      } else {
        const chunks = []; let bytes = 0;
        for await (const chunk of req) { bytes += Buffer.byteLength(chunk); if (bytes > 100000) throw Error('Request too large.'); chunks.push(Buffer.from(chunk)); }
        body = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
      }
      if (!body || typeof body !== 'object' || Array.isArray(body)) throw Error('A JSON object is required.');
    } else if (req.method !== 'GET') throw Error('Unsupported request.');
    // The health endpoint verifies configuration and database connectivity,
    // without exposing credentials, trip details, or internal database errors.
    let store;
    try {
      store = await storeProvider();
      if (path === '/api/health' && req.method === 'GET') {
        await store.findTrip('__health__');
        return response(res,200,{ ok:true, database:store.kind });
      }
    } catch {
      return response(res,503,{ error:'Database unavailable. Check DATABASE_URL and run schema.sql in the Neon SQL Editor.' });
    }
    if (path === '/api/demo' && req.method === 'POST') {
      const members = ['Aman','Riya','Karan','Neha'].map((name, i) => ({ id:id(), name, role:i ? 'member':'admin', joinedAt:`2026-12-${i === 3 ? '10':'07'}T00:00:00.000Z`, leftAt:null }));
      const trip = { code:randomBytes(5).toString('hex').toUpperCase(), name:'Rajasthan Trip · demo', start:'2026-12-07', end:'2026-12-12', currency:'INR', revision:0, closed:false, members,
        stops:['Delhi','Jaipur','Pushkar','Udaipur'].map((name,i) => ({ id:id(), name, mode:['train','car/cab','bus','walking'][i], arrival:'', departure:'', notes:'' })),
        expenses:[['Jaipur hotel','9000','stay',0,'08',3,true],['Dinner in Jaipur','2400','food',1,'08',3,false],['Scooter rental','1200','transport',2,'10',4,false]].map(([title,amount,category,payer,day,count,fixed]) => ({ id:id(), title, amount:cents(amount), category, payer:members[payer].id, at:`2026-12-${day}T12:00:00.000Z`, shares:split(cents(amount),members.slice(0,count).map(m => m.id)), fixed, override:false, createdBy:members[0].id })) };
      const token = accessKey();
      await store.create(trip,token,members[0].id);
      return response(res,201,{ token });
    }
    if (path === '/api/create' && req.method === 'POST') {
      const member = { id: id(), name: text(body.person, 'Your name', 40), role: 'admin', joinedAt: time(body.joinedAt), leftAt: null };
      const start = date(body.start), end = date(body.end);
      if (end < start) throw Error('End date must follow start date.');
      const currency = body.currency;
      if (!['INR', 'USD', 'EUR', 'GBP'].includes(currency)) throw Error('Choose a supported currency.');
      const trip = { code: randomBytes(5).toString('hex').toUpperCase(), name: text(body.name, 'Trip name'), start, end, currency, revision: 0, closed: false, members: [member], expenses: [], stops: [
        { id: id(), name: text(body.origin, 'Origin'), arrival: '', departure: '', notes: '', mode: 'train' },
        { id: id(), name: text(body.destination, 'Destination'), arrival: '', departure: '', notes: '', mode: 'bus' }
      ] };
      const token = accessKey();
      await store.create(trip,token,member.id);
      return response(res, 201, { token });
    }
    if (path === '/api/join' && req.method === 'POST') {
      const code = String(body.code).trim().toUpperCase();
      const trip = await store.findTrip(code);
      if (!trip) throw Error('Trip code not found.');
      if (trip.closed) throw Error('This trip is closed.');
      if (trip.members.length >= 10) throw Error('This learning POC supports up to 10 members.');
      const member = { id: id(), name: text(body.person, 'Your name', 40), role: 'member', joinedAt: new Date().toISOString(), leftAt: null };
      const previous = trip.revision, token = accessKey();
      trip.members.push(member); trip.revision = previous + 1;
      await store.join(trip,previous,token,member.id);
      return response(res, 201, { token });
    }
    const auth = await store.findSession((req.headers.authorization || '').replace(/^Bearer /, ''));
    if (!auth) return response(res, 401, { error: 'Open or join a trip first.' });
    const trip = await store.findTrip(auth.code);
    const me = trip?.members.find(m => m.id === auth.member);
    if (!me) return response(res,401,{ error:'Trip membership not found. Open or join a trip again.' });
    if (path === '/api/trip' && req.method === 'GET') return response(res, 200, { trip, me: me.id, analysis: analyze(trip) });
    if (path !== '/api/action' || req.method !== 'POST') return response(res, 404, { error: 'Not found.' });
    if (body.revision !== trip.revision) return response(res, 409, { error: 'Trip changed. Refresh before saving; your change was not saved.' });
    const admin = () => { if (me.role !== 'admin') throw Object.assign(Error('Only the trip admin can do this.'), { status: 403 }); };
    if (trip.closed) throw Error('Trip is closed.');
    if (me.leftAt && me.leftAt <= new Date().toISOString()) throw Error('Inactive members have read-only access.');
    switch (body.action) {
      case 'settings':
        admin(); trip.name = text(body.name, 'Trip name'); trip.start = date(body.start); trip.end = date(body.end);
        if (trip.end < trip.start) throw Error('End date must follow start date.');
        break;
      case 'route':
        if (!Array.isArray(body.stops) || body.stops.length < 2 || body.stops.length > 50) throw Error('Use 2 to 50 stops.');
        trip.stops = body.stops.map(s => ({ id: s.id || id(), name: text(s.name, 'Stop name'), arrival: s.arrival ? time(s.arrival) : '', departure: s.departure ? time(s.departure) : '', notes: String(s.notes || '').slice(0, 500), mode: modes.includes(s.mode) ? s.mode : 'car/cab' }));
        for (const s of trip.stops) if (s.arrival && s.departure && s.departure < s.arrival) throw Error('Departure must follow arrival.');
        break;
      case 'member': {
        admin(); const m = trip.members.find(m => m.id === body.id); if (!m) throw Error('Member not found.');
        const joinedAt = time(body.joinedAt), leftAt = body.leftAt ? time(body.leftAt) : null;
        if (leftAt && leftAt <= joinedAt) throw Error('Leaving time must follow joining time.');
        m.joinedAt = joinedAt; m.leftAt = leftAt;
        // Previously confirmed expense allocations are intentionally not rewritten.
        break;
      }
      case 'expense': {
        const at = time(body.at), amount = cents(body.amount);
        if (!trip.members.some(m => m.id === body.payer)) throw Error('Choose who paid.');
        if (!categories.includes(body.category)) throw Error('Choose a category.');
        const ids = body.ids;
        if (!Array.isArray(ids) || ids.some(pid => !trip.members.some(m => m.id === pid))) throw Error('Choose valid participants.');
        const override = Boolean(body.override); if (override) admin();
        if (!override && ids.some(pid => !eligible(trip.members.find(m => m.id === pid), at))) throw Error('Selected person was not participating at this time. Admin can explicitly override.');
        trip.expenses.push({ id: id(), title: text(body.title, 'Expense title'), at, amount, payer: body.payer, category: body.category, fixed: Boolean(body.fixed), override, createdBy: me.id, shares: split(amount, ids, body.exact || null) });
        break;
      }
      case 'delete-expense': {
        const e = trip.expenses.find(e => e.id === body.id); if (!e) throw Error('Expense not found.');
        if (e.createdBy !== me.id) admin();
        trip.expenses = trip.expenses.filter(e => e.id !== body.id); break;
      }
      case 'close': admin(); trip.closed = true; break;
      default: throw Error('Unknown action.');
    }
    await save(store, trip, trip.revision);
    response(res, 200, { trip, me: me.id, analysis: analyze(trip) });
  } catch (e) {
    // Database/transport exceptions may contain connection strings. Never send
    // those to a browser. Only known validation and conflict messages are public.
    if (e.databaseFailure) return response(res,503,{ error:'Database unavailable. Please retry. If this continues, check DATABASE_URL and schema.sql.' });
    response(res, e.status || 400, { error: e.message || 'Unable to complete request.' });
  }
};
}
export const handler = createHandler();
