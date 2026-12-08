const $ = s => document.querySelector(s);
const esc = x => String(x ?? '').replace(/[&<>"']/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]));
const localTime = value => { const d = value ? new Date(value) : new Date(); return new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0,16); };
const iso = value => value ? new Date(value).toISOString() : '';
const fields = form => Object.fromEntries(new FormData(form));
const ACCESS_KEY = 'roamtab-token';
let token = localStorage.getItem(ACCESS_KEY) || localStorage.getItem('tripsplit-token') || '', state, tab = 'expenses', routeDraft;
if(token) { localStorage.setItem(ACCESS_KEY,token); localStorage.removeItem('tripsplit-token'); }
const explorerState = {place:'',category:'all',result:null,busy:false,searched:false,error:'',request:0};
const loading = document.createElement('div'); loading.textContent = 'Saving / loading trip…'; loading.setAttribute('role','status'); loading.hidden = true; loading.style.cssText = 'position:fixed;bottom:20px;right:20px;background:#216454;color:white;padding:14px 20px;border-radius:10px;z-index:5'; document.body.append(loading);
let pendingRequests = 0;
const money = amount => new Intl.NumberFormat(undefined, { style:'currency', currency:state?.trip.currency || 'INR' }).format(amount / 100);
const notice = (msg = '', error = false) => { $('#message').textContent = msg; $('#message').className = error ? 'error' : ''; };
async function api(path, body) {
  pendingRequests++; loading.hidden = false;
  try {
  const res = await fetch('/api/' + path, { method:body ? 'POST':'GET', headers:{ 'Content-Type':'application/json', Authorization:'Bearer ' + token }, ...(body ? { body:JSON.stringify(body) } : {}) });
  if (!res.headers.get('content-type')?.includes('application/json')) throw Error('The server did not return trip data. Check your deployment settings and /api/health.');
  const data = await res.json(); if (!res.ok) throw Error(data.error || 'Request failed.'); return data;
  } finally { pendingRequests--; loading.hidden = !pendingRequests; }
}
async function safely(fn) { try { await fn(); } catch(e) { notice(e.message, true); } }
async function action(data) { state = await api('action', { ...data, revision:state.trip.revision }); notice('Saved. Other members can refresh to see the update.'); render(); }
async function load() { state = await api('trip'); routeDraft = null; render(); }
const my = () => state.trip.members.find(m => m.id === state.me);
const admin = () => my().role === 'admin';
const name = id => state.trip.members.find(m => m.id === id)?.name || '?';
const options = (values, selected) => values.map(v => `<option ${v === selected ? 'selected':''}>${esc(v)}</option>`).join('');
function render() {
  $('#welcome').hidden = true; $('#workspace').hidden = false; $('#switch').hidden = false;
  const t = state.trip, a = state.analysis;
  $('#trip-title').textContent = t.name;
  $('#trip-meta').textContent = `${t.start} — ${t.end} · ${t.closed ? 'CLOSED':'OPEN'} · CODE ${t.code}`;
  $('#identity').textContent = `${my().name} · ${my().role} · revision ${t.revision}`;
  $('#close').hidden = !admin() || t.closed;
  $('#summary').innerHTML = [['Total trip cost', money(a.total)], ['Your share', money(a.people.find(p => p.id === state.me).consumed)], ['People', t.members.length], ['Route stops', t.stops.length]].map(([k,v]) => `<div class="stat"><small>${k}</small><strong>${v}</strong></div>`).join('');
  document.querySelectorAll('[data-tab]').forEach(b => b.classList.toggle('active', b.dataset.tab === tab));
  if (tab === 'expenses') expenses(); if (tab === 'route') route(); if (tab === 'people') people(); if (tab === 'settlement') settlement();
  if (tab === 'explore') explore();
  if (t.closed && tab !== 'explore') document.querySelectorAll('#panel form input,#panel form select,#panel form textarea,#panel form button,#panel [data-route-op],#panel [data-delete]').forEach(el => el.disabled = true);
}
const placeLabels = {stay:'Hotels & stays',eat:'Local food',see:'Sights to visit'};
const placeSymbols = {stay:'⌂',eat:'◉',see:'◇'};
const webUrl = value => {try {const u=new URL(value); return ['https:','http:'].includes(u.protocol) && !u.username && !u.password ? u.href : '';}catch{return '';}};
const canPlan = () => !state.trip.closed && (!my().leftAt || my().leftAt > new Date().toISOString());
function explore() {
  const t=state.trip, x=explorerState;
  x.place ||= t.stops[1]?.name || t.stops[0]?.name || 'Jaipur';
  const saved=t.savedPlaces || [];
  const searches=[['stay','hotels'],['eat','local restaurants and food'],['see','tourist attractions']];
  $('#panel').innerHTML = `<section class="explore-hero card"><div><span class="eyebrow">A LITTLE DISCOVERY. A BETTER JOURNEY.</span><h2>Stay somewhere lovely.<br><em>Find your next favourite place.</em></h2><p>Hotels to compare, local flavours to try, and sights worth a stop. Start with a place on your route.</p></div><div class="explore-mark" aria-hidden="true">↗</div><form id="explore-form"><label>Where are you exploring?<div class="explore-search"><input name="place" list="route-places" value="${esc(x.place)}" minlength="2" maxlength="100" required placeholder="e.g. Jaipur or Paris, France"><button ${x.busy?'disabled':''}>${x.busy?'Searching…':'Explore →'}</button></div></label><datalist id="route-places">${t.stops.map(s=>`<option value="${esc(s.name)}"></option>`).join('')}</datalist></form><div class="route-chips"><span>Your route</span>${[...new Set(t.stops.map(s=>s.name))].map(place=>`<button class="quiet" data-explore-stop="${esc(place)}">${esc(place)}</button>`).join('')}</div></section><div class="explore-toolbar"><div class="place-filters" role="group" aria-label="Filter places">${[['all','All ideas'],...Object.entries(placeLabels)].map(([key,label])=>`<button data-place-filter="${key}" aria-pressed="${x.category===key}" class="${x.category===key?'active':'quiet'}">${label}</button>`).join('')}</div><button class="quiet" id="live-places" ${x.busy?'disabled':''}>Search nearby listings ↗</button></div><div id="explore-results" aria-live="polite" aria-busy="${x.busy}">${x.busy?'<div class="card discovery-loading"><span class="spinner" aria-hidden="true"></span>Finding places for your trip…</div>':placeResults()}</div><div class="map-searches">${searches.map(([category,query])=>`<a href="https://www.google.com/maps/search/?api=1&amp;query=${encodeURIComponent(query+' in '+x.place)}" target="_blank" rel="noopener noreferrer">Find more ${placeLabels[category].toLowerCase()} on Maps ↗</a>`).join('')}</div><section class="card shortlist section-gap"><div class="shortlist-title"><div><span class="eyebrow">GOOD IDEAS, KEPT TOGETHER</span><h2>Your group’s shortlist <span class="badge">${saved.length}/30</span></h2></div></div>${saved.length?`<div class="saved-grid">${saved.map(p=>`<article class="saved-place"><span class="place-category ${esc(p.category)}">${esc(placeLabels[p.category])}</span><h3>${esc(p.name)}</h3><p>${esc(p.place)}</p><div class="place-actions"><a href="${esc(webUrl(p.mapUrl))}" target="_blank" rel="noopener noreferrer">Open map ↗</a>${canPlan() && (p.savedBy===state.me || admin())?`<button class="quiet" data-remove-place="${esc(p.id)}">Remove</button>`:''}</div></article>`).join('')}</div>`:'<p class="empty">Found something you like? Save it here so your whole group can compare ideas after Refresh.</p>'}<p class="muted">${t.closed?'This trip is closed. You can still browse places; the shortlist is read-only.':'Saving an idea does not add a stop, make a booking, or create an expense.'}</p></section><p class="explore-attribution">Live listings: <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">© OpenStreetMap contributors, ODbL</a>. City lookup: <a href="https://open-meteo.com/en/docs/geocoding-api" target="_blank" rel="noopener noreferrer">Open-Meteo / GeoNames</a>. Check current prices, availability, accessibility, and opening times with the venue.</p>`;
  $('#explore-form').onsubmit=e=>{e.preventDefault();x.place=fields(e.target).place.trim();x.category='all';searchPlaces(false);};
  $('#live-places').onclick=()=>searchPlaces(true);
  if(!x.searched && !x.busy)searchPlaces(false);
}
function placeResults() {
  const x=explorerState;
  if(x.error)return `<div class="card"><p role="alert">${esc(x.error)}</p><p>Try again, or use the map searches below. Your trip and expenses are still available.</p></div>`;
  const result=x.result;if(!result)return '';
  const items=result.items.filter(p=>x.category==='all' || p.category===x.category);
  const saved=new Set((state.trip.savedPlaces || []).map(p=>p.id));
  return `<div class="discovery-heading"><div><span class="eyebrow">${result.mode==='live'?'NEARBY LISTINGS':'PLACE IDEAS'}</span><h3>${esc(result.place)}</h3></div><span class="badge">${items.length} idea${items.length===1?'':'s'}</span></div><p class="discovery-note">${esc(result.message)}</p>${items.length?`<div class="places-grid">${items.map(p=>`<article class="place-card"><div class="place-art ${esc(p.category)}" aria-hidden="true"><span>${placeSymbols[p.category]}</span><small>${esc(p.kind==='live'?'NEARBY FIND':'STARTER PICK')}</small></div><div class="place-body"><span class="place-category ${esc(p.category)}">${esc(placeLabels[p.category])}</span><h3>${esc(p.name)}</h3><p>${esc(p.description)}</p>${p.distanceKm!==undefined?`<p class="muted">About ${p.distanceKm} km from the city centre</p>`:''}<div class="place-source"><a href="${esc(webUrl(p.sourceUrl))}" target="_blank" rel="noopener noreferrer">${esc(p.source)} ↗</a>${p.checkedAt?`<span>Checked ${esc(p.checkedAt)}</span>`:''}</div><div class="place-actions"><a href="${esc(webUrl(p.mapUrl))}" target="_blank" rel="noopener noreferrer">View on map ↗</a><button class="${saved.has(p.id)?'quiet':''}" data-save-place="${esc(p.id)}" ${saved.has(p.id)||!canPlan()?'disabled':''}>${saved.has(p.id)?'✓ Saved':'＋ Save idea'}</button></div></div></article>`).join('')}</div>`:'<div class="card empty">No ideas in this category yet. Try “Search nearby listings” or open a map search below.</div>'}`;
}
async function searchPlaces(live) {
  const x=explorerState, request=++x.request;
  x.busy=true;x.searched=true;x.error='';
  if(tab==='explore')explore();
  try {const result=await api('explore',{place:x.place,live});if(request===x.request)x.result=result;}
  catch(e){if(request===x.request)x.error=e.message;}
  finally{if(request===x.request){x.busy=false;if(tab==='explore')explore();}}
}
function expenses() {
  const t = state.trip;
  $('#panel').innerHTML = `<div class="split-layout"><form id="expense" class="card"><span class="eyebrow">KEEP THE NUMBERS TOGETHER</span><h2>Add an expense</h2><label>What was it for?<input name="title" required placeholder="Dinner in Jaipur"></label><div class="two"><label>Amount (${esc(t.currency)})<input name="amount" inputmode="decimal" required placeholder="2400.00"></label><label>Category<select name="category">${options(['stay','food','transport','activities','shopping','other'],'food')}</select></label></div><div class="two"><label>Expense / service time<input type="datetime-local" name="at" value="${localTime()}" required></label><label>Who paid?<select name="payer">${t.members.map(m => `<option value="${m.id}">${esc(m.name)}</option>`).join('')}</select></label></div><label class="check"><input type="checkbox" name="fixed">Fixed / booked-in-advance cost</label><p class="muted">For a booking, use the date/time of the service. Choose the people who must pay. The fixed label does not bypass participation rules.</p><label>Split method<select name="method"><option value="equal">Equally among selected people</option><option value="exact">Exact amounts per person</option></select></label>${admin() ? '<label class="check"><input type="checkbox" name="override">Explicit admin override: allow earlier/later participation</label>':''}<div id="shares"></div><p class="muted">Any leftover paise/cents go to the first selected members in the displayed order.</p><button>Save expense →</button></form><div class="card"><span class="eyebrow">THE SHARED LEDGER</span><h2>Expenses <small class="muted">(${t.expenses.length})</small></h2>${t.expenses.length ? [...t.expenses].reverse().map(e => `<article class="expense"><div class="expense-top"><strong>${esc(e.title)}</strong><strong>${money(e.amount)}</strong></div><p class="muted">${esc(name(e.payer))} paid · ${esc(e.category)}${e.fixed ? ' · fixed':''}<br>${esc(new Date(e.at).toLocaleString())}</p><small>${e.shares.map(s => `${esc(name(s.id))}: ${money(s.amount)}`).join(' · ')}${e.override ? '<br>Explicit admin participation override':''}</small>${admin() || e.createdBy === state.me ? `<br><button class="quiet" data-delete="${e.id}">Delete entry</button>`:''}</article>`).join('') : '<div class="empty">No bills yet. Add the first shared expense.</div>'}</div></div>`;
  updateShares();
  const f = $('#expense'); f.elements.payer.value = state.me;
  f.addEventListener('change', e => { if (['at','method','override'].includes(e.target.name)) updateShares(); });
  f.onsubmit = e => { e.preventDefault(); safely(async () => { const b = fields(f), ids = [...f.querySelectorAll('[name="participant"]:checked')].map(x => x.value); await action({ action:'expense', ...b, at:iso(b.at), ids, fixed:!!b.fixed, override:!!b.override, exact:b.method === 'exact' ? Object.fromEntries(ids.map(id => [id, f.querySelector(`[data-exact="${id}"]`).value])) : null }); }); };
}
function updateShares() {
  const f = $('#expense'), at = iso(f.elements.at.value), override = f.elements.override?.checked;
  $('#shares').innerHTML = state.trip.members.map(m => { const ok = at >= m.joinedAt && (!m.leftAt || at < m.leftAt); return `<div class="person-share"><label class="check"><input name="participant" type="checkbox" value="${m.id}" ${ok ? 'checked':''} ${!ok && !override ? 'disabled':''}>${esc(m.name)}${!ok ? ' (outside participation)':''}</label>${f.elements.method.value === 'exact' ? `<input aria-label="Exact share for ${esc(m.name)}" data-exact="${m.id}" placeholder="0.00" inputmode="decimal">`:''}</div>`; }).join('');
}
function readRoute() { return [...document.querySelectorAll('.stop')].map((el, i) => ({ id:routeDraft[i].id, name:el.querySelector('[name=name]').value, mode:el.querySelector('[name=mode]').value, notes:el.querySelector('[name=notes]').value, arrival:iso(el.querySelector('[name=arrival]').value), departure:iso(el.querySelector('[name=departure]').value) })); }
function route() {
  routeDraft ||= structuredClone(state.trip.stops);
  $('#panel').innerHTML = `<form id="route" class="card"><span class="eyebrow">EVERY STOP IS PART OF THE STORY</span><h2>Your shared route</h2><p>First stop = origin. Last stop = destination. Travel mode belongs to the journey leaving that stop.</p>${routeDraft.map((s,i) => `<div class="stop"><div class="stop-head"><strong>${String(i+1).padStart(2,'0')} / ${i === 0 ? 'ORIGIN':i === routeDraft.length-1 ? 'DESTINATION':'STOP'}</strong><div><button type="button" class="quiet" data-route-op="up" data-i="${i}" ${i === 0 ? 'disabled':''}>↑</button> <button type="button" class="quiet" data-route-op="down" data-i="${i}" ${i === routeDraft.length-1 ? 'disabled':''}>↓</button> <button type="button" class="quiet" data-route-op="remove" data-i="${i}" ${routeDraft.length <= 2 ? 'disabled':''}>Remove</button></div></div><div class="two"><label>Place<input name="name" value="${esc(s.name)}" required></label><label>Travel to next stop<select name="mode" ${i === routeDraft.length-1 ? 'disabled':''}>${options(['car/cab','bus','train','flight','bike/two-wheeler','walking'],s.mode)}</select></label></div><div class="two"><label>Arrival<input name="arrival" type="datetime-local" value="${s.arrival ? localTime(s.arrival):''}"></label><label>Departure<input name="departure" type="datetime-local" value="${s.departure ? localTime(s.departure):''}"></label></div><label>Notes<textarea name="notes" maxlength="500">${esc(s.notes)}</textarea></label>${s.arrival && s.departure ? `<p class="muted">Planned stay: ${((new Date(s.departure)-new Date(s.arrival))/3600000).toFixed(1)} hours</p>`:''}<button type="button" class="quiet" data-route-op="insert" data-i="${i}">+ Insert a stop after this</button></div>`).join('')}<button>Save shared route →</button></form>`;
  $('#route').onsubmit = e => { e.preventDefault(); safely(async () => { const stops = readRoute(); await action({ action:'route', stops }); routeDraft = null; route(); }); };
}
function people() {
  const t = state.trip;
  $('#panel').innerHTML = `<div class="card"><h2>Your people</h2><p>Join times are recorded automatically. An admin can correct participation times for a historical demo. Leaving time is exclusive: expenses at or after it are excluded by default. Edits apply to future entries; existing shares stay as confirmed.</p>${t.members.map(m => `<form class="member section-gap" data-id="${m.id}"><strong>${esc(m.name)}</strong> <span class="badge">${m.role}</span><div class="two section-gap"><label>Joined at<input name="joinedAt" type="datetime-local" value="${localTime(m.joinedAt)}" ${!admin() ? 'disabled':''} required></label><label>Left at (blank = still participating)<input name="leftAt" type="datetime-local" value="${m.leftAt ? localTime(m.leftAt):''}" ${!admin() ? 'disabled':''}></label></div>${admin() ? '<button class="quiet">Save participation</button>':''}</form>`).join('')}</div>${admin() ? `<form id="settings" class="card section-gap"><h2>Trip settings</h2><label>Trip name<input name="name" value="${esc(t.name)}" required></label><div class="two"><label>Start<input name="start" type="date" value="${t.start}" required></label><label>End<input name="end" type="date" value="${t.end}" required></label></div><p class="muted">Currency is fixed after creation to keep saved expenses consistent. Change origin and destination in Route.</p><button>Save settings</button></form>`:''}`;
  document.querySelectorAll('.member').forEach(f => f.onsubmit = e => { e.preventDefault(); const b = fields(f); safely(() => action({ action:'member', id:f.dataset.id, joinedAt:iso(b.joinedAt), leftAt:iso(b.leftAt) })); });
  if ($('#settings')) $('#settings').onsubmit = e => { e.preventDefault(); safely(() => action({ action:'settings', ...fields(e.target) })); };
}
function chart(data) {
  const rows = Object.entries(data), max = Math.max(...rows.map(([,v]) => v),1);
  return rows.length ? rows.map(([k,v]) => `<div class="bar-row"><span>${esc(k)}</span><div class="bar"><i style="width:${v/max*100}%"></i></div><strong>${money(v)}</strong></div>`).join('') : '<p class="empty">Add an expense to see the breakdown.</p>';
}
function settlement() {
  const a = state.analysis;
  $('#panel').innerHTML = `<div class="card"><span class="eyebrow">${state.trip.closed ? 'FINAL TRIP ANALYSIS':'LIVE PREVIEW'}</span><h2>Everyone, squared up.</h2><p>Positive net = money to receive. Negative net = money to pay. “Consumed” is each person’s allocated share.</p><div class="scroll"><table><thead><tr><th>PERSON</th><th>PAID</th><th>CONSUMED</th><th>NET</th></tr></thead><tbody>${a.people.map(p => `<tr><td>${esc(p.name)}</td><td>${money(p.paid)}</td><td>${money(p.consumed)}</td><td><strong>${money(p.net)}</strong></td></tr>`).join('')}</tbody></table></div><h3 class="section-gap">Settlement · ${a.payments.length} payment${a.payments.length === 1 ? '':'s'}</h3>${a.payments.map(p => `<div class="payment">${esc(name(p.from))} → ${esc(name(p.to))} <strong>${money(p.amount)}</strong></div>`).join('') || '<p class="empty">No payments needed. All balances are settled.</p>'}<p class="muted">An exact search finds the fewest payments for this group of up to 10. These are instructions for paying outside the app; RoamTab does not move money or record payments.</p></div><div class="two section-gap"><div class="card"><h3>By category</h3>${chart(a.categories)}</div><div class="card"><h3>By day (UTC)</h3>${chart(Object.fromEntries(Object.entries(a.days).sort()))}</div></div>`;
}
for (const kind of ['create','join']) $('#' + kind).onsubmit = e => { e.preventDefault(); const f = e.target; safely(async () => { const b = fields(f); if (b.joinedAt) b.joinedAt = iso(b.joinedAt); const result = await api(kind,b); token = result.token; localStorage.setItem(ACCESS_KEY,token); notice(); await load(); }); };
document.addEventListener('click', e => {
  const stop=e.target.closest('[data-explore-stop]');if(stop){explorerState.place=stop.dataset.exploreStop;explorerState.category='all';searchPlaces(false);}
  const filter=e.target.closest('[data-place-filter]');if(filter){explorerState.category=filter.dataset.placeFilter;explore();}
  const savePlace=e.target.closest('[data-save-place]');if(savePlace){const place=explorerState.result?.items.find(p=>p.id===savePlace.dataset.savePlace);if(place)safely(()=>action({action:'save-place',place}));}
  const removePlace=e.target.closest('[data-remove-place]');if(removePlace)safely(()=>action({action:'remove-place',id:removePlace.dataset.removePlace}));
  const tabButton = e.target.closest('[data-tab]'); if (tabButton) { tab = tabButton.dataset.tab; render(); }
  const del = e.target.closest('[data-delete]'); if (del && confirm('Delete this expense?')) safely(() => action({ action:'delete-expense', id:del.dataset.delete }));
  const op = e.target.closest('[data-route-op]'); if (op) safely(async () => { routeDraft = readRoute(); const i = Number(op.dataset.i); if (op.dataset.routeOp === 'remove') routeDraft.splice(i,1); if (op.dataset.routeOp === 'insert') routeDraft.splice(i+1,0,{ name:'', mode:'car/cab', arrival:'', departure:'', notes:'' }); if (op.dataset.routeOp === 'up') [routeDraft[i-1],routeDraft[i]] = [routeDraft[i],routeDraft[i-1]]; if (op.dataset.routeOp === 'down') [routeDraft[i+1],routeDraft[i]] = [routeDraft[i],routeDraft[i+1]]; route(); });
});
$('#refresh').onclick = () => safely(async () => { await load(); notice('Loaded the latest saved version.'); });
$('#invite').onclick = () => safely(async () => { const url = `${location.origin}/?join=${state.trip.code}`; await navigator.clipboard.writeText(url); notice('Invite copied: ' + url); });
$('#close').onclick = () => { if (confirm('Close this trip? This freezes editing and shows the final analysis.')) safely(async () => { tab = 'settlement'; await action({ action:'close' }); }); };
$('#switch').onclick = () => { if (confirm('Save this browser’s access key before switching? Without it, you cannot return as this member. Copy it from the next message if needed.')) { const old = token; token = ''; localStorage.removeItem(ACCESS_KEY); $('#workspace').hidden = true; $('#welcome').hidden = false; $('#switch').hidden = true; notice('Private access key (keep secret): ' + old + '\nTo return, use the Restore access button below.'); } };
const restore = document.createElement('button'); restore.className = 'quiet'; restore.textContent = 'Restore access'; restore.style.marginTop = '15px'; $('#join').append(restore); restore.type = 'button'; restore.onclick = () => { const value = prompt('Paste your private access key'); if (value) safely(async () => { token = value.trim(); await load(); localStorage.setItem(ACCESS_KEY,token); notice(); }); };
const demo = document.createElement('button'); demo.className = 'quiet'; demo.textContent = 'Explore a ready-made demo →'; demo.type = 'button'; demo.style.marginTop = '15px'; $('#join').append(demo); demo.onclick = () => safely(async () => { const result = await api('demo',{}); token = result.token; localStorage.setItem(ACCESS_KEY,token); await load(); notice('Private demo created. You are Aman, the admin. Neha joins on 10 December; her earlier shares are zero. Open Analysis to check the numbers.'); });
$('#create [name=joinedAt]').value = localTime();
const today = new Date().toLocaleDateString('en-CA'); $('#create [name=start]').value = today; $('#create [name=end]').value = today;
const invite = new URLSearchParams(location.search).get('join'); if (invite) $('#join [name=code]').value = invite;
if (token) safely(load);
