# RoamTab 1.1 update

This is the latest TripSplit codebase, renamed to **RoamTab**, with place discovery and a shared shortlist. The local project folder remains `tripsplit-poc` so existing local startup commands and private Neon configuration continue to work.

## What changed

- RoamTab name in the page title, header, local server message, and package metadata.
- Removed the student and AI prompt guide link from app navigation. The companion guide file remains in the source as a separate learning resource.
- Added **Explore places** beside the route and expense tabs.
- Pick any saved route stop, or enter another city (optionally `City, Country`).
- Filter **Hotels & stays**, **Local food**, and **Sights to visit**.
- Source and map links for individual places; map search links for every category and destination.
- **Save idea** creates a shared shortlist, stored with the trip in the existing database. Members see updates after Refresh. Maximum 30 saved ideas.
- Members can remove their own ideas; admins can remove any. Closed trips can still browse suggestions but cannot change the shortlist.
- Existing trip/session data and expense calculations are unchanged. Old browser access keys migrate to the new RoamTab storage key on the same domain. The existing SQLite filename is intentionally retained.

## How suggestions work

There are two distinct kinds of result, labelled in the UI:

1. **Starter picks:** small, manually selected ideas linked to official venue/tourism sources, checked on 8 December 2026. Delhi, Jaipur and Udaipur cover all three categories; Ajmer has a food idea and Pushkar has sightseeing ideas. These work without an external API request. They are not live ratings or booking offers.
2. **Nearby listings:** clicking **Search nearby listings**, or searching a city without starter picks, uses Open-Meteo / GeoNames to locate the city, then the public Overpass API for OpenStreetMap hotels, guest houses, hostels, restaurants, cafes and sights. Up to six results per category are selected from a bounded response and sorted by approximate straight-line distance from the resolved city centre. This is discovery, not a quality ranking.

No new API key is required. No room prices, ratings, opening hours, or availability are invented. Compare the actual venues before booking. Food listings reflect map tags, not independently verified regional specialties or dietary guarantees.

Public service coverage and availability vary. External requests have deadlines; successful searches are cached for up to ten minutes per server instance. Identical in-flight searches are coalesced. Failed searches show starter picks when available and always offer working external map-search links. The core trip/expense features do not depend on these services. During verification, the public Overpass service was unavailable from this environment; the fallback was verified instead of claiming a successful live place lookup. Geocoding connectivity was verified separately.

Save does not book a room, add an itinerary stop, or create a bill. It records an idea for the group to compare.

## Deploy this revision

1. Extract `RoamTab-POC.zip` and upload its contents to the existing GitHub repository. Keep folders intact. Your repository can keep its existing name.
2. Include the new `places.mjs` and updated `app.mjs`, `public/`, `package.json`, `package-lock.json`, and `scripts/`. Upload the remaining included source/docs too so the repository stays consistent.
3. Keep the existing Vercel Root Directory and private Production `DATABASE_URL`. No new database, SQL migration, or API key is needed for this update. Saved places live in the existing trip JSON.
4. Deploy the latest commit and hard-refresh the browser. The app should show **RoamTab** and **Explore places**.
5. Use a demo trip, open Explore places, pick Jaipur, filter the results, save one idea, and Refresh in a second browser to check the shared shortlist.

Never upload `.env.local`, `.env`, `.neon`, `data/`, `node_modules/`, or `.npm-cache/`. The downloadable archive excludes those files. Preserve your existing private `.env.local` if replacing files in the current local folder.

## Validation

- 21 automated tests pass, covering the existing money/trip flows plus source-backed picks, safe URLs, listing normalization, timeouts, caching, shared shortlist permissions and SQLite/Postgres persistence.
- Build checks pass, including the earlier fix that no longer requires `.env.example` at build time.
- Desktop and phone browser checks cover the rename, removed guide link, filters, saving/reloading the shortlist, service-failure messages, and the existing route/expense/settlement flows.
- Actual cloud website deployment is still done through your existing Vercel project; this revision has not been published on your behalf.

## Data and link references

- Map links: https://developers.google.com/maps/documentation/urls/get-started
- Live city search and attribution: https://open-meteo.com/en/docs/geocoding-api
- Public place-service usage: https://dev.overpass-api.de/overpass-doc/en/preface/commons.html
- OpenStreetMap attribution/license: https://www.openstreetmap.org/copyright
- Each starter pick links to its official venue or tourism source in `places.mjs` and in its result card.
