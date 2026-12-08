// Starter ideas checked against the linked official sources on 2026-12-08.
// No prices, review scores, availability, or opening hours are inferred.
const tourism = 'https://www.tourism.rajasthan.gov.in/';
const guide = {
  delhi: [
    ['stay','ibis New Delhi Aerocity','An Aerocity option to compare if airport access matters.','https://all.accor.com/hotel/7484/index.en.shtml'],
    ['eat','Dilli Haat INA food stalls','Browse regional food stalls alongside the craft market.','https://www.delhitourism.gov.in/tourist_place/dilli_haat_INA.html'],
    ['see','India Gate','Add this New Delhi landmark to a city walk.','https://www.delhitourism.gov.in/tourist_place/india_gate.html']
  ],
  jaipur: [
    ['stay','ibis Jaipur City Centre','A Civil Lines hotel option to compare with your group.','https://all.accor.com/hotel/6529/index.en.shtml'],
    ['eat','Laxmi Misthan Bhandar (LMB)','Johari Bazaar restaurant and sweet shop for a Rajasthani food stop.','https://lmbsweets.com/about-us/'],
    ['see','Hawa Mahal','An old-city palace stop to pair with a walk around Jaipur.',tourism+'hawa-mahal.html'],
    ['see','Amber Palace (Amer Fort)','A hilltop palace-fort idea outside the old city.',tourism+'content/rajasthan-tourism/en/tourist-destinations/amber-palace.html']
  ],
  udaipur: [
    ['stay','Lake Pichola Hotel','A lakeside heritage hotel option near Chand Pole.','https://www.lakepicholahotel.in/'],
    ['eat','Natraj Dining Hall','An Udaipole food stop for Rajasthani or Gujarati thali.','https://natrajudaipur.com/contact-us/'],
    ['see','Udaipur City Palace','Explore the palace complex overlooking Lake Pichola.',tourism+'content/rajasthan-tourism/en/tourist-destinations/udaipur-city-palace.html'],
    ['see','Lake Pichola','Plan a lakeside stop as part of your Udaipur route.',tourism+'udaipur.html']
  ],
  ajmer: [
    ['eat','Mango Masala','A family restaurant option for a group food stop.','https://www.mangomasala.com/']
  ],
  pushkar: [
    ['see','Pushkar Lake','A lakeside stop in the pilgrimage town.',tourism+'content/rajasthan-tourism/en/tourist-destinations/pushkar-lake.html'],
    ['see','Brahma Temple','A temple stop to consider alongside Pushkar Lake.',tourism+'pushkar.html']
  ]
};

export const mapLink = (name, place) => 'https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(`${name} ${place}`.trim());
export function safeLink(value) {
  try { const url = new URL(value); return ['https:','http:'].includes(url.protocol) && !url.username && !url.password ? url.href : ''; }
  catch { return ''; }
}
const keyOf = place => place.toLowerCase().trim().replace(/\s+/g,' ');
export function featured(place) {
  let key = keyOf(place).replace(/,\s*india$/,'');
  if (key === 'new delhi') key = 'delhi';
  return (guide[key] || []).map(([category,name,description,sourceUrl],i) => ({
    id:`guide-${key}-${i}`, category,name,description,sourceUrl,source:'Official source',
    place:key === 'delhi' ? 'Delhi, India' : `${key[0].toUpperCase()+key.slice(1)}, India`,
    mapUrl:mapLink(name,place), checkedAt:'2026-12-08', kind:'featured'
  }));
}
export function normalizeListings(elements, place, latitude, longitude) {
  const seen = new Set(), result = [];
  const distance = (lat,lon) => {
    const rad = n=>n*Math.PI/180, dlat=rad(lat-latitude), dlon=rad(lon-longitude);
    const a=Math.sin(dlat/2)**2+Math.cos(rad(latitude))*Math.cos(rad(lat))*Math.sin(dlon/2)**2;
    return Math.round(6371*2*Math.atan2(Math.sqrt(a),Math.sqrt(Math.max(0,1-a)))*10)/10;
  };
  for(const element of elements) {
    const tags=element.tags || {}, name=tags['name:en'] || tags.name;
    const category=['hotel','guest_house','hostel'].includes(tags.tourism) ? 'stay' : ['restaurant','cafe','food_court'].includes(tags.amenity) ? 'eat' : ['attraction','museum','viewpoint','gallery'].includes(tags.tourism) || ['monument','castle'].includes(tags.historic) ? 'see' : null;
    const lat=element.lat ?? element.center?.lat, lon=element.lon ?? element.center?.lon;
    if(!name || !category || !['node','way','relation'].includes(element.type) || !Number.isSafeInteger(element.id) || !Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat)>90 || Math.abs(lon)>180) continue;
    const unique=category+':'+keyOf(name); if(seen.has(unique))continue; seen.add(unique);
    const detail=category==='eat' && tags.cuisine ? tags.cuisine.replaceAll(';',', ') : (tags.tourism || tags.amenity || tags.historic).replaceAll('_',' ');
    result.push({id:`osm-${element.type}-${element.id}`,category,name:String(name).slice(0,160),place,description:String(detail).slice(0,250),distanceKm:distance(lat,lon),source:'OpenStreetMap',sourceUrl:`https://www.openstreetmap.org/${element.type}/${element.id}`,website:safeLink(tags.website || tags['contact:website']),mapUrl:mapLink(name,place),kind:'live'});
  }
  return ['stay','eat','see'].flatMap(category=>result.filter(p=>p.category===category).sort((a,b)=>a.distanceKm-b.distanceKm).slice(0,6));
}

