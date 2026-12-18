# Design Decisions & Rationale Log

This file is the historical WHY behind non-obvious thresholds, algorithms,
and behaviors in EagleEye View — read it when you need to know why a value
or design is what it is. For what the system currently does, read
`docs/CURRENT-STATE.md` instead; that file is present-tense only and does
not carry this kind of dated narrative.

## 2026-12-18 — No name label on any opened CCTV screen (owner decision)

An opened screen shows no name label in any state; this overrides the earlier exception that kept the label for the loading / error / stalled placeholder (`liveFrames` gating removed).

## 2026-12-17 — CCTV video screen orientation depends on the view mode (owner decision)

**Why.** The monitor plane was oriented once from the camera's own heading/pitch (`planeOrientationFor`, static), so after the 2D/3D toggle or a map rotation it showed edge-on or skewed. A pose of only yaw + tilt (no roll) per mode keeps it readable: 2D = flat card facing the viewer, 3D = vertical and facing the camera heading. The pose is eased (exponential, ~300 ms) instead of snapped, and clamped per frame, so no jitter.

**Exception.** While calibrating the screen keeps the camera's calibrated world pose, because CAL aligns the frustum cap to the real scene and a following screen would hide that alignment. Cost: in follow mode the plane no longer matches the frustum cap's corners exactly. Icons stay unchanged.

## 2026-12-14 — Visual panel: pin removed, panels stay open until closed (owner decision)

**Why.** The owner judged the pin unnecessary: rail panels open on click and stay until closed, so the Visual panel follows suit with an X button and no mouse-away auto-dismiss. Pinning remains only on the Location tray.

## 2026-12-14 — CCTV cluster pins show the count only (owner decision)

**Why.** A region-name label (most frequent group among members) was tried and dropped: it still read as a claim about the pin. The owner chose count-only over a region name; singletons keep the camera name.

## 2026-12-11 — Local .geojsonl assets use new URL(), not ?url imports

**Why.** Vite 6.4.3 serves an `?import&url` request as a JS module only when the importer is already in `safeModulePaths` (filled once `localLayers.js` is transformed). If the browser asked for the asset first, the transform middleware fell through and sirv sent the raw file with an empty MIME, so Dams/Datacenters intermittently failed to load. `new URL('./x.geojsonl', import.meta.url).href` is not a module import, so no ordering dependency; build still emits hashed assets.

## 2026-12-11 — Rail hidden in Cockpit; CONTACT / LIVE SIGNALS are an accordion (owner decision)

**Why.** Cockpit is a focused mode: the left shell rail and its panels competed with the visor, and the left-lane repositioning below needed a growing set of exemptions. The two side docks also sat at opposite lower corners, far from the cards that open them.

**Decision.** `#shell-rail` and `#right-context-rail` are `display: none` in Cockpit (desktop and phones), so the Context exemption in `closeOtherRailPanels` and the right-rail-to-left-lane CSS are removed (this supersedes the entry below on those two points). Entry already collapses every rail panel and exit restores the snapshot. Each dock is the next flex sibling of its card in `#cockpit-dock-cards`, so the open dock sits right under its card and the other card slides down, with no JS offsets; one open at a time stays in `cockpitDockModel.js`. The right context rail is hidden too, since its panels are only reachable from the hidden rail and would land on the column.

**Cost.** A voice `set_panel_open` can still open a left-stack panel (Data Layers) in Cockpit; it is not blocked (voice untouched).

**2026-12-16 update (owner decision).** The earlier 260 px / 320 px accordion width rule (wider only while LIVE SIGNALS is open) is replaced by a single fixed 320 px width for CONTACT and LIVE SIGNALS, so both panels always match.

## 2026-12-11 — Cockpit rail panels open in the left lane; credit sits above the HUD

**Why.** Earlier Cockpit work hid `#scene-panel` and the whole `#right-context-rail` (Camera, View, Context) to avoid overlapping the right-hand briefing; the shell rail then showed six buttons of which four did nothing (the panels toggled, their containers were `display:none`). That hiding is reversed (see the 2026-12-10 zone-grid entry: CONTACT / LIVE SIGNALS now own the right edge).

**Decision.** Show all six panels, repositioned by CSS only: `src/theme/cockpitLayout.css` moves the right rail to `left: --cockpit-rail-safe-x` with the left stack's corridor, so no DOM moves between containers (simpler than reparenting nodes, which would fight `_cctvPanel.parentElement` checks in `uiPanelChrome.js`). The imagery credit (Google/Cesium ToS) is z-index 150 above the HUD (145), and the bottom-right readout stack rises above the status-bar band.

**Cost.** The rail's right-side layout JS (`--right-stack-safe-top`) is ignored in Cockpit; the left stack's safe top/bottom are used instead.
## 2026-12-11 — Place search is a Premium feature (reverses the keyless Nominatim fallback)

Owner decision. Commit 19d799781 let an account without `premium` keep searching through Nominatim. That fallback is
gone: `/api/nominatim/search` is gated `premium` (like `/api/google/*`), `selectGeocodeProvider` returns `none` without
the toggle, and the search boxes are disabled with a visible reason. The server gate is the guard; the client lock only
avoids refused calls. Left alone on purpose: preset cities and curated POIs (no geocoder), the regional brief and the
military-installations lookups (`regionalProxyHandlers.mjs` calls Nominatim server-side behind their own `layers` gate,
so the user never searches a place), and admins (they hold every capability).
## 2026-12-11 — Common passwords are blocked with a bundled local list, not HIBP

NIST SP 800-63B asks verifiers to refuse commonly used passwords. We check a bundled 10k list (SecLists, MIT; `src/auth/commonPasswords.data.mjs`) instead of the Have I Been Pwned range API: no network call at password creation (works offline, in the single-file binary and behind a firewall), no third-party dependency on a login path, and nothing about a password leaves the server. The cost is coverage: 10k entries catch the passwords attackers try first, not every breached one. Matching is case-insensitive and also strips trailing digits/symbols ("Password2024!" is rejected); leet-speak substitutions are not detected. The 83 KB list ships in the browser bundle too, so the live checklist row "Not a commonly used password" updates as you type, the same function as the server's, with no extra request. The server is authoritative (`validatePassword` reason `too_common`).

## 2026-12-10 — Phase 5 host-source allocation budget raised to 140,000 B/frame

The "steady moving-source frames stay in budget with final Phase 5 host sources
live" workload in `src/overlays/worldOverlayAllocation.test.mjs` had budgets of
132,000 B/frame and 225 B/candidate/frame. CI Node 24.14.0 on ubuntu measures a
stable median of 135,338 B/frame (229 B/candidate) in runs 45537368932,
47263905094 and 48469197393, ~2.5% above the original local calibration. Only
this workload moved, to 140,000 and 240 (~3.4% headroom); other budgets are
unchanged. Not a regression: the figure is identical across runs.

## 2026-12-10 — Cockpit HUD: one zone grid, exit moves to top-right

Decision: the Cockpit HUD was a set of per-owner insets (`4vw`, `3vw`, `22px`), so the left docks and chip sat under the shell rail
(left 12 px, 52 px wide, z-index 119 in `src/theme/shell.css`), which blocked clicks, and the top-left card, vision navigator, REC/ORB and
the exit row overlapped. Every zone now derives from shared variables (`--cockpit-rail-safe-x`, `--cockpit-edge-x`, `--cockpit-edge-top`,
`--cockpit-dock-br-h`), and `src/cockpitHudZones.js` asserts that no two zones intersect at 1366x768, 1512x790 and 1920x1080.
This reverses the earlier owner-approved bottom-center RESET/EXIT row: bottom-center collided with the heading tape and the lifted
bottom corners, while the top-right line is free in Cockpit (the shell's Admin/Sign out and camera-angle chrome are hidden there, and
the shell top bar keeps 300 px clear). REC/ORB is hidden in Cockpit because the speed and heading instruments show the same facts
(owner-approved). Collapsed docks are 36 px edge tabs so the lower lane stays open for the view.

## 2026-12-09 — A new area is a first load: `stats.viewLoading`

Decision: `refresh` meant "the layer ever had data", so Traffic (which keeps `count`/`lastUpdate` while ON) classified a fetch for a
new area as a periodic refresh and fell to the old chips. Layers now report `stats.viewLoading` (loading data for a view with
no data yet); `normalizeLayerLoading` treats it as an overlay load, not `refresh`. Traffic sets it only when neither major nor full
roads are cached for the view, so cache hits stay silent. The "Syncing LIVE traffic flow" chip is kept only for periodic sync (owner decision).
## 2026-12-09 — Space Missions: selecting one dims the others instead of hiding them

Selection used to hide every other mission, which lost spatial context and left no visible way back (the user had to toggle
the layer). Now the other launch markers stay as 3 px, 40% opacity dots; only the selected mission keeps its labels, orbit,
trajectory and recovery paths and a larger marker. Esc, a click on empty map (no entity under the cursor; photoreal tile
features have no entity id) and the existing panel buttons clear the selection. Full isolation was not kept as an option:
nothing asked for it and the dimmed dots cost nothing. Rules live in `src/data/rocketLaunchesDim.js` as pure functions.

## 2026-12-09 — CCTV pins are proximity clusters at every altitude

**Symptom.** The pin "Kabupaten Nganjuk +3" counted 325 cameras; its click flew to the group box capped at 3,800 m, under the
4,500 m pin altitude, so one camera was visible and 324 sat off screen. Dense areas also showed many overlapping icons.
**Cause.** Two levels only (group pins above 4,500 m, every icon below) and a click target clamped to 600-3,800 m.
**Decision.** Cluster cameras in screen space (70 px) at all altitudes; show individual icons only when at most 80 cameras are
in view or the camera is under 1,500 m. A click flies to the highest altitude, at most 70% of the current one, where the
cluster's cameras form at least two sub-clusters.
**Why these values.** 70 px is a pin (24-38 px) plus a gap, so neighbours never overlap. 80 icons is about what the map reads
as individual cameras and what the billboard/overlay budget handled before pins existed; above it, pins. 1,500 m is the
height where one block holds only a few cameras. Exit thresholds (100 cameras, 1,800 m) form a band so panning at the edge
does not flicker. 0.7 per click guarantees descent; the loop ends because cameras with the same coordinates never split and
stop at the 600 m floor, which is inside icon range.
**Kept on purpose.** Leader-based greedy clustering over single-linkage: single-linkage chains a whole road into one blob.
The previous leaders go first so pin identity survives a pan. Child counts equal the parent's only inside the cluster's own
cameras; at the target view a neighbouring cluster's camera can join a child, which is what the screen shows.

## 2026-12-08 — Rail panels: every one is exclusive, the palette tray included

**Symptom.** The palette tray (styles + Map Source) opened on top of an open panel, and choosing a style opened View over it.
**Causes.** The exclusivity lived in the rail click handler only (five panels, `railPlan.js`), so the tray, voice, CCTV,
Radio and the first-run launcher bypassed it; `_revealStyleParameters` called `setPanelCollapsed('pp-toggles', false)`.
**Decision (owner, rule "a").** All six rail panels are mutually exclusive, enforced inside `setPanelCollapsed` so no opener
can skip it. This supersedes the older exception that Context and Layer data must not close each other (the open Radio
task): opening Context now replaces Layer data. Style selection opens nothing; the sliders stay in View.
**Kept on purpose.** A pinned tray (pin means keep open), Cockpit's context strip and share-link restores are not closed.

## 2026-12-09 — Country, province and island searches centre on the capital or main city

**Symptom.** After the extent framing (2026-12-08) the height was right, but a large place was still centred on its box
centre, which is often sea or mountains: Jawa Timur landed on the south coast at 150 km.
**Decision.** Keep `planPlaceFraming` as is (altitude, pitch, heading) and move only the centre to a recognisable city
(`src/placeCapitals.js`, table `src/data/local_data/capitals/capitals.json`, 34 KB).
- **Why a table, not the geocoder.** Nominatim returns the place's own point, not its capital, and a second request per search
  would add latency and a rate-limit cost. Natural Earth populated places are public domain and already a data source here.
- **Coverage.** Countries: the file's `Admin-0 capital`. Indonesian provinces: the province capital by name (the file marks only
  27 as `Admin-1 capital`; Surabaya is one, but it also marks Sumenep and Tuban for Jawa Timur, so the city is chosen by name,
  not by feature class). Other countries have no province data, so Texas keeps the box centre. Four provinces (Kalimantan
  Utara, Sulawesi Barat, Maluku Utara, Papua Pegunungan) have no capital in the file and are left out rather than given
  coordinates from memory.
- **Islands are curated.** An island has no capital, so each entry is a hand-made choice of one city (largest on the island),
  marked `curated: true`; coordinates still come from the file. Left out for lack of one defensible city: Kalimantan/Borneo,
  Timor (two countries), Sumbawa, Halmahera, Seram, Madura. Papua matches only a result reporting country `id`.
- **Several capitals.** Where the file lists several `Admin-0 capital`s, `COUNTRY_PICKS` in `scripts/placeCapitalsSpec.mjs`
  decides (South Africa: Pretoria, Bolivia: La Paz, Ivory Coast: Yamoussoukro, Myanmar: Naypyidaw). Otherwise the file's own
  choice stands (Netherlands Amsterdam, Malaysia Kuala Lumpur, Tanzania Dar es Salaam). The camera lands on a recognisable city,
  so this is the "capital or main city" rule, not a statement about the seat of government.
- **Indonesia.** Jakarta. Nusantara is not in Natural Earth and does not yet host the government in full; add it by hand if
  and when it does.
- **The guard.** A matched city is used only when it lies on the place the result describes: inside the result's box padded
  by 5% when the box is trusted; otherwise (antimeridian, overseas territories) within the framed extent of the result's own
  point. This stops a name collision or a far-flung territory box from sending the camera somewhere unrelated. Cost: Russia
  fails it (Moscow is far from the Siberian point at the 4,500 km fallback) and keeps today's centre.
- **Matching.** By `country_code` first for countries, then by normalised name and aliases; two entries matching the same name
  is ambiguous and matches nothing. "Kepulauan" and "Islands" are not filler words, so Kepulauan Riau stays distinct from Riau.
- **Logging.** One fixed `resolveReason`, `centred-on-capital` (allowlisted in `actionPolicyTable.js`). It replaces the Places
  recovery reason for that search (usually `places-recovery-no-hit`); a city name is never logged.
- **Not bundled-redistribution-restricted.** Natural Earth is public domain; provenance in `DATA_SOURCES.md`.

## 2026-12-08 — Place framing: the extent of the place sets the camera height

**Symptom.** Flying to Sulawesi ended at ~1.4 km altitude over unreadable terrain; the same for most large places.
**Causes (measured, `src/geocodeProvider.js`, `src/locations.js`, `src/voice/gevActionsLocation.js`).**
(1) Nominatim `place_rank` 17-24 mapped to `neighborhood`, and rank 17 is `place=island`, so islands became
`neighborhood-close` and ignored their box (250 m, pitch -25); seas, continents, peaks and lakes also ended at 250 m.
(2) The mapper read `class` but `format=jsonv2` returns `category`, so the highway/leisure/natural branches never fired
(the unit test used the old `class` fixture). (3) Voice rejected a geocode more than 30 km from the model's coordinates;
a large place's centroid is 40-700 km from the geocoder's anchor, so the flight fell back to 250 m even with
`viewMode: overview`. (4) Countries with an antimeridian-crossing or far-flung box framed the planet (New Zealand's box is
30,263 km wide, 13.9 Mm). (5) The 0.15 off-centre gate was calibrated on Google viewports; Nominatim boxes include sea, so
Sulawesi Selatan (0.17) collapsed to a 40 km box. (6) With no `globe.getHeight` (Google 3D tiles) `flyToLandmark` put the
target at 0 m where the ground was ~1,441 m.

**Decision.** Frame by extent (`src/placeFraming.js`, one named table, pure, tested on real responses):

| Kind | Floor | Cap | Default (no box) | Look |
|---|---|---|---|---|
| ocean-continent | 8,000 km | 14,000 km | 10,000 km | down |
| country | 800 km | 9,000 km | 4,500 km | down |
| region (island, sea, state) | 150 km | 3,000 km | 600 km | down |
| locality | 15 km | 150 km | 40 km | down |
| district | 3 km | 15 km | 8 km | -50° |
| natural | 3 km | 40 km | 12 km | -40° |
| poi | 300 m | 1 km | 400 m | -35° |

- **1.5 x the diagonal.** Measured 1.1-1.7x for a 16:9 screen by the investigation; 1.5 keeps the box inside the frame with
  margin without a viewer-size dependency (the module is pure and runs before the camera exists).
- **Sea is a region, continent and ocean are not.** A sea is hundreds of km across; the 8,000 km floor would show half the
  planet for the Java Sea.
- **Untrusted boxes.** Longitude span over 180° (antimeridian), diagonal over the kind's cap (Norway's Bouvet Island, France's
  Réunion, a mountain range) or, for a box over 300 km, an anchor more than 30% of the diagonal from the centre. The extent
  is then estimated from the latitude span with an assumed 1.2 aspect and never exceeds the kind's fallback (country
  4,500 km), centred on the result's point. Alternatives rejected: trusting the box and capping it (France and Norway
  still 9,000 km, half the planet) and a global country-size table (a second data source to maintain). Cost: Russia and
  Australia (an oversized box) get 4,500 km instead of their ~9,000 km cap, and Chile (Easter Island) stays 8,753 km.
- **The old gate becomes a threshold in the table.** The 0.15 ratio sits between Nominatim provinces (Sulawesi Tengah 0.16,
  Jawa Barat 0.17) and prefectures with far islands (Tokyo 0.40, Hawaii 0.46); 0.30 separates them. It is used only for Nominatim
  results; Google keeps `placeFramingViewport`.
- **Voice rule.** Accept the geocode within `max(30 km, 0.25 x extent)` of the model's coordinates, or with the coordinates
  inside the padded box (10% each side; only offered when the box is trusted). Sulawesi (78 km, extent 1,100 km) and Papua
  (inside Indonesia's box) pass; a small namesake 60 km away still fails. An unconfirmed overview falls back to 50 km straight
  down (`overview-coordinate`), never 250 m. `resolvedBy`/`resolveReason` keep their existing values.
- **Arrival clearance.** The ground height now falls back to the shared ground-floor cache (`cachedGroundFloor`; the
  `/api/terrain/heights` proxy), awaited at most 1.2 s, and `minClearanceM` (200 m) lengthens the range of a camera that would be
  lower. No new terrain service. When the sample does not arrive in time the ground is the caller's elevation (0 m).

**Result (camera altitude, before -> after, Bali viewbox, Nominatim, 2026-12-08).**
Sulawesi 250 m -> 1,650 km; Kalimantan 250 m -> 2,557 km; Sumatra 250 m -> 2,658 km; Java 250 m -> 1,630 km; Bali 250 m -> 249 km;
Flores 250 m -> 553 km; New Zealand 13,881 -> 4,500 km; Norway 14,008 -> 4,500 km; France 13,951 -> 4,500 km; USA 13,179 -> 4,500 km;
Australia 9,835 -> 4,500 km; Japan 5,293 -> 6,131 km; Indonesia 4,513 -> 8,249 km; Texas 2,247 -> 2,587 km; Aceh 1,008 -> 1,035 km;
Sulawesi Selatan 78 -> 1,416 km; Sulawesi Tengah 78 -> 1,340 km; Jawa Barat 78 -> 833 km; Makassar 61 -> 89 km; Ubud 38 -> 23 km;
Singaraja 32 -> 26 km; Danau Toba 250 m -> 40 km; Himalayas 250 m -> 3,000 km (the `place=region` hit; the natural hit
gives 40 km); Mount Everest 250 m -> 12 km; Java Sea 250 m -> 600 km; Eiffel Tower 250 m -> 400 m.

## 2026-12-08 — Place search: the name decides, the view only breaks ties

**Context.** The 2026-11-14 rule (a clearly more important unbiased city beats the view-biased hit) only covered cities
(`place_rank` ≤ 16) and asked Nominatim for one hit. From a Bali view the biased top hit was still a namesake: "Lombok" a
street (Jalan Pulau Lombok), "Mentawai" a shop, "Nusa Penida" a ferry terminal, "Monas" a bakso cafe, "Pulau Sulawesi" a
road, "Zürich" an insurance office (importance 0.50 against 0.75, a ratio of 1.5, below the 3x bar). Islands are rank 17, so
they could never win.

**Decision.**
- Ask for 5 candidates, with `namedetails` and `accept-language=en` (the UI language is English; the proxy owns both).
- A hit whose NAME equals the query (case, diacritics and filler words like `pulau`/`kota`/`island` ignored, aliases from
  `namedetails` counted) is a different kind of evidence than a hit that merely contains the words. Name match comes first;
  importance and rank only arbitrate inside the group of equal names. This is why "Zürich" no longer needs a big ratio:
  "Asuransi Zurich" is not named Zurich.
- Islands, archipelagos, regions, states, countries and continents count as major places. Their `place_rank` (17-22 for
  islands and regions) says little about how much a person means them, and a village or street of the same name is the
  namesake. Within equal names they outrank a village, hamlet or street/POI even when the village has the higher
  importance (the Wisconsin village "Scandinavia", 0.38, against the region, 0.16).
- The view bias (the order of the biased hits) stays a tie-breaker: with equal names, equal kinds and no 3x gap the first,
  view-biased hit wins, so "Capitol" in Austin is the Austin one and "Sixth Street" is the one on screen. It stays
  unbounded so a real match outside the view is never excluded.
- A query with leading/trailing filler words also runs without them ("Pulau Sulawesi" finds the island next to the islet of
  that name in a theme park; "the New Zealand" finds the country, not the pub). Cost: at most one extra throttled request,
  only for such queries.

**Failure is not absence.** `forwardGeocode` used to return `null` for a non-OK proxy answer, so a 502 or 429 read as
"Location not found". It now throws a typed `GeocodeUpstreamError`; `null` means the search ran and found nothing.

**Reset-button overlap.** The 2D/3D pill was fixed at `right: 150px`, sized for a nav of 3 buttons. The account chrome adds
Admin and Sign out to the same nav, so the pill covered the reset button. Moving the pill into the nav would let its
`button` rules (36 px circles) hit the pill, so instead `right` is computed from `--top-actions-count`, which a
`MutationObserver` keeps equal to the nav's button count.

## 2026-12-07 — Loading overlay: blocking, with an escape hatch, for first loads only

**Context.** The top-centre chip ("LOADING LIVE DATA") and the per-row "Loading" word were easy to miss, so users did not
realise data was still arriving and read the empty map as broken. The owner asked for an indicator that blocks the view.

**Decision.** A scrim plus centred card (`#loading-overlay`) blocks the map, but it sits under the shell controls and always
has a way out: "Continue in background", Esc, and an automatic collapse to a non-blocking corner card after 15 s. Blocking
makes the wait unmissable; the escape hatches keep it from holding a user hostage when a source is slow (the OSM queue alone
can take about 45 s) and keep the layer toggles reachable to turn a slow layer off.

**Values.** 600 ms before it appears (cache hits and quick toggles settle under it, so they never flash); 500 ms minimum
visible (a card that vanishes instantly reads as a glitch); 15 s until it collapses (long enough to read and wait out a
normal load, short enough that a stuck source stops covering the map).

**Refreshes do not trigger it.** A layer that already has data and polls again is not "loading" to the user: the map is
already usable and the data merely updates. A blocking card every poll would be unbearable, so only first loads (no accepted
data, or `lifecycleState === 'enabling'`) count; the chip still reports refreshes. Dismissal lasts for the batch and resets
once every layer is idle, so the next batch shows it again.

**One source of truth.** The overlay reuses `aggregateLayerLoading` and the traffic queue copy rather than tracking layers
itself, so it never disagrees with the layer status.

### Follow-ups (same day)

**Re-enable counts as a wait (root cause).** `normalizeLayerLoading` classifies a loading layer as a refresh when it has
`count > 0` or a `lastUpdate`. Layers keep both across a disable (traffic only clears them in `destroy`), so after the
second switch-on settled from `enabling` to `enabled`, its fetch read as a refresh and was dropped; only the very first
load, with empty stats, was shown. The model now remembers which layers were switched on since they last settled
(`trackSwitchedOn`) and counts those while loading, unless the layer reports `stats.refreshing` (revalidating data it
already shows). Periodic polls never enter that set, so a refresh still never counts. Cache hits stay quiet through the
600 ms delay.

**The compact card stays after dismissal.** With the top chip gone, "Continue in background" would have left no sign that
data is still arriving, the original complaint. Dismissal now drops only the scrim; the compact card (same one as after
15 s) stays until the loads finish, and its close button hides it for that batch.

**The top chip no longer announces first loads.** The overlay carries the same information, so a second pill saying
"LOADING LIVE DATA" (and the traffic chip's "queued at the OSM map server") was noise. The status line stays for refreshes
("UPDATING LIVE DATA"), turn-off, failures and notices, which the overlay does not cover. The queue note lives in the
overlay rows only.

**Z-order: scrim 90, card 500.** One element cannot be both under the panels and over them, so the wrapper is
`display: contents` and the scrim is its `::before`. The scrim stays under the shell (status bar 95, rail 119, top bar 120,
dock 145, panels 147-151) so a slow layer can be switched off; the card sits above every other value in the stylesheets
(next highest 310) and below only the splash (1000), during which it is never shown. The card stays centred rather than
offset by the open panel's width: offsetting needs live panel measurements for little gain, since a 360 px centred card
rarely reaches a left panel on desktop.

## 2026-12-07 — CCTV callouts: greedy skip after the arbiter, opt-in per source

**Context.** Dense toll corridors drew tens of CCTV callouts on top of each other. The label arbiter does reject
overlapping corners (`labelArbiter.js` `overlaps`, 4 px), so the gap was elsewhere: (1) incumbents are re-seated with
`attempt(candidate, true)`, which allows an overlapping corner so a visible cohort is not replaced; (2) the solve is throttled
and rectangles are re-projected every frame, so two labels that were clear at solve time drift into each other.

**Decision.** A pass on the final render entries (`detectionLabelDeclutter.js`) keeps the first of any overlapping pair and skips
the rest. Skip, not displace: moving a label needs a second search and leader lines, and the marker still carries the
information (hover/click, counts), so dropping loses nothing. It works on painted rectangles, so it fixes both causes without
touching the arbiter every layer shares.

**Stability.** Order is selected, semantic priority, last frame's winners, nearest to center, key; plus rectangles snapped
outward to 4 px. Incumbency is the cheapest sound damper: it needs one reused Set and makes a winner keep its place while a
challenger drifts a few pixels closer, which a pure nearest-first order would flip every frame. Hysteresis timers or a
lattice alone cost more state or still flip at lattice edges.

**Opt-in per source** (`avoidLabelOverlap` on the detectable object). Aircraft, vessels and satellites were tuned against the
arbiter's own behaviour and their callouts are tracked identities; hiding any of them would change shipped behaviour. Their
labels are only treated as fixed obstacles. Another layer opts in with one flag.

## 2026-12-02 — The splash no longer waits for the photorealistic tileset

**Context.** The owner asked for the map's first load to feel fast. Boot awaited
`loadPhotorealisticTileset()` before building the map stack, on every boot with
`CESIUM_ION_TOKEN` or a Google key. Measured with `bun run qa:boot-timing`
(dev server, n=5), the `photoreal` phase was 1.0–1.8 s of a 2.5 s (cold) /
4.4 s (reload) splash.

**Why it was safe to stop waiting.** 2026-10-05 already made the tileset
created-but-hidden: the boot basemap is a globe imagery stack (Bing with labels,
or keyless Esri), and a hidden tileset streams nothing. So nothing on screen at
splash-lift used the tileset; the await only made the photoreal chip available
from the first frame. Every consumer of the awaited result was moved to a
late-arrival path instead:

- the map-stack controller — gets the tileset through `attachGoogleTileset`;
  while the load is pending the photoreal stack counts as available and a switch
  to it waits for the load (so a scene recipe or a quick click on Google 3D still
  lands on it rather than toasting "unavailable");
- Cesium's ion token — was set as a side effect of the load; the Bing boot stack
  needs it, so `applyIonAccessToken()` now runs before `activateBootStack()`;
- annotation draping (`enableCollision`) — applied when the tileset arrives;
- `window.__godsEyeView.tileset` (voice geocode context, QA harnesses) — a
  getter over the controller's tileset;
- the failure path (warning, globe shown) — runs when the load settles.

**Kept.** `DEFAULT_BOOT_STACK` / `PREFERRED_BOOT_STACK`, the coverage-gap
auto-fallback, `MIN_SPLASH_VISIBLE_MS = 250`, share-restore ordering (the
basemap is not part of the share contract, 2026-10-08).

**Not done.** No "Loading 3D tiles…" text: the map-stack status chip carries one
short stack label, and the photoreal chip already shows `...` while a switch
waits. The photoreal boot phase loses its `deliberate` label (it is no longer a
hold) and becomes a `background` row that is never counted as missing.

**Evidence** (`bun run qa:boot-timing -- --allow-dev`, dev server on one
machine, n=5 medians, before → after): cold splash 2,525.7 → 1,978.9 ms;
reload-with-hash splash 4,407.7 → 3,053.0 ms.

## 2026-12-07 — CCTV group badges: group by corridor/city, switch at 4,500 m with a 4,200 m return, merge neighbours

- **Why badges.** Seen from 20-150 km, ~3,100 icons are one blue mass and their text labels overlap. A label
  collision pass cannot fix a count that large; a bounded number of group badges can.
- **Why corridor and city.** The catalog has no road or region field, but toll cameras are named
  `Tol <Corridor> KM n+m`, which is how people refer to them; the rest carry `cityId`/`city`. A camera
  that matches neither falls to a 1 degree "Other" cell, so none is ever ungrouped. Keys are computed
  once at init, never per frame.
- **Why 4,500 m, 4,200 m.** 4,500 m is the existing detection "metro" boundary, so labels and badges
  change at the same height. The 300 m return band stops flicker while the camera hovers at the edge.
  A badge click lands at most 3,800 m, under the return altitude, so the badge always dissolves.
- **Why a pixel-merge.** From regional altitude neighbouring groups (e.g. several Jakarta corridors)
  would overlap again. A greedy largest-first pass on screen-space centres (110 px) folds them into one
  "+N more" badge; it runs on camera settle only.
- **Why LabelCollection.** It is a scene primitive like the icon collection, pickable by id, a few dozen
  items, no DOM or overlay-host plumbing. Trade-off: the hover caption grows in place rather than a tooltip.
- **Left alone.** The Action Log has no place label for `cctv.group_focus` because the policy allows
  `label` only for navigation and voice.

## 2026-12-07 — CCTV group markers become camera pins with a count (replaces the text badges above)

- **Why pins, not text.** A text badge is as wide as its name; at regional scale neighbours still overlapped
  and the map read as a wall of text. A pin has a fixed, small footprint, the camera glyph says what it is,
  and the count rides on it. Names move to hover, plus a name label for only the 6 largest groups when it
  clears every pin and label (`placeLabelsWithoutOverlap`, skip not move).
- **Why a data-URI SVG.** Drawing SVG to a canvas needs an async image load before the first frame; a Cesium
  billboard accepts the data URI and rasterises it itself, and the count text is part of the SVG. The
  artwork is our own, from the ISC lucide `map-pin` and `cctv` paths. Rasterised at the device pixel ratio
  (whole numbers, 1-3) so it stays crisp. Cached by (tier, count text, ratio), LRU 200: counts vary only
  per group, so the cache is small and cannot grow without bound.
- **Why the accent hue, darkened.** The layer's icon cyan (`#6be8ff`) is too light for a white glyph
  (about 1.5:1); `#1590b8` keeps the hue at 3.6:1, and a light ring separates the pin from imagery.
- **Why these tiers.** Under 10 / 10-49 / 50 and up: most city groups hold a handful of cameras, toll
  corridors tens, big cities hundreds. Three sizes (24 / 30 / 38 px) let the busy groups stand out
  without hiding the small ones; a merged pin spans several groups, so it is always large. Counts of 1,000
  and more show as "1.2k" so the chip stays narrow.
- **Why the anchor is a member camera.** A corridor is long and curved, so its centroid often sits off the
  road, in a field or the sea. The pin tip sits on the member nearest to the centroid (computed once when
  the index is built), so the pin always marks a place that has a camera. The click flight still uses the
  bounding box.
- **Merge distance unchanged.** 110 px is already wider than the largest pin image (65 px), so two kept
  pins never overlap and the constant did not need to grow.
- **Why hide the ambient cards.** In pin mode the icons are hidden but up to 40 thumbnail cards still
  floated over the map, which recreated the clutter pins remove. They are not published while the mode is
  on (`ambientCardsAllowed`, gated on `_badgeMode`) and come back when it ends; the selected camera keeps
  its own presentation.

## 2026-12-02 — CCTV: ready when the cameras in view are placed; batched floors; a catalog that never waits on a feed

Measured on a private dev server, headless SwiftShader, Denpasar view (3,106 cameras, 94 in the ready set):

| | before | after |
|---|---|---|
| CCTV toggle → chip cleared, first toggle | > 180 s (1,996/3,106 placed at 180 s) | 14.6 s (incl. 6.2 s catalog fetch + init) |
| CCTV toggle → chip cleared, second toggle | 129.8 s | 8.6 s |
| `/api/terrain/heights` requests, first toggle | 97 in the first 180 s (drain unfinished) | 17 at ready, 32 for the whole drain |
| catalog cold build | 10.7–11.0 s | 3.5 s (no disk copy) |
| catalog cold start with the disk copy | n/a | 0.22 s |
| catalog warm | 0.07–0.19 s | 0.07–0.08 s |

- **In-view readiness.** Readiness meant "every camera worldwide placed", at 4 per 120 ms. Now it is the active camera plus the
  cameras in the view rectangle or within 5 km of the camera, capped at 120 (~3.6 s of placement), or the 48 nearest for a world
  view. The per-frame budget is unchanged: it was set for weak GPUs (`qa-cctv-v2` drain-budget regression) and frame time was not
  re-measured here, so growing it is left for a measured change. Re-planning on `moveEnd` is throttled to 500 ms; a sort of ~3,100
  records costs a few ms. Background placement publishes no progress, because each notify republishes every camera.
- **Batch size 200.** It equals the terrain client's `CHUNK_SIZE` (URL-length safe), so one batch is one request; the route itself
  accepts 2,000 and was not changed. The 40-camera lookahead (~1.2 s of placement) lets floors land before their cameras are placed.
- **Feed timeout 3 s, breaker 1/5/15 min.** Caltrans failed after ~10.5 s on every build: undici's 10 s connect timeout against an
  unreachable host. 3 s to headers is plenty for a healthy list endpoint; the multi-MB body keeps 15 s. The breaker reuses
  `overpassBreaker.mjs` with its own state Map, keyed by host. Unlike Overpass, an HTTP status does not park a host: the host
  answered, and the four Caltrans districts share one host.
- **Disk copy.** `.gev-cache/cctv-catalog.json`, 0600, written atomically. Stale-while-revalidate on cold start and past the TTL,
  so no request waits for the feeds while any valid copy exists. The fingerprint hashes the `CCTV_*` settings (`CCTV_SOURCES_JSON`
  can hold URLs, so values are never stored) and the size+mtime of the source file and local pack. Current behavior:
  `docs/CURRENT-STATE.md` → "CCTV — source catalog cache and live open-data feeds" and the CCTV v2 bullet.

## 2026-12-01 — Voice destinations: a preset ID must agree with the request; rangeM needs an explicit flag (owner report)

Field report: "take me to Buleleng / Singaraja" flew to Denpasar. The Action Log showed every call carrying all seven arguments: the right query and coordinates, plus `locationId: "denpasar"` and `rangeM: 1000` with `viewMode: "overview"`. Root cause: the handler read `locationId` before the query and coordinates, the schema's closed enum had no "none", and the prompt said "Prefer known city IDs". The tools are sent without `strict`; the Responses API then normalizes a compatible schema to strict mode (every property required), which matches the always-seven-arguments log. Current behavior: `docs/CURRENT-STATE.md` → "Voice destinations".

- **Gate the ID instead of dropping it.** A preset still gives the hand-tuned city framing for "go to Surabaya", so the ID stays, but only when the query names that city, or (no query) when the coordinates are within 30 km of it, or when nothing else was given.
- **30 km, from the `viewBounds` centre.** `viewBounds` is the extent the city overview frames, so its centre is "the city" the user would land on (`pois[0]` is a landmark that can sit off-centre and is only the fallback). Most preset `viewBounds` have a half-diagonal under 30 km (Jakarta ~23 km, the Indonesian metros far less); only London and Dubai reach ~37-39 km at their corners. So a coordinate the model places for the city itself agrees, while neighbouring towns it should not swallow (Singaraja is ~65 km from Denpasar) do not. A query that disagrees wins even inside 30 km (Oakland is ~15 km from the SF centre).
- **Strict-valid schemas, not `strict: false`.** Sending `strict: false` would change all 28 tools at once. Making the two location tools already strict-valid (all required, optional fields nullable) gives the same behavior whichever mode the backend picks, and keeps the change local.
- **`rangeM` needs `userRequestedRange: true` and a non-overview `viewMode`.** The handler cannot see the user's words, and the model fills `rangeM` with a default when every field is required. A filler value cannot be recognized by value (1000 is also a real request), and dropping every range on city targets would break "Jakarta from 50 km". The explicit boolean is the model's own statement that the user named a distance; `overview` contradicts a fixed range, so it wins over the flag.
- **Coordinates stay ahead of the geocoder.** The gate does not change the order of the later branches; for a mismatched request with coordinates the result is the 250 m coordinate view, not the geocoded region frame. *Superseded by the follow-up below for requests that also name a place.*

### Follow-up (same day): whole-place framing, a stricter Places recovery, and a logged decision path

Field check after the fix: "Singaraja" resolved correctly but landed as a 250 m close-up, because the model also sends coordinates and the coordinate branch always frames close. Only the geocoder knows a place's extent (its viewport and whether it is a city, region or landmark). Current behavior: `docs/CURRENT-STATE.md` → "Voice destinations" and the `/api/google/text-search` note.

- **Geocode first, keep the coordinates as the check.** A query with coordinates (not `close`, no honored range) goes through `searchAndFlyTo`; the model's coordinates are then used only to verify it. **30 km**, the same radius as the preset gate: a city's geocode point and the point the model gives for that city are a few km apart, while a namesake elsewhere on the island (Singaraja ↔ Denpasar ~65 km) is well outside it. On disagreement the coordinates win, because the model had the user's context when it picked them and the geocoder only had a string. The check runs inside `searchAndFlyTo` (an `acceptDestination` callback) before any flight, so the camera never moves twice. A thrown or empty geocode also falls back to the coordinates, so a geocoder outage never turns a working voice request into a failure.
- **Places recovery accepts a matching place, not a business.** The recovery exists for "the Capitol" while viewing Austin (the geocoder picks Washington). Taking the top hit within 8 km let "Singaraja" with the camera on Denpasar become "Toko Singaraja" or "Jalan Singaraja". The name must contain the query's leading place words as whole tokens (a business named after a town still matches by name, so the TYPE check carries the weight), and the types must name a place, area or landmark with no business or address type. A bare `point_of_interest`/`establishment` is not enough: every shop has those. All of the up to 5 hits are checked in ranking order, so a locality ranked below a shop still wins. The annotation resolver's own near-view recovery is unchanged.
- **`resolvedBy` / `resolveReason` as enums.** The Action Log needs to show which path decided a destination without recording what Places returned; a fixed enum carries the decision and nothing else. When the Places recovery ran, its reason replaces the branch reason (two fields, not three): the coordinates and query are already in the args.

## 2026-11-27 — Action Log: a separate, super_admin-only store of what people and the system did (owner request)

**Need.** Tracing an incident ("fly to Surabaya" ended upside down) needs one record per action with its arguments and the camera pose it ended on. The Server Log cannot carry that.

**Decisions and why.**

- **A separate store, not the Server Log.** The Server Log merges identical entries by code within 60 min, which destroys a sequence of actions; its 120 events/min budget is shared by all clients, so a busy session would starve error reporting; and it rewrites its whole file on each change, which is wrong for a high-rate append stream. The Action Log never merges, has its own budgets (600/min per actor, 3000/min overall), and appends JSON lines (rotated, 10 MB default).
- **super_admin only, 14 days.** Args can hold place queries and ids, so it is a developer tool, not an admin page; 14 days covers an incident report cycle without keeping a movement history. Both are overridable (`GEV_ACTION_LOG_RETENTION_DAYS`, `GEV_ACTION_LOG_MAX_MB`).
- **The `tab` id.** Several page loads (and users) act at once, so a trace needs a way to group one page load's actions. A random 6-character id made in the browser does that without becoming an identifier: it is not derived from the cookie, session or login and changes on every reload.
- **Digit masking.** Place queries stay (they are what makes a trace readable), but runs of 3+ digits become `#`: street numbers like "31" survive, postcodes, phone numbers and ID numbers do not. The mask applies to every string, so ids are letters only: a digit in an action id or `cause` would be corrupted by it and break the link between records.
- **Admin audit mirror.** One place to read a timeline that includes who changed keys or accounts. Only the audit action code and target type are mirrored, never target ids, emails or details; the Audit pages and their stores are unchanged.
- **Origin and cause by inference within 1.5 s of a voice call.** Layer toggles, style changes and selections come from shared code paths that do not know who asked. An effect that appears within 1.5 s of a voice tool call is attributed to it (`origin:'voice'`, `cause` = the call id). The window is a heuristic: a user click in that window can be mislabelled; a slow effect after it is labelled `user`.
- **Pause after 401/403.** A signed-out session or a refused origin cannot recover without a reload, so retrying every 5 s only spams the server and the console. The client stops posting until the page reloads.
- **The track harness sends `Origin`.** `POST /api/*` is refused without a matching `Origin`, and the harness's headless Chromium runs with `--disable-web-security`, which strips it; the harness adds the header itself. Likewise a dev server on a port other than the one in `BETTER_AUTH_URL` rejects non-GET `/api/*` (403), so gate runs on a private port set `BETTER_AUTH_URL` to match.

**Cost.** Up to 10 MB (+ one rotated file) of disk and 20,000 records of memory; the client adds a queue and one POST per 5 s while the user acts.

## 2026-11-27 — System camera poses land upright: |heading| <= 90°, flip by 180° (owner request)

Field report: "fly the camera to Surabaya" by voice landed facing south (heading 180°) with every label upside-down. Root cause, measured with a headless probe: the voice/preset close path frames `CITY_POIS.surabaya.pois[0]` (Tugu Pahlawan, curated `heading: 180`), and `flyToLandmark` flew any curated heading verbatim; in 3D (the default mode) that lands at h=180 p=-28, and the 2D/3D tilt then keeps it. The overview path and the near-nadir tilt were not the cause (they measured h=0 from every prior heading). The owner asked for no button: the camera must simply never end up upside-down after the system moves it. Current behavior: `docs/CURRENT-STATE.md` → "System camera poses land upright".

- **Range |heading| <= 90°, not north-up only.** North-up only would throw away every curated oblique (Golden Gate at 45°, Statue of Liberty at 315°) and make a vessel focus spin back to north. At ±90° burned-in labels read sideways, which is still legible; past 90° they are closer to upside-down than upright, so 90° is the natural boundary. Edges are inclusive so the many curated 90°/270° framings stay untouched.
- **Flip by 180°, not mirror (180° − h) or clamp to ±90°.** A flip keeps the line of sight: a framing that looks down Malioboro or along a bridge still looks along it, from the other end, and the landmark stays centred because `flyToLandmark` frames a bounding sphere. A mirror keeps the east/west component but rotates the view axis (225° → 315° is a 90° turn of the composition); a clamp collapses every bad heading onto east or west.
- **Normalize at flight time, keep the curated data.** The helper sits in the seams (`flyToLandmark`, the tilt planner, the heading-inheriting focus flights), so one rule covers every caller, including any future POI or geocode heading, instead of relying on data hygiene. The one built-in recipe keyframe outside the range (NYC 102°) was changed to 90°, because recipes replay through `SceneDirector`, which also plays recorded user scenes and is deliberately not normalized.
- **Inherited headings are kept when readable.** Focus transfer, frame-overhead, annotation framing and the globe/rocket/cable flights reuse the live heading so they do not spin the operator; they now flip only an unreadable one. User motion, voice rotate/orbit (including its stop), cockpit, tracking-follow and CCTV keep their heading, because a person or a device chose it.

## 2026-12-17 — CCTV flight: north-up in 2D, readable heading in 3D (owner decision; supersedes the CCTV exemption of 2026-11-27)

Field report: opening a south-facing camera flew the map with the device heading (180°), giving a south-up map with upside-down labels. The 2026-11-27 entry exempted the CCTV view because "a device chose the heading"; the owner reversed that: the map must never appear flipped, and in 2D the camera only changes its angle to top-down.

- **2D (`Atas`): heading 0, pitch top-down, same range.** No rotation at all; the coverage footprint still draws in the device's direction.
- **3D (`Samping`): `uprightHeading(device heading)`**, same pitch and range, so the oblique view keeps its side-on read but never lands upside-down.
- **Only the flown map heading changes.** The video plane (`cctvScreenOrientation.js`, `cctvScreenFollow.js`) and frustum keep `camera.headingDeg`.
- **Toggle consistency.** `planTiltInPlace` already returns `uprightHeading(current)`, a no-op on a readable heading, so toggling after a CCTV flight never spins 180°.

## 2026-11-26 — Single-file Bun binary

`bun run build:binary` produces one executable per target (macOS Intel, Linux x64, macOS Apple Silicon) that serves the app with its client embedded; the current behavior is in `docs/CURRENT-STATE.md` → "Single-file binary". The runtime inside the binary is Bun, while `bun run dev`, the tests and the build's Vite step stay on Node.

- **`node:http` plus a Connect-compatible host, not `Bun.serve`.** Every server plugin is a `(req, res, next)` handler written for Vite's Connect stack, and Better Auth is mounted through `toNodeHandler`. `Bun.serve` would mean rewriting each handler to `Request`/`Response`. `src/server/middlewareHost.mjs` is the small Connect-shaped layer (`use`, `handle`, error and 404 hooks), and `standaloneServer.mjs` gives the plugins the Vite-shaped shim they expect (`middlewares`, `httpServer`, `config`, `restart`), installed before `listen` because the login guard boots on `'listening'`.
- **Vite stays out of the server import graph.** Importing `vite` or `vite.config.js` pulls in native addons (rollup, lightningcss, @tailwindcss/oxide, fsevents) that cannot be compiled into a single file. The plugin list moved to `src/server/serverPluginAssembly.mjs`, proxy infrastructure to `src/server/proxyInfra.mjs`, boot provenance to `src/config/bootProvenance.mjs` and the client defines to `src/config/clientEnv.mjs`; `src/server/serverImportGraph.test.mjs` walks the import graph from the entry and fails on a `vite` import.
- **`--asset=dist` instead of a generated import manifest.** Bun embeds every file of an `--asset` folder and exposes them as `Bun.embeddedFiles`, so there is no generated file to keep in sync with the build and nothing for a stale manifest to break. The folder must be named `dist` (embedded names keep it), so the build stages the client at `dist-bin/.stage/dist`. Embedded files have no mtime (epoch 0), so ETags are a content hash (first 32 hex chars of sha256), computed on first read and memoized; with them a browser revalidates and gets 304 instead of re-downloading Cesium.
- **The Cesium token is a runtime client env.** A Vite `define` would bake the build host's `CESIUM_ION_TOKEN` into public JavaScript inside a binary that is copied to other machines. The client is built with `GEV_CLIENT_ENV=runtime`, so the two env-derived values read `globalThis.__GEV_CLIENT_ENV__`, and the static server injects that object into each html page per request from the live env. Only `index.html` receives the token; the other pages get the Google availability boolean alone. The build scans the stage and the binary for secret values and fails, naming keys only.
- **`--no-compile-autoload-dotenv` and `--no-compile-autoload-bunfig`.** Bun would otherwise load a `.env` and `bunfig.toml` from the launch directory into `process.env` before our code runs, which erases the "which values existed before the files loaded" snapshot that API Keys uses to decide what is externally managed, and lets a stray file in the wrong directory change behavior. The bootstrap loads the four dotenv files itself, from the app root, after capturing provenance.
- **Per-request `fetch({ tls: { ca } })` for CCTV.** Some camera hosts send an incomplete chain; the fix has been adding public intermediates to the default CA list. W0 measured on Bun 1.4.4 that `tls.setDefaultCACertificates` reaches `node:https` and Node's fetch but not Bun's global `fetch`, while a per-request `tls.ca` works and replaces the store, so it must carry the defaults too. `src/data/cctvUpstreamFetch.mjs` adds it on every CCTV upstream call; Node ignores the option, so behavior on Node is unchanged and verification stays on.
- **Soft restart for API Keys.** Under Vite a key save restarts the dev server so the client defines re-inject. The binary has no bundle to rebuild: the save already sets `process.env`, the proxies read it per request and html is rendered per request, so a restart would only drop connections. Known lag: an already-open AISStream socket and a cached OpenSky OAuth token keep the old credentials until they reconnect or the token expires. Restart the process for an immediate switch. The save reply reports `restarting`, and the page says "Keys applied" instead of "Server is restarting". `GEV_ADMIN_KEYS=0` removes the route for deployments that manage keys only through `.env`.
- **Async brotli at quality 5.** Brotli quality 11 (the default) blocked the event loop for 12 to 21 s on the first request for Cesium.js. Compression now runs on zlib's thread pool at quality 5 (most of the size gain, a fraction of the time), and the result is memoized per file and encoding, so concurrent first requests share one run.
- **A ported dotenv parser.** Vite's `loadEnv` is the reference for how `.env` files parse, but importing Vite is off limits and `node:util.parseEnv` differs from dotenv and between Node and Bun. `src/config/dotenvParse.mjs` is dotenv 16's `parse` ported line for line (BSD-2-Clause, notice in `THIRD_PARTY_NOTICES.md`), plus Vite's patched expansion in `dotenvFiles.mjs`, so a file means the same thing on Node, on Bun and in dev. The API Keys store uses the same parser, replacing its own.
- **First-call-wins boot provenance.** A key save restarts or re-evaluates configuration in the same process; recomputing the snapshot then would classify the panel's own keys as externally supplied. The snapshot lives on `globalThis` and the first capture (before any file loads) is kept, including the launcher name, so a `GEV_LAUNCHER` injected by a project `.env` cannot change it later.
- **Auth CLI subcommands inside the binary are deferred.** `auth:set-password`, `auth:unlock` and the like still run from a checkout with Bun. The staging server deploys by git clone and pull, so a checkout is already there and the binary does not need to carry them.

## 2026-11-26 — Bun is the package manager; Node stays the runtime (option A)

Bun replaces npm for installing (`bun.lock`) and running scripts (`bun run`, `bunx`), but every script still executes on Node — no `--bun`, no `bun test`, `engines.node` unchanged.

- **Why not the Bun runtime too.** Running the unit suite under `bun test` on Bun 1.4.4 gave 4323 pass / 96 fail / 9 errors. The causes are Bun compatibility gaps, not product bugs: the `node:http` server returned by `listen` has no `.unref`; `performance.clearMarks` / `performance.getEntriesByType` are missing; `node:module.registerHooks` is missing, which `src/testing/jsxLoader.mjs` needs to load `.jsx` in tests; and the two allocation microbenchmarks depend on `--expose-gc` and are calibrated for Node 24. Fixing those means rewriting test infrastructure for no user-visible gain, so the runtime stays Node and the gates stay comparable with earlier runs.
- **Lockfile migrated, not re-resolved.** A fresh `bun install` against `package.json` resolved 12 direct dependencies to newer versions (better-auth 1.7.28 instead of the documented 1.7.25, cesium 1.147.0 instead of 1.138.0, vite 6.4.6, puppeteer 24.43.1, …). `bun.lock` was therefore generated by Bun's migration from the old `package-lock.json`, which keeps every resolved version, direct and transitive, identical; ranges in `package.json` were not touched.
- **Pinokio installs with Bun via its own module, floor 1.4.0 (owner choice).** Bun is not guaranteed inside Pinokio: it is in no default setup preset of pinokiod 8.4.1 (8.0.x presets shipped Bun 1.3.11), but pinokiod has a native on-demand `bun` module (pinned 1.4.4 in 8.4.1) that a script requests with `requires: [{ name: "bun" }]`. Declaring that was chosen over keeping a second, npm lockfile for the launcher, which would drift from `bun.lock`. The floor is 1.4.0 because `bun.lock` is lockfileVersion 2: Bun 1.3.11 fails `bun install --frozen-lockfile` with "Unknown lockfile version at bun.lock:2:22", Bun 1.4.0 installs it. `pinokio-install.mjs` checks the version first so an older Pinokio gets "Bun 1.3.11 is too old; … needs Bun 1.4.0 or newer — update Pinokio" instead of that parse error.

## 2026-11-25 — Camera URL lists stay out of git; the Indonesia pack is a local file (owner request)

The owner asked that no list of CCTV stream or portal URLs be published with the repository: the URLs are public, but finding them (browser network inspection of dozens of city and toll portals) took real work. The Indonesia pack (2584 rows) moves from `config/cctv_sources.indonesia_unofficial.json` to the untracked `.gev-data/cctv/indonesia_unofficial.json` (or `CCTV_INDONESIA_UNOFFICIAL_FILE`); the research lists (`urlcctv.csv`, `urlcctv.md`, `cctvLive.md`) leave git as local files; old copies are purged from history separately.

- **Why `.gev-data/cctv/`.** It is already gitignored and already in the dev server's `fs.deny` (runtime data, credentials), so the file can be neither committed nor served as a static asset by accident. One directory and one loader (`cctvLocalPack.mjs`) for every local pack, rather than a new ignore rule per file. The file format is unchanged so an existing copy is dropped in as is.
- **Absent is a normal state, not an error.** A fresh clone has no pack: the server logs one `warn` (path only, repeated only when the state changes), the catalog offers no Indonesian cameras, every other source keeps working, and `npm run doctor` says "not installed". A parse error is reported without the parser's message because that message quotes part of the file.
- **Tests no longer read the real list.** The eight per-region pack tests pinned counts, dead URLs and host regexes, i.e. they re-published the hosts. They are replaced by host-agnostic shape rules (unofficial labelling, coordinates in Indonesia, rel-origin guard, no credentials, plain http only on bare-IP hosts, session/on-demand/page-token URLs on the stream's own host, tier labels, no stale seeds, cap headroom) that run on a fake-host fixture in every checkout and on the installed pack locally. Per-region curation checks (exact counts, specific removed streams) are not kept: they only made sense next to the data, which is now local.
- **Docs name operators, not hosts.** CURRENT-STATE, DECISIONS, DATA_SOURCES and CHANGELOG described each source by host and URL template; those became `<Kota Malang host>`-style placeholders. Open-data API endpoints the code needs (Austin, Caltrans, TfL) and attribution homepages stay.
- **Leak guard.** `src/cctvUrlLeak.test.mjs` (in `npm test`) allows zero stream-like URLs (`.m3u8`, `.mjpg`/`.mjpeg`, `.flv`, `nph-zms`, `/snapshot`, `/mjpg/`) on non-placeholder hosts and zero `cctv|atcs|stream|live|hls|cam` hosts under `.go.id`/`.co.id`/`.or.id` in tracked files (package-lock.json excepted). Threshold 0 because no legitimate tracked file needs one; a pattern rather than a host list, since a host list in git would itself be the leak. With the local pack installed it also checks every host the pack uses, reporting counts only.

## 2026-11-18 — The UI language is English (owner request; supersedes the Indonesian-UI wording below)

Every string a person reads (map console, landing, login, account, `/admin`, `/dev`, errors, tooltips, `aria-label`s, `<title>`s, `lang="en"`) is English. Done in bulk with scripts (extract → one reviewed translation table → exact-token replacement in source, tests and QA probes), not file by file.

- **Menu and page names.** Overview, System Overview, Users, Users & Admins, Login Log, Audit, Kill switch, Usage, API Keys, AI Configuration (General, AI Provider, Persona, Usage & Cost), Server Log, Audit Log, System Health; the verbs are "Sign in" / "Sign out" and the noun is "Login" (so "Login Log", never "Sign-in"). `src/copy/en/glossary.js` enforces them and forbids the replaced Indonesian-era synonyms.
- **Counts use wording that reads right for 1 and N** ("Entries: 3", "Sessions: 1", "${n} min ago") instead of a plural helper; relative times are short forms ("5 min ago", "2 h ago") and dates/numbers use `en-US` (`Intl.RelativeTimeFormat('en')`, `1,000`, 24-hour `hourCycle: 'h23'`).
- **Why a vocabulary guard, not only the copy-literals scan.** `englishOnly.test.mjs` scans every copy module, `.jsx` and view module under `admin`, `login`, `components`, `lib`, `landing` for unambiguous Indonesian words (`indonesianVocabulary.mjs`), so a leftover cannot come back through a new string.
- **Left unchanged on purpose.** The voice agent's persona and core-rule text and its default refusal sentence (`src/voice/voiceCoreRules.js`, `voiceSystemPromptSettings.js`) are sent to the model, so translating them would change agent behaviour; the Persona page therefore still displays those rules in their original language. External data (CCTV and place names, upstream messages), proper nouns, code identifiers (`atas`/`samping` camera-angle ids, API codes, CSS classes, env var names) and `plan/**` are untouched.

## 2026-11-18 — UI refactor: look only; menu, URLs and terms revert to the original (owner correction; plan/refaktor-ui/10)

The owner asked for a new look (shadcn theme, light/dark, UI quality), not a new information architecture. The refactor had restructured the `/dev` menu (14 items → Ringkasan + 4 groups), merged pages into tabs under new paths with redirects, and renamed menu terms. That is reverted for the sidebar menu list and the pages behind it; the shell, header, account menu, mobile Sheet and page contents keep the new look.

- **The menu is one table again** (`adminNav.js`: items, order, labels, paths, titled groups Konfigurasi AI and Server Log), identical to the pre-refactor list at commit `79974ed89`; each entry is its own routed page at its original URL, reusing the tab components that already existed. Routes, `legacyRedirects` and the tab strip (`RouteTabs`, `PageHeader` `tabs`) are removed. Only the original bare-group redirect `/ai` → `/ai/general` remains.
- **Terms follow the menu name.** "Kill switch", "Server Log", "Audit Log", "Kesehatan Sistem", "Pemakaian", "Pemakaian & Biaya", "Penyedia AI", "API Keys", "Log Login" are used wherever a string names a menu entry or page (h1, breadcrumb, document title, links, sentences that point at the page). The glossary now forbids the replaced terms. Other copy is untouched.
- **Why keep feature files.** `routes/features/*.js` still register lazy pages (ownership per feature); only the menu moved back to one table, because a menu spread over feature fragments cannot keep the original order (items of three features interleave).
- **Supersedes** the "Information architecture" and Sakelar darurat / Log server wording of "UI refactor: pages and finish" below, and plan 04 §3-§4, 07 Q4-Q5.

## 2026-11-18 — UI refactor: pages and finish (login, account, /admin, /dev, landing; owner request; plan/refaktor-ui)

Non-obvious choices made while the pages moved onto the foundation above. What the UI does now is in `docs/CURRENT-STATE.md` → "UI system".

- **`--border` is 1.25:1, only `--input` is 3:1.** WCAG 1.4.11 asks 3:1 for the boundary a person needs to find a control, not for decorative card edges and dividers; 3:1 everywhere turns tables into spreadsheets. `--muted-foreground` (light) is 0.5 so muted text stays ≥ 4.5:1 on `--muted`. `npm run qa:contrast` pins all 104 pairs.
- **One registration file per feature, five groups in `/dev`.** Workers rebuilt `access`, `system` and `config` in parallel; five groups (Akses, Kendali, Konfigurasi, Sistem + Ringkasan) instead of the planned six because "Pemakaian" and "Biaya" are one page.
- **Pages are rebuilt, not themed.** The legacy `adminTheme.css` bridge was only there so an unfinished page stayed readable; with every page on shadcn nothing selects `.adm-*`, so the file and the `legacy` layer were deleted instead of kept "just in case". `HealthBadge` merged into `StatusBadge` (ok / warn / error / off / unknown beside the account states) so there is one pill with icon + word, and `GoogleLogo` went because `GoogleMark` already served the one sign-in button.
- **Auth logo is inline SVG in `text-primary`.** The original cyan mark measured 1.77:1 on a light card; the SVG keeps the brand shape and takes the passing token.
- **Read-only, not disabled, while a form is pending.** A disabled input drops focus, so a screen-reader user loses their place on submit; inputs go `readOnly` and the button shows the busy state.
- **The password checklist re-checks "not your email or name" itself.** `validatePassword` returns only the first failing rule, so it cannot drive a live checklist of independent rules.
- **Times are `title` + sr-only text, not extra tab stops.** A tooltip trigger per timestamp would add a tab stop to every table row; the exact time is in the title and read out by `sr-only` text.
- **Dialogs opened from a row menu wait for the menu to close (`afterMenuCloses`).** Opening both at once makes Radix restore focus to the menu trigger, which is gone, so focus lands on `<body>`.
- **Server health text stays English on the wire and is translated in the browser** (`healthText.js`, with a fallback to the server text for an unknown item): the report is also read by `npm run doctor`-style tooling, and the server must not depend on UI copy. The audit trail has no total, so it offers "Muat lebih banyak" instead of page numbers.
- **Leave guard by link click in the capture phase.** The router is not a data router, so `useBlocker` is unavailable; Umum and Persona intercept link clicks and `beforeunload`. The browser Back button is not caught (known gap). `ConfirmDialog` is rendered outside the `<form>` because a portal's submit event bubbles through React to the parent form.
- **Connection-test results live for the visit.** The server does not store them, and a stale "Berhasil" next to a key someone just replaced would be worse than no result.
- **The landing carries no product images.** Map tiles carry a licence that forbids redistribution and the GIFs in `docs/media` are no-reuse, and the owner chose to keep the account-access screenshots and the CCTV caveat off the public page (the caveat stays in the console and `DATA_SOURCES.md`). Lucide icons are CSS masks, so the landing needs no sprite or script; the mobile menu button precedes its panel in the DOM (WCAG 2.4.3). The CSS of the account banner ships in the map bundle (it is shown on the map), which is why the isolation baseline moved from 217,260 to 218,017 bytes.
- **The 30-minute voice session cap wins over an owner setting above it** (the form allows up to 120); the page says so instead of letting the number mislead.
- **Copy tests, not a lint rule.** Hard-coded strings are caught by `src/copy/id/copyLiterals.test.mjs` (a text-node and attribute scan over the React sources) and the glossary test, so a regression fails `npm test` with the file name. Accounts and settings read aktif / nonaktif; only Kill switch gates read menyala / dimatikan, because "mati" next to a switch reads as broken, not as chosen.

## 2026-11-18 — UI refactor foundation: shadcn/ui + Tailwind isolated to the React entries (owner request; plan/refaktor-ui)

The login, account, `/admin` and `/dev` surfaces looked like a HUD skin on top of plain CRUD (audit: plan/refaktor-ui/02). They move to the shadcn/ui standard in light and dark. Decisions that are not obvious from the code:

- **Tailwind lives only in the React entries.** `src/ui/app.css` is imported by `src/admin/main.jsx` and `src/login/main.jsx`; `@import 'tailwindcss' source(none)` + explicit `@source` keeps the class scanner out of `style.css` and the map modules. The map is a separate product (a tactical HUD over a globe, 9 k lines of CSS, 453 colours): migrating it would be a rewrite, and preflight would reset it. `npm run qa:ui` proves it on every run: the map CSS must stay byte-identical to the base build and no map JS may contain React or Radix. The vanilla landing shares only `src/ui/tokens.css`, which is plain custom properties for exactly that reason.
- **The `shadcn` package is not a dependency.** The CLI runs through `npx` to generate components once. Installing it pulls the CLI and a transitive tree (10 `npm audit` findings at research time) into the runtime to get one stylesheet, so `shadcn/tailwind.css` is copied into the repo (`src/ui/shadcn-tailwind.css`, header names the version). The CLI also added `next-themes` for the sonner wrapper; it is removed and the wrapper uses our own `useTheme`. `clsx`/`tailwind-merge` are not direct dependencies either: generated components import `cn` from the `cn` package (shadcn-ui's own, no dependencies), and `class-variance-authority` brings `clsx`.
- **No TanStack Table, react-hook-form or zod.** Every table here is server-paginated and server-sorted and every form has three or four fields whose validation is a pure function already shared with the server. `DataTable` + `FormField` cover it in ~250 lines; the three libraries would be ~100 KB for no behaviour we use.
- **Token overrides of the stock neutral theme** (each one gated by `scripts/ui-contrast.mjs`): one blue (hue 262) for `--primary`/`--ring`/`--sidebar-primary` instead of near-black/white, because a neutral primary gives no state colour and the old cyan failed 3:1 on light cards; `--input` raised to ≥ 3:1 against page and cards (stock 1.8–2.1:1 fails WCAG 1.4.11 for form fields), while `--border` only rises a little: card edges and dividers carry no information alone, and 3:1 everywhere makes tables look like spreadsheets, so the gate asks 1.25:1 of them; light `--muted-foreground` darkened because stock 0.556 reads 4.3:1 on `--muted`; `--destructive` kept in gamut (the stock light red is outside sRGB, so browsers clip it and the computed ratio would not match); `--radius` 0.5 rem (plan) instead of 0.625; `--link` added because a 4.5:1 blue for a button background in dark mode is not bright enough for text; all colours opaque (the stock dark `--border: oklch(1 0 0 / 10%)` blends, and the gate then cannot know what the browser paints); `--success`/`--warning`/`--info` for status badges, tinted at 10 % light / 20 % dark exactly as the components render them.
- **Generated files are patched in four places, all listed at the top of `sidebar.jsx`**: the sidebar remembers its state in `localStorage` instead of a cookie that every map request would carry; `SidebarInset` renders a `div` so AppShell owns the single `<main>` and the header stays a banner; English screen-reader strings come from `src/copy/id/ui.js`; the mobile sheet returns focus to its opener. The last one is a Radix fact worth knowing: Radix returns focus on close only to its own `<Trigger>`; every dialog here is opened from code, so without `useReturnFocus` focus falls to `<body>` (the audit's dialog defect). Also `SidebarMenuButton` gets a tooltip only while the desktop sidebar is collapsed: a hidden-but-open tooltip swallowed the first Esc inside the mobile sheet.
- **Information architecture (superseded: see "UI refactor: look only" above).** The pages worker merged `/dev` into Ringkasan + four groups, folded pages into tabs, renamed "Kill switch" / "Server Log" and redirected the old paths. The owner never asked for that; the entry is kept for history only.
- **Route features instead of one nav file.** Phase-1 workers rebuild different pages in parallel. With one `adminNav.js` and one `AdminApp.jsx` they would conflict on every merge; each feature file (`access`, `system`, `config`) owns its pages, menu groups and redirects, and the two composing files do not change when a page is added.
- **Legacy styles in `@layer legacy` (deleted once the last page moved — see the 2026-11-18 "UI refactor: pages and finish" entry).** Old pages keep working in the new shell until rebuilt. Putting their CSS in a layer between Tailwind's `base` and `components` is what lets preflight (`* { padding: 0; border: 0 }`) not wipe it while new utilities still win; unlayered legacy CSS would beat everything, layered below preflight would lose to it. The HUD skin and shell rules were deleted rather than carried.
- **Fonts from `node_modules` in dev.** Self-hosted Geist is requested by the anonymous login page, and the login guard answers 404 for any asset not on its allowlist, so `assetAllowlist.mjs` gained exactly one pattern: `/node_modules/@fontsource-variable/<pkg>/files/<name>.woff2`, dev only. `devServerExposure.mjs` (`server.fs.deny`) is unchanged.

## 2026-11-17 — Google may link only to a CLI-bootstrapped super_admin (auth v2, phase 2 login worker)

Runtime: CURRENT-STATE "Login" → Better Auth config and Hooks.

- **Problem.** With `accountLinking.enabled: false`, a super_admin first created by `npm run auth:set-password` (no Google client yet, or Pinokio) could never sign in with Google later: the callback found the email taken and answered `account_not_linked`.
- **Chosen: linking on, gated in `account.create.before`** (`googleLinkDecision`). Better Auth 1.7.25 creates every account row through `createWithHooks`, so the hook sees both the implicit link (`handleOAuthUserInfo` → `linkAccount`) and a fresh Google sign-up, and a thrown `APIError` reaches the callback's `redirectOnError` (→ our forced error URL). It allows only an env email that is open and has no password or a `cli` password; the reason never goes into the URL.
- **Rejected: `user.validateUserInfo`.** It would see the link (`action: 'link-account'`) but Better Auth also runs it from `internalAdapter.createUser` and fails closed without an endpoint context — it would break account creation by the admin service and the CLI.
- **Rejected: `trustedProviders: ['google']`.** It skips Better Auth's own "provider verified this email" requirement; Google must still report `email_verified`.
- **Rejected: a CLI `auth:link-google` command.** It would need the Google `sub` up front (only known after an OAuth round trip) and a second secret-handling path; the hook needs nothing extra from the owner.
- `requireLocalEmailVerified: false` because the CLI stores `emailVerified: false`; Better Auth marks it verified after the link. `/link-social` stays off the endpoint allowlist, so linking only happens through a full Google sign-in.

## 2026-11-17 — Account audit and login log: visibility in SQL, one audit path with two sources

- **`/api/admin/audit` keeps one path with a `source` parameter** instead of a second route: `account` (default) reads the `audit_log` table for admin and super_admin; `system` falls through to the legacy key/AI JSONL handler, still super_admin only. The JSONL trail holds system data an admin must not see, and moving it into the table is planned (plan/auth/06), after which `system` disappears without a route change. The account handler is therefore registered before `serverLogPlugin`'s.
- **Visibility is a `WHERE` clause, not a post-filter**: an admin's login log is joined to `user.role = 'user'`, its audit to `user.*` actions on `user` targets. Filtering after `LIMIT` would make `total` and pages lie.
- **An admin sees another actor only by role** (plan/auth/08: admins do not see other admins); its own actions keep its name.
- **`CANNOT_ACT_ON_SELF` is 400**, not 403: the UI never offers it, so it is a malformed request rather than a permission question. Role changes answer an admin `403 SUPER_ADMIN_REQUIRED` before any target lookup.
- **`/admin` lists `user` accounts only even for a super_admin**; role management lives in `/dev` (plan/auth/04: `/admin` = people, `/dev` = system + roles).
- See `docs/CURRENT-STATE.md` → Login → Account management.

## 2026-11-17 — /dev kill switch stops every role, super_admin included; stored in the auth DB (plan/auth/04)

Runtime: CURRENT-STATE "`/dev` system pages" and "`/api/*` gates".

- **Blocks super_admin too.** The switch exists to stop spend *now* (an AI bill climbing, a quota about to be torched). The owner is usually signed in as super_admin with the map open: if the switch exempted that session, its HUD summary every 15 s, voice, 3D tiles and layer polls would keep calling the paid upstream — exactly the traffic the owner meant to stop. A role exemption also makes "is it off?" impossible to verify from the owner's own browser. Only `layers|ai|premium` are killable (`KILLABLE_GATES`); `open`, `admin` and `super` routes — including `/api/admin/kill-switches` itself — never are, so the owner can always switch a gate back on.
- **Storage: a `kill_switch` table in the auth database**, not a JSON file. `.gev-data/auth.db` is already owner-only (0600 in a 0700 dir), denied by the dev server, backed up with the accounts and written atomically; a JSON file would need its own permissions, deny rule and atomic write, and anything under a served path could be read or overwritten. The table is created with `CREATE TABLE IF NOT EXISTS` when the store is built (boot), outside Better Auth's schema: the guard reads it synchronously (`node:sqlite`/`bun:sqlite` are sync) and Better Auth's adapter is async.
- **Cache ≤ 2 s** (`KILL_SWITCH_CACHE_MS`), the same bound as the actor cache, cleared by a write in the same process — the owner's own change applies on the next request; another process sharing the DB (CLI, second server) is seen within 2 s. A failing read keeps the last known state (a killed gate stays killed) and is logged.
- **Re-auth like role changes** (current password, or a Google sign-in < 10 min old): turning a gate off is a site-wide outage, and an XSS on the map running in a super_admin session must not be able to flip it.
- **Per gate, not per provider.** The guard's hook only receives the gate (`isKilled(gate)`); per-provider switches (e.g. voice vs HUD) would need path-aware matching in the guard. Deferred until a real need appears.
- **Not covered:** a voice (WebRTC) session already running keeps its OpenAI connection; only new requests are refused (session duration limit is a separate open item).

## 2026-11-17 — Capability locks in the map: one fetch guard, UI-only browser-direct sources, 30-minute voice cap (plan/auth/01)

Runtime: CURRENT-STATE "Login (email + password, three roles, route gates)" → Map.

- **One wrapper on `window.fetch` instead of a check in every caller.** The toggle-gated routes are called from ~40 modules (layers, HUD, cockpit brief, voice, annotations); a per-caller check would touch several over-limit files and miss the next new caller. The guard sits on the only path they share, answers locked gates locally (no 403 per poll in the console, no wasted request) and turns the first real `CAPABILITY_REQUIRED`/`FEATURE_DISABLED` into one lock + toast. The HUD summary gets the existing "not configured" shape rather than a 403 so `hud.js` (over limit) needs no change. Its route table is client-side, so `capabilityRoutes.test.mjs` scans the server's `registerApiRoute` calls and fails on any drift.
- **Browser-direct sources are locked in the UI only.** USGS earthquakes, Esri/OSM tiles, Re:Earth terrain and the bundled Cesium ion token never pass the server guard, so without `layers`/`premium` they are simply not offered (layer guard, stack picker, no ion token at boot). Moving them behind proxies is separate work (ion: plan/2026-11-17-cesium-ion-token-proxy.md).
- **Bundled datasets follow `layers` too.** They cost nothing upstream, but the toggle is labelled "Layer data" for the user and the admin; splitting the list into usable and locked rows would make that label lie.
- **Voice: hard cap 30 minutes per session.** Revoking `ai` only refuses new requests; an open WebRTC session talks to OpenAI directly. The cap bounds that window regardless of the owner's session limit (1–120 min, or off); renewal is a new `/api/live/session` request, which the server refuses and the fetch guard turns into the locked mic + banner. Consequence: owner session limits above 30 min end at 30.

## 2026-11-17 — Auth v2: email + password, three roles, gates declared at route registration (owner request; plan/auth v3)

Supersedes the Google-only/pending-approval entry below. Runtime: CURRENT-STATE "Login (email + password, three roles, route gates)".

- **No Better Auth `admin` plugin.** It registers ~15 HTTP endpoints under `/api/auth/admin/*` (reachable through dot-segment smuggling unless every one is blocked), spreads `body.data` into `createUser`, skips its checks for header-less server calls, and never looks at the TARGET's role. Account management goes through our `accountService.mjs` on Better Auth's internal adapter instead, with one pure authorization function (`authorizeUserAction`, tested cell by cell) and no path from a route to the adapter that bypasses it. Dissent (security review, round 2: plugin + access control as defence in depth) recorded in plan/auth/09.
- **`/api/auth/*` is an exact allowlist on the raw path.** Canonicalizing by decoding would make our view and Better Auth's router disagree on `%2e%2e`; refusing anything non-plain (`%`, `\`, `//`, dot segments) means both always see the same endpoint.
- **Google only for super_admin**, enforced in database hooks (`user.create.before`, `session.create.before`, which see the endpoint template path `/callback/:id` + `params.id`), with `accountLinking.enabled: false` (Google never attaches to an admin-created password account) and return URLs forced in a `sign-in/social` before-hook (Better Auth reads them from the body in `generateState`). A super_admin needs env email AND (Google OR a CLI-set password): an admin who knows a user's temporary password cannot become super_admin by the owner later listing that email.
- **Gates at registration, not in a path table.** Every `/api/*` route is mounted with `registerApiRoute(…, gate, …)`; a route without a gate throws at boot and the guard 404s any path no route serves. A separate prefix table would drift from the routes (it already had: hud-summary, military installations, `/api/route`). The guard matches with Connect's own prefix rule so the gate is decided on exactly the route the request reaches. Browser-direct sources (USGS, Esri/OSM tiles, Re:Earth, the bundled ion token) can only be locked in the UI.
- **Three toggles** (`layers`, `ai`, `premium`) instead of a per-provider capability list: enough for ~10 users, each maps to one visible part of the map; admins hold all of them implicitly.
- **Throttle, not lockout.** Behind a reverse proxy every client can share one IP, and a hard lock lets anyone lock anyone (including super_admin) out. A per-account delay (1→15 min, atomic SQL increment, unknown emails counted by HMAC hash so there is no existence oracle) expires by itself; `auth:unlock` is the escape hatch.
- **Tombstone delete.** Hard delete would erase who did what; the row is scrubbed (name, email freed), sign-in methods and sessions removed, `login_log`/`audit_log` kept.
- **3-day sessions for every role**, sliding by a day; per-role TTL deferred with 2FA. Deactivation, reset, role or email change revoke sessions; the actor cache bounds the delay to 2 s.
- **Rate limit on in every environment** (Better Auth enables it only in production) with database storage, keyed by the TCP peer unless it is an `AUTH_TRUSTED_PROXIES` hop.
- **Interim:** until `landing.html` exists (phase 2), `/` redirects instead of letting Vite's SPA fallback hand the map shell to anonymous visitors.

## 2026-11-17 — One Google login for the map and /admin: Better Auth on runtime-neutral SQLite, always on, pending until approved

**Decision.** The map (`/`) and `/admin` share one Google login (Better Auth 1.7, `src/auth/`), required on every run including localhost. Accounts carry a role (`user` / `admin` / `super-admin`) and a status (`pending` / `active` / `banned`); super-admins come from `SUPER_ADMIN_EMAILS` only. A new account is a pending `user`: it may see the map on the keyless basemap, but every data `/api/*` route answers `403 ACCOUNT_PENDING`. The single-admin OAuth of `src/admin/auth/` (HMAC cookie, `ADMIN_EMAIL`) is removed. Owner decisions 2026-11-16/17 (plan `2026-11-16-single-login-roles.md`): ~10 users, local for now, Google only, Bun + React Router is the office standard, SQLite now and Postgres later, "UI utama selalu wajib login".

**Why Better Auth instead of extending the hand-written OAuth.** The old code was correct for one email and a stateless cookie, but users, sessions that can be revoked, bans, roles and a login log need a database and session store — what Better Auth already is, and what the office template (makuro) uses. Its Kysely SQLite dialect accepts both `bun:sqlite` and `node:sqlite` handles as they are, so `authDatabase.mjs` is the only runtime-specific code and the same files run on today's Node launcher (Pinokio stays on Node) and on Bun (the spike of 2026-11-16 and this change ran the auth tests and a dev server on both). Drizzle was not added: 0.45 has no `node:sqlite` driver. The schema comes from Better Auth's programmatic migration at server start (idempotent); `login_log` is declared as a plugin schema so the same migration creates it and a later Postgres adapter inherits it.

**Why always-login, also locally.** The owner chose it. Before, a page login would have protected nothing while ~36 `/api/*` proxies brokered paid keys to anyone who could reach the server. The consequence is accepted: the first run needs Google OAuth configured, and until then every page shows the login page listing the missing env names.

**Why `pending` is a status, not a role.** Approval and authority are independent: an admin can approve an account as `user` or `admin`, and a ban must not forget the role. The env super-admin is forced `active` and re-derived on every request (`reconcileAccount`), so removing an email from env demotes that account at once and nobody can lock the owner out through the database.

**Guard design.** One Vite plugin (`authPlugin.mjs`) registered before every route and proxy plugin and before any body parser, instead of a check in each of the ~36 proxies: a proxy added later is guarded without touching it, and `authGuard.test.mjs` fails if the plugin order changes or an `/api/admin/*` route has no explicit permission (unmapped admin routes need the strictest one). Decisions are pure functions in `authGuard.mjs`; the plugin only applies them. Details that came from evidence, not taste:
- Better Auth is mounted with a no-path `use` plus a prefix check — `use('/api/auth', h)` answers 404 because Connect strips the prefix (spike).
- Better Auth validates `Origin` only when the request already carries cookies, so a cookie-less cross-origin `POST /api/auth/sign-in/social` was accepted (spike). The plugin therefore requires this app's Origin (or Referer) on every state-changing auth call, and `trustedOrigins` is just the `BETTER_AUTH_URL` origin.
- Better Auth turns its origin/callbackURL checks off when `NODE_ENV=test` or `TEST` is truthy (`bun test` sets the former); `disableOriginCheck: false` / `disableCSRFCheck: false` are pinned so behaviour never depends on those variables.
- Classification is case-insensitive because Connect routes `/API/opensky` to the `/api/opensky` proxy too.
- A resolved actor is cached 2 s per cookie: the map sends many requests per second (tiles, polls). A ban or role change therefore lands within 2 s.
- The client IP comes from the socket via an internal header the plugin overwrites (`x-gev-client-ip`), never from `X-Forwarded-For`.
- Static assets stay unguarded in this step, so the bundled `CESIUM_ION_TOKEN` is still readable without login; moving it behind a session is a separate change.

**test:track.** The harness signs in by minting a real session for a dedicated active account in the checkout's auth database (it needs the same secret and database file as the server), instead of a server-side bypass flag: no code path in the server lets a request in without a session.

## 2026-11-16 — The Google Maps key leaves the browser: 3D Tiles and Geocoding go through server proxies

**Decision.** `GOOGLE_MAPS_API_KEY` is no longer in the Vite `define` and no longer copied to `window`. Google Photorealistic 3D Tiles load through `/api/google/3dtiles/*` (`src/data/googleTilesProxy.mjs`) and Google Geocoding through `/api/google/geocode` (`src/data/googleGeocodeProxy.mjs`); both add the key from the server environment. The browser gets only the boolean `GOOGLE_MAPS_PROXY_AVAILABLE`. Owner decision: "pakai proxy tile google". `CESIUM_ION_TOKEN` stays browser-exposed (out of scope).

**Why.** A key in the bundle can be copied from devtools and billed to the owner; HTTP-referrer restriction is the only defence and the referrer is trivially forged outside a browser. Places was already server-side (`googlePlacesContextProxy.mjs`), so proxying tiles alone would still have left the key in the bundle through the three Geocoding callers — all four browser uses had to move together.

**Google policy constraints that shaped the proxy** (developers.google.com/maps/documentation/tile/policies, read during planning on 2026-11-16). Proxying is not mentioned, nor forbidden. Content must not be pre-fetched, stored or cached outside HTTP caching rules, so the tile proxy keeps **no** cache — unlike every other tile proxy here (TomTom, road tiles), which cache by design. It passes Google's `Cache-Control`/`ETag`/`Expires`/`Last-Modified` through and forwards conditional headers, so the browser's own HTTP cache does the caching Google permits, and a revalidation ends in a 304. Per-tile `copyright` attribution must reach the viewer and CesiumJS must use `showCreditsOnScreen`, so bodies are streamed byte for byte and the proxied tileset sets `showCreditsOnScreen: true` (it was not set before).

**Why `Resource.proxy` instead of rewriting JSON or mounting `/v1/3dtiles`.** Google's tileset JSON references children by absolute path (`/v1/3dtiles/datasets/…?session=…`). A tileset loaded from a same-origin URL would resolve those against our origin and miss an `/api/google/3dtiles` mount. Cesium's `Resource` (1.138, `Core/Resource.js`) applies `proxy.getURL()` in `getUrlComponent(query, proxy)` — the `url` getter that `fetch` uses — and `clone()`/`getDerivedResource()` copy `proxy` into every derived resource, which is how `Cesium3DTile` builds child content (`Scene/Cesium3DTile.js`, `baseResource.getDerivedResource({ url })`). So the root resource sits on Google's logical URL, children resolve against Google's origin, and one `getURL` maps each request onto the proxy. No server-side URI rewriting (which would risk touching attribution), no extra root-level mount, and the server keeps one strict path allowlist. A URI outside `tile.googleapis.com/v1/3dtiles/` is left alone and fails closed (it reaches Google without a key).

**Side effect, on purpose.** The old call passed the LOD options (`maximumScreenSpaceError: 24`, `dynamicScreenSpaceError`) as the first argument of `createGooglePhotorealistic3DTileset`, which is its API-options slot, so Cesium silently ignored them. The proxied route calls `Cesium3DTileset.fromUrl` itself and therefore applies 24 for real, as the 2026-09 performance decision intended. The ion route was left untouched and still ignores them.

**Operational consequence.** Requests now come from the server, which sends no browser referrer: a key restricted by HTTP referrer is refused. Restrict by API (and by server IP when self-hosting). Every tile now crosses the local server (one extra hop, HTTP/1.1 to the browser instead of Google's HTTP/2), and anyone who can reach the server can spend the quota — the opt-in `GEV_RATELIMIT_GOOGLE_TILES_PER_MIN` exists for that; it is separate from the Places cap because one 3D view streams hundreds of tiles.

## 2026-11-03 — GPT-Live is the only voice backend; Realtime and Claude are deleted, not kept as fallbacks

**Decision.** `gpt-live-1` (full duplex) owns the voice; `gpt-5.6-luna` reads screenshots through a one-shot `/api/live/vision` call. The OpenAI Realtime backend (`gevRealtime*`), the Claude + Web Speech backend (`gevClaude*`, `claudeToolLoop`, `webSpeechIO`), the backend switcher, `anthropicProxy`, `/api/realtime/*`, `/api/anthropic/*`, `ANTHROPIC_API_KEY` and `OPENAI_REALTIME_*` are removed. This overrides the earlier "keep Realtime as the selectable fallback" call.

**Why.** Two backends behind one pill meant every voice change had to be reasoned about twice, and the fallback was never going to be the path anyone was meant to use once GPT-Live proved out. Dead-but-reachable code in the hottest part of the app is worse than no fallback: it rots silently and a failure would surface exactly when someone is relying on it. Git history is the rollback.

**What moved, not died.** Tool execution (`gevActions.js`, `createGevActionRunner`), the tray (`createVoiceControl`), the cost-limit helpers (`voiceCost.js`) and the Radio duck/hand-off contract (now `gevLiveRadio.js`, a much smaller bridge than the Realtime reservation machinery) are shared by GPT-Live and survive.

**What was dropped on purpose.** Space push-to-talk (full duplex makes it moot), the audio visualizer, the STD/MINI toggle, the backend pill, the Realtime debug-log route, and annotation map-event/outline follow-ups. If any of these is missed, re-add it against `GevLiveController`, not by resurrecting the old backends.

**Still unproven at the time of the change.** Physical echo/self-trigger on an open mic (manual: `scripts/manual-fase6-echo-test.md`), a spoken command reliably routing to `set_layer_visibility`, and the `read_screen` → `/api/live/vision` round trip under a real GPU.

## 2026-10-29 — The share-restore holds drop to 500 ms and 1.2 s, because the measurement refuted both halves of their rationale

**Context.** The owner asked to lower the 1500 ms share-restore timer and the
3.0 s camera flight to *"nilai yang masuk akal"*, and explicitly asked for the
numbers to be proposed before any edit and for reload time to be re-measured
before and after. 2026-10-08 had kept both values and listed lowering the timer
under **Not done**. That clause is superseded here — by direct instruction, and
by the capture the 2026-10-28 instrumentation made possible.

**Root cause of the latency — two findings, both from reading the code the
measurement pointed at.**

1. **The flight was never visible.** `#loading-screen` is opaque
   (`style.css`: `background: var(--bg-dark)`, `inset: 0`, `z-index: 1000`).
   The splash gates on `initialViewReadyPromise`, which `ui.js` settles *after*
   `await this.shareLinkManager.applyState(...)`, and `applyState` ends with
   `const camera = await cameraPromise` — i.e. it awaits the whole flight. So
   the 3.0 s animation ran entirely behind the cover, plus a 0.8 s fade after
   it. 2026-10-08 kept both values because "a recipient sees the shared pose
   animate in". The recipient could not see it.
2. **It was not small next to layer restore.** The same entry called the holds
   small beside saved-layer restore. Measured, `layer-restore` is **0.2 ms**,
   and every individual layer row reads 0.0 ms — enabling a saved layer only
   arms its loading path. The two holds were **4,524.5 ms of a 6,647.4 ms
   reload, about 68%**, and were the two tightest rows in the table.

Both halves of the stated rationale were therefore false. That is what
justified the change; not that the numbers felt large.

**What the 1500 ms actually protected.** Not mesh warm-up. `ui.js` calls
`_beginDeferredNavigation('shared view')` up front and the timer body
re-checks `_reassertNavigationHandoff(generation)` before setting
`applyCamera`, so a navigation issued during the window **wins** over the share
restore. That is a real mechanism and it is kept — shortened, not removed.

Its practical reach is narrower than it looks: `#loading-screen` only gains
`pointer-events: none` when it gains `.hidden`, so for the entire window the
opaque splash swallows every click and drag. **No human can compete in that
window.** Only a programmatic claimant (a scene recipe, tracking carried in the
link) can, and those are armed during init. 500 ms is sized for that, and is
deliberately not 0: at 0 ms the timer body runs in the task that armed it, so
the handoff re-check could never observe a competing claim.

| Value | Was | Now | Basis |
| --- | ---: | ---: | --- |
| `SHARE_RESTORE_HOLD_MS` | 1500 ms | **500 ms** | Grace window kept, sized for programmatic claimants only (see above). Honestly an order-of-magnitude judgement, not a derived number — no in-tree anchor fits. |
| `SHARE_RESTORE_FLIGHT_S` | 3.0 s | **1.2 s** | Anchored to durations already in this tree: `annotationEngine.js` flies 1.6 s and 1.8 s, `TILT_DURATION_S` is 0.9 s. Inside that band for a short reframe, while still leaving Cesium a window to request destination tiles before the first frame. |

**Evidence (n=5 medians, same machine and build, `npm run qa:boot-timing`).**

| | Before | After | Δ |
| --- | ---: | ---: | ---: |
| share-wait | 1,501.2 ms | 506.9 ms | −994.3 ms |
| share-camera | 3,021.3 ms | 1,228.0 ms | −1,793.3 ms |
| **TOTAL to splash lifted** | **6,377.5 ms** | **3,451.7 ms** | **−2,925.8 ms (−46%)** |

Both captures reported 10 passed / 0 failed with the harness's console-error
gate armed. Full tables in `docs/PERFORMANCE.md`.

**Why a new module rather than editing the literals in place.** Both lived as
bare numbers in two different files — `1500` in `ui.js` (853 L) and `3.0` in
`sharelink.js` (652 L), both far over the file-health limit. They are consumed
as *one* wait by anyone opening a shared link, so reasoning about the pair
required opening two oversized files and knowing to look. `shareRestoreTiming.js`
gives the pair one home with the rationale attached, and
`shareRestoreTiming.test.mjs` pins that neither consumer reintroduces a literal.

**Not done, and why.** Lifting the splash *before* the flight so the animation
is finally visible — offered and explicitly declined for now (*"tidak dulu"*).
It would make 2026-10-08's original reason true at last, but it changes product
behavior rather than reducing a number, so it stays a separate decision. Also
not done: muting the microphone while the assistant speaks (declined — Space
push-to-talk already makes self-hearing structurally impossible), and widening
anything about `photoreal` (1,285.6 ms, deliberate per 2026-10-05), now
comparable in size to `share-camera`. The largest unchosen reload cost is
`eager-eval` at 722.8 ms.

**A note on the `deliberate` label.** These rows carried
`deliberate: true, decisionRef` and were still lowered. The label means
"chosen, with a recorded reason" — not "untouchable". What it bought is that
changing them required reading the reason first, and the reason turned out to
be refutable. `bootTimingReport.js` now says so in its header, because a label
read as a freeze would make the instrumentation worse than none.

## 2026-10-28 — Boot timing ships in production, and labels its deliberate holds instead of removing them

**Context.** The owner said loading *"masih agak membutuhkan waktu"* and asked
for it to be instant. I said plainly that instant is not promisable — part of
the latency is third-party upstreams — and offered three paths; they chose
*"Ukur dulu, baru putuskan"*. So this change is instrumentation and a reported
baseline only. Six optimization candidates were identified and **none** were
implemented.

**Why these marks ship in production while `trafficTiming`'s do not.**
`TRAFFIC_TIMING_ENABLED` is `import.meta.env.DEV && ?trafficDebug=1`, and that
gate is correct for traffic: it installs event listeners, a `moveEnd` remover,
correlated trace objects and instrumented twins of real functions. Boot timing
installs none of that — about 17 one-time `performance.mark()` calls plus 11
derived measures, which is unmeasurable against a 2.4-second boot. And a DEV
gate would make `dist/` unmeasurable, which is precisely where the cost under
investigation lives: the parser-blocking 5.46 MiB `/cesium/Cesium.js` exists
only in the built HTML, because `npm run dev` serves Cesium as a module graph
instead. A different cost profile earns a different gate. The module header
says so, so that nobody "fixes" it into DEV-only.

**Why the deliberate holds are labeled rather than shortened.** Three of the
slowest spans are recorded decisions: the photoreal tileset await (2026-10-05,
where created-but-hidden is the point) and the 1500 ms share-restore timer plus
3.0 s camera flight (2026-10-08, which lists lowering the timer under **Not
done**). A table row reading `share-wait 1501.9 ms` invites someone to delete
it. So every `performance.measure` carries a structured-clone-safe
`detail: {deliberate, decisionRef}`, and the reporter prints
`share-wait 1501.9 ms (deliberate — DECISIONS 2026-10-08)`. The verdict travels
with the number as a mechanism rather than as a convention someone has to
remember.

**The measured correction: layer restore is not the cost.** 2026-10-08 justified
the 1500 ms timer partly on saved-layer restore needing the window. The capture
does not support that. On a reload, `layer-restore` is **0.2 ms** and every
individual layer row reads **0.0 ms**, while `share-wait` + `share-camera`
together are **4,524.5 ms of the 6,647.4 ms total — about 68%**. The two holds
*are* the reload. This does not make 2026-10-08 wrong about wanting a hold, and
the timer is deliberately unchanged here; it means the stated reason no longer
matches the measurement, and a future decision to lower it should start from
these numbers rather than from the old rationale. Enabling a saved layer only
arms its own loading path — the fetch finishes behind the lifted splash, by
design — so the phase marks correctly show near-zero and the restore cost is
not where the hold is paying off.

> **Sequel, 2026-10-29.** "A future decision to lower it should start from these
> numbers" is what happened the next day: the hold is now 500 ms and the flight
> 1.2 s. The `deliberate` label and the `decisionRef` on both rows survive — it
> marks a number as chosen, not as frozen — with the ref moved to 2026-10-29.
> See the entry at the top of this file.

- **The boot window closes on the LAST of [splash lifted, layers restored],**
  not on the splash. Closing at splash-hide was my first draft and would have
  discarded exactly the per-layer marks that measuring a restore exists to
  capture, since layers deliberately restore behind the visible app.
- **`queued`→`resolve` is the `RESTORE_CONCURRENCY = 4` queue wait.** Marking
  `queued` at intent-record creation, rather than letting `resolve` be the first
  stamp, is what separates queue wait from module parse cost — the same
  distinction 2026-10-27 had to establish by hand for Overpass.
- **`eager-eval` is anchored at `timeOrigin`, not at a mark.** ES imports
  evaluate before the module body, so the first mark in `main.js`'s module scope
  lands at the *end* of eager parse+eval; its own `startTime` IS the cost. A
  `fromOrigin` span measures from numeric 0, which the User Timing spec reads as
  `timeOrigin` — the only way to express "everything before our first line of
  code", for which no mark can exist. At 1,426 ms median it is the largest cold
  phase after photoreal, so getting this wrong would have hidden the biggest
  number in the table.
- **The harness refuses a dev server** (exit 2 without `--allow-dev`), detected
  by looking for `/@vite/client` in the served HTML rather than guessing from a
  port number. It also never publishes a number from a run that logged a console
  error. A number from the wrong target is worse than no number.
- **Section B replays the hash the app itself wrote,** waiting out
  `sharelink.js`'s 500 ms debounce. A hand-built hash would exercise my idea of
  a share link rather than the real serializer; a timeout yields a skip rather
  than silently measuring a second cold boot and calling it a reload.
- **It reports, and never fails on a duration.** A boot-time budget would turn
  one of the three deliberate holds into a regression on the next run.

**Evidence.** `docs/PERFORMANCE.md` §Runnable boot baseline (28 October 2026)
carries the medians and the candidate table. Candidate 5 came back narrower than
expected: the near-universal `Cache-Control: no-store` across
`src/data/*Proxy.mjs` is real in the source, but a whole boot only reaches four
`/api/*` routes, so those headers cost nothing at startup.

## 2026-10-28 — The voice system prompt splits into four siblings, proven mechanical by its own hash

**Context.** `src/voice/voiceSystemPrompt.js` had grown to 22,566 characters,
past the 20,000-character file-health limit, and it was blocking a push: the
owner was offered "push accepting the debt" or "split it first" and chose
*"pecah dulu"*. Splitting 19 KB of prose that two LLM backends read as a
behavioral contract is the kind of refactor that can silently change what the
assistant does, so the question was how to split it without having to trust a
careful reading of every line.

**What made it safe is a pin that already existed.**
`voiceSystemPrompt.test.mjs` asserts a sha256 and a length over
`GEV_VOICE_SYSTEM_PROMPT` — the JOINED string, not the array. So any split that
concatenates siblings in the original order reproduces the hash, and any split
that reworded, reordered, dropped or duplicated a line cannot. That turned an
editorial judgment into a mechanical operation: slice the exact source byte
ranges into siblings, concatenate, let the hash answer. It did, first try. This
is the same property `toolSchemas.test.mjs`'s pin on `GEV_REALTIME_TOOLS` was
built for, now used a second time — worth noting, because a pin that only ever
guards is cheap insurance, while a pin that also *enables* a refactor has paid
for itself.

**The boundaries are the array's own, not size-driven.** Each line answers one
of four questions: who are you (`…Persona.js`, 2.0 KB), how do you answer a
question (`…Answering.js`, 9.1 KB), how do you drive the app (`…Control.js`,
6.9 KB), how do you draw on the map (`…Annotation.js`, 4.7 KB). Cutting at
equal sizes instead would have put the counting contract and the named-view
mapping in the same file for no reason other than arithmetic.

- **Order is part of the contract.** The persona's language clause says "where a
  rule below pins an exact failure sentence", so the sections refer backward and
  forward to each other as one document. The aggregator's spread order is
  therefore load-bearing, and both the module header and a test say so — a
  future contributor who alphabetizes those four imports would change model
  behavior with a diff that looks like tidying.
- **Why an aggregator rather than four exports the consumers import directly.**
  Four consumers read this module (`anthropicProxy.mjs`, the realtime proxy,
  and two test files), and the thing they need is the whole contract. Pushing
  the concatenation to each of them would put the load-bearing order in four
  places instead of one.
- **Why the new tests pin structure when the hash already pins bytes.** The hash
  proves equality but explains nothing; a reader who wants to know which sibling
  owns the counting contract should not have to diff a checksum. So the tests
  also assert the concatenation order, one subject anchor per sibling, and that
  no line appears in two siblings — that last one because a line duplicated into
  two siblings while another was dropped is the specific failure a length check
  cannot see.
- **`vite.config.js` (936 L / 41,388 C) is still over the limit and was not
  touched.** It is the other known offender and a genuinely different job —
  effectively the backend, with ~20 proxy routes. Named here so the remaining
  debt is explicit rather than implied by this entry's silence.

## 2026-10-28 — Sudut: Atas overrides curated pitches, Samping preserves them

**Context.** Owner request: after clicking the globe button the camera ends up
straight overhead, and they wanted a selectable side/oblique angle "like when
CCTV is active", modeled on OsirisAI's 2D/3D switch. Asked whether this should
govern only the globe button or every camera movement, they chose every camera
movement as a persisted mode: *"Satu sumber kebenaran, tidak ada tombol yang
'lupa' mode-nya."*

No such mode existed. `Cesium.SceneMode` is never used in app code
(`sceneModePicker: false`), and the oblique framing the request pointed at was a
bare inline `toRad(-22)` in `cctvActivation.js` — unnamed, unexported, untested.

**The design tension.** `CITY_POIS` carries ~30 hand-curated per-landmark
pitches (-12 … -45) chosen to frame specific buildings — Empire State at -12
with `buildingHeight: 443`, Pentagon at -40 — plus a pitch chooser
`buildingPitch(bounds)` returning -25/-12/-22/-45/-32 by aspect ratio. A global
mode and per-landmark curation cannot both win.

**Decision — the two modes are asymmetric.**

| Mode | Curated pitch | Rationale |
|---|---|---|
| `Samping` (default) | **preserved** | Those values are already oblique; Samping is a request for oblique. It is therefore a no-op against prior behavior. |
| `Atas` | **overridden** to -90 | Curation is entirely about how a building's FACE reads. In plan view there is no face, so preserving the number while discarding the intent would be the wrong kind of faithful. |

- **Why Samping is the default.** "Default" means what you get having said
  nothing, and what the app did at every pitch-bearing seam before the control
  existed was curated/oblique. Atas-by-default would silently re-aim every
  existing flight.
- **Why not "the mode IS the pitch, full stop"** (Atas -90 / Samping -35, ignore
  curation). It buys total predictability and one number; it costs ~30 curated
  pitches, frames Empire State's roof instead of its 443 m facade, and orphans
  `buildingPitch()` as dead-but-still-tested logic. Not worth it.
- **Why heading and range are untouched.** Only the pitch changes, so Atas reads
  a CCTV camera's coverage footprint or a vessel's surroundings in plan view
  rather than losing the aim. An Atas flight that also zeroed the heading would
  be a different framing, not the same framing from above.

**The globe button needs its own oblique value — derived, not picked by feel.**
At `GLOBE_VIEW.heightM` (18,000,000 m) the camera sits 24,371 km from Earth's
center, so the planet's angular radius is `asin(6371/24371) = 15.15°`. Cesium's
default vertical FOV is 60° (no `fov`/`frustum` override anywhere in `main.js`),
so half-FOV is 30°.

| Pitch | Axis off nadir | Far limb | Verdict |
|---|---|---|---|
| -35 (generic oblique) | 55° | — | aims at empty space |
| -75 | 15° | ~30.15° | clips the frustum |
| **-80** | 10° | ~25.1° | full disc off-center, visible curvature |

Hence `GLOBE_OBLIQUE_PITCH_DEG = -80`. This arithmetic is also what established
that the globe button genuinely CANNOT reuse the generic fallback — a finding
that changed the design rather than decorating it. The flight's HEIGHT is
identical in both modes, which is what keeps the >12,000 km view-scale band and
`resetToGlobeView`'s height watchdog valid.

**Why `CCTV_OBLIQUE_PITCH_DEG` (-22) stays separate from
`OBLIQUE_PITCH_DEG` (-35).** It is calibrated against `focusCctvRecord`'s own
`range` and sphere radius, not against a landmark. It equals `buildingPitch`'s
mid-ratio -22 by coincidence, and a future reader who unifies them on that
basis would decalibrate the CCTV flight. The test asserts they differ, with that
reason attached.

**Restore contract: the raw `pitch` beats `ca`.** A link carrying
`ca=atas&pitch=-30` restores the camera at -30 and leaves the mode Atas, so the
NEXT flight goes nadir. Three reasons, all this file's own doctrine: `pitch` is
an OBSERVATION of where the sender's camera was, and restoring their view is the
point of a share link; `ca` is a PREFERENCE for future navigation, and applying
it to the restored pose would move the recipient away from the sender's framing
— exactly what the `scf`/`ko`/`sci` parse-fallback comments exist to prevent;
and the ordering falls out free with no race, since `applyState` places the
camera and the `onRestore` payload sets the mode.

**Why `ca` needs no era-specific parse fallback**, unlike `scf`/`ko`/`sci`. Those
keys answer "what did an old link that omits this field mean, under that era's
default", and their defaults moved. Every pre-`ca` link was authored when
curated/oblique framing was the ONLY behavior, and carries its own raw `pitch`
besides — so the live default already restores what its author saw.

**Excluded seams, each for a reason, not for lack of time.**

- `flyToViewportBounds` flies to a `Cesium.Rectangle` and passes NO orientation,
  so a whole-city overview stays top-down in both modes. Converting it means
  re-deriving center and range from the padded box, duplicating
  `regionFramingPlan`'s swath math, and putting the antimeridian padding logic
  back in play — that code was paid for. Recorded as a named wart in
  `CHANGELOG.md`, not papered over.
- The celestial ring (nadir IS its geometry; its cancel path calls
  `_autoDisable()`), rocket-launch and radio-footprint plan views (nadir is a
  framing PRIMITIVE for a trajectory or an RF footprint — tilting makes the data
  unreadable), and `SceneDirector` (replays RECORDED camera states; overriding
  them corrupts clips).
- `flyToLandmark`'s own `pitch = -30` destructuring default is preserved rather
  than routed through the -35 fallback. It is curation too, not an absence —
  which is what makes Samping a true no-op. `OBLIQUE_PITCH_DEG` is therefore
  unreachable through that seam by construction, and reachable through
  `worldFocus` with an absent `framing.pitchDeg`. The test documents the
  asymmetry rather than asserting a tidier one.

**Not widening `cameraVerbs.js`'s `[-89, -5]` band.** Atas resolves to -90, one
degree outside it, so a voice `tilt` right after an Atas flight clamps by 1°.
This is PRE-EXISTING — `GLOBE_VIEW.pitchDeg` already shipped -90. Documented,
not patched.

**No voice tool yet.** `move_camera` with `motion:'tilt'` already gives voice a
pitch verb, so voice is not blind to camera angle today. A dedicated tool costs
two hard re-pins (`firstRunExperience.test.mjs`'s byte-length, `radioMarkup.test.mjs`'s
tool count) plus an edit to `voiceSystemPrompt.js`, which is already over the
character limit. Purely additive later with zero migration, because the setter
is public and the mode is a string enum.

**Reject vs coerce are two questions, so they are two functions.**
`normalizeCameraAngleMode` COERCES (a share link, a dataset attribute, and a
stale hash must all resolve to something renderable), while
`isCameraAngleMode` merely RECOGNIZES — and the public setter uses the latter,
because a caller that passed junk is owed an error rather than a silent
default. The first draft asked the coercer "did it return the value
unchanged?", which answers the right question only by accident of
normalization being trim + lowercase, and sits next to a real trap: Samping is
both a valid mode and the junk fallback, so a validity check built on "the
default came back" cannot distinguish a caller who asked for Samping from one
who typed nonsense. Two tests pin exactly that distinction.

**Where the code went, and why not where it would seem to belong.** The mode is
a module singleton in `src/cameraAngleMode.js` (the `scopeMask.js`
`getScopeMaskFeather`/`setScopeMaskFeather` idiom) rather than `StyleManager`
state, because four non-UI modules read it and none should take a UI
dependency. The public setter went into a new mixin `src/uiCameraAngle.js`
rather than beside `setCelestialRingEnabled` in `src/uiPublicApi.js`, because
that file is already over the 20,000-character limit; mixins land on the same
prototype, so the public API surface is identical. Resolving the pitch inside
`flyToLandmark` rather than at its callers covers seven call sites with one
edit.

**Placement, corrected the same day: the control sits in the globe-actions nav,
not in the DISPLAY rail.** It shipped first inside DISPLAY, next to the 3D and
Selestial toggles, on the reasoning that it is a view-geometry control and
therefore a sibling of those. That reasoning was about taxonomy, and the thing
that mattered was reach: `panelAdaptiveLayoutMixin.js` ships `pp-toggles`
collapsed when no preference is stored, and `#pp-toggles.collapsed
.pp-toggle-group` is `display: none` — so a control born in that rail is
invisible until someone opens a panel. The owner looked for it twice and did not
find it, which is the evidence that this is a reach-for-it control rather than a
settings-rail one: the gesture the request described is set-the-angle-then-press-
the-globe, and the globe button lives in `#top-center-actions`. Putting the two
next to each other makes the gesture readable left to right with no panel open.

- **Why not simply un-collapse DISPLAY by default.** The collapse default is a
  recorded decision governing every control in that rail; flipping it to rescue
  one new control would trade a first-run screen full of chrome for a placement
  problem that moving one element solves.
- **Why new `.globe-angle-seg` / `.globe-angle-btn` classes** instead of the
  rail's `.pp-mode-seg` / `.pp-mode-btn`. `#top-center-actions button` forces
  every child to a 36 px circle, which crushes a text label, and
  `src/theme/adaptive.css` deliberately strips background, border and
  backdrop-filter from every button in that nav so the icons read as bare glyphs
  over the map. An icon can survive without a plate; a text pill cannot stay
  legible over bright terrain, so the new classes restore one. The height is
  pinned to the same 36 px so the pill and the round icon buttons share a
  baseline.
- **No JS changed in the move.** The mixin binds on `data-camera-angle` and
  `.active`, never on a parent selector — which is the property that made a
  markup-and-CSS-only relocation possible, and the reason `data-camera-angle`
  was chosen over `data-mode` in the first place.

**Behavior, corrected the same day: the click tilts the camera in place.** The
first build treated the mode purely as a preference for subsequent flights, so
pressing Atas or Samping moved nothing and read as a dead control — the owner's
words were *"masih hanya sekedar tombol aja tapi tidak ada fungsi"*. Root cause
is mine and it is a design error, not a defect: I built what the words "persisted
mode" described and missed what the reference they named demonstrated. OsirisAI's
2D/3D switch acts on what you are already looking at. Offered three behaviors —
tilt in place, always fly to the globe view, or keep it a preference with a
visual hint — the owner chose tilt in place: *"kamera tetap di lokasi, ketinggian,
dan arah hadap yang sama — hanya sudutnya yang berubah."*

- **"In place" is a stronger claim than "change the pitch", and that is the whole
  of the geometry.** Swinging the camera about its own eye point slides the ground
  away: you ask to look down at Jakarta and end up looking down at somewhere else.
  So `_tiltCameraToAngle` resolves the point on the globe currently aimed at
  (`pickEllipsoid` at canvas center), measures the eye-to-target distance, and
  re-places the eye at the new pitch with the SAME target, distance and heading.
  `flyToBoundingSphere` with a **zero-radius** `BoundingSphere` gives exactly
  that — the same centering guarantee `flyToLandmark` already relies on, reused
  rather than re-derived.
- **A separate resolver, because a tilt asks a different question than a flight.**
  `resolveCameraPitchDeg` answers "what pitch should this DESTINATION be framed
  at", which is why its Samping branch preserves curation. A tilt has no
  destination and no curation to preserve — the operator is re-aiming at what is
  already on screen — so the only variable is distance. Hence
  `resolveTiltPitchDeg(mode, altitudeM)`: Atas is always -90, Samping is -80 at
  or above `GLOBAL_VIEW_ALTITUDE_M` and -35 below it.
- **Why that threshold is 150,000 m and not a new number.** It is
  `viewScaleForAltitude`'s existing `global` band in `detectionPolicy.js`. The
  reason -35 fails up there is the same reason the globe button needed -80 (the
  15.15° arithmetic above), so inventing a second constant would give the codebase
  two thresholds that must be kept equal by vigilance instead of one that is
  equal by construction. A test asserts the boundary coincides.
- **The refusals mirror `focusCctvRecord`'s, deliberately.** `cockpit-active` and
  `tracking-holds-view` are the two owners that drive the camera every frame, so
  a tilt there would be overwritten next frame and would fight them visibly in
  the meantime; `no-ground-target` covers a view axis that misses the planet past
  the limb, where there is no "in place" to pivot around; `already-there` (0.5°
  epsilon) keeps a re-click from being a pointless animation. In every case the
  MODE still lands and only the motion is skipped, so the control is never
  silently inert. The reasons are machine-readable in the manner of
  `CCTV_FOCUS_RESULT` rather than booleans, which is what let the whole refusal
  matrix be tested in Node with no viewer.
- **Why `tilt` is an option defaulting to true, rather than a second method.**
  The restore paths need "set the mode, move nothing", and that is the SAME
  operation minus one step — a `setCameraAngleQuietly` sibling would duplicate the
  guard-and-sync body to express a boolean. Both restore call sites pass
  `tilt: false` for the reason the `pitch`-beats-`ca` contract above already
  establishes: tilting on restore moves the recipient away from the framing the
  link exists to reproduce.
- **Why the geometry lives in a Cesium-free module.** `src/cameraAngleTilt.js`
  decides pitch, range, duration and refusal; `uiCameraAngle.js` holds the three
  Cesium calls. That split is what makes the interesting half testable without a
  viewer or a GPU — the same reason `trafficFeedPresentation` sits outside the
  traffic layer.

## 2026-10-27 — The Overpass deadline follows the mirrors' queue, bounded by a sweep ceiling

**Context.** Traffic drew nothing in any viewport without a cache entry.
`/api/overpass` returned `502 Overpass proxy error` after ~45 s, which read like
"the mirrors are down" — the 2026-10-21 outage shape above.

**Root cause — the mirrors were UP and we were hanging up on them.** Measured
against the traffic layer's own `majorOnly` query body (`out geom qt;`, Jakarta
viewport, exact proxy User-Agent):

| Mirror | Result |
|---|---|
| `overpass-api.de` | **200 in 37.5 / 43.6 / 44.0 / 55.1 s**, 0.5–3.2 MB |
| `lz4.overpass-api.de` | 406, then 502 "All query workers are busy" |
| `overpass.private.coffee` | 60 s, zero bytes — accepts TCP, never answers |

`OVERPASS_TIMEOUT_MS` was 22 s, so every one of those successful answers was
aborted while in flight. The breaker then did exactly its job on bad input:
three host-attributed failures parked all three mirrors on the 1/5/15 min
ladder, and the layer failed fast with nothing to serve.

The decisive detail is WHERE the time goes. The query already asks the server
for `[timeout:12]`, and a 3.2 MB answer arrived at 43.6 s — so the wait is the
mirrors' **request queue plus transfer**, not query execution. Their own 502
body says it: "All query workers are busy". A deadline derived from the QL
timeout is therefore measuring the wrong thing, which is why 22 s looked
generous and was not.

**Decision.** Raise the per-mirror ceiling to 60 s (above the measured 55 s
worst case), and add `OVERPASS_SWEEP_BUDGET_MS` (75 s) to bound the sweep.

- **Why not raise the per-mirror timeout alone.** A host that accepts TCP and
  then hangs costs its full allowance — measured at 60 s for
  `overpass.private.coffee`. Three of those would strand one request for three
  minutes, strictly worse than the 66 s the 22 s ladder cost. The ceiling is
  what makes the higher per-mirror budget safe.
- **Why the budget is spent, not divided.** `overpassAttemptTimeoutMs` hands the
  next attempt `min(perMirror, remaining)`. A slow-but-alive first mirror is the
  common case and deserves the full window; whoever follows gets the remainder.
  Dividing the budget up front would cap the healthy mirror at 25 s and
  reintroduce the bug.
- **Out of budget is not a host fault.** A mirror reached with zero remaining is
  skipped without `noteOverpassEndpointOutcome` — it was never contacted, so
  parking it would be a verdict on our clock, not its health. This is the same
  host-fault / query-fault distinction the 2026-10-21 breaker entry draws, with
  a third category: our-fault.
- **Why not simply shorten the query.** The two-pass loader already fetches
  `majorOnly` first for exactly this reason. The 3.2 MB measured here IS the
  cheap pass; there is nothing left to trim without dropping road classes the
  layer renders.

**Evidence it worked.** Same previously-502 bbox through the running proxy:
`200`, 1.9 MB, 32.8 s, `X-Overpass-Cache: MISS`,
`X-Overpass-Upstream: https://overpass-api.de/api/interpreter` — a real upstream
answer, not a cache hit. The repeat request: `200` in 22 ms, `X-Overpass-Cache:
HIT`, so the long first wait is paid once per viewport and the 60-day road TTL
keeps it.

**Not changed.** The breaker ladder, the serve-stale-at-any-age rule, the 502
itself, and `OVERPASS_MAX_QL_TIMEOUT` (30 s) — the server-side query budget is a
property of the query's cost and was never the thing timing out.

**Still unproven.** Whether 37–55 s is this mirror's steady state or congestion
on the day. Six samples inside one hour cannot separate those, and
`overpass.private.coffee` has one observation; it stays in the list rather than
being removed on a single data point.

## 2026-10-26 — Empty env vars are pruned BEFORE `loadEnv`, not filtered after

**Context.** `/api/realtime/token` answered `503 OPENAI_API_KEY is not set`
under `npm run dev` while `.env` held a valid 164-char key. The same `.env`
worked under `scripts/dev-fresh.sh`.

**Root cause.** Two layers, and the obvious one was the wrong one. The config
guarded its assignment with `if (process.env[key] === undefined)`, and because
`'' === undefined` is false, an empty shell export (`export OPENAI_API_KEY=`)
appeared to be the override that shadowed `.env`. Fixing *that* guard changes
nothing, which is how the real cause surfaced: Vite's `loadEnv` **itself**
defers to a matching `process.env` entry, so with an empty export present
`loadEnv` returns `''` for that key and the parsed `.env` value never reaches
the config at all. Measured directly: with the empty var set, `loadEnv` →
`''`; with `env -u` on the same key, `loadEnv` → `len=164`. Both sides of the
assignment were `''`, so no assignment-time guard could have recovered it.

**Decision.** `loadCheckoutEnv` reads the dotenv files, prunes from
`process.env` every key that came back empty, then re-reads with nothing left
to shadow it. The second read is skipped when nothing was pruned, so the
normal path still pays for exactly one read.

**Why pruning and not a merge of the parsed files.** Re-parsing `.env`
ourselves would duplicate Vite's file precedence (`.env`, `.env.local`,
`.env.[mode]`, `.env.[mode].local`) and drift from it on upgrade. Letting
`loadEnv` stay the single parser and removing only the entries that confuse it
keeps one source of truth. `scripts/read-dotenv-value.mjs` already used this
exact hide-then-read technique for the same reason — the dev server just was
not doing it for itself.

**Why empty means absent.** Nothing downstream can tell an empty key from a
missing one: every consumer tests `if (!apiKey)`. A key blank in `.env` still
stays absent after pruning, so the proxy's 503 remains truthful instead of
becoming a confusing upstream auth error. Whitespace is treated as empty for
the same reason. `CCTV_CALTRANS_DISTRICTS` keeps its documented empty-string
kill switch because `dev-fresh.sh` passes it explicitly, not via this path.

## 2026-10-22 — The traffic fetch center snaps to a 0.0125° grid

**Context.** This is the root-cause fix deferred by the TTL entry below. Raising
the road TTL made cached tiles *live longer*; it did nothing about the reason
they were barely reused.

**Root cause.** The Overpass cache key is a SHA-1 of the exact query text, and
the query embeds the bbox. `clampBoundsAroundCenter` built that bbox around the
live camera look-at point with no quantization, so two views metres apart
produced different query text and therefore a guaranteed cache miss. Measured on
the real cache: 598 road payloads occupied only 67 distinct 0.05° cells (~8.9x
redundant fetching); reconstructing fetch-box centers from 500 cached payloads
showed 372 distinct positions where a grid would have produced far fewer.

**Decision.** Snap the fetch CENTER onto a fixed global grid before building the
box, pitch 0.0125° (≈1.4 km, a quarter of the 0.05° box span).

- Pitch picked by measurement, not feel. On those same 500 boxes: 0.01° → 4.31x
  dedupe, **0.0125° → 5.26x**, 0.025° → 6.33x. Coarser dedupes better but slides
  the box further from the look-at point and starts fighting
  `MIN_CENTER_SHIFT_KM` (0.35 km), which gates small pans.
- Bounded error: snapping moves the box at most half a pitch per axis (~700 m),
  well inside the ~2.8 km half-span, so the point the user is looking at always
  stays inside the box fetched for it. There is a test asserting exactly this.
- **The box is moved, not enlarged.** The tempting alternative — grow the box to
  cover a whole grid cell — is wrong here: `allocateRoadDotBudgets` spreads
  `MAX_DOTS` (6000) across every road the fetch returns, filtered by road class
  only, with no viewport cull. A bigger box would hand dots to off-screen roads
  and visibly thin traffic in view.
- Longitude snaps on the same degree grid as latitude, so cells narrow toward
  the poles. Accepted deliberately: it keeps the grid seam-free at any latitude,
  and the layer only runs below 8 km altitude where cells are small anyway.
- The quantizer rounds to 6 decimals. Without it the raw pitch multiple carries
  float noise (`29.999999999999996`) that reaches the cache key as a distinct
  string and silently defeats the whole mechanism.

**Measured result.** Driven through the real `clampBoundsAroundCenter` →
`buildOverpassQuery` → normalized-cache-key path, a realistic slow pan (24
camera updates, ~44 m each) produces **2 distinct Overpass keys instead of 24**.

**Not changed.** The box span, the look-at derivation (`deriveFetchCenter`, C4),
the overlap/center-shift gate, and the client `_tileCache` keying — which keys on
the clamped bbox and so inherits the dedupe for free.

## 2026-10-22 — Road tiles keep for 60 days on disk, and the disk cache gained a size bound

**Context.** The mirror de-aliasing + breaker work of 2026-10-21 made a total
Overpass outage cheap to detect, but it did not make roads *appear*: the proxy's
serve-stale path can only serve what is on disk, and road tiles expired after
7 days. The question asked was how to make road data survive a full outage.

**What the measurement showed.** Two findings, and the second one changed the
plan:

1. Road payloads are not expensive to keep. 598 road payloads were on disk, and
   their bboxes fell into only 67 distinct 0.05° (~5.5 km) cells — **8.93
   payloads per cell**. The redundancy is because `clampBoundsAroundCenter`
   centers each bbox on the live camera with no grid snapping, and the cache key
   is a SHA-1 of the exact query text, so a bbox differing by meters is a total
   miss. A longer TTL makes those near-duplicates useful for longer; it does not
   create them.
2. Nothing ever deleted a disk entry. `readOverpassDisk` filters expired entries
   on READ only, so the directory was unbounded — measured at **939 files /
   369 MB over a 47-day span**.

**Decision.**

- Road-class queries (matched on the traffic layer's `highway` selector) get a
  60-day disk TTL, between the 7-day default and alongside the 30-day
  boundary class. 60 days ≈ two months of construction-timescale change, which
  is the rate the road graph actually moves at; the failure mode of a stale road
  tile is a missing new road, not a wrong one.
- A query matching both classes keeps the **boundary** TTL. Boundary pivots are
  the multi-MB, 10–25 s fetches, so when in doubt keep the expensive one.
- Eviction became mandatory rather than a nicety. Raising the TTL converts the
  directory from dead weight into a long-lived store, and an unbounded
  long-lived store on someone's laptop is a bug. 600 MB was chosen *above* the
  369 MB that 47 days of real use produced, so ordinary exploration never
  evicts; coldest-cached entries go first, because the cost of evicting one is
  exactly one refetch.
- The sweep runs every 25 writes, not every write: it stats the whole directory,
  and the thing it guards against accumulates over days, not seconds.
- The sweep is driven from `writeOverpassDisk` because writes are the only thing
  that grows this directory; a separate timer would be a second lifecycle to own.

**Why separate modules.** `overpassDiskBudget.mjs` and `overpassSimplify.mjs`
are both extractions forced by file health — `overpassCore.mjs` was already at
its ceiling. The split is not arbitrary: budget planning is a pure function of
(entries, budget) and geometry decimation is pure geometry, so both test without
a filesystem or network, while the core keeps the cache/fetch orchestration that
genuinely needs them.

**Not changed.** Grid-snapping the traffic bbox before it becomes a cache key is
the actual root cause of the 8.93× redundancy and would cut Overpass traffic
~9×; it is deliberately deferred, because it changes client-side fetch behavior
and belongs in its own change set. Nothing makes roads appear for an area that
was never visited while every mirror is down — only bundling static road data
would, and that is rejected (runtime fetch is the project default, silently
stale bundled data is worse than an honest miss, and ODbL share-alike applies).

## 2026-10-21 — Overpass mirrors are de-aliased and carry per-host failure memory

**Symptom.** Traffic stopped loading: `trafficLoad.js` logged
`Overpass API returned 502` on every viewport move, and each attempt sat for
roughly 45 s first.

**Root cause.** Two separate things, both upstream-triggered but both made worse
by our own list.

1. All three real Overpass hosts were down at once (`overpass-api.de` and
   `lz4.overpass-api.de` refused TCP on 443 and 80; `193.219.97.30` accepted TCP
   and answered `GET /` in 0.75 s but never answered `/api/status` or
   `/api/interpreter` — webserver alive, Overpass backend dead). The proxy's
   serve-stale path only covers viewports already in the 24 h memory / 7-day
   disk cache, so a fresh viewport legitimately had nothing to serve and
   returned 502. That part was correct behavior.
2. `OVERPASS_UPSTREAMS` listed four entries for three machines:
   `overpass.kumi.systems` is a CNAME to `overpass.private.coffee` (confirmed
   against the system resolver, 1.1.1.1 and 8.8.8.8 to rule out local
   tampering — both land on `193.219.97.30`). The duplicated host was the
   *hanging* one, so each failed request paid `OVERPASS_TIMEOUT_MS` twice for
   one dead box, and the sweep had no memory: the client's two-pass loader
   re-paid the full sweep on every viewport move.

**Decision.** Keep one entry per distinct host, and give the sweep failure
memory, splitting failures by whose fault they are.

- **De-aliased list.** `overpass.kumi.systems` removed. The constant's doc
  comment now requires resolving a new mirror before adding it. (Note
  `overpass-api.de` and `lz4.overpass-api.de` *share* `65.109.112.52` in DNS but
  are documented as distinct instances with separate backends, and behaved
  differently during the outage, so both stay.)
- **Host fault parks the mirror.** Timeout/abort, refused connection, DNS, TLS,
  5xx, and rate limit are properties of the host, so the mirror is parked on a
  1 min → 5 min → 15 min ladder. The ladder is gentle at first because a single
  failure is usually a blip, and capped at 15 min so a recovered mirror is
  always retried within one exploration session — a parked mirror is a pause,
  never a blacklist. Any usable response resets it to rung one.
- **Query fault does not.** An Overpass `runtime error`/`timed out` body, or a
  response above our read cap, means the host answered and *this query* was too
  expensive. Parking the mirror there would let one multi-MB boundary pivot
  strand the cheap road fetches queued behind it, so those outcomes clear the
  memory instead. This is the distinction `noteOverpassEndpointOutcome` owns.
- **Total outage costs one probe.** When every mirror is parked, the sweep tries
  exactly one — the mirror closest to recovery, so probes rotate across hosts
  instead of hammering one. The caller's whole fallback is its stale cache, and
  that is only worth reaching quickly; spending one timeout per mirror first
  bought nothing. A failed probe pushes that host's cooldown furthest out, which
  is what makes the rotation self-organizing with no extra state.
- **Process-lifetime state, not persisted.** The most common reason to restart
  the dev server is that the operator changed something, so a restart should
  start optimistic rather than inherit a stale verdict.

**Why a separate module.** `overpassCore.mjs` was already at the 500-line limit.
The breaker is self-contained policy whose scheduling decision is a pure
function of (endpoints, state, now) — the live `Map` is only a default argument —
so it tests without timers or network and leaves the core's call sites one line
each.

**Not changed.** The 502 itself, the serve-stale-at-any-age rule, and
`OVERPASS_TIMEOUT_MS`. When every mirror is genuinely down and the viewport was
never cached, there is no road geometry to show; this change makes the app say
so in seconds instead of ~45 s, it does not invent data.

## 2026-10-12 — CCTV: hls.js first, native HLS only as its fallback

**Decision.** `attachHlsJs` is the single entry for HLS feeds. It tries hls.js
(`Hls.isSupported()`, an MSE capability check); only when that is false, or the
hls.js chunk fails to load, does `attachNativeHls` hand the URL to the browser's
own engine, with the `cctvNativeHlsWatch.js` no-data watchdog.

**Why.** The old rule used `video.canPlayType('application/vnd.apple.mpegurl')`.
Chrome 147+ returns "maybe" for it, yet the native engine failed on these
unofficial feeds (`PipelineStatus::DEMUXER_ERROR_COULD_NOT_PARSE` after about 30 s,
seen in a probe on two machines). With no hls.js instance on that path the error
reached no recovery code and the frame froze for good. hls.js documents
`Hls.isSupported()` as the discriminator (video-dev/hls.js#7827, not re-checked
online when this was merged: the web tools were unavailable).

**Trade-off.** Safari now also runs hls.js when it has MSE; if that proves worse
there, the fallback order is the one line to revisit. Unproven on real hardware
here: the fix is covered by unit tests with a fake Hls, not by a browser run.

## 2026-10-08 — CCTV: self-healing HLS player and honest playback status

**Decision.** `attachHlsJs` delegates to `createHlsSelfHeal`
(`src/data/cctvHlsSelfHeal.js`): in-place recovery first, then destroy and rebuild
the player with exponential backoff instead of giving up for good. Network
recovery calls `loadSource(url)` instead of `startLoad()`. The runtime records
the player state and the plane/badge show it instead of the health message.

**Why.** Reports of "status ok but live not shown" on active cameras. `ok` is set
from the playlist fetch only, so it says nothing about decoded video; the plane
then painted "Live stream connected" over black. Separately the old handler
destroyed the player after the recovery budget with no re-attach, so one bad
minute meant black until reselection.

**Why `loadSource` over `startLoad`.** `startLoad()` resumes from the last
playhead; on these 7-30 s live windows that position has usually left the
playlist, giving a segment 404 hls.js will not retry. `loadSource` is the same
clean restart the tab-return reload already uses (`cctvHlsVisibility.js`).
Suspected from hls.js source and one Denpasar 404 (`seg3537` vs live edge ~3650);
not reproduced in a browser, so treat the restart choice as unproven mitigation.

**Why the backoff is slower for `offline` sources.** A provider-removed feed will
not come back in seconds; probing it every 2-30 s only adds proxy load.

**Follow-up (same day): empty playlists.** The owner saw `WAITING FOR VIDEO` for a
long time on `bmtol-unofficial-jakcik-km-67-000`. Cause: `<Jasamarga live host>`
answers every playlist request with 200 and 0 bytes (or 502); the proxy still wrote
`ok`, and neither hls.js nor a native `<video>` raised a fatal error, so `connecting`
never ended. Fixes: the proxy validates `#EXTM3U` before writing `ok`; the player
treats `HLS_CONNECT_TIMEOUT_MS` (20 s, above the slowest measured segment fetch of
14 s) without a buffered fragment as "no data" and rebuilds. Why the source is
empty is unknown (server down vs. blocking outside clients); headers (Referer,
Origin, User-Agent, Accept) made no difference. These cameras are not marked
`offline`: the cause is not proven permanent. Whether Chrome 150 plays HLS natively
(which would bypass hls.js) was not verified; the native watcher covers both.

**Not done.** Remaining proxy hardening (timeouts on `/media/:id` and `/rel`, retry on a
refused connection, zero-byte segment to 502, `/rel` failures into health) is a
separate change. Whether zero-byte segments stall hls.js is still unproven.

## 2026-10-08 — CCTV: a dead source is `offline`, not `degraded`

**Decision.** `/api/cctv/media/:id` writes health status `offline` (not
`degraded`) when the provider answers 404/410 or the host is unresolvable
(`ENOTFOUND`/`ECONNREFUSED`); the panel badge says `CAMERA OFFLINE · SOURCE DOWN`.

**Why.** Dead Bandung feeds (HTTP 404) and "playing but mislabelled" feeds both
showed the same `UPSTREAM · DEGRADED`, so the owner read provider outages as app
bugs. A separate status lets the UI say whose fault it is.

**Why only 404/410 and DNS/refused.** 5xx, 401/403/429 and timeouts are
indistinguishable from a transient or throttled upstream; calling those "offline"
would hide recoverable problems and mislead. Unproven cases stay `degraded`.

**Also fixed.** The media-type check was `contentType.includes('mpegurl')`,
case-sensitive, so the Pelindung type `application/x-mpegURL` was flagged
"Unexpected media type" even though the manifest branch (case-insensitive)
played it. Both now share `isManifestContentType`.

**Not done (unproven).** Zero-byte / in-place-overwritten ring-buffer segments
on the Pelindung servers may stall hls.js; not reproduced in a browser, so the
proxy is unchanged for them.

## 2026-10-01 — Large files split into small modules; track-regression timing made frame-adaptive

Sixteen files of 1,700–5,400 lines (`cctv`, `flights`, `militaryFlights`,
`rocketLaunches`, `traffic`, `satellites`, `radio`, `aisLiveVessels`,
`militaryAwareness`, `worldOverlay`, `gevRealtime`, `cockpitViewController`,
`manager`, `ui`, `gevActions`, `annotationResolver`) were split with no
behavior change. The goal was that a future change reads one small module,
not a whole file. Moving pure helpers out was tried first and rejected:
`cctv.js` only fell to ~4,150 lines because 58 module-level `let` variables
were shared across every cluster.

- **State into `S`.** Layers are object-literal singletons without `this`, so
  mixins do not apply. Module-level `let` state moved into one exported
  object (`<layer>State.js`) and `_x` became `S._x`, mechanically and scope
  aware; after that, functions move to any module that imports `S`. Cost is
  one property lookup on a monomorphic object in hot paths such as the 12 Hz
  fleet tick, which is not measurable. Classes keep the repo's existing
  mixin pattern instead.
- **What stays whole.** `DataLayerManager`'s toggle/lifecycle state machine
  stays in `manager.js` (1,121 lines) because the race-guard ordering is the
  documented bug class. The `StyleManager` constructor stays in `ui.js`
  (about 800 lines): splitting it into ordered `_initXxx()` methods would change
  the constructor's shape, and its order carries invariants ("before style
  stages", "before panel chrome"), for a gain judged not worth that risk.
- **Equivalence proof.** Each split was checked by moving code verbatim
  (position slices, not rewrites), a free-variable scan of every module, a
  standalone `import()` of each module, and an esbuild bundle comparison,
  then `npm test` and `npm run build`. The one-shot codemods are kept in
  `archive/split-codemods-2026/` for traceability; their paths and `--write`
  behavior make them unsafe to rerun without manual review.
- **Why `test:track` showed 2–9 failures at machine load above 8, on the
  unsplit build as well.** The harness assumed a render rate the headless
  SwiftShader browser does not have. Frame windows allowed 1.5 s per frame
  and `__dfSettle(900)` waited 900 ms of wall clock, but a frame takes
  0.5–5 s under load (measured median 1.3–2.1 s) and only 1 frame rendered in
  900 ms, so windows timed out (`frames=18/30`) and `display-floor`
  assertions read a stale, not-yet-recomputed value. Windows now allow 10 s
  per frame and settle waits for 4 real frames; assertions are unchanged.
  Three consecutive runs at load 9–11 passed 108/108.

## 2026-08-23 — First-run mission launcher

`src/firstRunExperience.js` (`#first-run-launcher`, styles at the tail of
`style.css`). After startup
settles, a fresh session gets one card offering **Live Contacts · Space
Missions · Environmental · Explore manually**. No layer and no optional API
call happens until a tile is clicked. The right-hand DISPLAY rail
(`pp-toggles`) now starts **collapsed** on a first run rather than expanded —
a stored collapse state still wins, as before.

**The ENVIRONMENTAL tile is quakes AND fires** — live USGS earthquakes plus
NASA FIRMS active fires (`layerIds: ['earthquakes', 'local-firms']`), with the
tile subcopy naming both. **The launcher optimizes for the fully configured
experience:** it does not trim what it offers down
to the lowest-configured install. The mission does not branch on whether a key
is present — everyone gets the same tile.

Keyless, the honest surface is the **layer row**, which reads
`UNAVAILABLE · NASA FIRMS · LIVE · KEY REQUIRED`, and the earthquakes half
still delivers in full. The shared loading reducer now treats an explicitly
declared missing optional key as a configured terminal state rather than a
failed multi-layer mission, so the global chip completes without showing
`LOAD FAILED`. A genuine lifecycle or fetch failure still retains failure
priority.

**Acceptance changed with that ruling (2026-08-23).** `qa-firstrun` no longer
asserts "a keyless Environmental never shows a failure chip" — that stopped
being a launch requirement when the tile went back to promising both feeds.
The Environmental section now **branches on the observed key state** and says
which branch it took: KEYED asserts both datasets actually arrive and that no
LOAD FAILED banner appears while the mission runs; KEYLESS asserts the
layer-row honesty (`KEY REQUIRED`), the quakes half loading, and that the
deliberate missing-key state never becomes a global failure.

**An INFRASTRUCTURE tile is deliberately absent.** It was built, playtested,
and cut: one click enabling `local-datacenters` + `local-dams` +
`telegeography-submarine-cables` puts ~5,700 entities on a full-earth view and
the frame rate goes with them. The layers are unchanged and still reachable by
hand and by voice ("infrastructure mode" is still mapped). Do not re-add the
tile before the bundled-infra globe-LOD declutter lands — that is the real
fix, and it is post-launch work.

**Show policy — it is NOT one-shot.** Precedence, highest first: a share link
never sees it → `?welcome=0` suppresses → `?welcome=1` replays (past both
suppressions, for demos/support) → the durable
`localStorage['gev:first-run-mission:v1'] === 'suppressed'`, written **only**
by the "Don't show this again" checkbox → the per-session
`sessionStorage['gev:first-run-mission-session:v1'] === 'dismissed'`, written
by **every** close path (mission, Explore, ESC). So it returns each fresh
browser session until the visitor ticks the box; clearing storage un-ticks it,
which is accepted. Both stores fail open — an unreadable store still shows the
launcher rather than silently swallowing first launch.

**What a mission may persist (do not "simplify" this).** Layer enablement is
durable in this app (`gev:layer-state:v2`, written by
`LayerStateCoordinator._commitExplicit` only for origin `user`/`voice`/`tool`).
A mission enables **its own** layers at `origin: 'user'` — durable, exactly as
clicking those rows is, because picking the mission *is* that choice. The two
Context missions also expand the Context panel, as the visible tabs do; the
globe missions open no panel. Everything else is off limits: detection
mode/density, `gev:detection-allocation:v1`, 3D models, feather, and above all
`_detectionUserOverridden` — setting that flag means "the operator hand-edited
detection" and would silently disable the CRT/NVG/FLIR auto-preset contract for
the session. The full table is a comment block in the module and is pinned by
`src/firstRunExperience.test.mjs`.

**Voice is instruction-only.** Both globe missions are expressible with
shipped tools (`set_layer_visibility`'s enum already carries
`local-datacenters`, `local-dams`, `telegeography-submarine-cables`,
`local-firms`, `earthquakes`; `zoom_to_globe` supplies the camera), so
`GEV_REALTIME_TOOLS` is **byte-identical to `main`** and pinned by sha256 in
the unit suite. One instruction paragraph in `vite.config.js` teaches the
phrase mapping; deleting it is the complete rollback.

**ESC arbitration — three rules, do not collapse them into one.** (1) The
launcher **yields**: a MutationObserver watches `body` for the surfaces that
take the screen (`cockpit-mode`, `scene-playback-mode`, `recording-mode`,
`ui-clean-view` — `EXCLUSIVE_SURFACE_CLASSES`, kept in step with the CSS hide
rule by a unit pin), and session-dismisses rather than contesting the key; if
one is already up at init it **waits** instead of appearing over it. (2) A
surface can take the screen with **no class to watch** — the Cesium attribution
lightbox is full-screen at `z-index: 200` against the card's `175`, which left
the launcher measurable (`getClientRects()` non-empty) and buried, so ESC
dismissed a card nobody could see and burned the session flag. `isTopmost()`
therefore also **hit-tests the card's own centre** with `elementFromPoint`; any
overlay, classed or not, disarms the handler. Every inconclusive answer counts
as uncovered, so the guard can never be why ESC stops working. (3) A small
control that claims only the **key** (a disclosure, a popover) is not something
to yield to: whoever handles ESC first calls `preventDefault()` **and**
`stopImmediatePropagation()`, and the launcher skips `defaultPrevented` events.
`stopPropagation()` alone does **not** stop later listeners on the same
`document` — that is exactly how the compact Radio disclosure made one key
close the disclosure *and* dismiss the launcher.

**Accepted:** a surface class that never clears means no launcher for that page
load, with no timeout. None of the four classes is restored at startup, so an
already-blocked init is an error path, while a long recording or clean-view
session is ordinary — a "reveal anyway" timer would trade a benign no-show for
the card punching through a recording in progress. The no-show is benign: the
handler is inert, no session flag is written, the observer still reveals the
card if the class clears, and it returns next session either way.

**Blocked storage un-ticks the box.** "Don't show this again" is a claim about
the future, so a refused `setItem` reverts the checkbox and says so in the
status line instead of showing a saved preference that was never saved.

Gates: `node scripts/qa-firstrun.mjs --url <app>` (in-app checks across eight
independent sections) plus its `--teeth` negative control, which removes
the launcher and requires EVERY launcher-dependent section to go red — it
always exits non-zero, `1` meaning the control is healthy and `2` meaning it
is not. Plus the unit pins above.

## 2026-08-08 — Performance waves 1+2 — render governor and scope mask

The app idles via an explicit render
governor (`src/renderGovernor.js` — hold/release from every per-frame
animator; discrete mutators call `governorRequestRender`). Any NEW
per-frame visual animation MUST register a hold; any new discrete scene
mutation MUST request a frame — `scripts/qa-perf.mjs` is the gate. The
circular scope is an explicit canvas (`src/scopeMask.js`, DISPLAY-rail
SCOPE toggle + FEATHER slider, hash keys `sc`/`scf`) — it is NOT the
six zero-intensity style stages anymore (those are disabled; see the
history note in `_initStages`). Hidden tabs stop the render loop.
The scope's OUTSIDE terminus is **altitude-adaptive** (2026-08-17): 0.94
at/above **10 Mm**, so
faint stars survive in the corners of a TRUE full-globe view, fading quickly
(smoothstep) to fully opaque by **7 Mm** — every working altitude below that
is solid black, because there the same 6% bleed reads as smeared geometry.
FEATHER is unaffected by the terminus ramp and there is NO new slider (its own
default later moved 35 → 0 on 2026-08-22, 0 → 8 on 2026-08-23, and 8 → 11 at
the 2026-08-24 final lock; see Current
Global Post Defaults); hash key
`sce` pins the terminus and is **clamped to 94..100 on BOTH parse and write**
(out-of-range clamps into the band; absent or non-numeric = the adaptive
default), so a shared link can neither freeze the ramp by accident nor carry
an unsupported sub-94 terminus. Repaints are gated on a quantized 0.005 alpha
step, so a full 20 Mm→ground descent costs 12 canvas repaints (the alpha span
sets that, not the altitude span) and a parked camera costs zero. That
quantization also means the PAINTED value plateaus at each end of the band:
measured, the painted terminus stays 0.94 from the top of the band down to
~9.63 Mm (first step), and is solid black from ~7.37 Mm (last step) rather
than exactly at the 10 Mm / 7 Mm clamp heights. SCOPE OFF costs less still:
no height sampling and no canvas work after the single clear on the disable
transition. The hard-crop (FEATHER 0) path honors the same terminus.

## 2026-09-17 — Performance wave 3 — conditional render holds on ais-live-vessels, traffic, satellites, rocket-launches replay

Conditional holds landed on `ais-live-vessels`,
`traffic`, `satellites`, and the `rocket-launches` mission-replay mode.
Waves 1+2 stopped a handful of animators from holding continuous render
forever; this wave applies the same "hold only while genuinely needed"
discipline to four more layers that had been holding unconditionally for
their entire enabled lifetime — the same class of cost `renderGovernor.js`'s
own header quantifies (~60% GPU / ~54% of a CPU core with ZERO layers
enabled and a parked camera, before the governor existed). Each follows the
`militaryAwareness.js` shape: a pure predicate evaluated on an existing
cadence (no new polling loop), feeding a `sync<Layer>RenderHold()` that
acquires/releases the hold; `enable()`/`init()` call it once immediately so
a layer enabled with something already visible does not wait a tick to
hold; `disable()`/`destroy()` keep their unconditional release as a hard
backstop.
- **`aisLiveVessels.js`** — AIS billboards don't dead-reckon between polls
  (positions are written directly from the latest fix and held static), so
  the only genuine per-frame need is the existing focus/de-emphasis
  transition. `syncAisRenderHold()` reuses the file's own
  `focusPassIsNeeded(focusTarget, activeFocusCount)` predicate (already
  imported from `focusDeemphasis.js`) and runs at the top of
  `updateVisibility()`. A poll landing while idle still requests a frame
  explicitly (`governorRequestRender('ais-vessels-poll')`) so a background
  update is never invisible until an unrelated camera nudge repaints it.
- **`traffic.js`** — `trafficNeedsContinuousRender({ dotCount })` — dots only
  exist for the loaded/bounds-clamped viewport, so existence is already a
  reasonable on-screen proxy; `syncTrafficRenderHold()` runs at the end of
  `animate()` every tick. Checked and accepted as harmless: `dot.t`'s
  capped-`dt` motion resumes seamlessly (no teleport) if `animate()` stalls;
  `dot.stoppedUntil`/`dot.creep.until` are absolute wall-clock timestamps
  that keep expiring in real time regardless, so a dot may resume from a
  stop a few seconds early — cosmetic only, on a dot that was off-screen the
  whole time it wasn't ticking.
- **`satellites.js`** — `satellitesNeedContinuousRender({ showPoints,
  anyPointOnScreen })`. The on-screen scan piggybacks on the EXISTING
  `_propagateAll()` 1 Hz cadence (200 ms while tracking) rather than adding
  a second one; `_preRenderTick()` reads the cached boolean every frame at
  near-zero cost. Known, deliberately-uncollapsed overlap: while a specific
  satellite is tracked, `main.js`'s independent `'tracked-entity'` hold
  already keeps the scene continuous, making this layer's own hold
  redundant during tracking — commented in source so it isn't "fixed" into
  a bug later.
- **`rocketLaunches.js` (carve-out only)** — mission **replay** is a
  discrete, explicit opt-in mode (same shape as `cctv.js`'s `cctv-adjust`
  calibration hold), so it got its OWN hold, `'rocket-replay'`, acquired in
  `startMissionReplay()` and released in `stopMissionReplay()` — every one
  of that function's 11 call sites funnels through it, so no other call
  site needed a direct edit. The layer-wide `'rocket-launches'` hold in
  `enable()`/`disable()`/`destroy()` is unchanged by this carve-out.
  `updateMissionFrame()`'s own unconditional per-frame horizon-occlusion
  sweep is explicitly OUT OF SCOPE for this wave — deferred to its own pass
  with dedicated pan/zoom/rotate visual QA, since it shares the
  `percentageChanged` camera knob `traffic.js` already flags as a
  cross-layer footgun.
- **Explicitly NOT touched this wave: `flights.js` / `militaryFlights.js`.**
  Both still hold unconditionally. `detectionRenderDemand.test.mjs` pins a
  regression, *"aircraft brackets stay prompt because the aircraft layers
  hold the render loop"*: detection paints its HUD AIR brackets from live
  aircraft positions every frame and takes no part in detection's own
  change-notification system, so the only reason a bracket doesn't go stale
  on a parked scene is that the aircraft layers force continuous repaint for
  unrelated reasons. A parked aircraft at a gate still needs its bracket
  kept fresh, so a "genuine on-screen motion" predicate does not coincide
  with detection's actual need — fixing this properly means giving
  detection its own per-object delta signal (real, separate design work),
  not just gating the existing hold. Left alone on purpose, given this
  territory's own documented history of four prior tracked-camera
  regressions (`track-regression.mjs`'s own comment) and its harder,
  tolerance-based `npm run test:track` gate.
- Verification for the four changed layers: new predicate/governor-wiring
  tests per layer (`aisLiveVessels.test.mjs`, `traffic.test.mjs`,
  `satellitesRenderHold.test.mjs` + `satellitesVisibility.test.mjs`,
  `rocketLaunchesRenderHold.test.mjs`); full `npm test` and `npm run build`
  green; `npm run test:track` run twice post-change, 107/108 passing both
  times with the one failure landing on a DIFFERENT assertion each run,
  both inside the unrelated flights/military ground-floor height-sampling
  section (`display-floor/corridor`, `display-floor/regime`) — consistent
  with pre-existing headless-SwiftShader timing flakiness the harness's own
  comments already document, not a regression from this wave's layers.

## 2026-08-23 — "Never answered yet" is a third state, distinct from empty

`sourceState` in `src/data/militaryAwareness.js` treats a dependency that is
  busy AND has never produced an answer (`loading === true && !lastUpdate`) as
  unavailable, so the Contacts panel prints `?` and voice says "unknown". This
  is deliberately NOT "busy": a source that has answered once keeps its real
  count through every later refresh poll. It is a CONTRACT over the whole
  dependency list rather than a fix for one layer, and the dependencies reach
  it by different routes:
  - **AIS vessels is its reachable producer.** `enable()`/`update()` both
    resolve as soon as the first `/api/ais-live` poll answers, so the manager's
    lifecycle settles to `enabled` — but until the server-side socket delivers
    a position, `firstConnectPhase` stays `'loading'` and `getStats()` reports
    `loading: true`, `lastUpdate: null`, count 0, and an UNDEFINED status.
    Without the predicate that window prints an all-clear `0`.
  - **Mapped installations never reaches that window.**
    `militaryInstallations.enable()` is synchronous and the manager awaits
    `update()`, which owns the first Overpass fetch, so the lifecycle stays
    `enabling` for the whole fetch and the pre-existing `enabling` branch
    covers it. Confirmed live on :4272 across a held 17 s first fetch (34
    samples, `enabling` throughout, panel non-numeric) and across a failing
    one. Its `status: 'idle'` is not what saves it — the lifecycle is; the
    module has no `loading` status at all.

  Any new dependency that can be slow must report `loading` and `lastUpdate`
  honestly for the contract to hold, and must be pinned against the shape its
  own module really returns — a fixture that invents a status the module cannot
  emit guards nothing (that is exactly how a hole here survived a green suite).

## 2026-08-23 — A held ground snap is dropped when measured ground contradicts it

the WARM hold described below answers on DISTANCE travelled,
  which is only a proxy for whether the value still describes the ground. A
  contact can taxi ~200 m onto a different surface INSIDE the 250 m bound, and
  since a miss preserves the hold, nothing would ever correct the burial. So
  `heldSnapM` (`src/data/groundSnap.js`) also consults `cachedMeshFloor` at the
  contact's CURRENT position: a measured floor more than
  `HELD_SNAP_CONTRADICTION_M` (5 m) ABOVE the held value drops the hold and the
  contact is COLD again, back to the floored 2D billboard. The rule is
  ONE-SIDED on purpose — it targets BURIAL. A cell reading BELOW a real sample
  is the floor chain's expected under-read (one-shot latch over ~111 m,
  neighbours lean lowest, `displayFloorHeightM` only ever raises), not evidence
  of anything, and a two-sided cut was disproved on the track rig by a planted
  cell 66.7 m below a real sample at the same spot. Accepted residual, stated
  with its condition: a DOWNHILL taxi floats, and the only correction on this
  path is a SUCCESSFUL resample — nothing guarantees one. On the OSM fallback
  `sampleHeight` misses forever, so the float persists for as long as the
  contact stays inside the 250 m bound, with no timer beside it and no vertical
  cap of its own beyond whatever the ground drops within that radius. It is
  accepted because it errs UPWARD and stays visible. Three boundaries are
  load-bearing — that one direction, MESH cells only
  (`cachedGroundFloor`'s DEM fallback is a DIFFERENT surface; the skin/DEM
  spread is what `MESH_FLOOR_BELOW/ABOVE_PRIOR_M` budget 15 m / 80 m for) and
  the contact's OWN cell only (a neighbour ~111 m away may be a terminal roof —
  `neighborFloorM` leans lowest for that reason — and must never be borrowed to
  DISCARD a real measurement). Do not widen either without re-arguing both.

## 2026-08-23 — The trail's acceptance bar is visual

the trail terminates roughly BACK-CENTRE on the aircraft; MINOR hull overlap
  is acceptable; there is no conspicuous top, bottom or lateral protrusion; it
  is stable across headings; and a parked aircraft draws no moving head
  segment. That is the bar a future change is judged against — NOT sub-metre
  precision. The pins below are tighter than the bar on purpose, because a
  measurable property is what a test can hold, but a pin's tolerance is not the
  product requirement and tightening one is not an improvement to the picture.
  Measured on live traffic at the shipped transform, the airliner anchor sits
  24.09 m aft (70 % of the model's rendered envelope, so inside it), 2.22 m
  below centre (6 %), and 2e-9 m off the centreline.

## 2026-08-23 — The tracked trail attaches to REAL HULL, aft and below

`MODEL_TRAIL_ANCHOR_NATIVE` (`src/data/modelVisualAnchor.js`) holds, per GLB
  and in RAW glTF coordinates (see the transform-chain entry below), the point
  of the hull's CENTRELINE PROFILE (its y = 0 slice) closest to the aft-belly
  AABB corner. It is NOT the corner: a bounding-box corner is empty
  space, 4.80 m off the nearest triangle on `airplane.glb` and 6.14 m on
  `jet.glb`, so the trail ended in mid air beside the aircraft. The head segment
  is drawn from a point behind the aircraft to this anchor, so the anchor must
  stay aft (83–96 % of each aft extreme) or the segment enters at the tail and
  stops inside the fuselage. `modelScale.test.mjs` reads the POSITION BUFFERS —
  real vertices and triangles, because accessor min/max cannot tell a corner
  from a surface — and re-derives on-hull, aft, lowest-at-its-station,
  on-centreline, and the construction itself. Re-measure, never re-guess.

## 2026-08-23 — The trail anchor rides CESIUM'S transform chain, not a hand-rolled one

`MODEL_TRAIL_ANCHOR_NATIVE` stores RAW
  glTF coordinates and `modelAnchorWorld()` assembles
  `modelMatrix × components.transform × axisCorrection` — the same chain
  `ModelSceneGraph` renders with, built from Cesium's own exported
  `Axis.Y_UP_TO_Z_UP` / `Axis.Z_UP_TO_X_UP` and the model instance's own root
  transform. The anchors were previously PRE-CONVERTED by a single glTF
  Y-up → Z-up step (`[x,y,z]` → `[x,−z,y]`) and multiplied straight by
  `modelMatrix`; that is half the correction (the defaults also apply
  `Z_UP_TO_X_UP`, the complete mapping being raw `[x,y,z]` → `[z,x,y]`), and an
  aircraft's longitudinal axis is raw glTF X, so the aft offset landed on the
  RENDERED model's LATERAL axis. `modelMatrix` carries the heading, so both
  frames rotated together and the trail terminated a fuselage-length to one
  SIDE, swapping sides with the course. Measured live in each aircraft's own
  (aft, cross, up) frame: civil airliner (0.00, −81.47, −7.50) before,
  (81.47, 0.00, −7.50) after; rotorcraft (0.00, −73.67, −16.33) →
  (73.67, 0.00, −16.33). **Never pre-convert an anchor** — one transform,
  Cesium's, or a second hand-maintained convention drifts again. The pin sweeps
  headings 0/45/90/180/270/315 across every shipped asset plus a hovering
  rotorcraft and asserts NO lateral component, and it derives its reference axes
  from the ENU frame and the heading rather than through the function under
  test: the first version routed them through `modelAnchorWorld` and passed
  against the very bug it was written for, because a wrong transform rotates the
  anchor and its reference frame together.

## 2026-08-23 — A stationary contact draws no trail head, and the head end NEVER gives

grounded tracking starts a trail unconditionally, and on a
  contact that has not moved the last body point sits where the aircraft is — so
  the head segment became a line from inside the model out to its own anchor,
  through half the fuselage. `trailHeadStart()` decides where that segment
  starts being drawn: nothing while the last body point is no further from the
  model centre than the ANCHOR'S OWN STATION (every millimetre would be drawn
  forward of the attachment point, into the fuselage — a parked contact sits at
  exactly zero), the whole segment once it has cleared the model's rendered
  ENVELOPE, and between them the drawn start slides along the segment so the
  visible length grows CONTINUOUSLY from zero. Three earlier cuts are recorded
  because their shape matters: testing segment LENGTH against the radius HID
  real trail (58 m aft of `airplane.glb`'s 34.41 m envelope gives a 33.98 m
  segment, suppressed, though ~23.6 m of it is open air); CLIPPING at the
  envelope and keeping only what lay outside stopped a moving trail visibly
  SHORT of the aircraft, since a bounding sphere encloses a lot of empty space
  around a slender airframe; and a BOOLEAN containment test flashed 10.33 m of
  trail on and off across 2 cm of travel at the boundary, and again on any fix
  that fell back inside. The END is never cut — that end is the whole point.
  `radiusM` carries `computedScale`, so the verdict is the same at every camera
  distance, and any contact that has moved more than its own size (every
  airborne one: 30 s of flight is kilometres) gets bit-identical geometry to the
  containment rule this replaces.

## 2026-08-23 — The AIR bracket alpha floor SCALES with the OUTSIDE slider

`aircraftBracketAlphaFloor` (`src/data/detectionPolicy.js`) is piecewise
  linear through 0 → 0, **the default → 0.35**, and 100 % → 1.0. The default
  value reproduces the previously shipped flat 0.35 exactly at every keyhole
  alpha, so the approved bracket look is unchanged; a flat floor made every
  reachable stop below 35 % paint identically. `AIRCRAFT_BRACKET_FLOOR_ANCHOR`
  mirrors `KEYHOLE_OUTSIDE_OPACITY_DEFAULT` (kept Cesium-free on purpose), the
  two are pinned together, and **the anchor MOVES WITH THE DEFAULT** — both are
  `0.01` since the 2026-08-24 final lock (`0.03` on 08-23, `0.05` before). That pin is the
  tripwire for a default move: the mapping is pinned to bracket BRIGHTNESS,
  not slider position. The `detection-opacity-slider` `step` is **1** so low values are
  reachable — the mapping was always continuous from 0, but at the
  previous step of 5 the entire sub-default range was one stop wide. Both the
  markup and the ordering of 1–5 % are pinned in `detectionPolicy.test.mjs`.

## 2026-08-21 — A grounded contact HOLDS its floor through a terrain outage

when the Re:Earth proxy fails, the floor cells a grounded contact stands on
  never warm, and the un-clamped render height for a contact reporting no
  altitude at all is the GEOID — ~150 m below the ground at an inland field.
  Both steps now hold instead. At POLL time `geoidSurfaceLastResortM()`
  (`src/data/renderAltitude.js`) withholds the geoid guess from any contact
  that already has a `renderAltitudeM`, so the sentinel path holds that height;
  the guess is reserved for a genuine first sighting. At DISPLAY time
  `_heldDisplayFloorM()` (`src/data/flights.js`) answers with the contact's own
  last resolved floor — valid within `HELD_FLOOR_MAX_DRIFT_KM` (1 km, one
  rollout's worth of travel) of the cell that supplied it — and otherwise with
  a resolved ADJACENT cell via `neighborFloorM()`, which takes the LOWEST of
  at least `NEIGHBOR_FLOOR_MIN_SAMPLES` (2) resolved neighbours and otherwise
  refuses. An earlier cut leaned HIGH, reasoning from "never below the visible
  surface"; that principle is about a contact's OWN measured ground and it
  inverts for a BORROWED cell, as playtesting confirmed — planes
  floating at terminal gates. The errors are not symmetric: too LOW is inert
  (`displayFloorHeightM` only ever raises, so an under-reading floor simply
  does not lift, bounded by one cell of grade), while too HIGH invents a
  position bounded by BUILDING height and a parked contact holds it — measured
  at 29.5 m of permanent float from a lone roof neighbour. A plane at a gate is
  on the apron, never on the roof. The honest residual is the mirror image: on
  a genuine slope the lowest neighbour under-reads, so the clamp lifts a little
  less than it could, which shows up as no lift rather than a wrong one and is
  corrected as soon as the contact's own cell warms. Both tiers are validated
  measurements out of the shared floor cache; with neither available the
  position passes through untouched, exactly as before. Adjacent-cell probes
  are throttled per contact (500 ms) and rationed no further: a probe is eight
  synchronous `Map` reads with no I/O — every DEM request is driven by
  `warmGroundFloor` from the poll loop, bounded there — and 200 synchronised
  all-cold contacts probing on the same tick measure 1.0 ms median / 1.2 ms worst on the all-cold workload (a noisier ad-hoc run of the same workload peaked at 2.1 ms), 1.4% of one 80 ms
  fleet tick (`scripts/qa-floorhold-probe-cost.mjs`). A global per-tick budget
  with a fairness queue was built over that and DELETED: it protected single-
  digit milliseconds and produced two starvation defects. Nothing can starve
  because there is no shared resource to be starved of.
  A floor that moves DOWN under a contact standing on a BORROWED one is
  APPROACHED exponentially (`FLOOR_EASE_TAU_MS`, 360 ms — ~20% of the
  remaining gap per fleet tick, hard-capped at `FLOOR_EASE_MAX_STEP` so a
  delayed or stalled tick cannot close more) from the value currently displayed, rather than
  interpolated from a fixed anchor over a fixed duration. The target moves: a
  second, lower neighbour can warm mid-approach, and re-evaluating a fixed
  anchor against a moved target jumps by the eased fraction of the change
  (measured at 100 m in one tick). Approaching from the displayed value has no
  such seam. Rises are always taken whole, including mid-approach, since an
  eased rise is time spent under the mesh; a change between two resolved floors
  keeps its existing timing. The hold state is retired the moment a contact
  stops being a grounded billboard (airborne or model-owned), but the floor
  itself is PARKED as a rehydration seed rather than destroyed: deleting it
  outright let an `on_ground` flap through a rotation cold-start the contact
  under the runway (observed with VIR138M at JFK). **A seed is a memory, not
  a reading**, and three bounds keep it honest. `HELD_FLOOR_MAX_DRIFT_KM`
  refuses it more than a kilometre from where it was measured.
  `FLOOR_SEED_GRACE_MS` (90 s, three polls) expires it on wall-clock age,
  judged BOTH while the contact is away and AGAIN at the moment it re-grounds —
  a contact that makes no calls in between (off the poll on a cruise, outside
  the corridor radius, tab hidden) never reaches the first check, and an
  earlier cut that only had that one reused a floor parked 198 s earlier. And
  the seed ranks BELOW the neighbour tier: two freshly resolved adjacent cells
  overrule it, which is what stops a contact re-grounding half a kilometre
  away from floating on the field it left (measured before that rule: a 200 m
  seed held over a 100 m/105 m neighbourhood, 100 m in the air). So a short hop
  back onto the same apron inside the grace window and the drift bound DOES
  reuse its floor — deliberately, and only while nothing fresh contradicts it.
  What starts clean is a genuine departure. A model→billboard handoff retires
  and rehydrates by exactly the same rules. What none of this fixes is the flap
  tick ITSELF: the display clamp passes airborne positions through by design
  (an airborne height is the fix-time clamp's job), and at a sea-level field
  the airborne fix IS baro + geoid N, ~4 m under the runway. That is an
  accepted one-tick transition residual, and
  `scripts/qa-floorhold-staircase.mjs` §F1 counts every tick so it stays
  visible: 1 of 23 ticks below the runway, all of it that airborne tick, 0 of
  22 grounded ticks — against 12 of 22 grounded and not recovering before the
  seed existed. **A third tier that read the rendered mesh
  where no DEM existed to validate it was built and REMOVED** — measured
  against a real GPU with the proxy down, it recorded a coarse-LOD 20.6 m for
  ground that is really ~122 m; `tilesLoaded` goes true while coarse tiles are
  what is loaded, so without a DEM prior there is nothing to tell a surface
  from a mis-hit. Gates: `scripts/qa-floorhold-mutations.mjs` (22 named
  defects, each reverted individually and required to go red) and
  `scripts/qa-floor-hold.mjs` (live, real GPU — the proxy is failed mid-run and
  the contact is measured against `scene.sampleHeight`). This floor-hold path
  currently applies to `flights.js`; `militaryFlights.js` does not use it.

## 2026-08-21 — Screen picks are validated before conversion

anything that
  comes back from `scene.pickPosition()` must clear
  `isPickedWorldPosition()` (`src/data/scenePick.js`) before it is converted
  to a Cartographic. The guard is a magnitude BAND — 6,000,000 m to
  1,000,000,000 m, plus finite components — not a null check, because a depth
  read over empty sky can return a Cartesian that Cesium mishandles three
  different ways: non-finite throws `DeveloperError: normalized result is not
  a number`, exactly `(0,0,0)` returns undefined, and a near-center value such
  as `(500,0,0)` converts SILENTLY into a point 6,378 km underground that
  reverse-geocodes as 0°, 0°. The floor sits ~346 km below the smallest real
  surface magnitude (WGS84 polar radius 6,356,752 m); the ceiling is ~24×
  geostationary, so no real contact is rejected. **A degenerate pick is a
  MISSED pick:** the cascade in `getViewTargetCartesian()` and
  `pickWorldFromScreen()` falls through to `pickEllipsoid` and then the globe
  ray, and callers receive the same `null` they already handle for a miss —
  there is no new sentinel. Two consumers had no owner for a throw and were
  hardened to match: the moveEnd view-target prewarm runs inside
  `requestIdleCallback` (now catches and reports once per viewer at
  `console.debug`), and `IntelHUD._updateSummary()` awaits its context INSIDE
  a guard, because every caller invokes it as `void this._updateSummary(...)`
  and a rejection there is ownerless. Gate:
  `scripts/qa-view-target-prewarm.mjs`.

## 2026-08-20 — Scene playback ownership + reconcile

five corrections to
  `src/scenes/director.js`, with the pure decisions in `src/scenes/scenePolicy.js`.
  (1) A shot reconciles ONLY the layers it declares. The old walk forced every
  undeclared layer off, so a recipe authored against the original four layers
  tore down CCTV, vessels and fires with no restore pass. Operator captures
  snapshot the whole registry, so those still reconcile in full.
  (2) Playback claims the camera through `runImmediateNavigation('scene', …)`
  instead of a bare `camera.flyTo`, so it releases the follow camera, respects
  the navigation policy and lets Cockpit refuse before anything mutates.
  (3) **Playback NEVER re-establishes tracking.** `SCENE_TRACKING_PARAM_KEYS`
  (`selectedFlightsTrackingId`, `selectedMilitaryTrackingId`,
  `selectedSatTrackingId`) are stripped on the way to the layer — a shot
  captured while following a contact would otherwise hand the camera straight
  back to the follow loop it was just taken from, recreating the two-writer
  jitter. The keys stay in the STORED capture; only the apply path drops them.
  A unit pin sweeps every layer's `getParams()` for the whole selection naming
  family (`SCENE_SELECTION_PARAM_PATTERN` — `selected…`/`tracked…`, `…TrackingId`,
  `…Mmsi`/`…Norad`/`…Icao`), and each match must be on the strip list or on
  `SCENE_KEPT_SELECTION_PARAM_KEYS`; a name like `trackedVesselMmsi` therefore
  cannot slip through by not matching the older spelling. CCTV's
  `selectedCameraId` is the one recorded keep: it raises a monitor plane and
  never writes `viewer.trackedEntity` or the camera.
  (4) An **isolating Context mode is exited before a shot's layers apply**.
  Space Missions refuses every enable outside its replay bundle, so with it
  left dirty all five recipes were refused (or, for Orbital Watch, composed
  over a replay they never declared). The verdict is read off the shared guard
  (`contextLayerEnableBlockReason`), not a mode name, so a future isolating
  mode is covered — the probe id `SCENE_EXCLUSIVITY_PROBE_LAYER_ID` is
  reserved by a test against the real layer registry. The exit itself is the
  ordinary `setContextMode('off')` exact-restore path and is deliberately NOT
  abortable: leaving the mode IS the restore to the operator's pre-mode state,
  and tearing that transaction in half would strand Context. A refused
  `setEnabled` is surfaced in the status line and a `shot_layers_refused`
  telemetry event instead of being reported as success. **Mixed accepted /
  refused layers are reported honestly, not rolled back** — a shot whose
  enables partly failed leaves the layers that did move in place.
  (5) **Cancellation cancels the work, not just the next step.** Checking a
  flag after an `await` only stops what has not started, so both awaited
  operations are now themselves cancellable. Layers: the run/LOAD owns an
  `AbortController` whose signal is passed to every `setEnabled`, and STOP,
  supersession, and run teardown abort it — the data manager rolls an aborted
  enable back through the module's own `disable()`, so no layer is left on
  carrying stale params. Visuals: `styleManager.applyVisualState(state, {
  isCurrent })` gates BOTH halves of the map-stack switch, which is its only
  suspension point. The switch is a *mutation*, not just a wait, and
  `mapStackController` invalidates a switch only when another `setStack()`
  arrives — a winning state that omits `mapStack` (every normalized shot does)
  never issues one, so a stale switch would otherwise stand on the globe.
  So: an already-superseded caller never starts the switch, and one superseded
  *during* it puts the globe back to the stack the winner inherited — but only
  while `getSwitchGeneration()` shows no newer switch has claimed it, because
  a newer switch is a live intent that must not be stomped. The shader-uniform
  commit after the await keeps its own gate. Precisely: a stale LOAD's
  *synchronous* prelude (style/bloom/HUD) can still have landed before it was
  superseded, and is then overwritten by the newer state; what cannot survive
  is its map stack, its uniform commit, its layers, or its camera flight.
  Post-`await` flag checks remain as a backstop. Known remainder: run cleanup
  still waits on a suspended
  visual/map operation, because `setRecordingMode(false)` is not idempotent
  (a second call restores HUD `auto` rather than the operator's saved mode) —
  worst case is recording chrome staying up until the promise settles, which
  then restores correctly.

## 2026-08-20 — Ambient contact labels

detection callsign callouts paint
  on the shared normal-blend world-overlay canvas as their own host lane
  (`detection-callouts`) — NOT on the screen-blended sensor surface. `screen`
  can only lighten, so a dark backing plate drawn there is a no-op over sunlit
  ground and the text dissolves into the imagery. Brackets, the scanline wash
  and the mode banner stay on the sensor surface; the callout lane registers
  in the same `detection` slot, so callouts keep their z-position beneath every
  ordinary overlay card and beneath the tracked readout. Plate fills come from
  per-theme `calloutPlate` / `calloutPlateSpace` tokens (~63% / ~73% of the
  tracked card's `CARD_PLATE_ALPHA`), resolved once per style change; space-tier
  contacts take the heavier one. Rows are pooled, and an empty field must clear
  the replay buffer or the final callsigns strand on the canvas. **Do not move
  callouts back onto the sensor surface, and do not merge the plate tokens into
  `labelBg`** — that token is the scanline wash and shifting it retunes the
  sensor texture. Plates are additionally **backdrop-selective (2026-08-21)**:
  `skyBackdropFactor()` (`src/data/iconOrientation.js`, exact scaled-space
  ellipsoid silhouette) feathers the plate FILL ALPHA to `SKY_PLATE_SCALE`
  (0.18×) for labels above the horizon — sky backdrops read as near-bare text,
  terrain backdrops keep the full plate — across a smoothstep band of
  `HORIZON_FEATHER_RAD` (~1.09°/side). Only the plate alpha feathers; text,
  tier accents, leaders, brackets, and the tracked readout card are untouched.
  **The test is TWO-REGIME, and only the first regime is a ray test
  (2026-08-22).** Above the ellipsoid, `1` means the view ray genuinely misses
  the planet and the function is the exact complement of the occluder. **At and
  below the ellipsoid the horizon is EYE LEVEL** — the local geodetic
  horizontal plane through the camera — and that is NOT a ray-miss test: from a
  −18 m camera the ray to a contact 900 m up crosses the ellipsoid and still
  reads sky, deliberately, because the ellipsoid it crosses is not a surface
  anyone can see. It is reached by clamping the tangent cone's half-angle at
  90°, the continuous limit of the same formula (the horizon dip goes to zero
  at the surface), and is the convention Cesium's `EllipsoidalOccluder` already
  uses there, so the two stay sign-consistent. This is not an edge case:
  coastal airports sit at NEGATIVE ellipsoid height (JFK ramp ≈ −30 m, geoid
  ≈ −34 m), so a ground-level cockpit is genuinely inside the ellipsoid and
  **must not** be treated as degenerate — doing so put a full plate behind
  every label on an empty sky. Fail-closed now covers only unanswerable input
  (null, zero-length ray, non-finite camera, camera at the planet's centre).
  Note the pairing: from such a camera the occluder culls every contact BELOW
  eye level before detection sees it, so ground-backed labels only reappear
  once the camera clears the ellipsoid. Rendered proof:
  `scripts/qa-cockpit-plates.mjs`.

## 2026-08-20 — Required attribution has two named keep-out rules

the
  Google/Cesium credit line must stay visible in every state, and below 900px
  two surfaces used to paint over it — the command dock's popover tray (any
  width ≤900px) and the right context rail, which goes edge-to-edge below
  720px and covered the credit with every dock panel closed. Both now yield;
  the credit itself never moves, shrinks, or hides. **The clearance is not a
  single constant:** `#command-dock` is anchored at `2vh` down to 721px and
  re-anchors to a flat `8px` at 720px while `#cesium-credits` keeps its `2vh`
  base, so anything reasoning "the 2vh terms cancel" is only true in the
  721–900px band. `src/creditAttribution.test.mjs` is a **fail-closed** cascade
  model: it flattens `style.css`, resolves each anchor by importance →
  specificity → source order, evaluates a 14×11 viewport grid, and fails
  loudly on any construct it cannot resolve (`!important`, `inset`/`margin`
  shorthands, unvetted custom properties, unparsable or nested media queries,
  or an unrecognized selector positioning one of these elements). Extend the
  model rather than working around it — a silent skip here ships a ToS
  violation.

## 2026-08-20 — Dock tray stacking is decided by ID count

the pinned-tray
  selectors `#command-dock.dock-has-two-pinned-trays …` carry one ID against
  five classes, so any narrow-width override written with two IDs outranks
  them and the upper tray silently loses `var(--dock-lower-pinned-height)`,
  landing on its pinned sibling. The ≤900px and ≤720px overrides therefore
  name the panel (`#location-bar` / `#control-panel`) to reach (2,5,0). Adding
  a new tray rule means checking it against the pinned variants, not just
  against the base rule.

## 2026-08-20 — LOCATION mini-status is data-only today

the collapsed
  readout now follows a free-text geocode search as well as preset pills
  (`src/locationStatus.js` owns the copy for both), and every other camera
  destination invalidates the searched label — `_stampNavigation` covers
  voice/reset/takeover/selection, and scene playback calls the public
  `clearSearchedLocation()` per shot. `#command-dock` still hides
  `.location-mini-status` with `display: none !important`, so none of this is
  on screen; a `display:none` subtree is also out of the accessibility tree,
  so nothing is announced. Unhiding it is a separate product decision.

## 2026-08-20 — The Street Traffic sync chip shows one percentage

the
  settled confirmation flash carries the layer's coverage figure and NO
  progress number. `reduceTrafficSyncFeedback` returns an empty
  `progressText` once the sync lands and `#traffic-sync-progress:empty`
  collapses the slot; the renderer writes the empty value rather than
  guarding on truthiness, or the busy `...` strands beside the settled label.

## 2026-08-20 — `#active-style-name` has exactly one writer

the style-name
  mapping in `setStyle`. Location, search, and scene paths report where the
  camera is through the LOCATION surfaces, never the style slot.

## 2026-08-20 — Share-link selected-subject Follow

a copied v2 link adds
  an ephemeral `at` epoch-seconds field; ordinary live hash updates omit it.
  A shared Flights, Military Flights, or Satellites selection restores only
  after the base destination camera, ordinary layer restoration, and a new
  destination-scoped source refresh settle. The source module—not lifecycle
  success or the UI—owns the final presence decision: Flights and Military
  use the exact accepted snapshot, while Satellites waits for the applicable
  dense catalog and treats a partial CelesTrak catalog as unable to prove
  absence. A found subject starts the normal moving Follow at its current
  position regardless of link age. An authoritatively missing subject is
  `expired` only when copy age is strictly greater than 90 seconds for Flights,
  45 seconds for Military, or 5 minutes for Satellites; equality, missing or
  malformed time, and other non-found cases are unavailable. Feed/catalog
  failure has its own feed-unavailable message. These warnings use the
  universal top-center status banner and its standard failure dwell, beginning
  only after the shared-view startup cover clears. If
  teardown or disable invalidates an in-flight refresh, any selected-subject
  restore waiting behind it settles as cancelled instead of remaining pending.
  Terminal non-found cleanup compare-clears only the exact passive ID in memory and the live URL, never
  recipient local storage. A newer explicit selection, visibility request,
  destination, pointer gesture, wheel gesture, destroy, or source cancellation
  wins and suppresses late Follow/status work without cancelling unrelated
  shared layer visibility or options. Radio station selection remains outside
  the share payload; Radio restores only its allowlisted filter and volume.

## 2026-08-18 — AIS feed watchdog

feed liveness is judged by DATA, not
  socket state — AISStream can complete the handshake and then deliver
  nothing forever. `/api/ais-live` reports `live | stale | reconnecting |
  down | auth-failed` (plus the unchanged `missing-key`/`unsupported`) with
  `silentForMs`, `reconnectAttempt` and `nextAttemptAt`. Silence is REPORTED
  at 120s and ACTED ON at 300s; recovery walks a 5s/15s/60s/300s ladder and
  then stops at a terminal `down` with a slow 15-min retry running behind it
  (a retry never flips the chip back to "connecting" — only real data clears
  `down`). Liveness credit requires a frame that arrived on a still-owned
  socket AND decoded into a real AIS record: handshakes, malformed frames and
  error envelopes are never liveness, and orphan frames are dropped entirely.
  Failures are CLASSIFIED — auth rejections (error envelope, HTTP 401/403)
  are terminal with an hourly probe and an actionable chip, 429 honours
  `Retry-After` and otherwise enters at the slowest rung, and only genuine
  transport faults use the ladder; worst case is single-digit connection
  attempts per hour in every class. Degraded states stay visible in the chip
  even while cached vessels are still drawn.
  **Locked invariants — do not "fix" these:** teardown is `ws.terminate()`,
  never `close()` (the built-in WebSocket has no hard-abort and its `close()`
  never completes against a black-holed peer, leaking the single per-key
  connection); socket generations are monotonic for the module lifetime and
  never reused across a dispose, and every socket-map mutation is
  identity-checked (otherwise a pre-disposal close event orphans a
  post-disposal socket and two connections race for the one slot); durations
  use a monotonic clock, wall time only for display. Policy is a pure state
  machine (`src/data/aisWatchdog.js`) returning actions; the socket lifecycle
  is `src/data/aisStreamAdapter.js`, tested directly with mock sockets; the
  transport assumption is pinned in `src/data/aisWatchdogTransport.test.mjs`.

## 2026-08-18 — Honest live AIS health

the vessel layer treats socket connection,
  first message receipt, raw payload rows, and accepted vessel positions as
  separate stages. Each enabled session owns one 30-second first-connect
  grace: an open or connecting socket with no accepted position reads
  `LOADING`, and polls do not restart that deadline. The first accepted
  position ends the grace and establishes freshness; expiry, missing
  credentials, rejected transport, or another definitive failure reads
  `UNAVAILABLE`. Disable/re-enable starts a new isolated session. A socket
  with no received message or no usable positions does not advance
  `lastUpdate` or replace warm accepted vessels;
  warm selection and trail state remain visible as stale/degraded. Late
  responses from disabled, destroyed, or replaced layer requests cannot
  mutate or finalize the current lifecycle. Layer stats expose transport
  status, message time, and raw/accepted row counts for diagnosis.

## 2026-08-18 — Vessel/fire camera transfer

clicking an actionable AIS vessel sprite
  or painted card selects that MMSI and requests one close oblique camera
  transfer; re-clicking the selected vessel refocuses it. FIRMS detection
  sprites and actionable detection cards do the same using a refetch-stable
  identity that includes position, acquisition time, and source satellite.
  Aggregate fire cells remain non-actionable. Painted actionable cards are
  also mirrored into a named, focusable assistive-control list that exposes
  selected state and announces focus only after the backing record accepts
  activation. Global FIRMS cards reject far-side cells before
  filling the bounded overlay cohort; the shared overlay still owns final
  horizon culling. The UI validates world-focus
  requests before releasing tracking, refuses Cockpit-owned moves before any
  camera mutation, and releases follow owners before accepted flights.
  Sibling-owned picks win without clearing the vessel/fire selection or
  issuing a competing camera command. Deferred geocoding stamps intent but
  retains the current owner until a valid destination resolves; immediately
  before flight it rechecks shared navigation authority. Newer destinations,
  voice `move_camera`, `fly_route`, overhead framing, strongest-fire focus,
  vessel/aircraft/satellite tracking, reset, Cockpit entry, or teardown
  make older work and its UI completion inert. Teardown removes immediate
  camera-entry listeners before its first asynchronous restoration step and
  refuses any new immediate or deferred navigation after disposal begins.

## 2026-08-18 — Loading, reset, and Display completion

every registered layer exposes
  one normalized manager loading contract. Enable and disable feedback remains
  lifecycle-authoritative, while manager-owned periodic updates publish
  refreshing, failure, and recovery without replacing a producer's more
  specific error or availability state. The shared presentation is delayed to
  avoid flashes, visible outside the rails, and retained in
  Cockpit. One continuous overlapping load interval retains the strongest
  terminal outcome (`failed`, then `cancelled`, then `complete`) until every
  participant settles, so a later success cannot mask an earlier failure.
  A participating producer's terminal error, unavailable status, or
  key-required state also outranks generic completion without requiring a
  separate manager failure event; AIS first-connect expiry therefore ends as
  `LOAD FAILED`, not `LOAD COMPLETE`.
  Slow disable work is labeled as turning live data off rather than
  as a completed load. Street Traffic's dedicated sync chip shows genuine
  work and one bounded completion; steady TomTom coverage, including 0%, does
  not keep it open. Mapped Installations reports its bounded camera-driven
  requests to the same shared surface, but full-globe `zoom-in` guidance is
  not presented as loading. Terminal completion, cancellation, and failure
  labels are centered in that surface without an empty detail slot. The circular `RESET GLOBE` action sits beside the top-center share
  control in map view; Cockpit hides the complete action group and provides a
  cockpit-styled `RESET` beside `EXIT COCKPIT`. Both resets share one route
  with the voice action, release continuous/POI/Cockpit/entity and
  Space Mission camera ownership, and returns to the 18,000 km globe frame.
  Reset preserves the selected Contact while invalidating delayed automatic
  refocus work; the normal Context `FOCUS` action is the explicit route back
  to that same flight or vessel after the globe view settles. Location
  navigation uses the same selection-preserving camera
  handoff once a city, landmark, coordinates, or search destination resolves;
  failed searches leave the current camera owner untouched, and Context Focus
  can return to the preserved Contact. Focus also restores the selected
  aircraft's canonical follow frame after a manual zoom-away.
  Visual presets retain the order Normal, CRT, NVG, FLIR, Anime, Noir, Snow.
  Configurable preset selection—including same-style reselection—opens the
  shared Parameters surface directly below Detection and scrolls it into
  view; share-link restoration
  does not force that disclosure. Presets remain in the map Display. The
  shared Parameters surface moves into Cockpit Display for the session and
  returns on exit, with slider values contained by the panel at its supported widths;
  the bottom Visual Presets tray owns the MAP SOURCE label, centered status,
  and five-tile source row. Its compact wing is a keyboard disclosure:
  Enter/Space opens and focuses Map Source, Escape closes and returns focus,
  and unavailable sources remain tabbable with their reason exposed. Expanded left-panel
  headers use the same container-owned background treatment without changing
  their collapsed launchers; a soft 28% cyan divider identifies expanded
  titles on both side rails.
  Cockpit portals HUD, Detection, the single shared Parameters surface, and
  3D controls, but not the visual-preset grid. Parameters follow the active
  Cockpit vision treatment and remain directly below Detection. Changing the
  top vision style does not close an open Display or Radio utility; explicitly
  opening Display still collapses Live Signals. Its left-side
  Data Layers and Contact interactions do not collapse an expanded
  Display or Radio utility. Presentation-only adaptive collapse is reconsidered after HUD
  and viewport changes, while explicit collapse remains the only persisted
  user intent.
  Display orders 3D immediately above Celestial and Clean UI immediately
  below it. The top-center action group places Clear Layers to the left of
  Share and Reset Globe to the right. Clear Layers turns off the currently
  selected manager-owned data layers, including an active Context choice,
  while retaining visual, HUD, map, and panel settings. A disabled layer may
  still release camera work that it owns through its normal teardown.
  Direct Data Layers entry into Space Missions excludes the new mission ON
  intent from its pre-entry snapshot. Its OFF control therefore leaves Space
  Missions off and restores Satellites to their exact pre-entry visibility
  and parameter state.
  The title and loading logos use a blue 10 px outer-eye stroke with a
  translucent slate fill, while the globe-and-cage gaze travels up to 34 SVG
  units toward the pointer for clearer feedback at the compact title size.

## 2026-08-18 — Context, Cockpit, and Radio interaction contract

explicit Contacts,
  Space Missions, and successful Cockpit actions reveal the Context panel, while
  restoration and replay preserve its prior collapsed state. Contacts uses the
  dedicated right-side chooser; the underlying Global Context coordinator is
  registered for lifecycle and restoration but is not duplicated in Data Layers.
  Inside Cockpit, the focused summary card is titled Contact in both visible
  copy and its accessible control labels.
  The top-center Cockpit vision cycle shows the inherited map preset name
  (for example, `NOIR`) followed by CRT, NVG, FLIR, and NOIR. That inherited entry
  leaves the selected map preset unchanged inside Cockpit. NONE is not offered
  in the cycle; CRT, NVG, FLIR, and NOIR temporarily override that preset, while returning to it or exiting
  Cockpit restores the captured map style and its exact shader intensities.
  Selecting a Cockpit vision treatment with configurable parameters opens
  Cockpit Display and reveals those parameters through the existing right-side
  accordion; an inherited parameterless Normal preset does not force it open.
  Expanded Cockpit Display uses a container-integrated header and soft 28% cyan divider
  matching the expanded left-side panel treatment; its collapsed launcher
  keeps the standalone glass surface and muted divider. Cockpit Display and
  Radio use right-rail chevrons: left to expand and right to collapse.
  Cockpit side surfaces use one expanded body per side: Display or Radio
  collapses Live Signals and vice versa. When both utilities close, Live
  Signals reopens unless the user explicitly collapsed it. Expansion notifications
  fire only on a real collapsed-to-expanded transition, preventing repeated close
  synchronization from re-entering the disclosure coordinator. Data Layers collapses
  Contact, while expanding Contact returns that panel to its visible
  launchers. Live viewport-height changes remeasure both utility lanes and
  keep their collapsed launchers inside the obstacle-free corridor above
  Contact and Live Signals. An expanded Data Layers panel is solved against the
  viewport rather than the Cockpit cards: the CONTACT card and the peripheral
  Intel HUD corners stop shortening its corridor while it is open, so it
  unfurls downward from its collapsed launcher position and renders over them
  (`#left-panel-stack` is z-index 147, above the Intel HUD readouts at 146 and
  the Cockpit HUD at 145), scrolling internally when the layer list is longer than
  the corridor. Cesium's credit line is never passable and still bounds the
  corridor. Layer toggles stay live from there, and collapsing returns the
  plain launcher. The map-only Clear, Share, and Reset Globe actions are hidden
  for the duration of Cockpit, both as a group and as individual controls.
  It uses the `radar` symbol and provides roving keyboard tab navigation. Its action row
  places the single Cockpit entry before Search Nearby Sites. Cockpit removes
  the duplicate floating map entry and topline exit; the bottom-center
  `EXIT COCKPIT` control (offset downward by a `-95px` bottom margin) plus `Escape`/`C` own exit, with entry/exit focus
  transfer and failure-safe shortcut routing. The exit control sits at the
  bottom-center compass position. A Cockpit-only control strip sits
  directly above Live Signals, anchored 12px under the REC readout it shares
  the right margin with and clamped to keep 8px above the briefing card,
  never rising past `max(96px, 12vh)`; Cockpit owns that anchor and
  republishes it every layout tick (the left accordion no longer donates its
  corridor). Its minimal Display popover exposes Intel HUD,
  Detection, Parameters, and 3D aircraft. During Cockpit, those existing
  standard Display controls move into the Cockpit popover and retain their normal
  nested interaction: HUD plus Tactical/Operator/Minimal layout, Detection plus
  Density/Allocation/Fade/Outside tuning, and 3D plus Proximity/All mode. The
  same nodes and state return to the map Display on exit, so Cockpit does not
  maintain a second control state. **Detection is owned by the CONTACTS
  session, not by Cockpit** (validated 2026-08-18): activating Contacts
  forces detection on at the shared military preset (`MILITARY_DETECTION_PRESET`
  — Dense @ 75%, the same frozen object the CRT/NVG/FLIR styles apply), and it
  then stays on for the whole session — cockpit enter, cockpit exit and
  third-person tracking are moves WITHIN Contacts and do not touch detection at
  all. A manual DETECT change during the session holds for the rest of it.
  Deactivating Contacts restores the pre-Contacts state, except that a map
  style chosen during the session keeps its own auto-enable preset (that rule
  is younger than the entry snapshot). The trigger lives on
  `_syncContactsDetection()`, called from `_syncContextModeButtons()` and gated
  on `!_contextModeChanging` so it fires at transaction settle, never at click
  — a failed activation cannot strand detection on. Policy in
  `src/contactsDetectionPolicy.js`. Detection continues to show surrounding
  aircraft in Cockpit while omitting only the active first-person subject's bracket;
  handoffs move that suppression to the new subject and exit restores the
  selected aircraft's map-view bracket. Remaining Cockpit bracket strokes render
  at 45% of their normal presentation opacity to reduce visor clutter; callouts,
  density, allocation, fade, and Outside tuning are unchanged and normal bracket
  opacity returns on exit. AIR presentation follows the same retained 3D mode:
  Proximity uses 150/185 km and All uses 400/450 km. With 3D off, in-range
  contacts remain rotating 2D silhouettes; with 3D on, ready admitted models
  take over under the Cockpit cap of 60. Loading/capped contacts remain 2D,
  out-of-range contacts use rotation-free dots, and exit restores map treatment.
  Its Radio popover exposes compact power,
  transport, station, and volume controls. Cockpit Previous/Next preserves
  selection, autoplay, and broadcaster fallback audio without starting the
  map-view station flights that compete with the first-person camera. These
  are a Cockpit-only accordion:
  each static header uses the left accordion's label and divider with a dedicated
  directional-chevron disclosure button and no full-row hover treatment. Only one
  utility body expands at a time. On desktop, its collapsed sibling remains
  visible whenever both controls fit above Live Signals; a constrained
  corridor gives the expanded utility the full height and temporarily hides
  that sibling, restoring it as soon as room returns. Collapsed Display
  matches the collapsed Data Layers launcher width. Expanded Display uses the
  standard map Display panel's 272 px width, glass shell, header surface, and
  internal spacing. Radio retains its independent compact and expanded widths.
  Display no longer follows the Data Layers corridor: that corridor is solved
  against left-lane obstacles and has nothing to say about the right margin,
  which dropped the strip into Live Signals below roughly 830 px of browser
  height. Cockpit owns the strip's anchor and republishes it on every layout
  tick — including the settling pass after HUD transitions and asynchronous
  map-provider swaps — hanging it 12 px under the REC readout, clamping it up
  to keep 8 px above Live Signals, and never letting it rise past
  `max(96 px, 12vh)`. The utility height is measured from that resolved top
  and floors on a launcher height rather than a fixed minimum, so expansion is
  bounded to the real corridor below the Cockpit topline and above Live
  Signals, including when a tall panel takes over the corridor. A hidden
  sibling is also removed from the accessibility tree, and focus transfers to
  the expanded utility if a layout transition hides the focused launcher. The
  shared map Display, Radio detail,
  ordinary Global Context, and Scenes surfaces stay hidden in Cockpit. Data
  Layers remains available. Its Cockpit-only stack paints
  above the curved speed and altitude rulers, matching the existing Context,
  Signals, Display, and Radio surface ordering without changing map-view
  stacking. Narrow mobile Cockpit
  viewports suppress the legacy layer stack, peripheral HUD, and secondary
  Context/briefing panes so the flight instruments and primary controls remain
  unobstructed. Outside Cockpit, Radio starts collapsed while off. When Context
  is collapsed, its Radio header icon opens compact controls whose explicit
  Enable/Disable action owns power; stable close and full-panel buttons own
  compact dismissal and one-way detailed expansion independently. When Context
  is already expanded, that same icon skips the floating compact card, expands
  the embedded Radio section, scrolls it into view, and moves keyboard focus to
  its disclosure control. The detailed panel's normal accordion control owns
  its collapse. Compact/detailed state and playback continuity remain shared.
  Radio volume in the full, compact, and Cockpit surfaces, plus Space Mission
  replay speed, use Display / Sharpen's muted 3px rail, circular cyan thumb,
  glow, and mono value treatment. Their larger transparent hit areas, keyboard
  focus indication, ranges, disabled states, and mission speed scale remain
  control-specific.
  Outside Cockpit, panel collapse state is independent. Multiple expanded
  panels in either desktop lane share the measured viewport-safe corridor.
  If a later panel would receive less than half its intrinsic height, the
  layout presents it as a collapsed, accessible launcher without overwriting
  the user's saved preference; the panel most recently opened by the user
  keeps the lane, so an older expanded sibling yields when necessary. In a
  constrained Tactical lane, later competing panels collapse to their
  launchers even when they would narrowly exceed that threshold. While the
  left lane remains constrained, every collapsed sibling launcher is hidden
  and the primary panel uses the complete safe corridor; the launchers return
  when that panel closes or the stack fits again. An expanded
  Tactical Display claims the right lane and hides every collapsed CCTV and
  Context sibling, including a layout-collapsed Context; those launchers
  return when Display releases the lane. Display itself remains the single
  scroll surface when a visual preset adds Parameters: those rows do not form
  a nested scroll surface. The bottom Visual Presets MAP SOURCE row keeps the
  `3D` status and four source tiles inside its padded tray; the row wraps
  from one row to two at 620 px, and live viewport changes keep the complete
  tray inside the screen.
  Adaptive remeasurement preserves the user's
  scroll position across Tactical, Minimal, and HUD Off layouts.
  During an active Scene run, Clear Selected Layers and Reset Globe remain
  hidden until playback stops or completes because the Scene transport owns
  layer and camera sequencing for that interval.
  The Cockpit Contact summary exposes Previous and Next contact navigation
  plus its collapse control; it does not offer a Focus action because the
  first-person Cockpit camera remains owned by the tracked aircraft.
  A voice Cockpit request that retargets to a filtered civilian or military
  contact carries voice selection authority through navigation, so the
  aircraft entered is also the durable target used by Copy Link and reload.
  Missing context values render as `—` with an accessible “Unavailable” name.
  Because the panel hosts its own Previous/Next controls, the ONLY condition
  that hides it is the absence of a context snapshot. Contact identity never
  gates visibility — hiding on a non-aircraft subject stranded the operator
  the moment Next landed on a vessel or an installation.

## 2026-08-18 — Contact readout: foreign subjects and CONTACT LOST

When the selected
  contact is not the tracked aircraft (a vessel, an installation, another
  aircraft), the panel stays up and keeps its label, cohort counts, nearest
  contact, distance and evaluated time live. Only the nose-relative direction
  arrow and BRG readout are dashed: those two are measured in the tracked
  aircraft's own frame while the rest of that row is measured from the
  selected contact, and rendering both live presents one mixed-frame reading
  as a single measurement.
  A contact that leaves its feed holds the panel in a `CONTACT LOST` state
  (`data-state="lost"`, the same panel-level cue mechanism as `uncertain`,
  in the amber the app already spends on unknown/stale inputs): the last
  rendered values stay on screen rather than being recomputed against a
  position that stopped updating, and Previous/Next stay operable so the
  operator can step off. It fires on two paths, and both retain the snapshot:
  an eviction-origin selection clear (`reason: 'evicted'` — the aged-out
  branches in `flights.js` / `militaryFlights.js`, AIS pin exhaustion, and a
  viewport refresh that drops a selected record), and a refresh whose
  presence check comes back absent. A DELIBERATE clear (click-away, Escape,
  voice stop, layer disable) still clears the subject and takes the panel
  down; an untagged clear defaults to deliberate.

## 2026-08-18 — Presence contract (`hasContact`)

`flights`, `militaryFlights` and
  `aisLiveVessels` each expose `hasContact(id)`: `true`/`false` in O(1) from
  the layer's own keyed map, or `null` when the layer holds no data and
  therefore cannot answer (disabled, or not yet loaded). Presence consumers
  MUST use it and must never infer absence from `getAllPositions`, which
  stops at its cap — the live flights layer routinely carries ~11k contacts
  against a 1,000-row cap, so "not in the returned rows" is not "gone".
  `null` leaves the previous verdict untouched, so a silent layer can never
  fabricate a CONTACT LOST cue.

## 2026-08-18 — Compact data-attribution panel

the complete Cesium credit inventory
  remains available without taking over the viewport. Its expanded desktop
  panel is capped at 70dvh/36rem, the wrapped 12px credit list scrolls inside
  it, and narrow screens retain Cesium's full-screen surface with an internal
  scroller. The title, close control, links, and persistent Google/Cesium line
  remain unchanged and visible.

## 2026-08-18 — Distant-aircraft recession

both civilian and military billboard fleets
  retain their locked class/ground scale and `NearFarScalar`, then multiply a
  limb-relative taper in the existing ~12 Hz tick. The taper is 1 below 0.5×
  geometric limb distance and smoothsteps to 0.45 scale plus a 0.35 alpha-haze
  factor at the limb. That treatment eases continuously back to identity from
  3,500–4,500 km camera height, avoiding a globe-view threshold pop. These
  values, the start ratio, blend band, composed floor, and write epsilon remain
  runtime tunings. No aircraft is count-culled or made fully transparent.
  Focus emphasis and limb haze multiply at one deadband-gated write site, and
  their product is clamped to 0.20 before freshness alpha is applied. Ambient
  fleet models receive that same composed alpha; class/ground/cockpit repaints
  preserve the current limb scale instead of dropping it for a tick.

## 2026-08-18 — Focus-aware contact de-emphasis

civilian/military aircraft and
  satellites publish the selected target's padded screen bounds and camera
  distance from the same per-frame position cache already consumed by their
  tracked entity. Ambient flight sprites, AIS chevrons, CCTV icons, and
  satellite points then ease their own alpha where they compete with that
  target; no draw-order assumption participates. The always-visible rule is
  narrowly amended rather than removed: emphasis never falls below 0.25,
  contacts never blink or disappear, entry/exit use 6 px hysteresis, and
  writes use a 0.005 alpha deadband. Defaults are 18 px padding, 300 ms attack,
  600 ms release, an 8%-of-target-distance range hysteresis band, and
  `nearerBehavior: 'allow'`; `dim` and `partial` remain runtime/evidence
  tunings. Ambient overlap includes each sprite's own rendered extent. The
  gated AIS, CCTV, and satellite passes retain an active-emphasis count so a
  settled dim contact always completes its release after tracking ends.

## 2026-08-18 — Terrain-height resilience

`/api/terrain/heights` caches canonical
  5-decimal points individually, reconstructs reordered/overlapping batches
  in exact request order, and refreshes only missing or stale points. Network,
  429, and 5xx failures receive bounded jittered retries with `Retry-After`;
  stale real heights remain usable per point, while an uncached absent height
  still returns 502 rather than becoming a fabricated ground value. Client
  geoid fallbacks wait 60 seconds before retrying and self-heal to Re:Earth on
  the first later successful fetch.

## 2026-08-18 — Overpass cache admission

`/api/overpass` parses and sanitizes requests,
  then checks fresh memory, identical in-flight work, and fresh disk entries
  before invoking its local 90/min limiter. Cache and single-flight responses
  therefore do not spend quota; upstream-bound misses retain the existing
  limiter, mirror, stale, and sanitization behavior.

## 2026-08-18 — CCTV world-click focus

clicking an in-world CCTV icon or ambient card
  activates it and routes the camera flight through the panel FOCUS policy.
  Aircraft/satellite tracking releases outside cockpit; cockpit retains the
  view, keeps the CCTV activation, and surfaces the existing refusal toast.
  Auto-hop and programmatic camera activation remain activation-only. CCTV
  world clicks must stay within 6 px and 400 ms; drag-like or long gestures
  are inert, and re-clicking the already active camera emits no focus request.
  A clean empty-space click clears the active CCTV camera in place without
  moving the view or disabling the layer. Sibling-layer picks and ADJUST-mode
  interactions never trigger that clear. The resulting null selection remains
  stable across rendering and updates; configured auto-hop is held until a
  later explicit activation or AUTO HOP toggle-on.

## 2026-08-18 — Tracked-flight close-range feel

the existing 150 m camera floor is
  unchanged, while the selected-only civilian and military model cap is now
  200 px so minimum range reads as close. Pointer travel over 6 px suppresses
  selection and empty-space untracking; duration over 400 ms suppresses only
  untracking, so a stationary slow press on a plane still selects it. Escape
  still releases tracking in place. The 200 px feel needs close-range field
  verification; fleet model sizing remains unchanged.

## 2026-08-18 — Deterministic sprite stacking

contact collections reassert the stable
  bottom-to-top order CCTV, FIRMS, bikeshare, AIS, military, then civilian
  flights after every relevant layer init/enable and immediately after FIRMS
  lazily registers its detection sprites. Always-visible contact
  depth settings are unchanged. Cesium OIT weighted blending may soften strict
  alpha layering on some GPUs, so the ordering remains a real-browser check.

## 2026-08-18 — Deterministic card stacking

CCTV, FIRMS, vessel, and tracked-target
  cards use the shared world-overlay canvas. Detection paints through the
  same host/frame contract onto one host-owned blend surface beneath that
  canvas — parented into `#cesiumContainer` so its `screen` blend still
  reaches the WebGL scene. The exact detection, ambient-label, ambient-track,
  ambient-card, thumbnail, selected, and tracked lane sequence is binding;
  the detection callback runs first and z-index preserves its shipped z5
  position below the z6 cards.

## 2026-08-18 — Cross-layer vessel ownership

clicking a sibling-layer contact leaves
  the active vessel card, HUD, context, and trail unchanged while the sibling
  handles the pick, preventing two camera commands from one click. Starting entity tracking still clears vessel
  inspection; AIS itself never sets `viewer.trackedEntity`. Own unkeyed or
  evicted vessel-record picks and `gev-trail:*` remain no-ops. CCTV choices
  made from the panel dropdown do not currently emit a cross-layer event and
  therefore do not clear vessel inspection.

## 2026-08-18 — World-overlay host and Phase 2–6 source migrations

`src/overlays/worldOverlay.js` owns one shared DPR-aware text/card canvas,
  one detection blend surface, and one world-overlay post-render
  scheduler. Both surfaces share the same sizing, clear, projection,
  and teardown paths. The host includes bounded per-source/per-collision-domain
  arbitration, horizon/viewport culling, shared keyhole fading, cached UI
  exclusions, cockpit source gating, pooled hit
  rectangles, and development diagnostics. **UI exclusion is a per-rectangle
  PLACEMENT PREFERENCE over currently visible chrome — it clips no canvas and
  vetoes no entry.** Rectangles are never coalesced into bounding unions
  (that requirement existed only for even-odd canvas holes, and the host
  punches none). Exclusion strength is decided per element by its EFFECTIVE
  stacking level (the outermost positioned ancestor carrying a z-index, i.e.
  the stacking context that competes with `#world-overlay-root`): chrome ABOVE
  the host — map panels z90-1000, the dock, the cockpit windows inside
  `#cockpit-hud` z145 — is a soft preference, so an entry with no
  collision-free placement keeps its full placement set and simply renders
  beneath that chrome. Chrome at or BELOW the host keeps an absolute veto:
  `#intel-hud` is z2, under both host surfaces (detection z5, cards z6), so a
  kept placement there would paint over HUD text. Placement runs two passes —
  prefer variants clear of all chrome, else variants clear of the below-host
  chrome, else drop the entry. Cockpit line art (rims, arcs, rails, toplines, readouts) is not
  in the inventory at all: the AR-HUD model puts world-space content beneath
  the cockpit's screen-space HUD by z-order. Its empty-host path performs no
  post-setup layout reads or canvas work under resize/mutation noise; removed
  entry records are pruned, and text measurement uses a host-lifetime,
  1,024-entry LRU. Steady-state rendering reuses arbiter output, placement,
  paint-item, and paint-rectangle storage; track display text is rebuilt only
  when its title or detail changes. DOM mutations only flag exclusions dirty,
  with selector/layout scans deferred until there is overlay paint work, and
  host teardown severs pooled record/entry references before releasing every
  pool. A custom paint-lane contract gives source-owned batched painters the
  same DPR-sized context, per-frame view-projection matrix, ellipsoid
  occluder, keyhole geometry, and cached UI rectangles without transferring
  their selection policy into the host. Datacenters and Dams now publish card
  entries into that host on their
  existing 450 ms screen-grid cadence. Each source retains two deterministic
  contenders per grid cell and publishes at most 160 entries. The legacy
  700/900 winner ceilings are no longer the effective shipped caps; active
  `ambient-card` source budgets sum to a bounded 1,150-card shared lane: two
  96-card infrastructure budgets, FIRMS' shipped 18-card cohort, AIS's
  existing configured 900-row absolute ceiling, and CCTV's shipped 40-card
  ambient maximum. Runtime AIS demand still
  derives from its shipped 118 px grid: 112 candidates at the 1600×900
  allocation viewport and 170 at full HD; its existing 150 px greedy
  separation usually admits fewer. The host owns final cross-source declutter
  without letting source count grow beyond the pre-migration source bounds.
  Cards use the infrastructure name plus available operator/capacity for
  datacenters or river for dams. Their native Cesium points, stems, polygons,
  selection/picking, terrain sampling, and enable/disable lifecycle remain in
  `localGeojson.js`; it creates no native label graphics.
  The bundled public-release snapshots omit contact-oriented fields and note
  values containing email or phone identifiers. Runtime cards and entity
  context do not depend on those fields; geometry, identity, name,
  operator/capacity/river metadata, and ODbL attribution remain intact.
  Stem position and
  polyline properties are constant between initialization, camera `moveEnd`,
  and successful near-surface ground samples rather than per-frame callbacks
  or every 450 ms visibility pass. Unchanged or sub-0.5 m tips do not call
  `setValue`, and each record alternates between two preallocated two-position
  stem arrays so real tip changes notify Cesium without steady-state allocation.
  Shared placement records retain the raw anchor plus one signed integer
  leader offset; painters apply that offset without materializing four pairs
  of computed doubles per entry. The arbiter's spread distances and compact
  placement-availability masks live in pooled numeric buffers. Because solve
  occupancy only grows, few-placement identities whose complete set is
  blocked are dismissed once instead of being returned and re-spread; the
  authoritative collision lookup remains the final semantic check. Protected
  entries that cannot separate completely choose the placement with the least
  total protected-rectangle overlap rather than stacking on the first option.
  Cards use the host's shared keyhole fade and global detection fade/opacity
  controls with no source-local edge constants; cached keyhole geometry is
  invalidated by live tuning as well as canvas size, so Fade changes reach the
  next frame. Outside opacity defaults to the shipped floor (5 % when this
  landed; 1 % since the 2026-08-24 final lock, 3 % on 08-23). The
  `KEYHOLE_OUTSIDE_OPACITY_DEFAULT` change from 0 to 0.05 also affects
  detection: callouts and brackets previously hard-culled outside the keyhole
  now paint at the OUTSIDE default (1% since the 2026-08-24 final lock;
  aircraft brackets hold the 0.35 readable floor) and consume ambient budget
  viewport-wide under the same
  fade-don't-cull principle; this remains pending visual review. Cards
  also reproduce the former
  `scaleByDistance` curve (1.0× at 250 km to 0.62× at 9,000 km).
  Mapped Military Installations create no empty native labels; selected names
  remain in the tracked readout. Submarine-cable labels moved into the shared
  host on 2026-08-18 (Option 2, superseding the Phase-5 Option-1 native
  exception): the same nearest-160 bounded cohort now publishes
  `ambient-label` entries on a dirty sweep with exactly two dirty
  conditions — camera `moveEnd` / layer enable / load completion, plus a
  motion fallback that samples the camera at most once per 2 s and only
  re-arms past 250 m of travel since the last swept position, so tracked
  and orbit cameras (which never emit `moveEnd`) cannot starve the sweep
  while a parked camera still costs zero. The former 500 ms timer path was
  removed in the same-day perf round — timer-driven stem re-sizes rebuilt
  the 2,629-instance batched stem primitive mid-motion. The 2,629 reference
  stems are staticized constants (no per-frame `CallbackProperty`), and an
  unchanged cohort is never republished so a parked camera stays
  governor-idle at the source level.
  The 2026-08-18
  host fix extends that to the HOST level: chrome mutation observation is
  scoped (body childList filtered to inventory-chrome add/remove;
  per-occluder attribute observation element-only, no subtree) and the
  right-rail allocator writes `--right-panel-allocated-height` only on real
  change, so parked idle with ANY live overlay source measures 0 postRender
  fires / 5 s — empty-scene control parity (pre-fix ~56-61; dams
  cross-checked at 0). Genuine chrome changes (occluder add/remove,
  own-attribute flips, resizes) still invalidate;
  `qa-cables-overlay.mjs` gates idle at ≤6 / 5 s.

## 2026-08-18 — Phase 6 detection consolidation

`src/data/detection.js` retains its own
  `LabelArbiter` instance and existing 125 ms solve cadence, density/altitude
  budgets, layer quotas, Elastic/Weighted allocation, manual scalar matrix
  projection, tier palette, batched bracket paths, callout painter,
  acquire/keyhole fades, sparse focus ring, banner, scanlines, suspension, and
  diagnostic object. It no longer creates or sizes a canvas, clears pixels,
  builds a camera matrix or UI inventory, observes layout, or attaches a
  render listener. The host creates and lifecycle-manages
  `#world-overlay-detection-surface`, DPR-sizes it through the same frame path
  as `#world-overlay-canvas`, and invokes detection against its
  plain source-over context. Detection writes the exact shipped theme
  `mixBlendMode` and `filter + drop-shadow(...)` strings to that provided
  element, preserving scene-level CRT/NVG/FLIR glow and once-per-layer
  filtering. The surface is host-owned but **parented into `#cesiumContainer`
  at `z-index:5`**, not into `#world-overlay-root`: the root is a stacking
  context (`z-index:6`), i.e. an isolated blending group, and a surface inside
  it has its `mix-blend-mode: screen` silently discarded by the browser
  instead of compositing against the WebGL scene. z-index (5 under the root's
  6) keeps it beneath ambient-through-tracked host paint.
  The >22 ms odd-frame relief valve is restored: the host does not clear the
  detection surface on a held frame, while unrelated shared lanes repaint,
  and `throttleSkipCount` remains a live diagnostic. Detection `data-*` fields
  now live on `#world-overlay-canvas`, while the StyleManager diagnostic API
  remains unchanged. Disable and suspension deactivate only the detection
  lane, leaving unrelated host entries intact; teardown unregisters the lane
  before the host is destroyed. The production-shaped allocation gate covers
  5,000 visible Dense observations at 2,500 km under the unchanged 154
  B/observation/frame ceiling. The host owns one world-overlay `postRender`
  listener; the repository has five `postRender` listeners total (host,
  celestial ring, annotations SVG, missions frame tick, and traffic).

## 2026-08-18 — World-label accounting

All intended label/card migrations use the
  shared host. The former native `LabelGraphics` exception for cable reference
  labels was retired on 2026-08-18; cable text may render over tile geometry,
  so **zero native world-label creation sites remain**. The mission replay DOM vehicle, awareness
  compass, annotation SVG callouts, and host-owned detection isolation target
  are explicit exceptions; the awareness ring and cockpit contact pips are
  non-text out-of-scope surfaces. Annotation callout text, geometry, leaders,
  and behavior retain their tested presentation; a future annotation style
  system is outside this phase. `src/overlays/worldOverlayTokens.js` is the single home for
  shared world-overlay, CCTV-thumbnail, and detection-theme presentation
  constants. Former source renderers own no canvas, DPR, or world-overlay
  listener path; the duplicate detection rounded-rectangle helper and dead
  tactical compatibility helpers are gone. No temporary dual-renderer flag
  existed to remove. `activeCameraCardEnabled` remains a product
  presentation control, and `_detectionUserOverridden` remains the documented
  style-switch persistence state. Browser/GPU performance comparison remains
  operator-side; the final accounting records only comparable population
  reductions and deterministic Node allocation/solve measurements. Those
  allocation gates are calibrated on Node.js 24.14.x; `package.json` permits
  supported product runtimes on Node 24 or 26, while the allocation runner
  separately enforces Node 24 for these two calibrated probes. Each probe
  compiles synchronously and discards explicit-GC
  transition chunks before applying the unchanged byte ceilings. The unit
  runner executes ordinary test files with Node's default parallelism, then
  runs only the two explicit-GC allocation microbenchmark files sequentially
  and one at a time with `--expose-gc`, so unrelated tests cannot perturb their
  calibrated budgets and each isolated test process has the same GC contract
  as its measurement worker.
  A worker spawn, exit, output, or availability failure is a failing gate, not
  a passing skip.

## 2026-08-18 — Phase 5 earthquake labels

Earthquake disc ellipses and pickable
  entities remain Cesium-native, but their magnitude text is now an
  `ambient-label` source in the shared world-overlay host. The source formats
  `M#.#` text and depth-band accent colors, publishes only the 96 largest
  current events with stable id tie-breaking, and declares a 48-winner
  ambient-label budget. Host keyhole fading, horizon culling, UI exclusion,
  and final collision apply. Disable/destroy clear and hide the source; real
  earthquake entities carry no native label graphic.

## 2026-08-18 — Phase 5 bikeshare selection

The selected station keeps its native cyan
  point highlight, while its station name, availability counts, capacity, and
  operational warnings now publish as one protected selected-lane host card.
  The card reads the point's authoritative Cartesian directly, declares zero
  ambient quota, and therefore cannot be evicted by ambient budgets. Shared
  keyhole fading, horizon culling, UI exclusion, and selected-card paint
  order apply. Clear, disable, and destroy remove the host entry; the selected
  Cesium entity carries no label graphic.

## 2026-08-18 — Phase 5 ISS and tracked-satellite labels

The ISS path and large red
  point remain native, while persistent `ISS` text is a one-entry moving
  ambient-label host source. Its getter reads the already-propagated point
  cache, preserving the 1 Hz fleet epoch and eliminating the former second ISS
  propagation. Satellite tracking continues to publish exactly one protected
  tracked-lane card through `gevLabelModel` and `_trackedDisplayCached`; the
  tracked entity is point-only. Tracking ISS suppresses the ambient entry and
  untracking restores it, preventing duplicate ISS text. Disable, orbit-text
  preference changes, catalog rebuild, and destroy clear/hide the source.

## 2026-08-18 — Phase 5 active CCTV projection label

The active camera's monitor plane
  remains native Cesium geometry, while its camera-name label is one protected
  selected-lane host entry. The entry closes over the same cached
  `positions.label` Cartesian updated whenever the plane geometry moves, so
  label and plane retain a single placement authority. Only the active,
  projection-visible camera publishes; hide, disable, runtime destruction,
  and state clear remove the source. Monitor-plane entities carry no native
  label graphic.

## 2026-08-18 — Phase 5 tracked civil aircraft label

A tracked flight's Cesium entity
  is a billboard-only camera target with no native label. The flight source
  retains callsign/registration fallback, flight-level/altitude, speed, stale
  state, airline/type, and plausible-route formatting in `gevLabelModel`; the
  one protected tracked-lane host card renders that complete model. Its
  position getter reads only `_trackedDisplayCached`, the same authoritative
  Cartesian already consumed by the tracked visual and camera, and never
  advances dead reckoning from the host frame.

## 2026-08-18 — Aircraft label convention

every civil
  and military label surface resolves **callsign → registration → icao24**
  (`_contactLabel()` in `flights.js`; the same chain inline in
  `militaryFlights.js`) — tracked readout, detection card, `getNearby`,
  `getDetectableObjects`, `getAllPositions().label`, `getTrackedSubject`, the
  analyst record, the Context subject/nearest list, the Cockpit signal list,
  and the `track_entity` voice narration. Registration is aircraft IDENTITY,
  not route, so unlike origin/destination it is **not** routePlausible-gated.
  Identity stays `icao24` on every keyed surface (`getNearby().icao24`, the
  detection `sourceId` declutter hashes, and the `id` that `trackById` and the
  Context cohorts resolve) — only the displayed string follows the chain.
  Because adsbdb enrichment can answer *after* selection, the Context subject
  re-resolves its label each refresh (`resolveSubjectLabel()`) instead of
  freezing the selection-time snapshot.

## 2026-08-02–2026-08-18 (undated in source; bounded by surrounding entries) — Phase 5 tracked military aircraft label

The military tracking entity
  is likewise billboard-only and label-free. Its source-owned model retains
  callsign/registration fallback, stale cue, aircraft type, registration,
  operator, altitude, and speed, rendered as the sole protected tracked-lane
  card with the amber military accent. Its getter reads only the military
  `_trackedDisplayCached` publisher, keeping the host, visual, and camera on
  one dead-reckoned frame sample.

## 2026-08-02–2026-08-18 (undated in source; bounded by surrounding entries) — Phase 5b Space Mission labels

Launch markers publish through a bounded
  48-candidate / 24-winner ambient-label source. Selecting a mission clears
  that overview and publishes its launch-site, stage re-entry, payload
  position, and orbit annotations as protected selected-lane entries; every
  source-formatted line and accent remains intact. Static entries reuse the
  mission geometry Cartesians, the payload getter reads its per-frame live
  cache, and catalog-backed orbit text reads the cache updated with the ring
  matrix. Refresh, deselect, disable, and destroy replace or clear the real
  sources. Mission Cesium entities carry no label graphics, and the shared
  host replaces the former quadratic label overlap pass.

## 2026-08-02 — Phase 5 cable depth-testing decision

the 2026-08-02 ruling kept submarine-cable reference labels
  native (`disableDepthTestDistance: 0`) as the sole approved world-label
  exception so photorealistic tiles could occlude label text. On 2026-08-18
  that exception was retired after performance measurement: the native
  path evaluated 5,258 `CallbackProperty` channels per frame across 2,629
  reference entities and re-batched a 160-label `LabelCollection` per sweep,
  costing the layer ~9.5 ms/frame during camera motion (≈42 → ≈59 fps
  measured headless at a mid-Atlantic orbit). Cable text is now a bounded
  nearest-160 `ambient-label` host cohort (`telegeographySubmarineCables.js`
  publishes on the dirty sweep — `moveEnd`/enable plus the 2 s/250 m motion
  fallback for tracked and orbit cameras — skipping identical
  cohorts); stems/points stay Cesium-native, depth-tested, and pickable, so
  only TEXT lost tile occlusion — the same trade every other host label
  already shipped: labels may render on top of tiles. The dedicated
  `submarine-cables` allocation row gates
  the new source at 17,015 B/frame median (106.3 B/candidate, Node 24)
  under a 19,000 budget, and the all-live aggregate row was recalibrated
  with the cable cohort folded in (164,711 B/frame median, 190.6
  B/candidate, 182,000 budget); the intermediate phase rows keep their
  historical pre-cable composition. `load()` carries a load-generation
  ownership token (the militaryAwareness activationId pattern): a stale
  aborted load bails after every await and never clears a successor's
  lifecycle, so rapid toggle/destroy sequences cannot double-add data
  sources.
  The 639-candidate Phase-5b row (353 painted, 133,769 B/frame, 209.3
  B/candidate) remains as an intermediate historical gate; as of the
  2026-08-18 recalibration the all-live aggregate — every shared-host
  source including Radio and the migrated cable cohort — is 864 candidates
  / 398 painted at 164,711 B/frame (190.6 B/candidate) under a 182,000
  budget. The image-inclusive ceiling remains attributable to CCTV, while
  the isolated mission row measures 108.2 B/candidate/frame under the
  shared 154 ceiling.
  FIRMS severity/source formatting, its pre-existing 150 px greedy selector,
  selected-fire semantics, and LOD distance limits stay in `firmsHeatmap.js`;
  `firmsLabels.js` is formatting-only. FIRMS entries use the host's tactical
  card painter, vertical above/below placement, severity top rule, shared UI
  exclusion/clip, horizon culling, distance-alpha channel, and always-on
  `edgeFade: 'keyhole'` policy. Selected fires are protected in the selected
  lane and bypass both the 18-card ambient cohort and distance fade while
  excluding ambient cards from their footprint. Disable and destroy clear
  the source rather than leaving a stale host entry. This is not a
  pixel-for-pixel port: global collision/UI avoidance can choose fewer cards,
  host horizon culling is explicit, and ordinary map mode now retains the
  shared Outside floor instead of bypassing edge fade through the former
  cockpit/celestial gate.

## 2026-07-08–2026-08-02 (undated in source; bounded by surrounding entries) — Vessel card ownership

`aisLiveVessels.js` retains the 800 ms visibility
  pass, 118 px one-winner grid, priority ranking, 150 px greedy separation,
  type/detail formatting, and the AIS positions produced by its unchanged sea
  datum path. It publishes ambient tactical cards and one protected selected
  card into the host. `vesselLabels.js` is formatting/policy-only: no vessel
  canvas, projection, paint loop, or post-render listener remains. Ambient
  vessels share `ambient-card`; the selected entry paints in the selected lane,
  bypasses the ambient cohort/distance fade, and its protected rectangle
  excludes sibling ambient cards. Tracked readout still excludes AIS, avoiding
  a duplicate card for the same selection. Disable and destroy clear the host
  source. This is not a pixel-for-pixel port: shared cross-source collision,
  UI exclusion, and horizon culling can admit fewer cards than the isolated
  canvas, and the shared always-on keyhole policy now applies the shipped
  Outside floor in ordinary map mode instead of using the interim active-mask
  gate.

## 2026-07-08–2026-08-02 (undated in source; bounded by surrounding entries) — Tracked-readout ownership

`trackedReadout.js` is now a presentation-model
  bridge only; it owns no canvas, projection, post-render listener, layout,
  keyhole fade, or paint path. Civilian flights, military flights, satellites,
  and mapped installations write explicit `gevLabelModel` objects and expose
  `gevDisplayPosition` getters backed by their layer-owned frame/display cache.
  Selected AIS vessels continue using the vessel source's protected selected
  card, so they do not create a duplicate tracked readout. The host registers
  the active readout in the protected tracked lane with a zero ambient quota;
  protected semantics bypass that quota and reserve the painted footprint
  against ambient cards. Moving sources never fall back to a fresh
  `entity.position.getValue()` in post-render. Annotation fade queries the
  host's actual `getOverlayPaintRect('tracked', trackedId)` after layout and
  unions it with the tracked billboard extent. Untrack, context clear, and UI
  destroy clear/hide the source. This is not a pixel-for-pixel port: placement
  is host-rounded, cross-source/UI exclusion and horizon culling now apply,
  accents are source-stable rather than detection-theme-derived, and the old
  screen-coordinate deadband was removed in favor of the authoritative layer
  frame cache.
  Civilian and military poll reconciliation refreshes this model after fresh
  kinematics and again when a missed poll enters the `STALE` grace period.
  Satellite pre-render propagation refreshes its altitude line from the same
  per-frame SGP4 sample used by the tracked dot and camera.

## 2026-07-08–2026-08-02 (undated in source; bounded by surrounding entries) — CCTV thumbnail ownership

`cctv.js` retains the 20/28/40 zoom selection,
  40-card shipped maximum, 112 px source declutter, eviction grace, frame
  fetching/cadence/retry, stable slot cache, last-success persistence, hover
  pinning, and activation. `cctvCards.js` is now source policy plus pure
  lifecycle helpers only; it owns no canvas, post-render subscription,
  Cesium projection, layout solve, paint pass, or hit store. The shared host
  paints its exact 96×54 thumbnail inside the 104×77 shipped chrome, applies
  the same 1.0→0.45→0.35 altitude scale and 7,500→9,500 m fade, shared
  keyhole fade, full UI exclusions, and tracked/protected footprint
  exclusion. Ambient entries paint nothing before their first successful
  frame; a user-pinned entry retains the documented immediate empty-chrome
  exception, and later failures never clear the last successful frame. The
  active camera is excluded from the 40-card ambient quota and has no host
  card by default: its monitor plane is the active representation. The
  product option `cctvLayer.setCardPresentationOptions({
  activeCameraCardEnabled: true })` may publish it through the retained
  protected path. CCTV leaders use the source cyan, remain vertical at the
  camera anchor except for the off-card edge clamp, and counter-scale to one
  CSS pixel through the altitude transform. Card hits come from
  `hitTestWorldOverlay` after a
  scene pick miss with no canonical scene-object ID. CCTV billboard ownership
  is proven by the owning collection/object rather than a bare upstream ID,
  so an independent sibling with a colliding ID still wins. As a completed,
  narrowly extended ownership hardening step, property-bearing Entity picks
  must also be the exact stored CCTV coverage/projection object; copying the
  `cctvCameraId` property cannot impersonate a camera. Card hits pass through the
  6 px / 400 ms gesture guard
  before activation and the existing click-to-fly event. CCTV cards are not
  sprite-focus-dimmed. Disable/destroy clear and hide the host source, stop
  pacing, detach in-flight image handlers, and empty source caches.

## 2026-07-08–2026-08-02 (undated in source; bounded by surrounding entries) — Cockpit left-panel chrome

opening any left-stack panel fades the
  overlapping left pitch-rail glyphs out. The separately right-anchored pitch
  rail remains visible, and panel/context-card stacking is unchanged.

## 2026-07-08–2026-08-02 (undated in source; bounded by surrounding entries) — Cockpit context stacking

the context card renders above visor glass,
  pitch/heading instruments, altitude/speed tapes, and the signal window.
  Topline vision and exit controls retain the highest in-cockpit layer.

## 2026-07-08–2026-08-02 (undated in source; bounded by surrounding entries) — Space Missions dependency shutdown

disabling a mission dependency or
  leaving the mode closes mission context and restores the exact pre-entry
  Satellite enabled state and presentation parameters. Restored parameters
  never re-show primitives while the Satellite layer is disabled.

## 2026-07-08–2026-08-02 (undated in source; bounded by surrounding entries) — Flights 3D/cockpit hardening

the destination-direction cue is an
  inline SVG rather than a remotely loaded Material Icons ligature, so a
  blocked or late font can no longer expand the literal word `navigation`
  across the cockpit. The grounded `airplane.glb` belly offset is calibrated
  to the current asset's measured Y-up bounds (`0.063` native units).
  Contact Previous/Next and Live Signals aircraft handoffs now
  re-seed the first-person camera anchor at the selected flight immediately;
  bounded feed-correction smoothing remains scoped to the same aircraft.
  When NEXT has no flight inside the normal 250 km Context window, it searches
  both civilian and military feeds at successively doubled radii through
  16,000 km and transfers the cockpit to the closest available aircraft.
  Tracked cameras now share one ENU frame across Cesium and the close-range
  guard: switches relocate to the new aircraft, zoom stops 150 m short of
  crossing the target, and the icon/model, label, trail head, and camera are
  prepared from the same frame. The guard frames once and then leaves
  Cesium's EntityView as the sole continuous camera writer. The tracked
  entity remains a pure position/billboard target with no unused aircraft
  orientation input; 3D→2D handoffs seed the current screen-projected course,
  course projection uses the camera's right/up basis so it remains valid
  through the >180° rear half of a tracked orbit, and the host readout consumes
  that same settled frame cache without a second dead-reckon. Selected
  3D models are seeded at the tracked position before scene insertion and
  update before scene preparation from one frame-cached sample, retain real-world scale at
  ordinary ranges, cap at 200 px
  when very close for a continuous 2D→3D handoff, and use a 40 px selected
  model floor near the long-range 3D→2D cutoff so the glTF silhouette remains
  comparable to the selected billboard; ambient model sizing is unchanged.

## 2026-07-08–2026-08-02 (undated in source; bounded by surrounding entries) — Minimal HUD right rail

constrained focus layout keeps the collapsed
  CCTV and Context launchers visible and accessible while the expanded
  Display panel scrolls inside an explicit remaining-height budget. The rail
  reserves both launcher heights and inter-panel gaps without a self-reversing
  layout measurement. Tactical HUD instead gives the expanded Display, CCTV,
  or Context panel exclusive use of the rail and hides its collapsed siblings
  until the active panel is collapsed.

## 2026-07-08–2026-08-02 (undated in source; bounded by surrounding entries) — Context-flow hardening

the cockpit left accordion stays below the HUD
  inside its measured safe top/bottom lane. Global Context focus guards exist
  only for the synchronous selection window, history survives same-layer
  reselection, and NEXT availability uses the same UNKNOWN-cohort gate as the
  navigation action. Contacts entry does not wait for unrelated serialized
  layer teardown; Space Missions waits for every incompatible live/current
  layer to settle off before replay data starts. A rejected teardown keeps
  that layer authoritatively enabled, restores any siblings already stopped,
  and aborts replay entry; the isolation
  guard remains active until Rocket Launches finishes enabling. Manually enabling
  another Data Layer is additive in both an active mode and the neutral shell:
  it does not exit Context, and the added layer joins the pre-entry snapshot
  when the session is eventually restored. Manually disabling a required mode
  dependency still exits and restores that union.
  While Space Missions is active, direct incompatible enables are refused
  before initialization or polling and explain that the mode must be exited.
  User entry alone owns the pre-entry snapshot; programmatic dependencies do
  not replace it, and rapid re-entry snapshots the pending settled restore
  target rather than partial manager state.
  Contacts-mode entry chooses the nearest aircraft to the current camera from
  one uncapped civilian-plus-military pool (military wins an exact distance
  tie), then falls back to the nearest AIS vessel. An initially empty set gets
  one retry on the next Awareness refresh tick rather than permanently losing
  automatic acquisition. Clearing a manually selected subject cancels that
  pending retry so an intentional deselection cannot acquire another contact.
  NEXT keeps a cycle-scoped visited set separate from PREVIOUS history. Once
  every current target is visited, it starts a deterministic new walk with the
  current subject retained as visited instead of re-admitting all candidates
  into a nearest-contact ping-pong. Expanded flight searches use the same reset
  rule. Vessel focus uses a 3 km bounding sphere at entry and during cycling.
  The user-facing mode is **CONTACTS**: it cycles the nearest contact of
  whichever supported type is selected (civilian or military plane, AIS vessel,
  or mapped installation). Satellites are explicitly outside the Awareness
  navigation cohorts and retain their independent tracking UX. The cockpit
  briefing opt-in is labeled `CYCLE OFF` / `CYCLE ON`, with state-specific help
  that distinguishes page cycling from continuously refreshed live data. The
  neutral standby summarizes both chooser modes, while the `CONTACTS` and cycle
  controls keep their short visible state as the accessible name and expose
  longer help only as a title.

## 2026-07-08–2026-08-02 (undated in source; bounded by surrounding entries) — CCTV focus and teardown

explicit camera choices still activate during
  cockpit mode, but they retain aircraft tracking, suppress the view flight,
  and ask the user to exit cockpit. Layer enable is activation-only when a
  tracked entity or cockpit owns the view, with no flight or cockpit-exit toast.
  Voice select/next/previous/nearest actions report when tracking or cockpit
  refuses their requested flight without hiding the successful selection.
  Camera deactivation and layer disable both clear temporary probe clamps;
  disable re-arms the active record, re-enable restores nominal geometry without
  probing, and the next real activation re-runs the obstruction probe. Disable
  uses a direct hide sweep; obstruction hits retain the field-derived 12 m floor.
  Geometry-drain progress notifications are coalesced to roughly 300 ms or ten
  batches, whichever arrives first. Natural completion publishes its final
  state; disable publishes the terminal state explicitly when it cancels a drain.
  Coverage polylines are lazy: catalog init creates none, while enable in the
  default COVERAGE ON mode materializes the active camera and visible neighbor
  cohort (70 entities at the 14-camera cap). Activation always materializes the
  selected frustum, including COVERAGE OFF when projection remains on.
  Empty-space deselection removes the active projection and active-relative
  coverage emphasis but preserves the layer, coverage mode, ambient cards,
  catalog, panel settings, and viewer pose. With no active camera the panel
  exposes no stale dropdown/FOCUS/calibration target; NEXT starts at the first
  catalog entry and PREVIOUS starts at the last.
  While aircraft tracking or cockpit mode owns the view, the geometry drain
  rechecks ownership per batch and drops to two records every 250 ms. Enable
  focus decisions conservatively combine pre- and post-await ownership.
- Share-link camera restoration re-applies its settled pose and requests a
  render after the flight completes, ensuring Google Photorealistic 3D Tiles
  stream at a deep-link destination without requiring manual camera input.

## 2026-07-08–2026-08-02 (undated in source; bounded by surrounding entries) — Reversible Context handoff

enabling Global Context snapshots the exact
  enabled-layer set and every runtime parameter it changes, then clears
  unrelated active Data Layers. Mode switches, required-dependency disables, direct
  disable, and teardown restore that pre-entry state before control leaves
  Context. Directly switching between Flights and Space Missions remains
  supported without losing the original snapshot. Contacts waits for the
  dependency releases it owns before restoring that snapshot, so the first
  Space Missions selection completes without a stale teardown superseding it.

## 2026-07-08–2026-08-02 (undated in source; bounded by surrounding entries) — Space Mission horizon occlusion

mission dots and hover reticles apply
  their surface-anchor horizon state before Cesium draws or picks the frame,
  while shared-host labels use the same hidden-globe horizon contract. Rear-side
  markers therefore cannot remain from the prior camera frame, including in
  request-on-demand photoreal views; the conservative limb margin remains.
  Graphics that begin with Cesium's implicit visible default are enrolled in
  that pass on their first frame rather than bypassing the cull.
  Selecting a mission isolates its launch anchor until Show All / Deselect
  or the panel close control clears the selection.

## 2026-07-08–2026-08-02 (undated in source; bounded by surrounding entries) — Cockpit flight signals

Live Signals shows the current and nearest
  flight names as larger clickable controls. Selecting a name transfers the
  active cockpit tracker to that flight; type and distance remain secondary
  text without repetitive event-category headings.

## 2026-07-08–2026-08-02 (undated in source; bounded by surrounding entries) — Ground-safe cockpit

the first-person anchor and final camera position
  are clamped to the shared mesh-first rendered-surface floor with 12 m of
  clearance. In the photoreal stack, grounded entry keeps the existing safe
  map camera until that rendered mesh cell resolves instead of trusting a
  delayed/raw aircraft height as a temporary surface. Successful one-shot
  model ground snaps populate the same shared mesh cache, and repeated
  grounded source timestamps lift their stored history when the floor warms.
  Landing and taxi tracks therefore cannot place the camera below terrain or
  inside photoreal 3D Tiles.

## 2026-07-08–2026-08-02 (undated in source; bounded by surrounding entries) — Display panel width

across desktop HUD layouts, the expanded right-rail
  Display panel uses a 272 px glass-backed surface; its collapsed tab and
  narrow-screen layout retain their existing responsive widths.

## 2026-07-08–2026-08-02 (undated in source; bounded by surrounding entries) — Cockpit rolling telemetry

the central speed, heading, and altitude
  values use per-digit vertical rolls when their displayed values change.
  Increasing and decreasing values move in opposite directions, and heading
  accounts for the 359°/000° wrap.

## 2026-07-08–2026-08-02 (undated in source; bounded by surrounding entries) — Cockpit route cue

when reliable destination coordinates are available,
  the estimated-destination arrow occupies a fixed centered slot above the
  lower telemetry, follows the apparent ground-plane perspective, and rotates
  to show relative bearing within a legible ±120° steering range. Flights
  without destination enrichment omit the cue.
- The skylight feature set and six field-test hardening rounds shipped
  2026-07-03; **CCTV v2** shipped 2026-07-04.
  Voice tools are **28**. Global Context can be entered or exited directly,
  and Cockpit voice control supports status, entry from a selected or tracked
  aircraft (establishing Contacts first), exit, and filtered Previous/Next navigation through the full
  nearby-contact cohort. Contacts exposes source-honest counts inside its
  250 km subject window.

## 2026-07-08 — Height-datum system

Caltrans + TfL camera packs (~900
  cameras) and the height-datum work fix entity heights on the
  ellipsoidal globe end-to-end (geoid module, keyless Re:Earth terrain for the
  OSM stack, ground-floor system with rendered-mesh sampling, always-visible
  sprites/trails, OpenSky credit governor). The 2026-07-08 CHANGELOG entry
  records the subsystem's architecture, invariants, residuals, and verification.

## 2026-07-08–2026-08-19 (undated in source; bounded by surrounding entries) — Height-datum test surface

`npm test` 184 unit · `npm run
  test:track` 43 tracking invariants · headless QA harnesses under
  `scripts/qa-*.mjs` incl. `qa-height-datum.mjs` (numeric heights) and
  `qa-floor-verify.mjs` (any-airport ground-truth oracle).

## 2026-08-19 — Display-time ground floor (flights layer)

A grounded
  contact's render height is picked once per poll from the floor of its FIX
  cell, but what renders is the dead-reckoned position, which drifts across
  cells for the whole segment and for hundreds of metres while a contact
  coasts on a stale feed. On a graded apron that buried sprites under the
  mesh (measured −15.5 m at KAUS; `qa-floor-verify` reported FAIL). The fleet
  pass and the tracked display path now re-floor the DISPLAYED coordinate
  against `cachedGroundFloor` — read-only, grounded contacts only, and never
  while a 3D model owns the visual (T7 ground-snap one-shot). The poll's floor
  warm/sample batch additionally collects each grounded contact's display
  CORRIDOR (the ground it is about to cross — toward its newest fix while
  interpolating, along its course while coasting), need-ranked and deduped so
  parked contacts never crowd out moving ones. Budget is charged only for cells
  with no floor yet — warm cells are still emitted, because the mesh sampler
  must see a cell again once its DEM prior lands — which gives a service bound
  that falls out of the policy: every contact is served within
  `ceil(contacts / budget)` polls. Sample spacing along a projected arc derives
  from its length (never a fixed count, whose spacing widens with speed), and
  the cell walk steps at an eighth of a cell, so any cell the path occupies for
  ~14 m of ground or more is collected. The corridor
  integrates the SAME constant-rate turn the dead-reckon does, so a
  sustained-turn taxi warms its arc rather than a straight tangent. Visual
  ownership — not model existence — decides when the clamp stands aside: a model
  owns the visual only while it is actually RENDERING (`ready && show`, the
  pair the billboard handoff itself consults), and the tracked path also
  requires `_trackedModelRegimeActive()`. So neither a retained-but-hidden
  model (3D off, zoomed out, cockpit) nor one still loading suppresses
  flooring while the billboard is what the user sees. **The visual/data split is deliberate**: visual
  consumers are floored at the per-frame cache, while `_describeFlight` — and
  so `findByQuery`, `getTrackedInfo`, `getTrackedSubject` — keeps reporting
  sensor truth (barometric `altitudeM`, fix-time `renderAltitudeM`), because a
  query or an altimeter should answer what the aircraft reported, not where its
  icon was nudged to clear the tiles. Residual, unchanged by this
  work: the floor is a ~111 m cell, so intra-cell relief (terminals, jet
  bridges) and contacts moving faster than the 30 s warm batch can still read
  metres low. `qa-floor-verify.mjs` now **exits non-zero on FAIL** (1 = FAIL,
  2 = INCONCLUSIVE); it previously exited 0 on every verdict, which is how the
  burial stayed invisible. It also honours `QA_BASE_URL` and puppeteer's
  pinned Chrome-for-Testing, like the other harnesses.

## 2026-07-16 — The FIRMS Active Fires layer goes live
  the bundled 2026-05-25 sn

the FIRMS Active Fires layer is **LIVE** —
  the bundled 2026-05-25 snapshot (58 MB) is deleted; a new `/api/firms` proxy
  (vite.config.js) merges VIIRS NOAA-20/NOAA-21/Suomi-NPP NRT world CSVs
  (days=2 → trailing-24h clamp, 30 min memory+disk cache, single-flight,
  serve-stale-on-failure) behind server-side `FIRMS_MAP_KEY` (keyless → 503 +
  in-app KEY REQUIRED chip). Client polls 10 min (`src/data/firmsHeatmap.js`;
  adapter `src/data/firmsAdapt.js`, CSV parser `src/data/firmsCsv.js`).
  `/api/firms/status` reports cache age + MAP_KEY transaction usage.

## 2026-07-16 — Traffic supports optional live TomTom flow
  TomTom flow through the server-side, 

Traffic supports optional live
  TomTom flow through the server-side, budget-governed `/api/tomtom` proxy;
  keyless installs retain the byte-identical white-dot simulation.

## 2026-07-22 — CCTV v3 Parts A+B

replay, color-coded viewsheds,
  save-gated direct-manipulation calibration, `viewshed`/`adjust` voice
  actions, shared-floor E/N drag grounding, and bounded snapshot requests are
  integrated. Citywide static-plane LOD/pacing work remains outside runtime.

## 2026-07-02 — Milestone — skylight aircraft/satellite/enrichment work and pre-ship hardening

**2026-07-02 milestone:** the skylight aircraft/satellite/enrichment work and
pre-ship hardening fixes landed.
Runtime changes reflected below: **voice tools 17→20 at the 2026-07-02 milestone** (`next_iss_pass` + the 19 already on
main), type-aware 8-class aircraft sprites + path-derived rate-limited display heading, adsbdb
flight enrichment (cached proxy + route-plausibility gate), disk-cached CelesTrak TLE proxy,
ISS pass prediction, and per-layer data attribution. Gate at close: unit 98/98, build clean,
track 19/19, + five QA harnesses (heading 16/16, sprites 9/9, cctv 5/5, failstate 5/5,
attribution 18/18). New modules: `src/data/{motionModel,aircraftMeta,aircraftClass,aircraftIcons,issPass,routePlausible,dataCredits}.js`.
The live runtime now declares 28 voice tools; the 17→20 count above is retained only as milestone history.

## 2026-07-04 — CCTV v2 field validation

Field validation passed 2026-07-04 (core look + downtown no-clip confirmed) for the CCTV v2 pitched-frustum foundation; that round fixed three findings: the ground clamp now lifts the cap *center* only so the wireframe stays a true pyramid welded to the plane (was a flattened fan / the ~47.5 m divergence — RESOLVED), re-selecting the active camera is a no-op (killed a click-flash), and texture swaps gate on canvas content (killed a periodic white flash). Coverage grew to metro-wide 250 cameras (`CCTV_AUSTIN_MAX_SOURCES` default 36 → 250, hard bound 300) the same day, and city packs (Caltrans districts 4/7/11/3, TfL London JamCams) joined Austin as keyless default sources.

## 2026-07-05–2026-07-21 — CCTV v3 UX build and field validation

The viewshed + calibration gizmo UX was built 2026-07-05 and field validated 2026-07-21: the COVERAGE toggle became a tri-state cycle `OFF → ON → VIEWSHED` with color-coded translucent frustum volumes, and the 7 calibration sliders were deleted in favor of a direct-manipulation gizmo (`cctvGizmo.js`) with save-gated persistence. A gizmo hover-effect bug that mutated polyline geometry width (breaking the pick buffer and eating the following click) was root-caused 2026-07-05; input now checks the topmost depth-test-free handle with `scene.pick` first and falls back to `drillPick` only on overlap.

## 2026-09-14 — CCTV viewshed fill-volume exception for the active camera

The active camera's own fill volume is skipped while its monitor plane is showing — the fill is welded to the same far-cap corners as the plane and renders both faces (`cull: { enabled: false }`), so without the exception it sat opaque over the live video texture (reported: Bandung "Buahbatu" rendering solid red instead of its feed). The hue-tinted wireframe still renders for the active camera in this state, so the coverage-color identity isn't lost, just the occluding fill.

## 2026-09-22 — CCTV wireframe/viewshed-volume z-fight guard

The 4 corner rays and mount point are lifted `WIREFRAME_ZFIGHT_LIFT_M` (0.75 m) off the true frustum geometry along the local ellipsoid surface normal before becoming entity positions — root-caused to laptop-GPU-only flicker where ray endpoints skim terrain/3D-tile depth near-coincidentally (the bottom corner pair can sit below ground per the ground-clamp behavior), compounded by `depthFailMaterial`'s `EXT_frag_depth` dependency on inconsistently-supported GPUs. Not reproducible on every machine, so this is a root-cause-driven mitigation pending field confirmation, not a confirmed-complete fix. Same fix family as `VESSEL_LIFT_M` (`src/data/aisLiveVessels.js`) and `GROUND_FLOOR_LIFT_M` (`src/data/groundFloor.js`).

## 2026-09 — Detection-vs-CCTV-plane occlusion: pure geometry math, not `scene.pickFromRay`

Root cause of the reported bug (`VEH-XXXX` traffic labels drawing through the
3D CCTV monitor plane): the Universal Detection Overlay (`src/data/detection.js`)
paints on a 2D canvas layered above the WebGL scene and only ever tested
horizon/ellipsoid occlusion (`EllipsoidalOccluder.isPointVisible`) — it has no
concept of 3D scene geometry at all, so a bracket/label always composited
above whatever was actually in front of it in the 3D scene.

The obvious fix — a per-object `scene.pickFromRay` against the plane each
frame — was rejected. `cctv.js`'s `runActivationObstructionProbe` documents a
**zero-raycast-in-steady-state invariant**: exactly one raycast, once per
camera activation, never per frame. A live scene with dozens of traffic/
aircraft/vessel candidates would mean dozens of `pickFromRay` calls every
single frame, directly violating that invariant and adding real per-frame
scene-query cost to a paint loop that is already latency-sensitive.

Chosen fix instead: pure ray-vs-finite-rectangle intersection math
(`src/data/detectionPlaneOcclusion.js`, `isPointOccludedByPlane`/
`isOccludedByAnyPlane`) run against the plane's already-known
center/orientation/half-extents, read once per frame from the CCTV layer's
cached geometry (`cctvLayer.getOcclusionPlanes()`) — zero scene queries, same
purity standard `cctvGizmo.js`'s drag math already holds. Since at most one
CCTV monitor plane can ever be showing at a time (§2c one-plane-at-a-time
invariant in `cctv.js`), `getOcclusionPlanes()` returns an array of at most
one entry, making the per-object check a cheap empty-array no-op in the
overwhelmingly common case of no CCTV plane active. A grazing-angle guard
(`GRAZING_DOT_MIN`, mirroring `cctvGizmo.js`'s own guard for the same
underlying formula) avoids numerically unstable false positives when the view
ray is nearly parallel to the plane.

## 2026-07-29–2026-08-02 — CCTV citywide ambient cards build and shared-host migration

The LOD-selected nearby static-camera thumbnail cards (20/28/40 by zoom, `cctvLod.js`) were built 2026-07-29 and migrated onto the shared world-overlay host 2026-08-02, replacing whatever presentation preceded the shared-host card pipeline.

## 2026-09-14 → 2026-09-21 → 2026-09-22 — CCTV 3D monitor plane texture-copy failure (three iterative fixes, then an architectural fix)

The 3D monitor plane going solid black, then briefly showing "half" a frame, then still throwing `glCopySubTextureCHROMIUM` persisted across three iterative attempted fixes before being root-caused and replaced architecturally, all on 2026-09-22. Root cause across all three earlier attempts was the same: the plane's `ImageMaterialProperty` was bound directly to the live `HTMLVideoElement`, and Cesium's `Material.js` unconditionally calls `texture.copyFrom({source: video})` on that binding every render tick with no size-consistency check at all. Each earlier fix (rebuild-on-decoded-size-change, then a 2-tick debounce against a transient blip, then an immediate park-on-mismatch guard) added JS-side logic keyed off `videoWidth`/`videoHeight`, but a live diagnostic session confirmed hls.js's `recoverMediaError()` (invoked on a `MediaSource` error, which these unofficial feeds hit periodically) fully resets the `MediaSource`/`SourceBuffer`s via `detachMedia()`+`attachMedia()` with no corresponding change to `videoWidth`/`videoHeight` — a GL-error window no size-based guard can ever observe, because the reported resolution never actually changes.

Circuit-breaker invoked (CLAUDE.md rule: 2-3 failed fixes at the same root) rather than attempting a fourth size-guard variant. The architectural fix: the plane's material is now bound to the projection canvas (the same fixed-size offscreen double-buffer surface used for image feeds) from creation and never rebinds to the raw `HTMLVideoElement`, for any decoded size, at any point. The now-fully-superseded `rebuildVideoPlaneMaterial()` state machine (candidate/confirm ticks, `videoTextureW/H`, `textureMismatchGuardActive`) was deleted rather than left dead, since none of it can be reached anymore.

## 2026-09-28 — CCTV 3D monitor plane residual flicker on live video (proxy-video fix)

The 2026-09-22 double-buffer architecture (above) closed the GL-error crash, but a residual visible flicker on live HLS video remained even after a same-day dedup fix skipped redundant redraws when nothing new had decoded (`getVideoPlaybackQuality().totalVideoFrames` dedup — the video-mode equivalent of the image path's pixel-hash dedup). Root cause, confirmed against Cesium's own `Material.js` source: reassigning a canvas-backed `ImageMaterialProperty.image` to a NEW object reference (what the double-buffer swap does on every genuinely new frame) makes Cesium fully **destroy and recreate** the GPU texture, not update it in place — every swap is a real flash opportunity regardless of how infrequently it's triggered. The 2D panel's `<video>` preview never flickers because Cesium's native `HTMLVideoElement` binding path instead calls `texture.copyFrom({source: video})` — an in-place update, no destroy/recreate.

A raw `Cesium.Texture` + manual `copyFrom` fix was proposed first and explicitly rejected by the owner as too high-risk: it would make this codebase responsible for GPU-resource lifetime management Cesium currently owns entirely, a category of bug the 2026-09-22 incident (above) had *zero* of. Chosen fix instead reuses two already-tested, already-shipped mechanisms: `createProjectionProxyVideo()` creates a hidden, muted, autoplay `<video>` fed by `runtime.canvas.captureStream(12)` — the exact same `captureStream` call the 2D panel's mirror-stream preview (`getActiveProjectionMirrorStream()`, live since before this fix) already used — and binds it ONCE to `planeMaterial.image` at runtime creation. This lets the plane ride Cesium's own native in-place `copyFrom` path with zero new GPU-resource ownership on this codebase's side; Cesium remains the sole owner of texture create/destroy/copyFrom, exactly as before. `refreshProjectionTextures()` now no-ops for video mode whenever a live `proxyVideo` exists, eliminating the double-buffer swap (and its destroy+recreate) entirely for that path.

Structurally immune to both 2026-09-22 failure modes (mid-stream HLS decoded-size change; hls.js `recoverMediaError()` MediaSource reset with no `videoWidth`/`videoHeight` change) by construction: the proxy video's own source is `runtime.canvas` itself, whose size is the fixed `PROJECTION_CANVAS_WIDTH`/`HEIGHT` constants and never changes — real HLS frames still only reach the canvas via the unchanged `drawProjectionFrame()` → `ctx.drawImage(video, ...)` path, which already auto-scales any decoded size onto that fixed canvas. If `canvas.captureStream` is unsupported, `proxyVideo` stays null and video mode falls back unchanged to the pre-existing double-buffer swap (`PROJECTION_VIDEO_SWAP_MS`, ~12fps) — no regression for that environment, just no additional improvement.

## 2026-09 — CCTV camera picker: native select replaced with custom ARIA listbox

The camera picker in the CCTV panel used to be a native `<select id="cctv-camera-select">`. Its closed-state styling was custom CSS, but the open `<option>` popup is rendered entirely by the OS/browser and ignores that CSS: on Windows Chrome it rendered as a plain opaque-white OS listbox regardless of the dark closed-state styling, while macOS Chrome's native-select popup happened to honor `color`/`background-color` more faithfully — a platform rendering difference, not a regression. Fix: the `<select>` was replaced with a custom-built `role="listbox"` control so the open popup is ordinary page HTML/CSS instead of OS-native chrome, rendering identically on every platform.

Two follow-up fixes landed the same month: **Portal** — `#cctv-camera-listbox` is reparented onto `document.body` because `.cctv-panel-inner` has `backdrop-filter`, and per the CSS Filter Effects spec any element with `backdrop-filter`/`filter`/`transform` becomes the containing block for its `position: fixed` descendants — so left where `index.html` places it, the popup's viewport-relative `getBoundingClientRect()` coordinates resolved against the panel's box instead of the screen, rendering as a large mispositioned dark rectangle (field-reported same week as the initial ship). **Width** — `_positionCctvListbox()` now sizes the popup to `.cctv-panel-inner`'s content width rather than the trigger button's own width; the trigger sits between PREV/NEXT and is only ~1/3 of the panel's width, so a trigger-width popup truncated every camera label to a couple of characters (field-reported).

## 2026-08-16 — Hangar fleet: per-class real aircraft models

Since 2026-08-16 (Hangar fleet), aircraft models are PER-CLASS rather than one shared shape: real CC-BY GLBs for light/bizjet/turboprop/widebody/helicopter/uav (`CLASS_MODEL_REAL` in `src/data/aircraftClass.js`), the shared `airplane.glb` for the remaining civilian classes, and the military layer maps weight classes (real GLBs / 747 heavies / `jet.glb` fastjets).

## 2026-08-19 — Tracked-contact 2D↔3D handoff made default behavior

The tracked contact's 2D↔3D handoff became default behavior, driven by camera distance alone, independent of the DISPLAY-rail `3D` toggle (which continues to own the FLEET). Policy lives in `src/data/trackedModelRegime.js`: enter below `TRACKED_MODEL_ENTER_ALT_M` = 150,000 m, hand back to the billboard only above `TRACKED_MODEL_EXIT_ALT_M` = 172,500 m.

## 2026-08-20 — Tracked-model swap distance set by playtesting

The swap distance was set by playtesting: a first pass at 1,000,000 m switched too early; 2D reads correctly at ~600 km and the handoff belongs at ~150 km. Consequence, recorded on purpose: the tracked contact now enters 3D nearer than the FLEET does (`MODEL_ALT_CEIL_M` = 800,000 m, unchanged), so with the DISPLAY-rail `3D` toggle on, 150–800 km draws surrounding contacts as models while the selected one is still a glyph. The two enter/exit thresholds are asymmetric on purpose — a single threshold makes a tracked orbit sitting on the boundary strobe billboard↔model as the camera's altitude wobbles across it.

## 2026-10-05 — Scope intensity defaults to 0, shared themed scrollbar, scene popup scroll-close

- **Scope intensity first-run default is 0 (`SCOPE_INTENSITY_DEFAULT`), but the
  `sci` PARSE fallback stays 100.** Same split as feather (`scf` 35) and outside
  opacity (`ko` 5): a fresh boot with nothing said gets the new default; an old
  link with no `sci` was authored against a 100% mask and must still look that
  way.
- **Scene popup closes on any outside scroll instead of tracking its trigger.**
  The portaled popup is `position: fixed`; repositioning on every scroll would
  need a listener on every scrollable ancestor, whereas closing is one capturing
  `scroll` listener on the document. Popup height is capped at ~5 rows so it
  never overlaps the shot list.
- **One selector group carries the CCTV scrollbar look to the other panel
  scrollers** rather than duplicating the block per panel. The `#cesium-credits`
  lightbox list and the first-run/key-setup lists keep their own styling.

## 2026-10-05 — Esri Satellite boot basemap, Denpasar default CCTV camera

- **Boot basemap is `DEFAULT_BOOT_STACK = 'esri-imagery'` even when the Google
  tileset loads.** The tileset is still created (so choosing Google 3D is
  instant and `isStackAvailable('photoreal')` stays true) but is added with
  `show = false`. Cesium's `Cesium3DTileset.update` only runs while `show` is
  true, so a hidden tileset requests no tiles; deferring the load itself was
  not needed.
- **CCTV default is chosen at catalog init and `enable()`, not by "nearest to
  the camera".** The old default was `records[0]`, an Austin camera, because
  the live Austin source loads first; `enable()` filled it in before the panel's
  focus flow ran, so the fly-to never fired. A pending-default flag lets the
  panel's enable flow both activate and fly to the default exactly once, while
  a real selection or deselect clears it.
- **The scene picker is a second copy of the CCTV listbox pattern, not a shared
  component,** to avoid refactoring the shipped CCTV picker in the same change.
  Unify when a third picker appears.

## 2026-08-23 — Grounded 3D handoff made terrain-validity gated

A ready civilian or military glTF does not own the visual until `groundSnap` can answer with a MEASURED photoreal-surface height. Two states matter: COLD (nothing has ever resolved for this icao — model stays hidden, billboard stays floored) and WARM (a snap resolved and then a >`MOVE_INVALIDATE_M` (50 m) taxi move stopped it answering directly — the measurement is demoted to a bounded last-known rather than deleted, bounded by `HELD_SNAP_MAX_DRIFT_M` = 250 m, deliberately a quarter of the billboard chain's `HELD_FLOOR_MAX_DRIFT_KM` because a held snap IS the model's placement rather than only ever raising a sprite).

## 2026-08-22 — Detection defaults to ON for every style on first run

Since 2026-08-22, detection also STARTS on — Dense @ 75% for every style on a first run, Normal included — as a `GLOBAL_POST_DEFAULTS` baseline that does NOT set `_detectionUserOverridden`. This is distinct from the pre-existing exception where selecting a military style (CRT/NVG/FLIR) auto-enables the same Dense preset until the user manually changes detection.

## 2026-08-22 — Detection made to take no continuous-render hold

`src/data/detectionRenderDemand.js` was built so detection repaints on CHANGE and asks the governor for exactly one more frame while work that spans frames is still outstanding, rather than holding continuous render unconditionally. This is load-bearing for the detection-on-by-default flip: the old unconditional `holdContinuousRender('detection')` would have pinned every idle first-run tab at 60 fps, defeating the render governor. Measured on a parked scene with zero layers: 0 renders per 5 s with detection ON, identical to OFF; reinstating the hold gives 301. A live adversarial review found several invariants broken in the first cut before they were fixed (every kind of outstanding work must terminate; label fades count in both directions; paint and demand must share one monotonic timestamp, never `Date.now()`; a skipped paint defers, never cancels; a changed detectable set dirties the solve without requesting its own frame).

Verified live 2026-08-23: AIR brackets stay prompt because the AIRCRAFT LAYERS hold the render loop, not detection. Brackets are painted from live positions and take no part in detection's own change-notification system; the only reason a bracket doesn't go stale on a parked scene is that `flights.enable()` / `militaryFlights.enable()` each take a continuous-render hold for their own per-frame fleet animation. This is a coupling that a later perf pass could break silently if it strips those holds the way it stripped detection's own hold.

## 2026-08-22 → 2026-08-23 → 2026-08-24 — First-run post-processing defaults revision history

The reasonable-defaults batch landed 2026-08-22, was extended and partly revised 2026-08-23, and reached its final lock 2026-08-24. Values moved through several intermediate stops before settling:

- **Detection OUTSIDE opacity** moved `5% → 3% → 1%` (2026-08-24 final lock). `AIRCRAFT_BRACKET_FLOOR_ANCHOR` moves with it — both are `0.01` since the 2026-08-24 lock (`0.03` on 08-23, `0.05` before) — because the mapping is pinned to bracket BRIGHTNESS, not slider position.
- **Scope feather** moved `0% → 8% → 11%` (0% was a one-day hard-crop stop; 35% was the value before that). The `scf` PARSE fallback deliberately stays at `35` — a link predating `scf` was authored when 35 was what its author saw, and restoring the author's view is what a share link is for.
- **Detection Fade** opened at `7%` since the 2026-08-24 final lock, `16%` before it.
- **3D aircraft models** moved from `OFF` to `ON` in `proximity` mode as part of the same batch.

The `scf` / `ko` PARSE fallbacks deliberately do NOT move with the live defaults: they answer what an OLD LINK that omits the field meant, authored under that era's default (`scf` → 35, `ko` → 5); every link since carries both fields explicitly, so no era whose default later changed depends on a fallback either way.

## 2026-10-05 — Indonesia unofficial pack: Pelindung Bandung as a curated 60-camera subset

`<Kota Bandung Pelindung host>` exposes an unauthenticated catalog (`:8443/api/cek`, 436 cameras) and live HLS streams (`:3443/video/...`), ~270 of which were serving fresh segments when probed. The pack takes **60** of them, not all: the global `DEFAULT_CCTV_MAX_SOURCES` cap is 900 and shared with Austin/Caltrans/TfL, every camera is an unofficial stream with no agreement behind it (a smaller footprint is easier to revoke and defend), and this is a demo. Selection = live at generation time, inside the Bandung bounding box, coordinate-deduped (42 duplicate-coordinate groups upstream), then farthest-point sampling for city-wide spread; malformed `https:/` URLs were normalized. Heading is unknown upstream, so `headingDeg: 0` with `headingConfidence: 'low'`.

Why Pelindung over ATCS Bandung: the ATCS catalog is reachable but every `:1990/<name>/index.m3u8` returns 404 (mediamtx, no publisher), including the 3 older Bandung rows, which remain in the pack but show no video. Bali Tower (`<Bali Tower CCTV host>`) timed out on 80/443 from the dev network and was not included. Bina Marga, BPJT, RTTMC and smartcity.jakarta.go.id were not probed in this change.

## 2026-10-05 — Bina Marga toll cameras: approximate positions, Cipali excluded (superseded 2026-10-14: Cipali is now included, see the re-check entry)

`<Bina Marga CCTV Tol page>` lists 82 toll segments; each segment page embeds `<source ….m3u8>` streams from the concessionaires' own hosts, with a name ("ATP KM 61+400 A") but no coordinates. Rather than skip them or pull coordinates from a source outside the allowed list, 14 cameras are placed by linear interpolation of the KM number along a hand-drawn route polyline (anchors from general geography, not surveyed). This is explicitly low precision (~2 km+), so every row says `APPROX. LOCATION` in name, provider and license, `headingConfidence` is `low` and heading is the assumed road bearing. A test enforces the label.

Cipali (`<Cipali toll host>`, 20 live streams) was dropped: its server sends an incomplete certificate chain, Node's fetch rejects it, and the proxy returns 502. Making it work would require turning off TLS verification for that host, which is not worth it for a demo. The Cipali anchors were never shipped. All 9 live Becakayu streams are included (GT Marga Jaya 1 404s upstream); the 4 ramp/loop cameras have no KM in their name, so their KM is guessed from the street name and the license says so.

Bali: nothing was added. The ATCS Denpasar camera list sits behind `/ldevice` + `/api/v3/pv`, which need Authorization and client headers embedded in the site's JS; using those was judged out of bounds, and guessing stream IDs would be enumeration. Bali Tower is unreachable from the dev network (80/443 time out).

## 2026-10-05 — ATCS Denpasar: 37 streams with guessed positions, two precision tiers

The operator supplied 37 `…/stream/<ID>/stream.m3u8` URLs copied from the public ATCS page's Network tab (no Authorization header on those requests); all 37 serve advancing live HLS and pass through the manifest proxy. The authenticated device API (`/ldevice`, `/api/v3/pv`) is still not touched. The stream IDs carry only a street name, so coordinates are inferred, in two honest tiers rather than one dishonest one: 21 streets were recognisable and placed from general knowledge of Denpasar (`APPROX. LOCATION`); 16 were not, and are spread on a ~600 m ring around the centre labelled `CITY-LEVEL ONLY` so they stay selectable without pretending to be anywhere specific. A test enforces the labels and Denpasar bounds. The operator chose "guess all, labelled" over waiting for real coordinates; replace rows as true coordinates arrive. The older `denpasar-unofficial-gunung-agung` row uses the `index.m3u8` path; the new ones use `stream.m3u8`.

## 2026-10-05 — ATCS Denpasar batch 2: 58 more streams, same labelling

The operator sent 58 further `…/stream/<ID>/stream.m3u8` URLs from the same Network-tab capture (no Authorization header). All 58 served advancing live HLS (media sequence moved between two probes 20 s apart; segments fetched 200). Three entries arrived malformed and were normalised to the standard form: `A075PASARSATRIAPTZ` (URL truncated at `stream.m3`), `A101BATUKARU-RINJANIPTZ` (double slash after `/stream/`), and `A102UDAYANA-BELITON` (no `PTZ` suffix; kept as given, it works). Positions follow the batch-1 two-tier scheme: 38 street/intersection guesses (`APPROX. LOCATION`) and 20 unidentifiable ones on a ring (`CITY-LEVEL ONLY`). The batch-2 ring is wider (~830 m) and rotated half a step so its markers never coincide with batch-1 ring markers. IDs contain hyphens for intersections, so the pack test's URL pattern now allows `-`.

## 2026-10-05 — Removed the 3 dead ATCS Bandung rows

`bandung-unofficial-samsat/buahbatu/pasteur` (`<Kota Bandung ATCS host>`) returned 404 on every probe since the pack landed (mediamtx had no publisher), so they could never play and only added dead entries to the unofficial-first camera list. Removed at the operator's request; re-add a row if the Dishub streams come back. Proxy tests that use `Samsat` URLs as sample inputs are unaffected (they exercise URL resolution, not the pack).

## 2026-10-07 — Bina Marga toll batches 4-7: catalog cap 900 → 1200, only the densest ruas

The portal lists 82 ruas; 451 live streams carried a parseable `KM nn+nnn` name. Rather than add all of them, batches 4-6 added the ruas with the most KM-bearing live streams (about 190 cameras across 15 corridors) and raised `DEFAULT_CCTV_MAX_SOURCES` from 900 to 1200, the existing hard clamp for `CCTV_MAX_SOURCES`. Over the cap the catalog is silently truncated (only a `console.warn`), so each batch was checked against the live `/api/cctv/sources` count (1087 after batch 6, ~110 slots spare) rather than trusting the arithmetic. The user chose "fill to the cap" over a smaller step, but the last ~110 slots stay free so a later pack cannot push cameras off the end.

Batch 7 added Dalam Kota/JTC (20 cams, KM 0+400-19+000): the OSM Cawang-Pluit chain via Tomang is 18.3 km while the operator's KM runs to ~20, so camera KM is scaled linearly onto the chain; against Wikipedia's interchange KMs that leaves up to ~1 km of error, within the "approximate" label. Catalog count after batch 7: 1107.

Deferred on purpose: Semarang ABC (names like `KM 431 C + 800 - C/B` mix a KM with an A/B/C section letter, and which origin applies to each section is not stated), Gempol-Pasuruan and Pasuruan-Probolinggo (the OSM chains do not connect, nearest gap 10.5 km, so each would need an invented origin), Solo-Ngawi and Palimanan-Kanci (few cameras, origins unverified), Terbanggi Besar-Kayu Agung (KM 162-214 on a 160 km chain whose origin is ambiguous). A wrong origin moves every camera of a ruas by the same error, which is worse than leaving the ruas out. Cipali (`<Cipali toll host>`) stays excluded for the TLS-chain reason in the 2026-10-05 entry.

KM origins are assumptions per corridor (listed in `docs/CURRENT-STATE.md`), set from Wikipedia interchange KMs where available; Sedyatmo uses 19.0 so it meets the JORR crossing (an earlier 18.6 put the junction ~400 m off). Streams that returned 000/502/504 on three probe rounds (five Medan-Tebing Tinggi KM 58-62 cameras) were dropped instead of shipped dead. One builder rounding bug produced `headingDeg: 360`; it is normalised to 0 and the pack test rejects values outside 0-359.

## 2026-10-07 — ATCS Surabaya: 141 streams, catalog cap 1200 → 1400

The operator copied 157 stream URLs from the Surabaya ATCS page's Network tab (no Authorization header; the repo does not touch any authenticated API). Rather than trusting the list, every URL was probed through four passes with a gap between them (the host throttles: a first run with 8 parallel connections made about 40% of requests time out, so the final passes used 2). A stream was kept only if its `EXT-X-MEDIA-SEQUENCE` advanced between passes: 139 kept in the first pass (two more recovered later, see below), 10 excluded because the sequence stood still or the playlist was empty, 7 excluded because they always return 404, and one URL was a duplicate (`cctv_422`, listed twice under different names). One entry pointed at a segment (`cctv_479/stream0.ts`); it was normalised to the sibling `stream.m3u8`, which is live. Entries 87-88 are simply absent from the operator's numbering.

The stream host is plain `http://` on a bare IP:5000. The existing media proxy already accepts `http:`/`https:` and the registered pack row is the only allowlist (a segment on a different origin is refused), so no proxy change was needed; the pack test pins that one plain-http host instead of loosening the https rule for every row. A live segment through `/api/cctv/media/:id/rel` returned 200 and a foreign origin returned 404.

Positions follow the Denpasar two-tier scheme: 133 street/intersection names were placed from general knowledge of Surabaya and are labelled `APPROX. LOCATION` (error roughly 1-3 km, possibly more); 8 names that could not be identified are spread on a ~900 m ring around the centre and labelled `CITY-LEVEL ONLY`.

Capacity: the catalog held 1107 rows against a hard cap of 1200, so 139+ more would have been silently truncated. The user chose to raise the cap to 1400 (both `DEFAULT_CCTV_MAX_SOURCES` and the `Math.min` clamp in `src/data/cctvProxy.mjs`) over trimming the batch. The catalog is now 1248 rows; the cost is a heavier CCTV layer when everything is shown, not a correctness change.

The one Cianjur URL (`<Kabupaten Cianjur host>`) was not added: the host timed out on every attempt (including its root), so liveness could not be shown. It can be added later with the same method.

Re-probe of the 10 "frozen" streams (single connection, 4 passes 25 s apart): `cctv_194` and `cctv_78` had resumed and advanced in every pass, so they were added (141 total). The other 8 stay out: 7 returned an identical media sequence in all four passes (119, 285, 463, 455, 483, 387, 350; 350 reports sequence 0), and `cctv_484` now returns 404. A frozen playlist means the encoder is stalled, which a viewer would see as a still frame, so excluding it is deliberate.

## 2026-10-07 — ATCS Cianjur: one stream, city-level position

The Cianjur URL timed out on every attempt during the Surabaya batch (even the site root), so it was held back rather than added unproven. A retry later the same day answered 200 three times in a row; the media sequence advanced (3102 → 3106 over 20 s), a segment fetch returned 200 `video/MP2T`, and the same checks passed through `/api/cctv/media/:id` and its `/rel` path. It uses the standard HTTPS row shape (non-443 port 5443 needed no proxy change). The stream name `liliarahsuroso` does not identify a street, so the single row is `CITY-LEVEL ONLY`, at the centre of Cianjur town; the earlier timeout looks like an intermittent host, so the stream may drop out again.

## 2026-10-07 — ATCS Mataram: 12 streams, LL-HLS served as plain HLS

The operator's list had 23 lines but only 12 distinct URLs; several labels (simpang 4 amm, airlangga, kamboja, walikota, rembiga, tanah aji barat/timur/utara, golkar barat, taman utama, bundaran tugu pesawat) map onto the same URL, and labels often do not match the slug. One row is kept per URL and named from the slug, which is the only identifier the source itself provides; the label→URL mapping from the list is not trusted. All 12 advanced their media sequence across 3 probes 20 s apart.

The playlists are Low-Latency HLS (`EXT-X-PART`, `PRELOAD-HINT`, `SERVER-CONTROL:CAN-BLOCK-RELOAD`). The proxy fetches each playlist as a plain GET and cannot hold a blocking reload open, and `EXT-X-PART` / `PRELOAD-HINT` URIs were not rewritten to the proxy, so hls.js in low-latency mode would request parts straight from our origin (404) and reload without blocking. `rewriteHlsManifest` now drops those tags; the complete `EXTINF` segments that remain are a valid standard live playlist (init + segments proxied, checked through a temp dev server: playlist 200 with no LL tags, init.mp4 200, segment 200, foreign origin on `/rel` 404). The cost is a few seconds more latency than true LL-HLS, irrelevant for a monitor plane.

Positions follow the Denpasar/Surabaya tiers. 6 rows (Gajah Mada, Pelican Udayana, BI, Taman, Pagesangan x2) are anchored on OpenStreetMap place searches and labelled `APPROX. LOCATION` (error ~1–3 km); the 6 where no place resolved (Tanah Aji, Sweta, Turide, Golkar x3) sit on a ring around the centre of Mataram as `CITY-LEVEL ONLY`.

## 2026-10-12 — ATCS Pasuruan and Sumedang: 66 streams, one scoped TLS fix (Malang: see next entry)

The operator's lists were Pasuruan 33 lines (WARUNGDOWO_TENGAH twice), Sumedang 36, Malang ~210. Pasuruan: 2 URLs (Exit Tol Purwodadi, Exit Tol Gempol) return 404, so 31 rows. Sumedang: 35 distinct URLs. All 66 return a valid `#EXTM3U` playlist and a first segment through the proxy.

Pasuruan first failed with 502 on every camera. Cause: the origin sends its leaf certificate twice and never the intermediate (DigiCert Global G2 TLS RSA SHA256 2020 CA1). Browsers and curl fetch the missing intermediate from the certificate's AIA URL; Node's `fetch` does not, so it raised `UNABLE_TO_VERIFY_LEAF_SIGNATURE`. The fix adds that one public intermediate (from the AIA URL, SHA-256 C8:02:5F:9F…:25:A9, valid to 2031-03-29, chains to DigiCert Global Root G2) to Node's default trust list at proxy start (`src/server/intermediateCaTrust.mjs`, certificate in `config/ca/`). Verification stays on; an intermediate only vouches for certificates it issued, so no host gains trust it lacked with a complete chain (an expired host still fails: checked against expired.badssl.com). `rejectUnauthorized:false`, a per-request agent and `NODE_EXTRA_CA_CERTS` were rejected (the first disables verification for everyone; the others add a dependency or an out-of-repo setup step). The trust list is process-wide rather than per host, because Node has no per-host CA option for the global `fetch` without adding `undici`. Pasuruan's leaf certificate expires 2026-12-07; if the operator renews it with the same chain nothing changes, otherwise the new intermediate must be added to `config/ca/`.

Positions are guesses from the street label (OSM place search): 21 + 23 `APPROX. LOCATION`, 10 + 12 `CITY-LEVEL ONLY`. Sumedang's URL path embeds a token that looks like a Shinobi API/group key; it is a public-page URL copied from the browser, but it can be rotated by the provider, which would break those 35 rows (revoke by prefix).

Malang was held back in this entry and added in the next one.

## 2026-10-12 — TLS trust: only intermediates are bundled, and Pasuruan no longer needs its

Re-checked against the live hosts: Pasuruan (`<Kabupaten Pasuruan host>`) now serves a Let's Encrypt
chain (leaf, YR1, Root YR, ISRG Root X1) and verifies with Node's default CAs; Malang still omits its
intermediate and needs the bundled GeoTrust one (verified: `authorized=true` only with
`installIntermediateCaTrust()`). The DigiCert file stays: it is public, scoped to chain-building and
costs nothing, and removing it would break Pasuruan if the operator switches back.

Leaf expiry (Malang 2026-11-09) needs no action here, because only intermediates are trusted; the
earlier note listing leaf dates as a risk was wrong. The real failure mode is an issuer change on a
host, which shows as `UNABLE_TO_VERIFY_LEAF_SIGNATURE` (502 "fetch failed"). The existing test fails
when a bundled intermediate expires (GeoTrust 2027-11-02, DigiCert 2031-03-29).

## 2026-10-12 — ATCS Malang: 199 streams behind an anonymous portal session

The ~210 lines the operator supplied held 199 distinct URLs; 10 URLs appeared with two different labels (the first is used). The streams answer 403 ("Akses Ditolak") without a session. Measured: only the cookie `nancy_auth_v1c` plus `Referer: `<Kota Malang host>`` are needed (`NANCY_TOKEN_Q/W` and `ci_session` are not), and the cookie is bound to the User-Agent that obtained it. A plain GET of the portal root (307 to `/sebaran-cctv`, `Set-Cookie` on each hop, Max-Age 3 h) issues it with no login, so this is the same access the public page gives any visitor, not a credential; it is still unofficial and revocable by prefix.

Design (`src/server/portalSession.mjs`): opt-in per catalog row (`portalSession`), so no other source changes behavior; same-origin validation of the bootstrap URL and of every redirect (≤5 hops); cookies held in memory per origin, never logged or sent to the browser; TTL = min(cookie Max-Age, 30 min) so a revoked cookie is not trusted for hours; concurrent bootstraps coalesced; a 403 forces one refresh and one retry, with forced refreshes rate-limited to once per 30 s so a dead origin cannot make the proxy hammer the portal. Using one fixed proxy UA for bootstrap and streams is what keeps the UA-bound cookie valid. Rejected: copying the operator's browser cookie into config (a secret that expires in hours) and replaying it from the browser (the cookie is host-bound and would need CORS).

Malang also omits its TLS intermediate (GeoTrust TLS RSA CA G1, from the AIA URL, valid to 2027-11-02, SHA-256 C0:6E:30:7F…:23:0E). It joins the DigiCert one in `config/ca/` under the same scoped-trust reasoning as Pasuruan. The leaf expires 2026-11-09.

Positions: 100 of 127 distinct streets resolved through an OSM place search (167 rows `APPROX. LOCATION`, same-street cameras spread ~40 m); 32 rows sit on a ring around central Malang (`CITY-LEVEL ONLY`). Capacity: the merged catalog reached 1526 rows against a cap of 1400, which silently kept only 73 of the 199 Malang rows. The cap (`DEFAULT_CCTV_MAX_SOURCES`, its `Math.min` clamp and the health-map size, now one constant) was raised to 1600. The cost is a heavier CCTV layer when everything is shown. Verified through the dev proxy: 199/199 playlists and a first segment (HTTP 200, MPEG-TS), Pasuruan 31/31, Sumedang 35/35.

Mitigasi sementara: the session approach rests on the portal's present behavior (cookie name, UA binding, Referer check); if Pemkot Malang changes it, all 199 rows 403 until `portalSession.mjs` is adapted.

## 2026-10-08 — CCTV HLS live-sync distance: back to hls.js default (3 segments)

`liveSyncDurationCount: 5` was set when the only slow source was Jakarta (~7.5 s segments, 1–14 s fetch times). The count multiplies each stream's own `EXT-X-TARGETDURATION`, and the pack has since grown hosts with very different shapes. Measured live windows (2026-10-07): Denpasar and Mataram 2 s segments / 14 s window, Serbaraja and hk-opt 2 s / ~10 s, Surabaya 3 s / 7.5 s, Jasamarga 10 s / 22 s. With 5 segments, a 2 s-segment host plays 10 s behind live with only ~4 s (Denpasar/Mataram) or ~0 s (Serbaraja, hk-opt) before the segment being fetched leaves the playlist; a slow fetch or a late timer then has little room before the segment being fetched leaves the playlist. hls.js does not retry 4xx, so such a miss costs a `startLoad()` recovery and a visible freeze.

The override is removed rather than replaced by a seconds-based value: the default (3 segments) gives 8 s margin on Denpasar/Mataram and keeps the old fixed count from sitting further outside the short windows of Surabaya/Jasamarga. A per-playlist computed `liveSyncDuration` was considered and left out as more machinery than the evidence justifies.

**This change is not the fix for the `denpasar-unofficial-gunung-agung` `/rel` 404 on `seg19122`** (reported while the live head was ~seg19158). That segment was ~36 segments (~72 s) behind the head, far outside a 14 s window, so a live-sync margin shortfall of a few seconds cannot explain it. The margin change only narrows the room for small, late requests; it was made because 5 segments is demonstrably too far back for 2 s-segment hosts, independent of that 404. The probable cause of the 72 s-stale request is a tab that was in the background: hls.js has no visibility handling and its playlist-reload and fragment timers are throttled there, so on return it asks for a segment from a stale playlist the upstream has already deleted. That is inferred from the hls.js source and upstream probes, not reproduced in a browser (see "CCTV HLS: reload on tab return" below). A separate, confirmed upstream behaviour also produces single 404s unrelated to the client: the oldest segment still listed in the playlist is sometimes already deleted, and the stream's segment prefix and sequence reset when the encoder restarts. If 404s persist with the tab in the foreground, look at `hls.latency` and the fragLoadError details before tuning further.

## 2026-10-08 — CCTV HLS: reload on tab return

Symptom: `denpasar-unofficial-gunung-agung` `/rel` returned 404 for `seg19122` while the live head was ~seg19158 (~72 s back, far outside the 14 s window). hls.js has no `visibilitychange` handling, and a hidden tab throttles the timers behind its playlist reloads and fragment loads, so after a long hide the player resumes with a stale playlist and playhead and requests segments the upstream has deleted. hls.js does not retry 4xx, so each miss is a fatal `FRAG_LOAD_ERROR` and a recovery cycle.

Chosen: on `visibilitychange` back to visible after ≥10 s hidden (`HLS_RELOAD_AFTER_HIDDEN_MS`, above the shortest measured live window of ~7.5 s), call `hls.loadSource(hls.url)` on the active camera's instance. On an attached instance that is a clean restart: `MANIFEST_LOADING` resets `startFragRequested`, `lastCurrentTime` and the levels, the media source is rebuilt, and the new playlist puts the playhead at the live edge. `startLoad(-1)` was rejected: it overrides the start position with the stale `lastCurrentTime`, i.e. the same bad position. Only the active camera is reloaded; inactive ones are paused and are handled by the deferred stop-loading-on-deselect work.

Status: the cause is inferred from the hls.js source and upstream probes and has **not been reproduced in a browser**. Expected check: hide the tab for several minutes on a Denpasar camera and confirm no `/rel` 404 on return. A separate, confirmed upstream behaviour (the oldest listed segment already deleted, encoder restarts changing the segment prefix and sequence) still yields occasional single 404s that this change does not address; the existing bounded `startLoad()` recovery covers those.

## 2026-10-08 — Startup restore: splash waits for the view, basemap is never restored

Symptoms (reported with screenshots): after a reload the "Restoring shared view..." splash stayed up for a long time while the CCTV chip counted `LOADING FRAMES`, and the app came back on Google 3D instead of Esri.

Causes (read from code; per-stage timings were not measured): every reload of the same tab is a share restore, because the hash is written continuously. The splash waited on `initialRestorePromise`, the aggregate of the 1.5 s pre-flight timer, the 3 s camera flight, and the lifecycle of every saved layer, so a heavy layer (CCTV) held the cover. Separately, `main.js` activates Esri at boot and the hash `map=photoreal` was then applied on top, so Google 3D loaded second.

Chosen:
- The splash gates on a narrower `initialViewReadyPromise` (camera + visual/panel callback). Saved layers still restore, still hold hash-write suppression via the full aggregate, and show their own chips. The 1.5 s timer and 3 s flight stay: they exist so a recipient sees the shared pose animate in, and they are small next to layer restore.
- The basemap leaves the share/hash contract entirely (not written, not parsed, not restored), instead of "restore only Esri". Ignoring `map=` makes Esri the only load path with no second activation; a half-honoured key would still need the hash to be rewritten on every reload.

Trade-off: a user who prefers Google 3D re-selects it after each reload, and shared links no longer reproduce the sender's basemap. Chosen explicitly by the owner (Google 3D is opt-in).

Not done: restoring layers lazily after first interaction, or lowering the 1.5 s timer. Both would change when saved layers start and were not requested.

> **SUPERSEDED on 2026-10-29 (timer only).** The 1.5 s timer is now 500 ms and
> the 3 s flight 1.2 s. Both reasons given above were refuted by measurement:
> the flight ran behind an opaque splash and was never seen, and `layer-restore`
> measures 0.2 ms rather than something these were small beside. Lazy layer
> restore is still not done. See the 2026-10-29 entry at the top of this file.

## 2026-10-12 — ATCS Yogyakarta: store playlist.m3u8, raise the catalog cap to 2000

The operator's DevTools list held `chunklist_wNNN.m3u8` URLs. The Wowza origin hands out a fresh `wNNN` for every request (three requests for one camera returned three different numbers), so a stored chunklist URL would be dead on the next fetch. Every stream also answers `<name>.stream/playlist.m3u8`, a stable master that points at the current chunklist, so the pack stores that and the existing HLS rewrite proxy follows it; no proxy change was needed. The 137 URLs held 133 distinct stream paths (4 pairs shared a path under two labels; the first label is kept). A liveness probe (master → chunklist → first segment, one retry) dropped 2: `ATCS_Lampu_Merah_JoktengWetan` (timeout) and `rthp_pakudaya_pakuncen_2` (master 404). 15 of 15 sampled rows then played through `/api/cctv/media`.

Positions follow the Pasuruan scheme: 97 rows `APPROX. LOCATION` from an OSM Nominatim search bounded to Kota Yogyakarta (same-place cameras spread ~40 m), 34 rows `CITY-LEVEL ONLY` on a ~700 m ring. Two geocoder hits landed outside the city (Bumen in Bantul, Karang Tunggal in Sleman) and were demoted to the ring instead of being trusted. Accuracy is unverified and the labels say so.

Capacity: the merged catalog reached 1657 rows against a cap of 1600, which silently cut Yogyakarta to 74 cameras. The cap (`DEFAULT_CCTV_MAX_SOURCES`) is now 2000; the cost is a heavier CCTV layer when everything is shown.

Not added here: Surakarta (FLV, hls.js cannot play it); see the next entry.

## 2026-10-12 — ATCS Surakarta: FLV via mpegts.js and an unbounded-stream proxy path

Surakarta serves 95 anonymous HTTP-FLV URLs (`<Surakarta ATCS host>`): Express, chunked, no Content-Type, body starting `FLV\x01`, never ends. hls.js cannot play it and the existing proxy buffers or range-reads, so two things were added.

Player: `mpegts.js` ^1.8.2 (Apache-2.0, deps `es6-promise` + `events`, MSE based). Alternative `flv.js` is abandoned; `<video src>` cannot play FLV in any current browser. It is imported dynamically so it only costs a ~277 kB chunk when an FLV camera is opened. mpegts.js offers no in-place recovery, so the self-heal is a full rebuild with backoff (`cctvFlvSelfHeal.js`), reusing `evaluateStall` and `nextReattachDelayMs` from the HLS path rather than a second set of timings.

Proxy: for `feedType: 'flv'` the media route aborts the upstream fetch when the browser closes (otherwise every closed tab would leave an endless upstream download running), forwards no `Range`, forces `video/x-flv` and `no-store`, and applies a 15 s header timeout. The 15 s value comes from probing: reachable cameras answer within seconds, the dead ones never answer, so a long timeout only delays the offline mark.

Pack: of 95 URLs, 76 answered (a first 8 s probe showed 74; a 25 s re-probe recovered 2 slow ones, Ngapeman01 and Nonongan); 19 never answer and are excluded. Positions use the Yogyakarta scheme: 56 `APPROX. LOCATION` from a Nominatim search bounded to Kota Surakarta, 20 `CITY-LEVEL ONLY` on a ring. Generic names (shop, apartment, food stall, neighbourhood polygon) matched wrong places, so those hits were demoted to the ring. Catalog is now 1733 rows, under the 2000 cap.

Not verified: real-browser FLV playback (no browser run was requested). Verified: unit tests, build, and the proxy against the live upstream (200, `video/x-flv`, body `FLV\x01`, no upstream socket left after the client closes).

## 2026-10-13 — ATCS Pekanbaru: include only cameras that served video, geocode by road crossing

`<Kota Pekanbaru host>` is a Laravel page with Shaka Player; each card holds a plain HLS manifest (`/hls/cam-10.200.X.Y/index.m3u8`, CORS `*`, no cookie, the click handler only calls `player.load`). So the existing HLS proxy handles it: no dependency, no proxy change, no host allowlist (the rel-origin guard is per row). 86 cards, 85 usable URLs.

Which rows: the origin is slow (responses up to ~40 s) and flaky, and a probe is time-dependent. A 15 s probe found 5 live, a 40 s probe 23, and a second 40 s run a partly different set. Three probes (manifest 200 and a first segment starting with the MPEG-TS sync byte `0x47`) gave 29 cameras that worked at least once; 54 answered 404 on every run and 2 never produced a segment (SEBERANG MPP 1, SUDIRMAN - TUANKU TAMBUSAI 1). Taking the union rather than the intersection keeps cameras that merely timed out once, and the self-healing player already retries slow feeds. Trade-off: a few rows may be dark when opened; the 54 dead ones are left out until they answer.

Positions: the page has only a name and an internal IP. Overpass gave the OSM road geometry for the streets in the names; where the two roads share a node (Sudirman x Gajah Mada, Sudirman x Tuanku Tambusai, Sudirman x Harapan Raya, Tuanku Tambusai x Paus, Riau x Kayu Manis, KH Ahmad Dahlan x Durian, Lobak x Delima) that node is the anchor, which is more trustworthy than a Nominatim name search. Other anchors are Nominatim hits bounded to Kota Pekanbaru (MPP, bandara, Pasar Pagi, Tabek Gadang, stadium, RTH). Cameras that resolved to the same place are spread ~45 m so they stay selectable. Names with no trustworthy match (Hangtuah x Dr Sutomo, whose roads are 720 m apart; Pasir Putih; Parit Indah; Baterai; Depan LW) sit on a ~700 m ring as `CITY-LEVEL ONLY`. Ground elevation is set to 12 m (Pekanbaru is low-lying; approximate).

## 2026-10-13 — ATCS West Sumatra: a SOURCE-PUBLISHED tier, ever-served-a-segment rule, Sectigo intermediate

The provincial dashboard (`<West Sumatra disaster dashboard>`) only links out to the city portals, so each portal was read on its own. Five give plain HLS and were added (Bukittinggi 39, Padang 28, Solok 18, Padang Panjang 14, Pesisir Selatan 7). No dependency and no proxy change: the existing HLS proxy handles them.

Tier: Bukittinggi (its API), Padang Panjang (`getCctv` JSON) and Pesisir Selatan (`get_cameras`) publish the latitude/longitude of each site. Calling those `APPROX. LOCATION` would understate them and calling them surveyed would overstate them, so they get a third tier, `SOURCE-PUBLISHED LOCATION`: the source's own position, used as given, heading unknown (`headingConfidence: low`). A test limits the tier to the packs whose source publishes coordinates. Padang and Solok publish none and keep `APPROX. LOCATION` (Nominatim, bounded to the city) or `CITY-LEVEL ONLY` (700 m ring).

Which rows: same rule as Pekanbaru, a camera is kept if it served a valid segment in at least one probe (two runs, 2026-10-13). Cameras that answered 404 or "File Not Found" are left out (Bukittinggi 8, Solok "Simpang Sigege", Padang Panjang cam12, Pesisir Selatan Carocok 1). "Kamera Carocok 4" repeats Carocok 3's stream URL, so it is stored once.

Padang serves Low-Latency HLS with fMP4 (`EXT-X-MAP`, `EXT-X-PART`). `hlsManifestProxy.mjs` already drops the LL tags and rewrites the init map and segment URIs, so the browser sees a standard live playlist; checked end to end through `/api/cctv/media` (manifest 200, segment with a `moof` box).

TLS: `<Kota Padangpanjang host 2>` sends only its leaf certificate. The missing public Sectigo Public Server Authentication CA DV R36 (fetched from the leaf's AIA URL, valid to 2036) is added to `config/ca/`; verification stays on, same mechanism as the DigiCert and GeoTrust intermediates.

Not added: Padang Pariaman (its 14 URLs are PLN iSee `<PLN iSee host>`, all HTTP 502, expired certificate, and session-bound tokens) and Payakumbuh (two YouTube embeds, no stream). Not verified: real in-browser playback; the checks were probes plus the proxy.

## 2026-10-13 — ATCS Bandung Barat: the ?session= token is dropped, and cameras that stop answering are dropped too

`<Kabupaten Bandungbarat host>` is a public JSON list (name, coordinates, an iframe link) of 58 cameras, each a datarhei Restreamer page on `<Bandung Barat Restreamer host>`. The page's `config.js` gives the manifest `memfs/<uuid>.m3u8`. That master playlist and its variant carry a `?session=` query that the server invents on every request. Segments answered 200 with and without it, with the same size, so it is neither an authorisation nor a stable identifier; storing it would only bake in an expiring value. The row URL is the bare manifest, the existing HLS proxy resolves the relative variant and segment URIs, and no portal session is needed.

Which rows: same rule as Pekanbaru and Sumbar (a valid first segment, two probes), but a final check through `/api/cctv/media` caught two cameras (Padalarang Flyover - Cimareme and - KBP) that passed both earlier probes and then answered 404 from the source on every later try, directly and via the proxy. They were removed at first, giving 43 rows rather than the 45 first measured. Lesson: re-probe immediately before committing a pack, not only at discovery time. Later the same day both answered live again in 5 consecutive probes and 3 more taken right before the commit, so they were added back (45 rows). They are the one flapping pair; the rule stays "include only what serves right now", and if they drop out again, remove them by id rather than treating it as a pack fault. Farmhouse - Lembang failed once in the proxy run, then passed four times in a row through the proxy, so it stays.

Tier: the list publishes coordinates per camera, so rows use `SOURCE-PUBLISHED LOCATION` (see the West Sumatra entry above). Three coordinate pairs repeat across cameras; those sites are spread on a 45 m ring. Elevation is per camera from Open-Meteo, because the regency spans 611 m (Padalarang) to 1366 m (Lembang), so a single value like the earlier packs' would be wrong by hundreds of metres.

Licence: the player config says `CC BY 4.0`, author DISHUB KBB. That is the Restreamer default text rather than a data policy, so it is recorded but no permission is assumed; rows stay UNOFFICIAL, internal demo only. Not verified: real in-browser playback.

## 2026-10-13 — ATCS Java and Banten: 260 cameras from 8 sites, cap raised to 2600, six sites left out

Fifteen public camera sites were checked. Eight serve plain HLS with a public list that carries coordinates, so they became `SOURCE-PUBLISHED LOCATION` rows (same tier as Bandung Barat): Magelang, Semarang, Cianjur, Tangerang Kabupaten, Banjar, Tasikmalaya, Banyumas and the Banten province portal. Hosts fall into a few families (datarhei Restreamer `memfs/<uuid>.m3u8`, Ant Media `:5443/<App>/streams/<name>.m3u8`, nginx-style `…/index.m3u8`); none needed a proxy change, since the HLS rewrite proxy and the rel-origin guard already handle them.

Which rows: the same rule as before (a valid MPEG-TS or fMP4 first segment), run three times on 317 candidates, then once more on the rows to be committed, and finally a fetch of every playlist through `/api/cctv/media` in the real dev server. The last step dropped 9 rows that passed the direct probe and then failed (flaky Banyumas and Semarang origins, one Tangerang 404). Banten lists 164 cameras but 150 answer 404 even though flagged Online; only 14 are included. Measured live windows (Banyumas 14-58 s, Cianjur 17-25 s, Magelang 12 s, Serang 10 s, Banjar 10 s) are the same shape as hosts already covered by the self-heal player, so `cctvHlsConfig` is unchanged.

Not added, and why: Kota Serang answers (21 of 23 streams play directly) but its server omits the TLS intermediate certificate, so Node's fetch fails with `UNABLE_TO_VERIFY_LEAF_SIGNATURE` and every proxied request is a 502. Bundling the intermediate in `config/ca/` (as for Malang) or turning off verification would fix it; the first needs a decision on trusting that CA, the second is not acceptable. Ciamis (15 streams) and Kudus (1) publish no coordinates, so a marker would be invented. Medan and Kabupaten Bogor serve their list only through an API that needs a client id/secret embedded in their page's JavaScript; using it would be taking a credential that was not issued to this project, so it was not used. Jawa Tengah Dishub GIS requires a login. Grobogan has no public list. One Cianjur list entry exposes an RTSP URL with embedded credentials; it is ignored and not stored.

Capacity: the merged catalog stood at 1913 rows, so adding 260 would have reached about 2170 against a cap of 2000, and the catalog merge truncates silently past the cap. So the cap (`DEFAULT_CCTV_MAX_SOURCES`, also the health-map size) is now 2600. Cost: a heavier CCTV layer when everything is shown. Semarang's two synthetic seed cameras were removed, as for the other cities that gained live cameras. The old city-level `cianjur-atcs-liliarahsuroso` row is replaced by the same stream with its published location.

Not verified: in-browser playback of the new rows; the checks were probes plus the proxy.

## 2026-10-14 — ATCS Aceh, Kalimantan and Situbondo: 189 cameras from 8 of 14 sites, cap raised to 3000

Fourteen public camera sites were checked. Six serve plain HTTPS HLS with a public list that carries coordinates, so they became `SOURCE-PUBLISHED LOCATION` rows: Banda Aceh 47, Balangan 36, Banjarmasin 33, Kotawaringin Barat 22, Tanah Bumbu 11, Situbondo 4. Rule as before: valid #EXTM3U, advancing media sequence across three probes about 8 s apart, a latest segment over 10 KB (MPEG-TS or fMP4), and then a playlist plus segment through `/api/cctv/media`. The proxy step caught 2 Tanah Bumbu channels (ch09, ch07) that passed direct probes and then failed in three retry rounds; they were dropped. Banjarmasin runs about 30 s behind real time; Banda Aceh includes park and water-level monitors, kept because they are live cameras from the same source.

Not added, and why: Kutai Timur sits behind a WAF proof-of-work challenge (bypassing it is out of bounds). Gresik and Jombang were first left out for needing a start call or a token; they were added the next day (see "ATCS Gresik and Jombang" below). Jatim Pelayaran is MJPEG over http with embedded credentials and no coordinates, Pontianak embeds YouTube, Kaltim is inactive, WebRTC or session-token based with an incomplete TLS chain. Kediri has 17 live streams and Pati 4, but neither source publishes coordinates. They were first left out, then added on the owner's instruction as honestly weaker rows: Kediri is geocoded from the place named in each stream path (`APPROX. LOCATION`, two slugs that match nothing are `CITY-LEVEL ONLY`), Pati takes the aggregator's coordinates (`APPROX. LOCATION`, third-party and unsurveyed). They never carry the `SOURCE-PUBLISHED` label, and a test enforces that. Situbondo was re-probed the same day: the on-demand MediaMTX origin had woken 15 more of the 27 cameras that first answered HTTP 500, so 19 are in; the other 12 still time out. The `<CCTV aggregator site>` aggregator does not publish stream URLs (its relay sits behind Turnstile) and its court cameras are out of scope; two Kota Serang "Bogeg" streams carry the TLS-chain problem described in the Java/Banten entry.

Capacity: the pack is now 1825 rows. With the 250 + 300 + 250 allowances for Austin, Caltrans and TfL the pack tests require 2625, above the old cap of 2600, and the catalog merge truncates silently past the cap. So `DEFAULT_CCTV_MAX_SOURCES` (also the health-map size) is 3000.

Not verified: in-browser playback of the new rows; the checks were probes plus the proxy.

## 2026-10-14 — ATCS Gresik and Jombang: 71 cameras through two new proxy mechanisms

Gresik and Jombang were skipped earlier because the static-HLS proxy could not play them; the owner asked for both on a separate branch.

Gresik (`cctvkanjeng`): the public page calls an anonymous `start`, then `heartbeat` every 20 s, then `stop`; the HLS playlist 404s until the first start has finished. The proxy therefore keeps one server-side viewer per camera (`onDemandStream.mjs`), started by the first `/media` request, kept alive by any playlist or segment request, stopped after 60 s idle. This copies what the site's own page does for every visitor; no login is used. Alternative rejected: starting all cameras at boot, which would hold ~75 upstream encoders open for nobody. The start reply's error text quotes camera RTSP credentials, so the code never reads `message` and callers get one fixed generic string; the leak is worth reporting to the site admin. Of 95 listed cameras 55 are in: the rest failed to start, never produced a playlist, froze, or are offline per the site.

Jombang (ZoneMinder `nph-zms`): MJPEG, 403 without a 2 h JWT that the public page prints into each card. Reading a token the host hands every anonymous visitor is the same access a browser has; the proxy fetches the page at run time, keeps the token in memory only (45 min cache, well inside the 2 h life) and never stores it in the pack, logs or responses. The TLS chain needs the bundled intermediate CA; verification stays on. Because `mjpeg` is not a video feed type the panel already uses image mode for it, so the server returns one JPEG per `/frame` poll (first multipart part, then the connection closes) and the client needed no change. Alternative rejected: streaming the multipart body through to the browser, which would hold a long connection per camera. Dead monitors return an HTTP 200 "Unable to stream" JPEG (identical 6214-byte image); it is detected by SHA-256 so a dead camera is not shown as live. 16 of 25 monitors are in.

Safety: `onDemand.controlUrl` and `pageToken.pageUrl` must share the stream URL's origin, so a catalog entry cannot point the proxy at another host, and both fields are stripped from public payloads.

Not verified: in-browser playback of the new rows; checks were proxy-level (playlist, segment, frame decode).

## 2026-10-14 — Kota Serang: GlobalSign intermediate bundled, 20 cameras added

Kota Serang had been held back because its server omits the TLS intermediate (see "ATCS Java and Banten"). The owner approved trusting it. The certificate is GlobalSign GCC R6 AlphaSSL CA 2025, fetched from the leaf's own AIA URL (SHA-256 A8:83:55:92…:CC:08:CA, CA:TRUE pathlen 0, valid to 2027-05-21) and chaining to GlobalSign Root R6, which Node's bundled store already contains. It joins the other intermediates in `config/ca/` under the same reasoning: verification stays on, an intermediate only vouches for certificates it issued, and no host gains trust it lacked with a complete chain. Because the trust list is process-wide, this intermediate can in principle vouch for any other GlobalSign-AlphaSSL-issued host; that is the same exposure as every browser. A test now checks that each bundled file is a non-expired, non-root CA and that the Serang one chains to a Mozilla root. Renewal: when it expires (2027-05-21) the operator's new intermediate must replace it.

Rows: the site's `/api/cctv` lists 23 cameras with coordinates and an Ant Media stream name. 20 passed the usual rule (advancing playlist over three probes, segment over 10 KB) and then a playlist plus segment through `/api/cctv/media`; Royal Baroe 02 froze, Royal Baroe 03 and Stasiun Kota Serang answer 404. Three Pocis and Royal Baroe segments are only ~11-21 KB (low-bitrate feeds) but are valid MPEG-TS.

Not verified: in-browser playback.

## 2026-10-14 — ATCS discovery sweep: 8 new sites (418 cameras), cap raised to 4000

The owner asked for more regencies and cities with reachable ATCS, and for cameras missing in cities already covered. Method: the 514 regencies and cities of Permendagri 72/2019, DNS lookups of common CCTV/ATCS subdomains, an HTTP fetch of each live homepage, then a crawl of its pages, scripts and JSON endpoints for m3u8 URLs and coordinates. The same liveness rule as before (advancing media sequence over three probes, last segment over 10 KB with a real TS or fMP4 header) was run before anything was written, and again through `/api/cctv/media`.

Results: Nganjuk 289, Banjarbaru 47, Jambi 19, Garut 15, Karo 12, Lebak 10 publish coordinates (`SOURCE-PUBLISHED LOCATION`). Ciamis 14 and Pemalang 12 publish none, so they are `APPROX. LOCATION` (Nominatim) with three Pemalang cameras `CITY-LEVEL ONLY`; the tests forbid either site from claiming the published tier. Re-crawling 48 portals of cities already in the pack found only Balangan with new live streams (2 of 15 candidates), now added.

Karo is served over plain http by IP address. Playing it through the proxy exposes no credential, but it is cleartext and unauthenticated. It is allowed only because the pack test pins that exact address next to Surabaya's (`PLAIN_HTTP_HOST`), so any other http row still fails the "well-formed https" test. Karo's `cam12` appeared under five titles with one placeholder coordinate; only "Terminal Kabanjahe" is kept, and "Gedung DPRD Karo" is dropped for sharing the placeholder.

Left out on purpose: Wonosobo (token per viewer), Brebes (API answers 401), Kudus, Samarinda and Sukoharjo (challenge pages). Getting past those would be bypassing access control. Sibolga, Pematangsiantar, Sidoarjo, Indramayu, Kuningan, Tuban and Kebumen expose no static HLS to read.

Capacity: the pack is now 2372 rows. With the 250 + 300 + 250 allowances for Austin, Caltrans and TfL the tests require 3172, above the old cap of 3000, and the catalog merge truncates silently past the cap. `DEFAULT_CCTV_MAX_SOURCES` is now 4000 (the health map grows by a few KB).

Not verified: in-browser playback of the new rows; the checks were probes plus the proxy.

## 2026-10-14 — Re-check of "not re-checked" cameras: +119, Cipali included

Every camera listed as "belum dicek ulang" in `cctvLive.md` was probed again with the standing liveness rule (three playlist polls about 8 s apart with an advancing media sequence, a last segment above 10 KB with TS or fMP4 magic, no ENDLIST; for FLV an HTTP 200 with the `FLV\x01` magic and at least 50 KB), then each survivor was fetched through the app's own `/api/cctv/media/:id`. Seven rows passed the first stage but failed the proxy twice (Semarang Balai Kota 404, Cipali KM 188 C1/C2 ENDLIST through the proxy, two Surakarta 502s, two timeouts) and were dropped: a row that cannot play in the app is worse than a missing one. One Banten row with a single transient 502 was kept. Net +119 rows.

Decisions behind the numbers:
- **Cipali reverses the 2026-10-05 exclusion.** That entry rejected Cipali for an incomplete TLS chain, and the only fix then was disabling verification. The Padang Panjang work later bundled the Sectigo R36 intermediate in `config/ca/`, which completes Cipali's chain, so verification stays on and the host works. The `curl -k` shortcut was not used; the one probe that tried it was discarded and redone with verification.
- **Cipali positions are `APPROX. LOCATION`.** The portal gives KM numbers only. KM 70-188 is mapped linearly onto the 115.6 km OSM motorway chain from Cikopo. That the KM origin is 70 at Cikopo is an assumption, as for the other toll corridors, so the tier never claims a surveyed position. KM 164, 179 B and 189 are recordings (ENDLIST) and are left out.
- **Surakarta FLV: VP6 skipped.** Three streams answer with a valid FLV header but use the VP6 codec, which `mpegts.js` and browsers cannot decode, so they would show a black tile.
- **Surabaya's four revived cameras (cctv_285/297/387/455) were not added.** They sit on plain-http `<Surabaya ATCS stream host (bare IP)>`, have no coordinates and were frozen in earlier rounds; their recovery looks unstable and adding them would put four guessed markers on a fragile origin.
- **Banten is still mostly 404.** 127 of 164 listed cameras still answer 404 although the portal flags them Online; only the 23 that served segments were added.
- **Provider strings.** The regency tests require the provider text to repeat the tier string from the camera name, so new `APPROX.` rows say `APPROX. LOCATION)` in the provider; the license text keeps "APPROXIMATE LOCATION".

## 2026-10-14 — Toll batch: UUID rotation repaired by KM, four new corridors, Banyuwangi stays excluded

`<Jasamarga live host>` rotated its stream UUIDs: 451 old toll rows were probed and 302 were dead (502 or a non-m3u8 body). The portal page still lists the current URLs (931 entries), so a dead row was repaired by matching the portal entry on ruas prefix + KM + A/B suffix and replacing only `url`; the position is kept because the KM is the same camera. 108 rows were repaired this way. 149 dead rows have no live match; they were left in the pack rather than deleted, because removal was not requested and the portal may re-publish them (they never play, so the cost is catalog slots and "offline" health entries).

New corridors: Pejagan-Pemalang 22, Pemalang-Batang 3, Palimanan-Kanci 4, Ciawi-Sukabumi 6, plus extra KM on five existing ones (57 new rows). Positions are KM interpolated along the OSM motorway chain (ODbL). The first cut assumed a linear origin per corridor, which put cameras up to 4.8 km off (Pemalang-Batang KM 307/319 and Pejagan-Pemalang KM 299-306 were the worst; the portal KM does not scale linearly onto the chain). It was replaced by a piecewise-linear calibration: OSM `motorway_junction` refs (which match the Wikipedia interchange KMs: Brebes Timur 268, Tegal 279, Pemalang 312, Bojong 331, Pekalongan 342; Palimanan 188, Plumbon 194, Ciperna 203, Kanci 214; Ciawi 47, Caringin 53, Cigombong 60) are projected onto the chain, and each camera KM is interpolated between the nearest two anchors. 35 rows moved by 52 m to 4.8 km. Residual error is about 1 km, so the label stays `APPROX. LOCATION` with `headingConfidence: low`; this is still not field-verified. Markers are kept at least 40 m apart except A/B views of one KM, which share a position.

Not added: Manado-Bitung (OSM chain broken), Baleno and Bayung Lencir-Tempino (Overpass failed, origin unjustified), Kertosono-Mojokerto, Ngawi-Kertosono, Semarang A/B/C, Semarang-Solo, Pandaan-Malang (no defensible origin), gates and ramps without a KM, `jmkt` KM 1-6 (airport spur numbering) and 65-81 (beyond the chain), and hosts whose TLS chain is incomplete without a bundled intermediate (`paspro-streaming`, `cijagolive`). TLS verification is never turned off to reach them.

Banyuwangi: `<Kabupaten Banyuwangi host>` answers 403 with `cf-mitigated: challenge`. Passing a Cloudflare challenge is access-control bypass, the same line drawn for Kutai Timur and the Wonosobo/Brebes/Kudus group, so it is excluded and listed in `cctvLive.md`.

Not verified: in-browser playback; the checks were probes plus the app proxy (165 of 165 changed or new rows).

## 2026-10-14 — Toll batch 2: six skipped ruas opened with the junction-anchor calibration

The previous batch left Terbanggi Besar-Kayu Agung, Cimanggis-Cibitung, Ngawi-Kertosono, Kertosono-Mojokerto, Manado-Bitung and Semarang-Solo out because no KM origin could be defended. The piecewise calibration (OSM `motorway_junction` refs projected onto the OSM motorway chain, which match the Wikipedia interchange KMs) removes that objection, so they are now in: 36 rows (10 + 14 + 4 + 3 + 3 + 2). Each camera KM is interpolated between its two nearest anchors; error is about 1 km, so the tier stays `APPROX. LOCATION`.

Where the method does not apply the rows stay out: Terpeka KM 326 (past the last anchor, Simpang Pematang 239), gates, ramps and access roads without a KM (Jatikarya, Akses Tol Bandar/Jombang, Access Road Kauditan), and Semarang A/B/C, whose KMs mix a letter (`432 C + 700`, `A/Med`) so the carriageway cannot be told from the name. The Manado-Bitung chain was only "broken" for a north-south query; as an east-west chain it is continuous (40 km). JORR South/W1, BORR, Waru-Juanda and Cibitung-Cilincing were not calibrated in this pass (Overpass kept answering 504 for some areas) and remain listed as not added.

Verification note: `<Jasamarga live host>` answers 502 when several playlists are requested at once through the proxy. The first parallel run reported 9 of 36 as bad and different ones failed on each retry; one-at-a-time requests passed 9/9 three times. Liveness checks on that host therefore run sequentially.

Not verified: in-browser playback; the checks were probes plus the app proxy (36 of 36).

## 2026-10-14 — Google My Maps layer for West Sumatra tsunami shelters and sirens

Two public Google My Maps documents (58 shelters, 86 sirens) were requested as a layer.

- **Fetched at runtime, not bundled.** The maps carry no license, and CLAUDE.md forbids bundling data whose redistribution terms are unknown. `/api/mymaps/<dataset>` downloads the KML export (`google.com/maps/d/kml?mid=…&forcekml=1`, no login), parses it server-side and serves JSON Lines.
- **The allowlist is the security boundary.** A request names a dataset, never a map id; `MYMAPS_DATASETS` holds the only two ids. Hostile dataset names (`constructor`, path segments) return 404 because the lookup uses `Object.hasOwn`.
- **Cache 6 h.** The maps change rarely; single-flight refresh and a stale copy on failure keep one Google outage from emptying the layer.
- **Reuses `createLocalGeoJsonLayer`** (stems, ground sampling, overlay cards) instead of a new renderer. It only needed `fetch(url)` to return JSON Lines, which the proxy does. The cost is the shared layer's card copy having one more `local-sumbar-tsunami` branch.
- **Sirens marked inactive are shown.** 38 of 86 are "TIDAK AKTIF" and 12 more "Tidak Berfungsi" in the source; hiding them would misstate coverage, so the card shows the condition as published.
- **Registry growth.** The layer-state registry goes from 16 to 17 layers (token `k`) and the voice tool schema pin was re-pinned (new layerId enum value), as the earlier pins describe.
- **Not verified:** rendering in a browser and the sirens' real condition (the map may be out of date).

## 2026-10-21 — Voice reads the `radio` module live instead of back-filling it at resolution

`initGevVoiceCommands` captured `dataManager.layers.get('radio').module` once
and handed it to `GevRealtimeController`. Since the lazy-layers change `radio`
resolves only on first enable, so that value was always `null`, and every
consumer reaches it as `this.radioLayer?.method?.()` — so the whole
voice-vs-Radio contract (ducking, pause-for-voice, the user-Play speaker
handoff) no-opped with no error, no warning and no failed assertion. Proven in
the running app before changing anything: at boot `entry.module === null` and
`controller.radioLayer === null`; after enabling the layer the module exists but
the controller's field stays `null`, and a `setVoiceDucked` spy on the real
module records zero calls.

Two repairs were possible. Back-filling the field from
`_ensureModuleResolved` would have put voice-specific knowledge into the
manager's generic resolution path and left the same stale-capture hazard for
the next consumer. Instead the controller keeps no captured module: `radioLayer`
is a getter that looks the entry up on each access, so it cannot go stale, and a
`_radioLayerOverride` preserves the injected-double constructor path the
existing suite depends on.

The playback-control subscription needed its own fix — it cannot be re-derived
on access, because subscribing eagerly to a null module installed nothing and
never retried. `bindRadioPlaybackControls()` subscribes when the module appears,
watching the manager's own change stream rather than
`subscribeLayer('radio', …)`: that facade flushes queued callbacks by calling
the resolved module's `subscribe()`, so it only fires for layers whose
`subscribe` delivers current state on attach. Radio's does, which would have
made the test pass for a reason that is not the contract; the manager stream
depends on no layer's semantics. A unit test caught exactly this, with a double
whose `subscribe` returns a bare unsubscribe.

A sweep for the same pattern (a lazy module read once and stored) found no other
instances: the remaining `.module` reads in `src/` are all function-local and
re-read per call.

## 2026-10-21 — The Radio selection marker decides its own horizon visibility at creation

`updateRenderVisibility` owns `entity.show` for every Radio marker, and the
250 ms poll that drives it early-returns unless the camera has translated at
least 1 m (`HORIZON_TICK_MS`, `radioCameraPositionChanged`'s
`HORIZON_CAMERA_MOVE_EPSILON_M`). That gate is correct for the station set:
station positions are static, so a stationary camera cannot change any of their
visibility, and the alternative is rewriting 750 flags four times a second while
voice and audio share the main thread.

It was wrong for the selection entity, because that entity is *new*.
`updateSelectionEntity` removes and re-adds it on every selection, and a fresh
Cesium entity defaults to `show: true`. Nothing evaluated that default: with a
still camera the next poll early-returned, so a station selected on the far side
of the globe kept drawing its marker and bracket **through the Earth** until the
camera next moved — not for 250 ms, but indefinitely. Both parts use
`disableDepthTestDistance: Number.POSITIVE_INFINITY`, so no depth test would
have caught it either. The paths that reach this are ordinary: voice selection,
a tuner click, and directory Next without `rotate`.

Proven in the running app before changing anything: camera parked at (0, 0) at
9,000 km, a station at lon 174 selected with the camera untouched. The layer's
horizon scan counter stayed at 4 across 1.6 s (≈6 skipped ticks), the shared
occluder reported `isPointVisible === false` for that exact position, the
ordinary station marker was correctly hidden — and the selected entity's `show`
was `true` both immediately and after several ticks.

Two repairs were possible. Forcing a pass on selection (or on camera jumps)
would have reintroduced the 750-entity scan the gate exists to avoid, and would
have paid it on an event that changes exactly one entity. Instead the entity
resolves its own flag at birth from the same occluder the pass uses, through one
shared pure helper (`radioEntityHorizonVisible`) — one point test, no new scan.
The verification run confirms the scan counter still does not move (4 → 4) while
the far-side selection is now hidden and a near-side one still shows.

The helper shows rather than hides when visibility cannot be decided (no
resolved position, or no usable occluder). Hiding on missing geometry would let
a marker the camera is plainly pointed at blink out because its sample was taken
a frame early; drawing one extra marker for a frame is the cheaper failure.

- **Not fixed here:** the same gate still delays *station* markers by up to one
  tick after a teleport. That is the latency the gate was designed to trade for,
  and unlike the selection case it self-corrects on the next camera move.

## 2026-11-03 — Dock polish: click-only preset pill, boot-closed panels, level-driven mic waveform

- **Preset pill opens on click only.** `#control-panel` sits flush against the mic, so hover-open made the neighbouring map-source tray chase the cursor whenever it drifted left of the mic. `_initAutoHoverPanel` gained `hoverOpen` (default true); only `control-panel` passes false. `LOCATIONS` keeps hover — it is not adjacent to the mic.
- **Stored collapse state is ignored at boot.** The owner wants nothing open on first load; honoring last visit's "expanded" made a returning session open with panels over the map. A share link still applies its encoded panel state afterwards, so recipients see what the sender meant.
- **CCTV never auto-expands on first activation.** Enabling the layer (list, `C`, voice) is not a request to see the panel; later camera changes still open it, and timed auto-hop never does.
- **Waveform follows the real mic level, with a CSS fallback.** A purely animated bar set would look "listening" while the mic is dead or muted. An `AnalyserNode` RMS drives `--mic-level` so silence is visibly flat; when Web Audio is unavailable `data-meter="css"` runs an idle shimmer instead. Kept in `theme/voiceWave.css` because `dock.css` is pinned against `display: none`.

## 2026-11-04 — Slow first traffic paint: warm the cache and say what we wait for, instead of shrinking the query

**Context.** A cold-area traffic first paint took tens of seconds. A DevTools capture showed one `/api/overpass` request at ~45 s with `X-Overpass-Cache: MISS` and upstream `overpass-api.de`; revisits returned from the disk cache in milliseconds. So the wait is the public mirror's queue (DECISIONS 2026-10-27), not browser parse/render work.

**Decision.**

- **Warm the disk cache** (`scripts/warm-overpass-cache.mjs`) for the cities in `src/locations.js`. It goes through the app's own `/api/overpass` proxy, so rate limits, the mirror breaker and the 75 s sweep budget apply; it is serial and pauses after each upstream MISS. Entries are keyed by the normalized query text, so the plan reuses `clampBoundsAroundCenter` + `buildOverpassQuery` and the new shared `ROAD_FETCH_TIMEOUT_SEC` rather than copying them — a copy that drifted by one character would warm entries nobody ever reads. Nothing is bundled or committed (runtime fetch, per `DATA_SOURCES.md` policy).
- **Say what the wait is** instead of the generic "updating live data". The note appears after 4 s so cache hits stay silent, quotes the typical ~45 s, and drops that promise once it is exceeded.
- **The clock is a token-guarded field around the fetch only.** An aborted fetch settles after its successor has started; without the sequence guard it would clear the successor's clock and the note would vanish mid-wait.

**Not chosen.**

- *Smaller first query / bigger fetch pieces:* the wait is queue time, not execution time, so a smaller body does not move it and changes every cache key.
- *Private mirror or self-hosted Overpass:* the real fix for cold areas, but an operational commitment the owner has not asked for. Warming covers the places the owner actually visits.

**Limit.** Warming covers the standard 0.05° box. A view tighter than that on either axis requests a smaller box (a different key) and still pays the queue once.

## 2026-11-04 — Voice settings in POWER UP: owner-only store, swappable guard, prompt-only topic scope

**Context.** The owner wanted voice limits, assistant name/style, an on/off switch and a topic scope editable from the existing POWER UP dialog (modeled on the `jenna-admin` harness), without a new admin page and without ever exposing API keys.

**Decision.**

- **Separate store** `.gev-cache/voice-settings.json` (0600, atomic, symlink refused), never the `.env` key file. Full-replace `PUT`, unknown fields rejected, error text never echoes input. Routes are installed from `openAiVoiceProxy.mjs` because `vite.config.js` is already far over the size limit.
- **One guard function**, `requireAdmin(req)` in its own module, wraps `admitKeySetupRequest` (loopback). Non-GET/HEAD methods are presented as `POST` because that function only enforces Origin and JSON content-type for POST; without the mapping a `PUT` skipped the CSRF check (caught by test).
- **Fail-open client, fail-closed-to-defaults store.** A missing/failed config read leaves voice exactly as before; a corrupt file reads as defaults, never as "restricted" or "disabled". The off switch itself is enforced **server-side** (`403 voice_disabled` on `/api/live/session`), the client only explains it.
- **Topic scope is prompt-only and default OFF.** It is appended after the pinned base prompt with absolute exemptions (tool commands, "ini di mana", app help) and "answer when unsure". Wrongly refusing a command is a worse failure than letting an off-topic chat through, so the wording leans to answer. It is not a security boundary.

**Not chosen.**

- *A classifier / server-side gate on every utterance:* audio goes WebRTC straight to OpenAI, so the server never sees the transcript in time; it would add a hop and cost for a best-effort feature.
- *Putting the topic list into the pinned base prompt:* would break the byte-identical-by-default invariant.

**Limits.** A running session keeps the settings it started with. The cost cap is enforced in the browser. The delegation model (`gpt-5.6-luna` via `delegation`) and its tool calls are billed separately and are **not in the cost meter** (only audio minutes and the screenshot reader are) — INFERRED fix, unimplemented: read usage from `response.completed` / `session.usage.updated` (already in `LIVE_ALLOWED_SERVER_EVENTS`) into `recordExtraUsd`, with an estimate fallback.

## 2026-11-04 — Voice settings: deploy plan (not built)

Today everything assumes one trusted owner on loopback. Before the console is reachable by other people:

1. **Admin login.** Replace the body of `requireAdmin` (session/OIDC/basic-auth behind HTTPS). Routes and the POWER UP UI call only that function, so they do not change. Loopback-only is then no longer the gate; keep Origin/CSRF checks.
2. **Public voice route that uses the API key.** Visitors must not hold or see a key. Add a public session route that mints GPT-Live sessions with the server key, with its own authentication or invite token, per-IP/per-user rate limits and abuse protection. It reads `GET /api/voice/config` semantics server-side (enabled flag, persona, topic scope) — those already apply per session on the server.
3. **Cost limits move to the server.** The warn/cap is client-enforced today, which is fine for the owner and meaningless for the public. Deploy needs server-side session accounting (per-visitor and global daily budget, session timeouts) and metering of the delegation model (see Limits above). Until then do not expose the public route.

## 2026-11-06 — Admin General / Usage & Cost: tool groups withheld server-side, limits split client/server, local usage ledger

**Context.** T3 of the /admin plan: five owner-switchable tool groups (G2) and the `jenna-admin` session limits (G4: daily minutes, session length, idle close; "putus otomatis"), plus a Usage & Cost page.

**Decision.**

- **Tool groups are enforced by not declaring the tools** to the GPT-Live session, not by a runner check. The model cannot call an undeclared tool, and the server already builds the session config per request. A short appended prompt block keeps the model from improvising ("turned off by the owner, never claim it was done"). All-on keeps the pinned prompt byte-identical.
- **Length and idle limits live in the browser; the daily cap is ALSO server-side.** Audio goes WebRTC straight to OpenAI, so only the client sees when a session is quiet or long. The daily cap can be checked where sessions are created (`429 voice_daily_limit`), so a skipped client guard still cannot start a new session once the day is used.
- **Usage ledger fed by the client meter** at session end (`keepalive`, plus `pagehide` → stop). The server never sees session end otherwise. It is the same estimate the cost readout shows; it gives Usage & Cost real per-day numbers without a new upstream call.
- **0 = off for every limit, default off.** G4 had no default numbers; any non-zero default would change existing behavior silently. The owner sets them in /admin (the settings file is the config).
- **Cost warn/cap moved to Usage & Cost, not General**, because they are money; General owns behavior. Both pages save the full object, starting from the loaded one, so neither wipes the other's fields.

**Not chosen.**

- *Re-checking groups in `gevActions` too:* redundant while the declaration is the gate; worth adding together with G6 server-side parameter validation before any public exposure.
- *Server-side session timers via a heartbeat:* more moving parts for the same owner-on-loopback threat model.

**Limits.** The usage report route is not owner-only (no map login), so a reachable client can inflate the day's count; see the deploy plan above. "Today" is the server's local day. One ledger per install.

## 2026-11-06 — Admin API Keys: one shared key store, live-verified cheapest checks, names-only audit file

**Context.** T4 of the /admin plan: replace POWER UP's key rows with an admin page (status, set/replace, test connection, never show a value) and move the `/api/setup/*` logic out of `vite.config.js`; key changes go to the audit.

**Decision.**

- **Move, don't fork.** `keySetupEndpoint()` became `providerKeyStore.mjs` with the same behavior; POWER UP's routes and the admin routes are two thin guards over it, so there is one place that decides store ownership, external keys and atomic writes. The boot-time provenance snapshots stay in `vite.config.js` because a restart re-evaluates the config in-process and only that module's first load sees the pre-`loadEnv` environment.
- **Test = cheapest call that tells valid from rejected**, each probed live with a real and a bogus key before it was written. Free metadata calls where they exist; TomTom costs one tile; AISStream needs a short websocket. Google Maps is not tested: it is a browser key, usually referrer-restricted, and its cheap-looking calls are billed — a server-side "rejected" would be misleading.
- **Results are codes, not text.** Upstream bodies and error strings can echo the key, so the route returns a code, the HTTP status and a fixed sentence.
- **Audit now, viewer later.** A tiny append-only JSONL with an allowlist sanitizer, so T7 has history from today; the sanitizer (not callers) guarantees names-only.

**Not chosen.** *Routing the TomTom test through the app's tile governor:* one tile per click is negligible and the governor's budget is for the map. *A real Google check via the browser:* deferred; the 3D globe loading is the honest check.

**Limits.** The audit file is single-process append; fine for one dev server.

**Correction (same day).** The first AISStream test reported a valid key as "rejected": AISStream caps concurrent connections per key and refuses the extra handshake with HTTP 429, and the probe read any close-without-message as a rejection. Now the test first asks the running vessel feed (`aisStreamKeyEvidence`), which already holds the one connection, and only probes when the feed is not live; a socket refused before it opened is `unreachable`, never `rejected`.

## 2026-11-06 — Server Log: one redacting store for server + browser, a post-hoc judge on low reasoning

**Context.** T5: the owner wants certainty that errors are recorded (73 checklist items), with merging, 30-day retention, a size cap, a clear button, and the off-topic judge (decision B).

**Decision.**

- **Redaction in the store, not in producers.** Producers range from proxies to browser code; one choke point (`normalizeLogEvent`) is the only way to guarantee "no key, email, token or conversation text" for all of them, including future ones. The browser can only post browser sources, so it cannot forge an `admin` or `keys` entry.
- **JSON file + in-memory merge, not append-only JSONL.** Merging repeats into one row with a count is the main volume control; rewriting a small JSON file (debounced, atomic) is simpler than compacting a JSONL. One store per process on `globalThis`, so a Vite in-process restart does not fork it; memory-only under `node --test` so tests never touch the owner's log.
- **Generic watches instead of per-proxy edits** for "service failing repeatedly" and "refused admin access": one response-status middleware covers every current and future `/api` route. Quota warnings are the two places that already compute quota (OpenSky header, TomTom budget).
- **Voice events via a read-only observer + runner wrapper**, so the over-size WebRTC controller grew by 5 lines and none of its behavior changed.
- **Judge: `gpt-5-nano`, effort `low`, strict JSON schema, ordered decision rules.** `gpt-5-nano` is the model this repo already calls (HUD summary). `minimal` reasoning misclassified refusals and honest failures (3–4/7 on the sample set); `low` reached 7/7 in two of three runs at ~$0.00016 per turn. Turns with a failed tool are judged too, because that is the only way to catch "says it flew to Surabaya" (checklist 1A) — a deliberate widening of "only answers without a tool call". The secret-pattern check needs no model and runs even with the judge off.

**Not chosen.** *Blocking or rewriting answers:* audio is already spoken (decision B). *A larger judge model:* not needed at this accuracy for a record-only signal; `OPENAI_JUDGE_MODEL` allows it. *Logging cost warnings:* 1D was not chosen.

**Limits.** The judge is a sampled signal, not proof (accuracy varies run to run). Transcript event names are from the session allowlist and not yet observed in a live session.

## 2026-11-06 — POWER UP removed; /admin is the only in-app key and voice-settings surface

**Context.** T8 (plan decision 7): remove POWER UP once API Keys and General work, so two surfaces never manage the same keys and settings.

**Decision.**

- Removed the chip/dialog (`keySetup.js`, `keySetupTabs.js`, `voiceSettingsPanel.js`, `voiceSettingsForm.js`, their CSS and markup), the loopback routes `/api/setup/status`, `/api/setup/keys`, `/api/setup/voice`, the loopback guard `requireAdmin.mjs` and `admitKeySetupRequest`. This is step 1 of "Voice settings: deploy plan": the admin login replaces loopback as the gate; Origin/JSON checks stay (`requireAdminSession`).
- The map tab re-reads `/api/voice/config` on `visibilitychange` instead of the panel's save event, because settings are now saved in another tab.
- `KEY_SETUP_APPEND_HEADER` keeps its POWER UP-era text so existing `.env` files keep one header.

**Trade-off (accepted by the plan).** In-app key entry now needs the one-time Google sign-in setup (`GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `ADMIN_EMAIL`, `ADMIN_SESSION_SECRET`); POWER UP needed nothing. A brand-new clone adds keys to `.env` (or Keychain via `dev-fresh.sh`) until `/admin` is set up. Lost niceties: the "keys waiting" chip and stripping the keyless `map=osm` share hash after the first Google key.

## 2026-11-06 — Persona core rules always on; voice and backend model chosen in /admin

**Context.** T6 of the /admin plan: Persona (Larangan → Gantinya, decision P10) with the topic scope on by default (G1), and AI Provider model/voice (decision 6).

**Decision.**

- **Core rules are code, not settings.** The 37 draft rules (`planAdmin/larangan-gantinya.md`, Koreksi column empty, taken as approved when the owner ordered T6) live frozen in `voiceCoreRules.js` and are always appended after the pinned base prompt. G1 is met by this block, not by flipping `topics.enabled`: that switch needs an owner topic list, and a default list would be a guess. The General topic list stays as an optional extra narrowing.
- **Base prompt pin untouched; a second pin for the core block.** Appending keeps the tool contract byte-identical (its pin still holds) and makes a rule edit a deliberate re-pin of `voiceCoreRules.test.mjs` only. The "default = byte-identical base prompt" invariant is replaced by "default = base + core block".
- **Exemptions first, inside the core block.** Same lesson as the topic restriction: refusing an app command is the worse failure, so "always handle app commands / on-screen questions; when unsure, in scope" precedes the 37 rules.
- **Extra rules are add-only by framing.** They are JSON-quoted and told to yield to core rules and the tool contract. This is prompt-level, not enforced — the same limit as every prompt rule.
- **Provider precedence admin → env → default**, so a never-saved install keeps its env behavior. Allowlists come from the OpenAI Live reference (31 voices) and the delegation guide (`gpt-6-luna` to start, `gpt-6-sol` for complex tasks), checked 2026-11-06. The default backend stays `gpt-5.6-luna`: switching it changes cost and behavior and was not asked for.

**Not chosen.** *Editable core rules:* the plan locks them. *A frontend model picker:* `gpt-live-1` is the only Live model listed. *Runtime enforcement of rule 33 (N tool calls in a row):* no mechanism yet; it stays prompt-only.

**Limits.** Every rule marked `Prompt` can slip (audio is spoken before any check); the Server Log judge only records. Prompt length grows by ~6 KB; not yet measured against latency on a spoken session.

## 2026-11-06 — stg goes up with voice on, without server-side cost guards or login (owner decision)

**Decision.** `sayid31/main` is deployed to stg with GPT-Live voice enabled and `OPENAI_API_KEY` set. Login, server-side cost limits, and the `GEV_RATELIMIT_*` throttles are deliberately deferred by the owner; nothing in this change set adds or alters them. Runbook: `docs/STAGING.md`.

**Known exposure accepted for now.** Anyone who can reach stg can open `/api/live/session`, `/api/live/vision` and `/api/openai/hud-summary` on the owner's OpenAI key; the voice cost cap is enforced only in the browser. The AISStream, TomTom, FIRMS and OpenSky proxies are equally reachable, and `GOOGLE_MAPS_API_KEY` / `CESIUM_ION_TOKEN` are in the client bundle by design. The provider-side budget (OpenAI usage limit) is the only hard backstop.

**Revisit when** stg is shared beyond the owner: follow the 2026-11-04 "Voice settings: deploy plan" (admin login via `requireAdmin`, server-side session accounting) — the server-side session/daily-minute limits on `feature/admin-dashboard` are not part of this deploy.

## 2026-11-07 — Audit Log + System Health: read what the server already knows

**Context.** T7: Audit Log (keys/settings changed, sign-ins, log cleared) and System Health (key/service status, quotas).

**Decision.**

- **System Health never calls a provider.** Key status is the last "Test connection" from the audit trail, services are the `/api` answers the server already saw, quotas are the numbers the proxies already read (OpenSky header, TomTom counter). A health page that tests on every load would spend quota (TomTom tile) and open AISStream connections that collide with the live feed (see the AISStream correction above). Missing evidence is shown as "No data", not as a failure.
- **Sign-ins go to the audit trail** (reason code only), and a voice-settings save records which top-level sections changed — "what changed" without any value.
- **The audit → Server Log mirror is removed**: it was the stop-gap until this page existed, and it duplicated sign-in rows.

**Limits.** Quota and service items are per server process and reset on restart; they read "No data" until the first matching request.

## 2026-11-07 — Session limits on by default (owner decision)

**Context.** The admin General page showed the three session limits as empty boxes ("Tanpa batas"), because the built-in default was all-off so an unsaved install behaved as before limits existed. The owner asked for the fields to start filled with numbers.

**Decision.** Built-in limits are now 60 voice minutes a day, 30-minute sessions, and close after 300 s idle (`DEFAULT_SESSION_LIMITS` in `src/voice/voiceSettingsSections.mjs`). An absent field takes its default; an explicit `0`/`null` is the owner switching that limit off and stays off.

**Why these numbers.** Proposed as round starting values and accepted by the owner; not derived from measured usage. All three stay inside the existing ranges and can be changed on the General page.

**Consequence.** Installs whose settings file has no `limits` section (the owner's file at the time of the change included) now enforce these limits without anyone saving. To restore the old behavior, clear the three fields on /admin → Konfigurasi AI → Umum and save.

## 2026-11-07 — No "unofficial source" badge on government-portal CCTV (owner decision)

**Context.** Cameras in the Indonesia pack (`config/cctv_sources.indonesia_unofficial.json`) showed `⚠ UNOFFICIAL SOURCE · <STATUS>` in amber, and their provider line read `UNOFFICIAL — <operator> (Internal Demo Only, …)`. The streams come from public city/toll-operator CCTV portals; the URLs were found by browser network inspection, with no data-sharing agreement (see `DATA_SOURCES.md`).

**Decision.** The owner ruled the UI badge unnecessary: these portals publish the feeds for public viewing. The badge and its amber style are removed; the badge shows `<FEEDTYPE> · <STATUS>` and the meta line shows the operator plus the location-precision note (`src/data/cctvProviderLabel.js`). Camera names drop their `(… — Live — Unofficial)` suffix at catalog build and the map callout shows the plain name instead of the raw id. The camera picker drops its `⚠ ` prefix for these cameras (`cctvCameraOptionLabel`). The credits panel line that warned "unofficial, reverse-engineered… internal demo only" is replaced by a plain attribution to the public CCTV portals (`indonesia-cctv` in `src/data/dataCredits.js`).

**Unchanged on purpose.** The config `provider`/`license` strings, the revocation levers (`CCTV_INDONESIA_UNOFFICIAL_ENABLED=0`), the dropdown ordering and the `DATA_SOURCES.md` disclosure are untouched, so the provenance is still recorded where the data is defined.

## 2026-11-07 — FXAA instead of 4× MSAA (owner decision)

**Context.** The owner reported the console as very slow with traffic and CCTV on. A headless profile on real hardware (AMD Radeon Pro 555X, Metal ANGLE, Yogyakarta at ~900 m) first pointed at CCTV, but per-feature A/B counting actual scene renders (not rAF ticks, which read 60 whenever the render governor idles) showed CCTV changed almost nothing. The empty scene alone rendered ~43/s with `msaaSamples: 4` and 60/s (vsync) without it.

**Measured (renders/s, traffic + CCTV on).** 1440×900: MSAA 4× 36.8, MSAA 2× 42.4, MSAA 1 + FXAA 51.3. 1920×1000 (the owner's window): 27.9 / 33.0 / 40.0. As shipped: 49.6 and 38.8. Photoreal tile SSE 24 → 48 changed nothing.

**Decision.** `msaaSamples: 1` plus Cesium's built-in FXAA stage (`src/main.js`). Side-by-side screenshots of the same photoreal view showed no visible difference: the map is texture-dominated, and MSAA's edge sampling buys little on it.

**Not chosen.** MSAA 2× (half the gain). Building CCTV only for cameras in view: measured as not the bottleneck (hiding all 3,106 icons, coverage or the projection plane each moved renders/s by <1).

**Follow-up, same day: detection glow.** A/B on the detection surface (1920×1000, traffic + CCTV) split its cost: the CSS `drop-shadow` glow, re-blurred by the compositor over the whole surface every frame, cost ~7 renders/s (34.1 → 41.3); `contrast/saturate` ~1; the `screen` blend nothing; the JS paint ~2.5 ms/frame. The default style now sets `surfaceGlow: false` (`src/overlays/worldOverlayTokens.js`); CRT/NVG/FLIR keep the glow as part of their look. As shipped: 1920×1000 42.9 renders/s, 1440×900 53.3 (from 27.9 / 36.8 before both changes).

**Still open.** `preserveDrawingBuffer: true` (kept for canvas snapshots) was not measured.

## 2026-11-07 — The road-fetch span is rounded too, not just the center

**Context.** Asked to "cache road data per area", the audit found per-area caching already in place: the 0.0125° center grid (2026-10-22), the 60-day disk TTL, serve-stale, and the warm-up script. Yet a probe of every `/api/overpass` request over Yogyakarta at 900 m showed two requests on the same grid center with bbox edges differing in the 7th decimal, both missing.

**Root cause.** `clampBoundsAroundCenter` used `min(viewSpan, 0.05)`. Below the cap the span is `computeViewRectangle()`'s, continuous in altitude and pitch, so every low-altitude pose still minted a new key. The 2026-10-22 tests used a 0.1° view (always capped), so they never exercised it.

**Decision.** Round the span to the nearest 0.00625° (half the grid pitch, `quantizeFetchSpan`): at most ~350 m per axis, so it is not the "grow the box" option rejected on 2026-10-22. Edges are deliberately not rounded: the same inputs give the same floats, and capped 0.05° boxes keep byte-identical query text (a test inlines the old formula), so the 1,077 tiles already on disk stay valid.

**Not done (yet).** Serving a smaller request from a cached tile that contains it. The disk records store no query or bbox (the filename is a hash of the query), so the existing 444 MB cannot be indexed retroactively, and it could not be validated live: during this work the upstream answered 429/502 and the breaker was open.

## 2026-11-07 — Road/boundary TTL classification reads the decoded query

**Symptom.** Road tiles older than a week were refetched even though road queries have a 60-day disk TTL (2026-10-22).

**Root cause.** The proxy's cache key is the sanitized FORM body (`data=%5Bout%3Ajson%5D…`), where `[` and `"` are percent-encoded. `isOverpassRoadQuery` matched `["highway"~` against that raw key and never matched, so every traffic road tile fell to the 7-day default. The boundary check happened to work because `is_in(` and `pivot` survive encoding. The tests used plain QL strings, not real proxy keys.

**Fix.** `overpassQueryText()` decodes a `data=` key once; both classifiers read the decoded QL. A test now builds the key through `sanitizeOverpassBody`, like the proxy does. Side effect, intended: road tiles on disk aged 7–60 days are valid again.

## 2026-11-07 — Serve road misses from a cached tile that contains them

**Context.** After the span fix, a low-altitude request (e.g. 0.025°) still could not use a cached 0.05° tile of the same streets, because the key is the exact query text. That request went upstream, where the mirrors answered in 9–60 s or with 429/502.

**Decision.** An index of road tiles keyed by template + bbox (`overpassCoverIndex.mjs`). On a miss or rate limit, the smallest containing tile within its TTL is cropped to the request bbox and served as `COVER`. Verified end to end on the dev server with a real disk tile: the exact tile came back as a `DISK` hit (169 ways), a smaller box inside it as `COVER` in 24 ms (13 ways) with no upstream contact, and the repeat as `HIT` in 7 ms.

**Why crop rather than return the whole tile.** `allocateRoadDotBudgets` spreads `MAX_DOTS` over every returned road with no viewport cull, so handing back the bigger tile would thin dots in view (the 2026-10-22 objection to growing the box).

**Limits.** Road queries only (they carry `out geom`). The index learns tiles as they are written or hit: the disk records store no query text, so older files join only once their exact key is requested again. Adjacent tiles that only partially overlap a request are not stitched together.

## 2026-11-10 — Traffic dots read the rendered globe height at each waypoint

**Symptom.** On the Esri stack in Jakarta, some traffic dots sat on the roofs beside narrow streets instead of on the street.

**Ruled out (measured on cached Overpass tiles around -6.21, 106.85).** Corner cutting from the 80-waypoint cap: 2 of 4,058 ways exceed it, at most 4.9 m off. The photoreal mesh-cell floor: the mesh sampler only runs with a visible Google tileset, so it does not apply on Esri.

**Root cause.** Each waypoint took the ground-floor height of the ~111 m cell it falls in, read at the cell centre, plus 3 m. The Re:Earth terrain is a surface model: adjacent cells there differ by a median 1.2 m, p90 3.8 m, up to 18.7 m, so a street often inherits a rooftop or canopy height. Within 2 km the dots draw through the terrain, and a dot h metres too high shows h / tan(pitch) metres further from the camera (~2 m per metre at 25°). Residential streets, 61% of the ways in that area and 3–6 m wide, lose their dots onto the houses beside them.

**Decision.** After each road render, a time-sliced pass (4 ms per frame, nearest roads first, after `globe.tilesLoaded` or at most 3 s) re-heights the visible roads' waypoints from `globe.getHeight` at the exact coordinate, at 1 m above that surface (`trafficSurfaceHeights.js`). `globe.getHeight` answers from the terrain mesh on screen; Cesium 1.138 picks it through a per-tile octree, so ~23k waypoints in a dense fetch take a few seconds spread over frames rather than one long stall. A late cell floor (`reheightRoad`) skips waypoints that already have a surface reading.

**Why 1 m, and why the cell estimate keeps 3 m.** A surface reading is the height the user sees, so the only reason left to float is depth-test clearance beyond 2 km. A cell estimate can be metres below the real surface and keeps its 3 m so far dots are not buried.

**Limits.** Photoreal stacks hide the globe and keep the mesh-cell floor; switching to one hands cached roads back to it. Heights come from the terrain detail loaded at render time: zooming in further without a new road render keeps the earlier reading (fine-level changes on this terrain are small). Some residential alleys are covered by roofs or trees in the imagery, so their dots stand on a real road that cannot be seen.

## 2026-11-10 — Neon voice button with a two-sided, two-voice waveform (owner request)

**Context.** The owner supplied a reference and SVG assets (`voice_ui_svg_assets/`): idle is a ringed mic only, a click brings out waves, and the waves move while someone talks.

**Decisions.**
- **Glow on the mic only.** The 2026-11-03 dock polish kept the dock free of blur glow (solid rings only). The reference is explicitly neon, so the mic button, and only it, now carries a soft `box-shadow` glow; the test that bans glow still covers the rest of the dock and chrome. Bars use a small static `box-shadow`, never a `filter: drop-shadow`, which costs a per-frame re-blur (see the 2026-11-07 detection-glow note).
- **"Someone speaking" means either side.** The waves follow the louder of the operator's mic and the assistant's reply (a second `AnalyserNode` on the WebRTC reply stream). `--mic-level` stays mic-only because the Server Log reads it as the operator's input level.
- **Waves outside the button.** Each half is a sibling of `#gev-voice-button`, so the click target stays the 40 px mic; the dock widens while a session is live instead of the waves hanging over the map.
- **Connecting shows the arc, not the waves.** Waves promise a live session; the turning arc alone says "working on it".

## 2026-11-11 — AIS live snapshot is gzipped and its poll budget is 20 s

**Symptom.** On the pm2-hosted server behind the reverse proxy, the Kapal (AIS) layer always read "Terganggu · sumber tidak tersedia" while localhost worked, the server log was clean, and the admin Test connection reported the feed live.

**Root cause (measured from the public hostname).** `/api/ais-live?maxRows=12000` answered 200 with 2.85 MB of uncompressed JSON in 17.2 s (TTFB 1.8 s), past the client's 10 s `AbortSignal.timeout`, which also covers the body download. Vite's dev middleware — what pm2 runs in production — has no compression, so the whole body crossed the origin's uplink raw. The resulting `TimeoutError` is not an `AbortError`, so every poll marked the layer unavailable, and it was only ever logged in the browser console. Test connection reads the watchdog inside the server process and never exercises the browser → server path, so it stayed green.

**Decision.**
- The rows snapshot goes through `sendJson` (`src/server/jsonCompression.mjs`), which gzips bodies of 1 KiB or more when `Accept-Encoding` allows it and sets `Vary: Accept-Encoding`. The real worldwide snapshot compresses to roughly a sixth. Only gzip is offered: brotli's default quality is too slow for a multi-MB body on every poll, and every browser accepts gzip. A gzip failure falls back to the plain body (logged) rather than failing a request whose data is fine.
- The poll budget is a named constant, `AIS_LIVE_FETCH_TIMEOUT_MS = 20000`: still bounded and well inside the 60 s refresh, but with headroom for a slow link even after compression. A timeout now has its own chip reason (`aisFetchFailureReason`), so a slow link is no longer indistinguishable from a missing source.

**Not done here.** Sending only the rows inside the viewport would shrink the payload further but changes which vessels the layer holds between camera moves; that is a separate behaviour decision. `VITE_AIS_LIVE_MAX_ROWS` remains the operator knob for very slow links.

## 2026-11-11 — Guidance states are filtered at the consumers, not moved out of `error`

**Symptom.** Enabling Mapped Installations at the default globe view announced `MUAT GAGAL` at once, with no request made.

**Root cause.** Wider than the 10° request cap, the layer reports `status: 'zoom-in'` and puts the prompt "Perbesar untuk memuat…" in `error`, because the control chip renders `error` as its reason text. `layerFeedState` already exempted guidance statuses, but the loading banner (`normalizeLayerLoading`) and the manager's refresh check (`refreshFailureFromStats`) read any `error` as a failure.

**Decision.** One predicate, `isGuidanceStatus` (`zoom-in`/`empty`/`idle`) in `managerFeedState.js`, is used by all three consumers. The layer keeps its prompt in `error`, so the chip text is unchanged and no other layer's stats contract moves. A `managerRefreshError` still counts as a failure regardless of status.

**Deliberately unchanged.** A load that succeeds with a note (stale cache served, too many sites to list, Places supplement unavailable) still ends the banner as `MUAT GAGAL`: a layer with data plus an error is an intended failure announcement elsewhere (traffic's late flow failure test), so relaxing it for "has data" would be a cross-layer behaviour change that needs an owner decision.

## 2026-11-11 — Server Log coverage comes from a console bridge and layer feed state, not per-module calls

**Context.** The owner asked that any error anywhere be visible in /admin Server Log with where and why. Only seven server modules called `logServerEvent`; about 55 failure paths across ~25 server modules (CelesTrak, Overpass, FIRMS, TomTom, CCTV sources, …) reported only on the console, which nobody reads on the pm2 host, and browser-only failures (an AIS fetch timeout, an unavailable layer) never reached the server at all.

**Decisions.**
- **Bridge the server console** (`consoleBridge.mjs`) instead of adding a log call to each module: one change covers every existing and future `console.warn`/`console.error`, and the `[tag]` prefix those modules already use becomes the component. The calling file:line is taken from the stack; Vite bundles the config and its proxies into one temp file, so that line only names a real module with `--enable-source-maps` (set in `ecosystem.config.cjs`; an unmapped bundle line is omitted rather than shown misleadingly). Redaction stays in the store, so bridged text gets the same secret scrubbing as every producer. `GEV_SERVER_LOG_CONSOLE=0` is the escape hatch if the console turns out noisy.
- **Every 5xx and 429 is one event**, keyed by route + status so repeats merge into a counted row. The streak-based `proxy.failing` stays for System Health. The response alone cannot say why; the proxy's own console report, now bridged, does.
- **Browser layer faults come from `layerFeedState`**, the same state the layer rows show, reported on transitions (state or reason change, then recovery). Polling `getAll()` every 5 s rather than hooking each layer keeps it independent of how each layer updates its stats.
- **Not bridged:** the browser console (Cesium/WebGL warnings would drown the signal; the owner chose A+B+C over it).

## 2026-11-11 — Overpass queries share a 2-slot gate; the queue does not eat the attempt

**Symptom.** Mapped Installations answered 503 "temporarily unavailable" in 0.2 s while the same query against overpass-api.de succeeded, and the Server Log said only "HTTP 503".

**Root cause (measured).** overpass-api.de grants one IP 2 query slots (`/api/status`: "Rate limit: 2"); three concurrent copies of the installation query got 200, 200 and a 429 in 0.6 s. Each query takes ~20–40 s (the status endpoint alone took ~30 s that day), every camera move issues a new snapped-box query, a browser abort did not stop the server-side fetch, and the traffic proxy's own limit was 6. So the process routinely put a third query on the wire; both overpass-api.de hosts refused it, the proxy turned that into a 503, and no reason was written anywhere.

**Decision.**
- One FIFO gate for every Overpass query in the process (`overpassSlots.mjs`), sized to the per-IP grant (`GEV_OVERPASS_UPSTREAM_SLOTS`, default 2). Queueing beats an instant refusal because the refusal is self-inflicted.
- The first slot wait is its own budget (45 s) and the 75 s sweep budget starts once a slot is held: measured on four concurrent uncached views, charging the wait to the sweep left the queued queries 36 s for a ~38 s answer and both failed. A 90 s total ceiling keeps the answer inside Cloudflare's 100 s origin timeout on the public host.
- A coalesced installation query is aborted when its last client disconnects (`sharedAbort.mjs`), freeing the slot for the viewport the user moved to. An abort is not a host fault and never parks a mirror.
- Each sweep returns/throws a per-mirror `attempts` summary, logged by both proxies, so the Server Log names the host and outcome.

**Limits.** The gate is per process: two servers on one IP (e.g. a dev server beside the pm2 one) still share the 2 slots. When the public instance is overloaded, queries still time out or 502; those now arrive as explained log entries, and the 30-day disk cache serves the view next time.

## 2026-11-11 — CelesTrak and Launch Library proxies serve stale while revalidating

**Symptom.** Enabling Space Missions (Antariksa) took many seconds.

**Root cause (measured on a dev server with past-TTL caches).** Both proxies held a request past the cache TTL until the upstream answered, even with a usable copy on disk: `/api/launches` 6.1 s (778 KB, TTL only 15 min, so frequent), `/api/celestrak/active` 14 s (2.6 MB), `starlink` 9.8 s, and up to the 20 s timeout per request when the upstream failed — local caches for `active`/`starlink` were weeks past their TTL, so refreshes had been failing. The enable path awaits the satellites first update and the launch feed, so that wait landed on the user.

**Decision.** `cacheDecision` (`src/server/staleWhileRevalidate.mjs`): a past-TTL copy is sent immediately and refreshed once in the background; only a cold cache waits. A failed refresh starts a backoff (CelesTrak 15 min — it asks clients not to hammer GP data; LL2 5 min — free tier 15 calls/hour) during which a stale copy is served without another attempt and a cold cache fails fast. A TLE or launch list minutes past its TTL is still correct for this view; a 20 s blank wait is not.

**Not changed.** The client still awaits the satellites enable (six small groups, now cache answers) and the Context isolation still disables other layers before entering the mode; neither was the measured cost.

## 2026-11-11 — Space Missions no longer borrows the Satellite layer (owner decision)

**Symptom.** Enabling Space Missions turned the Satellite toggle ON ("Live · 826") while no satellite was drawn; switching Satellites off ended the mission; switching Satellites on alone did not start it.

**Why it was like that.** The mission enabled Satellites as a hidden dependency (dense catalog, points and rings off) for orbit matching, and the Context policy listed it as a mode dependency, so turning it off requested an exit.

**Owner choice.** Of three options (keep borrowing but show the row OFF; lock the row as "borrowed"; show the points), the owner chose: the Satellite row reads OFF and the mission works without it.

**Decision.** Rather than presenting an enabled layer as off, the dependency is removed. Mission orbit matching already had a TLE-text path (`findSatelliteOrbitTrackInTle`) over CelesTrak's `active` group — every active satellite, a superset of the core groups and Starlink — with the same name score and launch-year filter as the catalog path. That feed is the mission's own; the Satellite catalog is still consulted first when the user has the layer on. The first mission build waits up to 2 s for the feed (served from cache in ~0.2 s since the stale-while-revalidate change) so matches land without the 1.5 s post-TLE rebuild. Context policy now separates a mode's dependencies (switching one off exits) from optional layers it permits (Satellites beside Space Missions), and a user-enabled optional layer counts as a user addition that survives exit.

**Trade-off.** With Satellites off and a cold `active` cache, orbit matches appear after the feed arrives (post-TLE rebuild) instead of from an already-loaded catalog.

## 2026-11-11 — Bikeshare: verified international feeds, dead feeds dropped, empty state explained

**Symptom.** "Sepeda Bersama shows nothing anywhere" — not only in Indonesia.

**Root cause.** The registry held 32 systems, all in the US, and stations load only below ~48 km within ~100–140 km of one of them; anywhere else the layer read "Live" with zero stations and no reason. Five US feeds were also dead (4 BCycle 404s, Columbus host unresolvable; Columbus on Lyft returns zero stations).

**Decision.**
- Add only feeds verified on 2026-11-11 with both `station_information.json` and `station_status.json` answering 200 with stations, no key or extra header required, and a `.json` path the proxy's path rule already accepts: Montréal, Ciudad de México, Oslo, Bergen, Berlin, Wien, Lyon, Tokyo. Centres are the median station position (a mean is pulled off-centre by outlying stations). Rejected: Paris Vélib' (403), Warsaw (404), Helsinki (no answer), São Paulo (its `system_information` names the system "kitchen" — provenance unclear), Toronto/Barcelona (endpoints without `.json`; widening the proxy path rule was not worth it here). Licenses are recorded per feed in DATA_SOURCES.md.
- An enabled layer with nothing to draw reports a guidance status (`zoom-in`/`empty`) with the nearest registered system, so the row explains itself and the loading banner and Server Log do not treat it as a failure.

**Not done.** A registry generated from MobilityData's `systems.csv` would cover far more cities, but that list has no coordinates (each system's stations would have to be fetched to place it) — a separate piece of work. Indonesia still has no public GBFS feed (MONITORED_CITIES_NO_FEED).

## 2026-11-11 — A FIRMS refresh counts only if some source delivered detections

**Symptom.** On staging the FIRMS layer read Live with no fires; locally 115k fires.

**Root cause (measured).** Staging's `/api/firms` reported NOAA-20 and NOAA-21 `ok:false` and SNPP `ok:true` with 0 rows; locally SNPP also had 0 rows that day while the NOAA sources delivered. The proxy's "all sources failed" guard counted SNPP's empty success, so a refresh with no data was cached as fresh for 30 min, replacing good fires and reporting healthy. Why the NOAA sources fail on staging is not yet known — the reason was only on the pm2 console (one source is 6.8 MB / 12 s from a dev machine, against a 60 s timeout).

**Decision.** `firmsRefreshUsable`: a refresh is cacheable only if a source answered *with detections* (a worldwide day without VIIRS detections means a broken feed, not a fireless planet). Otherwise the last usable entry is served stale, or 502 with none, and the per-source outcome is logged (now also in the Server Log via the console bridge). An entry without detections already on disk is never fresh. Partial failure keeps the data but marks the layer degraded, naming the failed sources.

## 2026-11-12 — Traffic preload for the demo regions: 0.1° warm tiles on a 0.05° grid, gzip, 2xx-only cache

**Context.** Flying to Denpasar in a demo, traffic took very long to appear (planpreload.md). The cost is the road geometry: an uncached Overpass answer takes 20–55 s; TomTom flow tiles are small, fetched in parallel, and showed no slowness in the logs. Staging's cache starts empty, and road JSON (up to ~3 MB) crossed its uplink uncompressed.

**Decisions.**
- **Region warm-up shape.** COVER only serves a request fully inside one cached box of the same template. The app box is ≤0.05° with its centre on a 0.0125° grid, so 0.05° warm tiles laid edge to edge almost never contain it (measured: 336 of 360 Denpasar–Badung boxes uncovered). A 0.1° tile on a 0.05° grid always contains it (a centre is ≤0.025° from the nearest tile centre). That costs ~4× the bytes per tile but no extra tiles, and it covers every altitude the layer runs at.
- **Polite by construction.** Serial, 2 s pause after each upstream round trip, behind the proxy's 2-slot gate, and stop after 3 consecutive failures — during an Overpass outage the run is postponed, not retried in a loop. Must run on the server it warms.
- **gzip `/api/overpass`** through the shared `sendBody`: 1.78 MB → 323 KB for a residential tile, which matters most on staging.
- **Cache 2xx only.** "Any status < 500" let 314 HTML 406 refusals sit under road keys; they are now refused on write and deleted on read.

**Not done yet (planpreload.md order).** Prefetch when the camera starts flying to a destination (roads + TomTom tiles for the destination only) and idle prefetch — to be decided after measuring the demo route with the warm cache.

## 2026-11-12 — /api/overpass drops queries whose viewport was left

**Symptom (local log, 14:23–14:25).** While Overpass answered 502/429, panning gave `/api/overpass answered HTTP 503` ×9 ("proxy busy") and `no Overpass slot free within 45 s (2 in use)`.

**Root cause.** The traffic proxy admits 6 upstream-bound requests but the shared gate runs 2; the other 4 waited up to 45 s while still counted against the 6, so a seventh got an instant 503. Each pan issues a new box (major + full); the layer aborts its superseded fetch, but the server kept those queries queued or running, so the viewport the user was looking at waited behind ones they had left.

**Decision.** The same rule as mapped installations: every client of a cache key (dedupe joiners included, since they wait inside `resolveOverpassPreflight`) joins a shared abort; when the last one disconnects the query is aborted, frees its slot and its 6-cap count, and the in-flight entry is dropped so a later identical request starts fresh. An abort never parks a mirror. The in-flight cleanup now removes only its own entry. Upstream 502s are unaffected — that is Overpass itself; warmed regions avoid it entirely.

## 2026-11-12 — The 2D/3D pill shows the settled camera, the stored mode stays the preference (owner request)

**Symptom.** After a location search the camera sat straight down while the pill stayed lit on 3D; reaching the oblique view took a click on 2D, then 3D.

**Why.** The pill only reflected the stored mode. Whole-city search flies to a rectangle with no orientation (deliberately mode-free, 2026-10-28), so it lands nadir in either mode — the pill was simply not describing the camera.

**Decision.** On `camera.moveEnd` the pill lights the mode whose pitch at this altitude is nearer the live pitch, using the same nadir/oblique pair the tilt flies to (so at globe altitude, where oblique is −80°, the split is −85°, not a fixed angle). The stored mode is not rewritten by a camera move: it keeps governing the next pitch-bearing flight, share links and voice, and only a click (or voice/restore) changes it. Rewriting the mode on every nadir landing was rejected — it would silently turn later landmark flights top-down.

## 2026-11-12 — Boot basemap is Bing Aerial with Labels when an ion token exists (owner choice)

**Decision.** A fresh load shows `bing-labels` (Cesium ion world imagery, AERIAL_WITH_LABELS) — satellite imagery with place names — instead of Esri Satellite. The keyless guarantee is kept: without `CESIUM_ION_TOKEN`, or if ion/Bing fails to load, boot lands on keyless Esri (`DEFAULT_BOOT_STACK`, with its existing OSM sub-fallback). `activateBootStack` performs that fallback explicitly because `setStack`'s own failure path lands on Google 3D when the tileset exists, and Google 3D stays opt-in. The basemap is still not carried in share links; every load lands on the boot basemap.

**Cost note.** Bing imagery through ion counts against the ion account's imagery quota on every session, where Esri cost nothing; watch the ion usage page after deploy.

## 2026-11-14 — A view-biased geocode yields to a clearly more important unbiased city (owner report)

**Symptom.** Searching "kupang" from Jakarta flew to the street TLK Kupang (Pasar Minggu); from a Jakarta–Lampung view it flew to the village Kupang Kota (Bandar Lampung). Kota Kupang in NTT was never reached.

**Why.** The search sends the camera's view as a Nominatim `viewbox` bias and takes only the top hit, so any namesake near the view beats the city. Asking for five biased candidates was tried and measured: from those views all five were local namesakes, and NTT was not among them.

**Decision.** Keep the bias (it is what makes "Sixth Street" mean the one on screen), and when the biased top hit is not a city/region, run one unbiased lookup and take its top hit if it is a city/region with importance ≥3x. The ratio separates the measured cases: Kota Kupang 0.52 vs village 0.17 (3.1x) and street 0.05 (10x). Same-type namesakes (two streets, two buildings) never override, and a biased hit that is already a city skips the second request.

**Cost.** Non-city searches with a view bias make two throttled Nominatim requests instead of one (~1.1 s more). The Google provider path is unchanged.


## 2026-12-10 — Cockpit docks open one at a time, and entry no longer auto-reopens the briefing

**Why.** With the rail on the left and RESET/EXIT top-right, both docks open at once crowded the bottom corners. Entry now collapses both with `signalUserCollapsed = true`, so the Radio/Display-close auto-reopen (`radioPanelMixin.js`) stays off until the user opens the briefing; opening one dock closes the other (`cockpitDockModel.js`). The utility strip anchors under `#view-switcher` since REC is hidden in Cockpit.
