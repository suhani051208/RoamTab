import test from 'node:test';
import assert from 'node:assert/strict';
import {createExplorer,featured,normalizeListings,mapLink,safeLink} from './places.mjs';

test('official-source starter picks need no external service',async()=>{
  const explore=createExplorer({fetcher:()=>{throw Error('Must not fetch');}});
  const result=await explore('Jaipur');
  assert.equal(result.mode,'featured');
  assert.deepEqual(new Set(result.items.map(p=>p.category)),new Set(['stay','eat','see']));
  assert.ok(result.items.every(p=>p.sourceUrl.startsWith('https://') && !('price' in p) && !('rating' in p)));
  assert.equal(featured('New Delhi').length,featured('Delhi, India').length);
  assert.equal(featured('Jaipur, USA').length,0);
  await assert.rejects(explore('x'));await assert.rejects(explore('x'.repeat(101)));
});
test('map links encode user input and unsafe venue links are discarded',()=>{
  assert.ok(mapLink('A & B <hotel>','Jaipur').includes('A%20%26%20B%20%3Chotel%3E'));
  for(const url of ['javascript:alert(1)','data:text/html,x','https://name:pass@example.com'])assert.equal(safeLink(url),'');
  assert.equal(safeLink('https://example.com'), 'https://example.com/');
});
test('live listing normalization categorizes, deduplicates and limits results',()=>{
  const nodes=Array.from({length:10},(_,i)=>({type:'node',id:i+1,lat:26.9+i*.001,lon:75.8,tags:{name:'Hotel '+i,tourism:'hotel',website:'javascript:alert(1)'}}));
  nodes.push({...nodes[0],id:20},{type:'way',id:21,center:{lat:26.9,lon:75.8},tags:{name:'Food stop',amenity:'restaurant',cuisine:'indian;regional'}},{type:'node',id:22,lat:26.9,lon:75.8,tags:{name:'Museum',tourism:'museum'}},{type:'node',id:23,lat:200,lon:75.8,tags:{name:'Bad',tourism:'hotel'}});
  const result=normalizeListings(nodes,'Jaipur',26.9,75.8);
  assert.equal(result.filter(p=>p.category==='stay').length,6);
  assert.equal(result.length,8);assert.equal(result[0].website,'');
  assert.equal(result.find(p=>p.category==='eat').description,'indian, regional');
  assert.ok(result.every(p=>p.sourceUrl.startsWith('https://www.openstreetmap.org/')));
});
test('live search resolves city/country and uses only numeric coordinates in Overpass',async()=>{
  const requests=[];
  const explore=createExplorer({fetcher:async(url,options)=>{
    requests.push([String(url),options]);
    if(requests.length===1)return Response.json({results:[{name:'Paris',country:'United States',latitude:33,longitude:-95},{name:'Paris',country:'France',admin1:'Ile-de-France',latitude:48.85,longitude:2.35}]});
    return Response.json({elements:[{type:'node',id:1,lat:48.85,lon:2.35,tags:{name:'Example museum',tourism:'museum'}}]});
  }});
  const result=await explore('Paris, France');
  assert.equal(result.mode,'live');assert.match(result.place,/France/);
  assert.match(new URLSearchParams(requests[1][1].body).get('data'),/around:8000,48.85,2.35/);
  assert.equal(result.items[0].name,'Example museum');
});
test('limits, timeouts, and missing places return useful fallbacks',async()=>{
  const limited=createExplorer({fetcher:async()=>new Response('',{status:429})});
  assert.equal((await limited('Jaipur',{live:true})).mode,'featured');
  assert.equal((await limited('Unknown city')).mode,'unavailable');
  const missing=createExplorer({fetcher:async()=>Response.json({results:[]})});
  assert.equal((await missing('Unknown city')).mode,'not-found');
  const broken=createExplorer({fetcher:async()=>{throw new DOMException('Timeout','TimeoutError');}});
  assert.equal((await broken('Paris')).items.length,0);
});
test('identical in-flight and cached searches are reused',async()=>{
  let calls=0,clock=0;
  const explore=createExplorer({now:()=>clock,fetcher:async()=>{calls++;return Response.json({results:[]});}});
  await Promise.all([explore('Paris'),explore(' paris ')]);assert.equal(calls,1);
  await explore('Paris');assert.equal(calls,1);
  clock=31000;await explore('Paris');assert.equal(calls,2);
});