export function createExplorer({fetcher=fetch, now=Date.now, offline=()=>process.env.ROAMTAB_OFFLINE==='1'}={}) {
  const cache=new Map(), inflight=new Map();
  async function lookup(place, live) {
    const picks=featured(place), base={place,items:picks,generatedAt:new Date(now()).toISOString()};
    if(picks.length && !live)return {...base,mode:'featured',message:'Starter picks from official sources. Compare options before booking; prices and opening times are not checked live.'};
    try {
      if(offline())throw Error('Offline');
      const [city,...region]=place.split(',').map(s=>s.trim()), qualifier=region.join(', ').toLowerCase();
      const url=new URL('https://geocoding-api.open-meteo.com/v1/search');
      url.search=new URLSearchParams({name:city,count:'10',language:'en',format:'json'}).toString();
      const geoResponse=await fetcher(url,{signal:AbortSignal.timeout(3000)});
      if(!geoResponse.ok)throw Error('Geocoder unavailable');
      const geo=await geoResponse.json();
      const candidates=(geo.results || []).filter(p=>Number.isFinite(p.latitude) && Number.isFinite(p.longitude) && Math.abs(p.latitude)<=90 && Math.abs(p.longitude)<=180);
      const match=candidates.find(p=>!qualifier || [p.country,p.country_code,p.admin1].filter(Boolean).some(s=>qualifier===s.toLowerCase()));
      if(!match)return {...base,mode:picks.length?'featured':'not-found',message:'No matching city was found. Try a city name, optionally followed by a country, or use the map searches below.'};
      const latitude=match.latitude,longitude=match.longitude;
      const resolved=[match.name,match.admin1,match.country].filter(Boolean).filter((x,i,a)=>a.indexOf(x)===i).join(', ');
      const around=`around:8000,${latitude},${longitude}`;
      const query=`[out:json][timeout:5];(nwr(${around})[tourism~"^(hotel|guest_house|hostel|attraction|museum|viewpoint|gallery)$"][name];nwr(${around})[amenity~"^(restaurant|cafe|food_court)$"][name];nwr(${around})[historic~"^(monument|castle)$"][name];);out tags center 180;`;
      const response=await fetcher('https://overpass-api.de/api/interpreter',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded','User-Agent':'RoamTab/1.1 (group-trip place explorer)'},body:new URLSearchParams({data:query}).toString(),signal:AbortSignal.timeout(6000)});
      if(!response.ok)throw Error('Place service unavailable');
      const data=await response.json(); if(data.remark || !Array.isArray(data.elements))throw Error('Incomplete place results');
      const items=normalizeListings(data.elements,resolved,latitude,longitude);
      return {...base,place:resolved,items:items.length?items:picks,mode:items.length?'live':picks.length?'featured':'empty',message:items.length?'Nearby listings within 8 km of the city centre, sorted by approximate straight-line distance. Coverage varies; these are places to compare, not rated recommendations.':'No nearby listings were returned. Use the map searches below for more options.'};
    } catch {
      return {...base,mode:picks.length?'featured':'unavailable',message:picks.length?'Live search is temporarily unavailable. Official-source starter picks are still available.':'Live place search is temporarily unavailable. You can still search maps below and continue planning your trip.'};
    }
  }
  return async function explore(value,{live=false}={}) {
    if(typeof value!=='string' || value.trim().length<2 || value.length>100)throw Error('Enter a city or place name between 2 and 100 characters.');
    const place=value.trim().replace(/\s+/g,' '), key=keyOf(place)+':'+Boolean(live), existing=cache.get(key);
    if(existing && existing.expires>now())return existing.result;
    if(inflight.has(key))return inflight.get(key);
    if(inflight.size>=10) return {place,items:featured(place),mode:'unavailable',message:'Place search is busy. Please try again shortly.'};
    const pending=lookup(place,live).then(result=>{
      if(cache.size>=100)cache.delete(cache.keys().next().value);
      cache.set(key,{result,expires:now()+(['unavailable','not-found'].includes(result.mode)?30000:600000)});
      return result;
    }).finally(()=>inflight.delete(key));
    inflight.set(key,pending); return pending;
  };
}
export const explorePlaces=createExplorer();
