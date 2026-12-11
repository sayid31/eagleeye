# Data Sources & Attribution

EagleEye View's **code** is [MIT](LICENSE)-licensed. **The MIT grant covers the source code only — it does NOT extend to third-party data or visual assets.** Every third-party source keeps its own license and terms. This file documents the live and bundled data sources; bundled 3D-model provenance is recorded in [`public/models/README.md`](public/models/README.md).

How to read this:

- **The non-permissive datasets are carved out, not omitted.** Some bundled data (e.g. TeleGeography, CC BY-NC-SA) isn't MIT-compatible. Rather than hide it, we **bundle it with a clear license carve-out** so the app works out of the box — but it stays under the provider's terms.
- **If your use doesn't fit a dataset's license, remove that dataset.** Most importantly: TeleGeography is **NonCommercial** — commercial users must delete it (or license it from TeleGeography). It's one self-contained folder.
- **Attribution is shown in-app** and listed here. Keep it intact. The required Google/Cesium credit renders on the on-globe credit line (bottom-left, `#cesium-credits`), and every per-layer credit below is registered into the expandable **"Data attribution"** lightbox on that line (`src/data/dataCredits.js` → `viewer.creditDisplay.addStaticCredit`). Both stay visible in clean-view and recording modes.
- **Bundled model attribution lives beside the model files.** [`public/models/README.md`](public/models/README.md) records each shipped model's creator, source, license, and modification status.

---

## Live sources (fetched at runtime — not stored in this repo)

| Source | Used for | License / terms | Attribution |
|--------|----------|-----------------|-------------|
| **Google Map Tiles API** (Photorealistic 3D Tiles) + Places/Geocoding | The 3D globe, voice scene context, and on-demand nearby installation search | Google Maps Platform ToS (proprietary, your own key + billing) | "Google" / "Google Maps" logo — **shown in-app**, required |
| **OpenSky Network** | Primary worldwide live-flight snapshot | Non-commercial research/education license | Schäfer et al., *"Bringing Up OpenSky"*, IPSN 2014 + opensky-network.org |
| **adsb.lol point API** | Bounded live-flight fallback when OpenSky has no usable snapshot | ODbL 1.0 | adsb.lol contributors; `api.adsb.lol/v2/lat/{lat}/lon/{lon}/dist/{radius}` |
| **adsb.lol** | Military flights + aircraft traces | ODbL 1.0 | "adsb.lol" (ODbL) |
| **Google My Maps — Sumbar tsunami shelters + sirens** (2 shared maps, ids fixed in `src/data/myMapsSources.mjs`) | `local-sumbar-tsunami` layer: 58 shelters, 86 sirens, via `/api/mymaps/sumbar-tsunami` | **Unstated.** Public "anyone with the link" maps compiled from provincial disaster-management data; no license on the maps. Fetched at runtime, never bundled, internal demo only; remove the dataset from `MYMAPS_DATASETS` if the owner objects | "Google My Maps · Sumbar (unofficial)" |
| **AISStream.io** | Live vessels (AIS) | Free, beta, no formal ToS; AIS is a public broadcast | "AISStream.io" (courtesy) |
| **CelesTrak** | Satellite TLEs (SGP4) | US-government-origin data, no license; citation requested | "CelesTrak (celestrak.org), Dr. T.S. Kelso" |
| **The Space Devs — Launch Library 2 v2.3** | Recent launch, payload, stage, and recovery metadata for Space Missions (30d) | [The Space Devs terms of use](https://github.com/TheSpaceDevs/Tutorials/blob/main/faqs/faq_TSD.md#terms-of-use): data may be used and shared in any form; avoid forwarding it without added value; attribution is encouraged (not mandatory). [Official API limits](https://ll.thespacedevs.com/docs/): 15 unauthenticated calls/hour; optional token | "Launch Library 2 — The Space Devs" (courtesy attribution) |
| **Esri World Imagery** (ArcGIS Online tile service) | The keyless satellite basemap — the default landing when no Google/ion credential is configured, and the "Esri Satellite" map stack | [Esri Master Agreement](https://www.esri.com/en-us/legal/terms/full-master-agreement): the public World Imagery service is usable in public-facing apps with attribution; no key is required for this classic endpoint, but Esri governs and can change access — an app at scale should review current ArcGIS Location Platform terms | "Powered by Esri — Source: Esri, Maxar, Earthstar Geographics, and the GIS User Community" (provider carries the service's own credit line) |
| **Esri World Dark Gray Canvas** (ArcGIS Online tile service) | The keyless "Esri Dark Gray" map stack — a muted dark basemap for pairing with the app's HUD visual styles | [Esri Master Agreement](https://www.esri.com/en-us/legal/terms/full-master-agreement), same terms as World Imagery above; classic keyless endpoint, in Esri's "mature support" (no longer updated, still publicly accessible) | "Powered by Esri — Source: Esri, HERE, Garmin, and the GIS User Community" (provider carries the service's own credit line) |
| **USGS** | Earthquakes | U.S. public domain | "Data courtesy of the U.S. Geological Survey" |
| **OpenStreetMap (Overpass API)** | Road geometry for traffic | ODbL 1.0 | "© OpenStreetMap contributors" |
| **TomTom Traffic API** (flow vector tiles) | Live congestion coloring for the traffic layer (optional, BYOK) | [TomTom for Developers terms](https://developer.tomtom.com) (proprietary, your own key; free tier currently 200K tile requests/month — see [current pricing](https://docs.tomtom.com/pricing/)) | "Traffic flow data © TomTom" — registered when live mode activates |
| **OpenStreetMap (Overpass API)** | Viewport-bounded mapped installation context for Global Context | ODbL 1.0 | "© OpenStreetMap contributors" (incomplete mapped context) |
| **OpenStreetMap (Nominatim)** | Reverse-geocoded place label in the cockpit Local Info page | ODbL 1.0 + Nominatim usage policy | "© OpenStreetMap contributors" |
| **Open-Meteo** | Current weather in the cockpit Local Info page and cockpit-local dynamic atmospheric effects | [CC BY 4.0 data licence and adjacent-link attribution requirement](https://open-meteo.com/en/licence) | Linked "Weather data by Open-Meteo.com" beside the displayed local data |
| **Google News RSS** | Primary locality-matched headlines in the cockpit Regional News page | [Google News Terms of Service](https://www.google.com/intl/en_us/terms_google_news.html) restrict use to personal, noncommercial use; linked articles remain third-party publisher content and retain publisher terms | "Google News RSS" plus each article's linked publisher/domain |
| **GDELT Project DOC 2.0** | Fail-soft fallback for location-matched cockpit headlines | [GDELT Terms of Use](https://www.gdeltproject.org/about.html#termsofuse): unrestricted academic/commercial/governmental dataset use, with citation and link required; linked articles retain publisher terms | "GDELT Project" plus each article's linked publisher/domain |
| **City of Austin Open Data** | CCTV camera catalog + frames | City of Austin Open Data Terms of Use | "City of Austin, TX — data.austintexas.gov" |
| **Caltrans (cwwp2.dot.ca.gov)** | CCTV camera catalogs + frames, California districts | Public Caltrans traffic camera data | "Caltrans — cwwp2.dot.ca.gov" (courtesy) |
| **TfL Open Data (JamCams)** | CCTV camera catalog + frames, London | [TfL Open Data terms](https://tfl.gov.uk/info-for/open-data-users/) — attribution REQUIRED | "Powered by TfL Open Data. Contains OS data © Crown copyright and database rights" |
| **GBFS (Lyft / BCycle / international)** | Bikeshare availability, fetched at runtime through `/api/gbfs` (never bundled) | Per-feed: US Lyft/BCycle systems attribution-only; Oslo & Bergen Bysykkel NLOD 2.0 (oslobysykkel.no/en/open-data); nextbike Berlin & WienMobil Rad CC0-1.0; Vélo'v (Lyon, JCDecaux) Licence Ouverte; docomo bike share via ODPT CC BY 4.0; BIXI Montréal and Ecobici (CDMX) publish their GBFS on their official open-data pages without naming a license (each feed's `license_url` where present, checked 2026-11-11) | Credit the operator + its `license_url`; ODPT: "Public Transportation Open Data Center" |
| **Radio Browser** | Geolocated internet-radio station directory and station-level tags | Public-domain directory data under PDDL 1.0; individual broadcaster stream terms apply | "Radio Browser" plus a link to the selected broadcaster |
| **Re:Earth Terrain** (Mapterhorn) | Terrain (keyless globe stacks — OSM etc. — + `/api/terrain/heights` ellipsoidal-height lookups) | Terrain mesh: CC BY 4.0; geoid: EGM2008 (NGA, public domain) | "Terrain (keyless globe stacks): Re:Earth Terrain / Mapterhorn (CC BY 4.0) / EGM2008 (NGA)" |

### ⚠️ Unofficial/demo-only: Indonesia CCTV (Jakarta, Bandung, Denpasar, Surabaya, Cianjur, Mataram, Pasuruan, Sumedang, Malang, Yogyakarta, Surakarta, Pekanbaru, Bukittinggi, Solok, Padang, Padang Panjang, Pesisir Selatan, Bandung Barat, Magelang, Semarang, Cianjur, Tangerang Kabupaten, Banjar, Tasikmalaya, Banyumas, Banten, Kota Serang)

**Local data file, not in the repository.** The camera list is an untracked
file at `.gev-data/cctv/indonesia_unofficial.json` (or the path in the
server-only `CCTV_INDONESIA_UNOFFICIAL_FILE`). `.gev-data/` is gitignored and
denied by the dev server's `fs.deny`, and the list is read only by the server:
the browser receives camera ids and same-origin proxy routes, never a stream
URL. The URLs are public, but compiling them took real work, so they are not
published with the code (`docs/DECISIONS.md` 2026-11-25). A checkout without
the file starts normally and simply offers no Indonesian cameras;
`bun run doctor` shows whether it is installed. The hosts below are named by
operator, as `<placeholder>`s, for the same reason.

When installed, 2584 cameras stream real live
video reverse-engineered via manual browser network inspection of public
city CCTV portals (`<Jakarta Smart City CCTV portal>`,
`<Kota Bandung Pelindung host>`, the `<Bina Marga CCTV Tol page>`,
`<Kota Denpasar host>`, the `<Surabaya ATCS stream host (bare IP)>`). The 14 + 544 Bina Marga toll cameras (the 544 `bmtol-unofficial-*` ones on 35 toll corridors, including Cipali from `<Cipali toll host>`, from Jakarta-Cikampek to Sigli-Banda Aceh and
Binjai-Langsa, are placed by KM along the OpenStreetMap (ODbL)
motorway centerline) carry
**approximate, interpolated positions** (the source publishes no
coordinates) and say so in their name and license. The 95 ATCS Denpasar
streams were captured by the operator from the public page's Network tab;
their positions are guesses (street-name or city-ring only) and are labelled
`APPROX. LOCATION` / `CITY-LEVEL ONLY`. The 141 ATCS Surabaya streams (`sby-atcs-*`) and the 44 ATCS Cianjur streams (`cianjur-atcs-*`, `<Kabupaten Cianjur host>`) the 12 ATCS Mataram streams (`mataram-atcs-*`, `<Kota Mataram host>`), the 31 ATCS Pasuruan streams (`pasuruan-atcs-*`, `<Kabupaten Pasuruan host>`) the 35 ATCS Sumedang streams (`sumedang-atcs-*`, `<Kabupaten Sumedang host>`) the 131 ATCS Yogyakarta streams (`jogja-atcs-*`, `<Kota Jogja host>`) the 76 ATCS Surakarta streams (`surakarta-atcs-*`, `<Surakarta ATCS host>`, anonymous HTTP-FLV) and the 29 ATCS Pekanbaru streams (`pekanbaru-atcs-*`, `<Kota Pekanbaru host>`, plain HLS, no cookie) the 39 ATCS Bukittinggi streams (`bukittinggi-atcs-*`, `<Kota Bukittinggi host>`, plain HLS; the city API also publishes each site's coordinates), the 18 ATCS Solok streams (`solok-atcs-*`, `<Kota Solok host>`), the 28 ATCS Padang streams (`padang-atcs-*`, `<Kota Padang host>`, Low-Latency HLS served as a standard live playlist), the 14 ATCS Padang Panjang streams (`padangpanjang-atcs-*`, `<Kota Padangpanjang host 2>`; coordinates published by the city page) and the 7 ATCS Pesisir Selatan streams (`pesisirselatan-atcs-*`, `<Kabupaten Pesisirselatan host 2>`; coordinates published by the city page), the 43 ATCS Kabupaten Bandung Barat streams (`bandungbarat-atcs-*`, `<Bandung Barat Restreamer host>`, a datarhei Restreamer serving plain HLS; coordinates published by the `/get-cctv` list; the per-request `?session=` token in its playlists is not required and is not stored; its player config names CC BY 4.0, which looks like a template default, so no permission is assumed) and the 199 ATCS Malang streams (`malang-atcs-*`, `<Kota Malang host>`; the host refuses requests without the cookie its public page hands every visitor, so the dev proxy fetches that page anonymously and replays the cookie — no login or credential is used) were captured the same way and are positioned the same way. **Unlike every other row in this table, there is
no open-data program, published ToS, or formal agreement with DKI Jakarta,
Pemkot Bandung (Pelindung), Denpasar ATCS, Pemkot Surabaya, Pemkab Cianjur, Pemkot Mataram, Pemkab Pasuruan, Pemkab Sumedang, Pemkot Malang, Pemkot Yogyakarta, Pemkot Surakarta, Pemkot Pekanbaru, Pemkot Bukittinggi, Pemkot Solok, Pemkot Padang, Pemkot Padang Panjang, or Pemkab Pesisir Selatan, or Pemkab Bandung Barat, Pemkot Magelang, Pemkot Semarang, Pemkab Tangerang, Pemkot Banjar, Pemkot Tasikmalaya, Pemkab Banyumas, or Pemprov Banten covering this use.** Rows whose source publishes coordinates (Bukittinggi, Padang Panjang, Pesisir Selatan, Bandung Barat, and the 260 Java / Banten rows: Magelang 74 `magelang-atcs-*`, Semarang 47 `semarang-atcs-*`, Tangerang Kabupaten 28 `tangerangkab-atcs-*`, Banjar 20 `banjar-atcs-*`, Tasikmalaya 18 `tasikmalaya-atcs-*`, Banyumas 15 `banyumas-atcs-*`, Banten 14 `banten-atcs-*`) are labelled `SOURCE-PUBLISHED LOCATION`: the position is the source's own, not independently surveyed, and the heading is still unknown. This pack exists for
one internal demo and is explicitly **not vetted for public or commercial
deployment or redistribution**. The UI always shows a
`⚠ UNOFFICIAL SOURCE` badge on these cameras (never folds into the generic
status badge), and every row's `license` field repeats this disclaimer.
Kota Serang (`<Kota Serang host>`, 20 `serang-atcs-*` rows, plain HLS from `<Kota Serang host 2>`; its incomplete TLS chain is repaired with the bundled public GlobalSign intermediate) is in the pack on the same terms. Gresik (`<Kabupaten Gresik host>`, 55 `gresik-atcs-*` rows) and Jombang (`<Kabupaten Jombang host>`, 16 `jombang-atcs-*` rows) are also in the pack: both are public pages of the local governments, positioned from their own published coordinates, and carry the same UNOFFICIAL badge and no stated licence. Gresik streams through an anonymous viewer session the dev proxy opens; Jombang's 2 h page token is read at run time and never stored. No credential is stored for either.

The 2026-10-14 discovery sweep adds eight more public ATCS sites on the same terms (no agreement, internal demo only, no redistribution): Nganjuk (`<Kabupaten Nganjuk host 2>`, 289 `nganjuk-atcs-*`), Banjarbaru (`<Kota Banjarbaru host 2>`, 47), Jambi (`<Kota Jambi host>`, 19), Garut (`<Kabupaten Garut host>`, 15), Karo (`<Karo stream host (bare IP)>`, 12, plain http), Lebak (`<Kabupaten Lebak host>`, 10), Ciamis (`<Kabupaten Ciamis host>`, 14) and Pemalang (`<Kabupaten Pemalang host 2>`, 12), plus 2 more `balangan-atcs-*`. The first six publish coordinates; Ciamis and Pemalang do not, so their positions are Nominatim (OpenStreetMap, ODbL) matches labelled `APPROX. LOCATION` / `CITY-LEVEL ONLY`. Only streams readable without a login, token or challenge are used. Revoke per site with its `<site>-atcs-*` prefix.

Revoke instantly via `CCTV_INDONESIA_UNOFFICIAL_ENABLED=0` or by deleting
`.gev-data/cctv/indonesia_unofficial.json` (or the file named by
`CCTV_INDONESIA_UNOFFICIAL_FILE`) — see `docs/CURRENT-STATE.md` § CCTV for
the manifest-proxy design.

### Notes on the live sources

- **Google Maps Platform.** You supply your own API key and are bound by [Google's ToS](https://cloud.google.com/maps-platform/terms). Google Maps Content (tiles, geocodes, places) **may not be cached, stored, rehosted, or committed** — this app only ever uses it live, which is the compliant pattern. The "Google" attribution is displayed on the globe and must stay visible. Restrict your key (see [SECURITY.md](SECURITY.md)).
- **OpenSky Network.** Its license is **non-commercial**, and operational use of the REST API in a live product can require a prior written agreement with OpenSky — even for non-profit/government use. If you deploy this commercially, contact OpenSky for your own terms. The flights layer is a toggle and runs anonymously by default.
- **adsb.lol flight fallback.** When OpenSky is unavailable and no last-good OpenSky response exists, the server requests a cached, capped 250 nm adsb.lol point snapshot around the current camera subpoint. This is regional observed context, not worldwide completeness; provenance is exposed in the Flights stats/context row. Military ICAOs remain reconciled through the existing dedicated military registry rather than duplicated.
- **Launch Library 2.** `/api/launches` makes a server-side rolling-30-day query against the supported v2.3 detailed launch endpoint, caches successful responses for 15 minutes in memory and on disk, and serves the last successful response during a throttle or transient outage. Anonymous access is limited to 15 calls/hour; deployments can provide `LL2_API_TOKEN` for authenticated access. The Space Devs' published terms permit using and sharing the API data in any form, ask users not to forward it without adding value, disclaim complete accuracy, and encourage—but do not require—attribution. This app keeps a courtesy credit. Payload and stage/recovery records are shown only when supplied. Failed launches expose their source status and never receive fallback orbit geometry or a live/estimated marker. LL2 supplies launch context and event timing, not continuous ascent telemetry or live orbital state.
- **TfL JamCams.** The camera list comes from the keyless `api.tfl.gov.uk` endpoint (an optional `TFL_APP_KEY` raises its rate limit); frames come from TfL's public S3 bucket. The "Powered by TfL Open Data" attribution is required by TfL's terms and is registered in the Data attribution popover.
- **Radio Browser.** `/api/radio/stations` discovers official API mirrors, makes bounded and coalesced healthy/geolocated HTTPS-station queries, caches the normalized public-domain directory for 45 minutes, and may serve the last good catalog for up to seven days during an outage. Refreshes must meet minimum accepted-query and station coverage before replacing a warm catalog; schema-valid responses whose rows all fail the product's health policy do not count as successful queries. A usable partial cold catalog is explicitly `DEGRADED`, and malformed or empty successful payloads are rejected atomically. Every directory and click-count request rejects redirects, validates all resolved addresses as globally routable (including reserved/documentation IPv4 and special/non-global IPv6 exclusions), and pins the TLS connection to a validated address. Only MP3/AAC non-HLS directory rows with public HTTPS stream targets are returned; favicons are intentionally omitted. Pressing play connects one browser audio element directly to the selected broadcaster and calls the directory's click counter through known-ID-only `POST /api/radio/click/:uuid`. GEV never proxies, caches, records, bundles, or redistributes audio. Radio Browser supplies station-level tags, not dependable current-song or upcoming-program metadata, so Radio filtering never claims either. Direct playback exposes the listener's IP address to the broadcaster, whose own stream terms apply.
- **TomTom Traffic.** Optional and BYOK: without `TOMTOM_API_KEY` the traffic layer runs its built-in simulation and no TomTom data (or attribution) appears. With a key, flow vector tiles are fetched through the server-side `/api/tomtom` proxy (120 s cache + a daily tile-budget governor — `TOMTOM_DAILY_TILE_BUDGET`, default 40,000, a configurable application safety ceiling, not a guarantee of staying within TomTom's monthly free allowance; TomTom's [current pricing](https://docs.tomtom.com/pricing/) lists 200K free tile requests per month) and the "Traffic flow data © TomTom" credit is registered in the Data attribution popover the moment live mode activates. TomTom data is served live and cached only transiently (≤120 s TTL under `.gev-cache/`, gitignored) — it is not bundled or redistributed. One 23 KB point-in-time tile snapshot is committed as a decode-test fixture (`src/data/fixtures/`, © TomTom, never served to the app).
- **Re:Earth Terrain.** Keyless (no API key). Used two ways: (1) `src/mapStackController.js` swaps in a `Cesium.CesiumTerrainProvider` pointed at Re:Earth's `cesium-mesh/ellipsoid` quantized-mesh endpoint for globe stacks without a Cesium ion token (e.g. OSM), replacing a flat `EllipsoidTerrainProvider`; falls back to the flat provider if the endpoint can't be reached. (2) The server-side `/api/terrain/heights` proxy (disk-cached, serve-stale) resolves per-point ellipsoidal ground height for entity placement. Both are best-effort with a keyless-safe fallback (bundled EGM96 geoid math) if Re:Earth is unreachable.
- **Global Context installation context.** `/api/military-installations` queries only an allow-listed subset of OSM `military=*` and `landuse=military` features inside a maximum 10° non-dateline viewport. It caches and may serve stale mapped context, but it is neither a global installation database nor evidence of capability, activity, or absence. User-requested Google Places results remain separately sourced candidates unless their returned types explicitly establish military classification; generic offices, museums, and similarly ambiguous matches are excluded from military proximity counts.
- **Cockpit regional briefing.** `/api/regional-brief` rounds aircraft coordinates into 0.1° cache cells, caches results for five minutes, and serializes Nominatim calls at no more than one request per second. Google News RSS is queried with the resolved locality/region first; GDELT is used only when that RSS query fails or is empty. Google's published Google News terms restrict that source to personal, noncommercial use, so commercial deployments must disable/replace it or obtain separate permission; GDELT permits commercial dataset use with citation. The Data attribution popover identifies the active headline sources; article links retain publisher attribution. Headlines are location-query matches, not verified incidents, risk rankings, or evidence that a location is safe. Empty, partial, stale, and unavailable source states remain distinct. Open-Meteo supplies current conditions independently of the news source. `WX OFF` disables cockpit weather rendering only; the Local Info briefing still fetches its source-backed weather values and displays the required linked Open-Meteo credit.
- **Dynamic weather presentation.** While cockpit mode is active, `/api/weather-effects` requests current Open-Meteo observations for the aircraft/camera location, rounds coordinates into 0.1° cache cells, caches results for five minutes, and may retain a stale observation for up to 30 minutes during a transient outage. WMO condition code selects the visual family; observed cloud cover, precipitation, visibility, wind speed, and wind direction bound its strength and motion. Missing or expired weather renders no synthetic atmospheric effect, and normal globe view never renders the weather overlay.

---

## Bundled snapshots (committed under `src/data/local_data/`)

Static datasets shipped in the repo for an out-of-the-box experience. **None are MIT** — each keeps its own license (see the carve-out in [LICENSE](LICENSE)). Each folder also has its own provenance README.

| Dataset | Folder | License | Commercial use? | Attribution |
|---------|--------|---------|-----------------|-------------|
| **Datacenters** (~4.3K) | `datacenters/` | **ODbL 1.0** (OpenStreetMap extract) | ✅ (attribution + share-alike on data) | "© OpenStreetMap contributors" |
| **Dams** (704) | `dams/` | **ODbL 1.0** (OpenInfraMap / OSM extract) | ✅ (attribution + share-alike on data) | "© OpenStreetMap contributors" (+ Open Infrastructure Map) |
| **TeleGeography Submarine Cable Map** (712 cables + 1,917 landing points) | `telegeography_submarine_cables/` | **CC BY-NC-SA 3.0** | ❌ **NonCommercial — remove for commercial use** | "© TeleGeography — submarinecablemap.com" |
| **Natural Earth physical regions** (1,046 land + 292 marine named polygons) | `natural_earth/` | **Public domain** | ✅ (no restrictions) | "Made with Natural Earth" (courtesy credit — not legally required) |
| **Capitals and main cities** (195 countries, 34 Indonesian provinces, 7 islands; 34 KB) | `capitals/` | **Public domain** (Natural Earth) | ✅ (no restrictions) | "Made with Natural Earth" (courtesy credit — not legally required) |
| **DataSF Analysis Neighborhoods** (41 SF neighborhood polygons) | `neighborhoods/` | **PDDL 1.0** (public domain) | ✅ (no restrictions) | "City & County of San Francisco — DataSF" (courtesy — not legally required) |

### Common-password list (`src/auth/commonPasswords.data.mjs`)

10,000 most common passwords (lowercased, deduplicated; 83 KB), used only for the NIST SP 800-63B "commonly used passwords" check at password creation (`src/auth/commonPasswords.mjs`). Source: SecLists `Passwords/Common-Credentials/10k-most-common.txt` (https://github.com/danielmiessler/SecLists), **MIT**, Copyright (c) 2018 Daniel Miessler — commercial use allowed with the copyright and licence notice kept. Unlike the datasets above, this one is MIT.

### ⚠️ TeleGeography is bundled but NonCommercial

The submarine-cable GeoJSON is **CC BY-NC-SA 3.0** (Attribution-**NonCommercial**-**ShareAlike**). It is bundled so the cables layer works out of the box, but it is **not covered by this project's MIT license**. CC BY-NC-SA permits redistribution with attribution and share-alike — which is exactly how it ships here — but the **NonCommercial** clause means:

> If you use EagleEye View commercially, delete `src/data/local_data/telegeography_submarine_cables/` (or obtain a commercial license from TeleGeography). It is one self-contained folder; the rest of the app runs without it.

The richer structured dataset is licensed separately/commercially by TeleGeography.

### ODbL share-alike (datacenters, dams)

The OSM-derived datasets are under the **Open Database License**. ODbL's share-alike applies to the **data / derived database, not this MIT-licensed code** — the two coexist (exactly how Open Infrastructure Map ships: MIT software + ODbL data). If you publicly distribute a *modified* version of these databases, you must offer it under ODbL. Keep the "© OpenStreetMap contributors" notice (link: https://www.openstreetmap.org/copyright).

### NASA FIRMS acknowledgement

> We acknowledge the use of data and/or imagery from NASA's Fire Information for Resource Management System (FIRMS) (https://earthdata.nasa.gov/firms), part of NASA's Earth Observing System Data and Information System (EOSDIS).

FIRMS active fires are **fetched live at runtime** (CC0 / U.S. public domain data): the
`/api/firms` server-side proxy merges the three VIIRS NRT sources (NOAA-20, NOAA-21,
Suomi-NPP) clamped to the trailing 24 h, cached 30 min to respect the shared MAP_KEY
transaction quota. Requires a free `FIRMS_MAP_KEY`
(https://firms.modaps.eosdis.nasa.gov/api/map_key/); the layer is empty without it.
The former bundled 2026-05-25 snapshot was removed 2026-07-16.

### Natural Earth physical regions (`natural_earth/`)

Curated from the **Natural Earth 10m physical vectors** (https://www.naturalearthdata.com/ —
fetched from the canonical `nvkelso/natural-earth-vector` GitHub repo, commit
`ca96624a56bd078437bca8184e78163e5039ad19`, 2026-07-28): `ne_10m_geography_regions_polys`
(mountain ranges, deserts, plateaus, peninsulas, islands, …) → `regions.json` and
`ne_10m_geography_marine_polys` (seas, gulfs, straits, bays) → `marine.json`. They back the
voice-annotation resolver's named-natural-region lookup (`src/data/naturalEarthRegions.js`),
so "outline the Alps" draws the real range polygon offline.

Curation (provenance in each file's `meta` header): named features only, outer rings only,
Douglas-Peucker simplified at ~0.01° with coordinates rounded to 3 decimals, sub-20 km²
MultiPolygon crumbs and zero-area sliver artifacts dropped (7.3 MB source → 2.5 MB pack).

Natural Earth is **public domain** (no permission needed, no attribution legally required —
https://www.naturalearthdata.com/about/terms-of-use/). We credit anyway: "Made with Natural
Earth". Registration in the in-app `dataCredits.js` attribution list ships with the resolver
wiring (see below).

### Capitals and main cities (`capitals/capitals.json`)

The point a country, province or island search centres on (`src/placeCapitals.js`). Built from **Natural Earth 10m populated
places (simple)**, `ne_10m_populated_places_simple.geojson`, from the canonical `nvkelso/natural-earth-vector` repo at commit
`ca96624a56bd078437bca8184e78163e5039ad19`, downloaded 2026-12-09:
`https://raw.githubusercontent.com/nvkelso/natural-earth-vector/ca96624a56bd078437bca8184e78163e5039ad19/geojson/ne_10m_populated_places_simple.geojson`.
Countries use `featurecla` "Admin-0 capital"; Indonesian provinces use the province capital looked up by name; islands are a
hand-chosen city per island (`curated: true`). Every coordinate is read from that file (rounded to 4 decimals); only names,
aliases and which city stands for a place are hand-written (`scripts/placeCapitalsSpec.mjs`). **Public domain**
(https://www.naturalearthdata.com/about/terms-of-use/); no attribution required, credited as a courtesy. The 2026-12-09 cut
carries older city names (Nur-Sultan is renamed Astana in the table). Regenerate with:

```bash
curl -sfL -o /tmp/gev-ne/ne_10m_populated_places_simple.geojson https://raw.githubusercontent.com/nvkelso/natural-earth-vector/ca96624a56bd078437bca8184e78163e5039ad19/geojson/ne_10m_populated_places_simple.geojson
node scripts/build-place-capitals.mjs /tmp/gev-ne/ne_10m_populated_places_simple.geojson src/data/local_data/capitals/capitals.json 2026-12-09
```

### Landing hero land mask (`src/landing/hero-globe.landData.js`)

A 720x360 (0.5°) 1-bit equirectangular land mask, run-length encoded (about 8.7 KB), generated from **Natural Earth 110m land**
(`ne_110m_land.geojson`, `nvkelso/natural-earth-vector` commit `ca96624a56bd078437bca8184e78163e5039ad19`). It only decides which
dots of the landing hero globe are land. **Public domain** (https://www.naturalearthdata.com/about/terms-of-use/); no attribution
required. Regenerate with:

```bash
curl -sfL -o /tmp/ne_110m_land.geojson https://raw.githubusercontent.com/nvkelso/natural-earth-vector/ca96624a56bd078437bca8184e78163e5039ad19/geojson/ne_110m_land.geojson
node scripts/gen-landing-land-mask.mjs /tmp/ne_110m_land.geojson > src/landing/hero-globe.landData.js
```

### DataSF Analysis Neighborhoods (`neighborhoods/`)

`neighborhoods/san-francisco.json` bundles the City & County of San Francisco's official
**"Analysis Neighborhoods"** dataset (41 neighborhood polygons; DataSF dataset `j2bu-swwd`,
catalog map view
[`p5b7-5n3h`](https://data.sfgov.org/Geographic-Locations-and-Boundaries/Analysis-Neighborhoods-Map/p5b7-5n3h)).
It backs the voice-annotation resolver's offline neighborhood-boundary lookup
(`src/data/neighborhoodPolygons.js`), so "outline Chinatown" draws the city's real
boundary polygon with no network dependency.

The dataset is licensed **PDDL 1.0** (Open Data Commons Public Domain Dedication and
License — public domain; the DataSF metadata declares `licenseId: "PDDL"`). No attribution
is legally required; we note the source here and in the folder's `SOURCE.md`, which records
the retrieval date (2026-07-30), exact download URL, license evidence, and the
deterministic transform (`scripts/build-sf-neighborhoods.mjs`: `nhood` → `name`, ~2 m
Douglas-Peucker simplification, 6-decimal rounding).

---

## In-app attribution

The required Google Maps / Cesium credit renders on the on-globe credit line (`#cesium-credits`, bottom-left) and must stay visible — including in clean-view and recording modes (the whole line, logo + "Google Maps" + the "Data attribution" link, stays on screen; only the GEV panels/HUD fade). The layer-specific credits (adsb.lol, TeleGeography, OSM datacenters/dams/roads, NASA FIRMS, CelesTrak, USGS, City of Austin, GBFS, Radio Browser, OpenSky, AISStream) are registered into the expandable **"Data attribution"** popover on that credit line via `viewer.creditDisplay.addStaticCredit(new Cesium.Credit(html, /* showOnScreen */ false))` — see `src/data/dataCredits.js`. When you add a new data source, add its license and attribution to this file **and** append an entry to `DATA_CREDITS` in `src/data/dataCredits.js` so it surfaces in the app.
