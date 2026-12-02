# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

EagleEye View (product name "God's Eye View" in commit history/docs) — a
browser-based, real-time geospatial intelligence console. Vanilla JS +
CesiumJS + Vite, no framework. Photorealistic 3D globe with live aircraft,
ships, satellites, earthquakes, traffic, CCTV, and a voice agent (OpenAI
GPT-Live over WebRTC) that can drive the whole console hands-free.

`docs/CURRENT-STATE.md` is the **authoritative runtime reference** — read it
before making non-trivial changes; it documents current behavior, not
history. When conflicting, doc precedence is: `docs/CURRENT-STATE.md` →
`docs/DECISIONS.md` (design rationale / decision history — read this for
WHY a value or behavior is what it is) → `docs/opensky-auth.md` →
`CHANGELOG.md`. Historical planning docs may not match runtime behavior.

## Commands

Bun is the package manager and script runner (`bun.lock`, `bun install`,
`bun run <script>`, `bunx` instead of `npx`); **Node stays the runtime** — every
script is still `node scripts/…` / `vite` on Node, `engines.node` is unchanged,
and tests stay on `node:test` (never `bun test`, never `--bun`; see
`docs/DECISIONS.md` 2026-11-26). The Pinokio launcher installs with Bun too
(`requires: [{ name: 'bun' }]`, `bun install --frozen-lockfile`) and needs
Bun ≥ 1.4.0, the first that reads `bun.lock` v2 (`scripts/bun-version.mjs`).

```bash
bun install            # install locked dependencies (CI: bun install --frozen-lockfile)
bun run doctor         # checks Node (runtime) + Bun (package manager) + which provider keys are configured (no key values printed)
bun run dev            # start Vite dev server (http://localhost:4173)
./scripts/dev-fresh.sh # macOS: clears Vite cache, pulls keys from Keychain, starts keyless-capable
bun run build          # production build — must stay green before any PR
bun run build:binary   # single-file binaries in dist-bin/<bun-target>/eagleeye (macOS Intel, Linux x64, macOS ARM)
bun run smoke:binary   # run the built binary against a throwaway root (--docker for linux-x64, --online for upstream routes)
bun run test           # full unit suite (see below)
bun run test:track     # headless real-app tracking-invariant regression harness (needs dev server running, same .env; targets BETTER_AUTH_URL/PORT from .env + /app, or pass --url)
bun run qa:contrast     # token contrast gate of the React UI (light + dark)
bun run qa:ui -- --only <page-id> --port <own port>  # axe + 390 px reflow + console + keyboard probes + isolation; full matrix ~10 min
bun run auth:migrate   # create/upgrade the login tables in AUTH_DATABASE_FILE (server also does it at start)
```

Before sending a PR, `bun run build`, `bun run test`, and `bun run test:track`
must all be green, with no new console errors.

### Running a single test

Tests are `node:test` files colocated with their source as `*.test.mjs`
(e.g. `src/data/traffic.js` → `src/data/traffic.test.mjs`). Run one directly:

```bash
node --test src/data/traffic.test.mjs
```

`bun run test` (`scripts/run-unit-tests.mjs`) auto-discovers every `src/**/*.test.mjs`,
runs them in parallel, then runs two allocation microbenchmarks
(`src/data/focusAllocations.test.mjs`, `src/overlays/worldOverlayAllocation.test.mjs`)
serialized with `--expose-gc` — these are calibrated for Node 24 specifically
and are skipped (with a warning) on other Node majors unless
`GEV_REQUIRE_ALLOCATION_GATE=1` is set.

`bun run test:track` drives the actual running app in headless Chromium via a
`fetch` shim that injects synthetic aircraft/vessel data in real upstream
payload shapes, then asserts tracking-camera invariants (no jitter between
3D model position and detection/HUD position, no pull-out on target switch,
no cross-layer tracked-entity orphaning, clean init across all layers). It
requires the dev server already running at the target URL.

The `scripts/qa-*.mjs` fleet are additional headless/browser QA harnesses
(traffic, CCTV, cockpit, focus/horizon evidence, map-source tray, etc.).
`scripts/qa-l9-matrix.mjs` orchestrates the full fleet plus `track-regression`
as one release-candidate gate; checks a target build can't support are
SKIPPED with an OWNER-RUN tag rather than failed.

Engine requirement: Node `>=24.14.0 <25 || >=26 <27` (enforced in
`package.json`; the allocation-test calibration above is a stronger version
pin than this range implies).

## Architecture

### The layer contract (the core extension point)

Every live data source is one self-contained module in `src/data/<layer>.js`
implementing a common interface: `init/enable/disable/update/destroy`, plus
optional `getStats()` and `getDetectableObjects()`. `src/data/manager.js`
(`DataLayerManager`) owns registration, enable/disable lifecycle, and update
polling loops for all of them. Toggling is race-guarded: rapid
enable→disable→enable does not arm duplicate poll intervals (a documented
past bug class — see `docs/CURRENT-STATE.md` and `known-issues`), and
cross-layer tracked-entity handoff (e.g. switching a tracked target from a
military to a commercial aircraft layer) must clear the origin layer's
`getTrackedInfo()`.

Adding a layer = add `src/data/<layer>.js` following an existing layer as a
template, register it, and if it needs a private key or upstream fetch, add a
proxy route in `vite.config.js` (see below) — never fetch third-party APIs
with secrets directly from the browser.

### UI vs. layer logic — kept strictly separate

- **`src/ui.js`** — the runtime UI: panels, HUD wiring, style switching, the
  control facade. The file itself is ~850 lines; the panels are split across
  the many `src/ui*.js` and `*Mixin.js` modules next to it, so search for the
  specific control/panel by name rather than reading top to bottom.
- **`src/hud.js`** — intelligence HUD + AI scene-summary text.
- **`src/data/<layer>.js`** — one file per data layer (see contract above).
  Layer logic never reaches into `ui.js` internals directly; it exposes
  `getStats()`/state that the UI reads.
- **`src/mapStackController.js`** — basemap switching (Google Photorealistic
  3D / Esri / OSM / Cesium ion-hosted stacks), including automatic OSM
  fallback if Esri is unreachable.
- **`src/voice/`** — GPT-Live (`gpt-live-1`) full-duplex session
  (`gevLiveSession.js`, wired by `gevLiveSetup.js`; `read_screen` goes to a
  one-shot `gpt-5.6-luna` reader) + the tool execution layer
  (`gevActions.js`, 28 tools). Tools are *declared* server-side
  (`GEV_TOOL_SCHEMAS` in `src/voice/toolSchemas.js`, served by
  `openAiVoiceProxy.mjs`) and *executed* client-side in `gevActions.js` — a new voice capability touches both. Voice
  responses only ever confirm actions that actually succeeded.
- **`src/annotations/`** — the voice-driven map whiteboard (persistent
  polygons/marks/routes drawn onto the 3D world by voice command).
- **`src/scenes/`** — `director.js` (cinematic camera scene playback) +
  `recipes.js` (staged "one-click mission" layer/camera presets).
- **Action Log** (`src/log/action*.js`, `src/admin/actions/`): record a new action through `recordAction` / `beginAction` with an entry in
  `src/log/actionPolicyTable.js` (anything unlisted is dropped); `actionPolicy.test.mjs` fails if a voice tool has no policy. A dev server on a
  port other than the one in `BETTER_AUTH_URL` rejects non-GET `/api/*` with 403, so gate runs on a private port need
  `BETTER_AUTH_URL=http://localhost:<port>`.
- **`src/styles/`** — GLSL post-process visual styles (CRT, NVG, FLIR/thermal,
  Noir, Snow, anime/retro). One file per style.
- **`src/data/local_data/`** — bundled static datasets (dams, datacenters,
  submarine cables, SF neighborhoods, Natural Earth regions), each with its
  own provenance tracked in `DATA_SOURCES.md`.
- **CCTV camera URL lists never go in git**: the Indonesia pack is a local file in
  `.gev-data/cctv/` (`cctvLocalPack.mjs`); tests use `*.example.test` hosts, docs name
  portals by operator, and `src/cctvUrlLeak.test.mjs` fails on a real stream URL.

### React surfaces (`/login`, `/account`, `/admin`, `/dev`) — the shadcn/ui system

These are a separate product surface from the map: Tailwind + shadcn/ui, light and dark.
Read `docs/CURRENT-STATE.md` → "UI system" before touching them.

- **Where things live.** Tokens `src/ui/tokens.css` (plain CSS, shared with the landing);
  Tailwind entry `src/ui/app.css` (imported **only** from `src/admin/main.jsx` and
  `src/login/main.jsx` — never from the map or the landing); generated shadcn components
  `src/components/ui/` (JSX, `bunx shadcn@latest add …`, the `shadcn` package is **not** a
  dependency; keep their style, re-apply the patches listed in `sidebar.jsx`); product
  patterns `src/components/app/` (AppShell, DataTable, ConfirmDialog, FormField, …);
  theme `src/lib/theme.jsx` + `themeCore.js`; all UI strings `src/copy/en/` (glossary:
  "Kill switch", "Server Log" — the original menu names); route registration `src/admin/routes/features/*.js`.
- **Rules.** Build a page from `components/ui` + `components/app` and Tailwind utilities with
  **token colours only** (`bg-card`, `text-muted-foreground`, never hex, no `!important`).
  **Never edit `style.css` for admin/login UI** — it is the map's stylesheet. New strings go
  in `src/copy/en/`; API errors through `errorMessage()` (never show a code or HTTP status).
  Open dialogs from code with `ConfirmDialog` or pass `useReturnFocus` to `onCloseAutoFocus`.
  A pure `.js` module that node tests import must use relative imports (the `@` alias exists
  only for Vite); `.jsx` is tested through `src/testing/jsxLoader.mjs`.
- **Adding a page.** Create the page component, then register it in the feature file that owns
  it (`pages`), then add its entry to the one menu table in `adminNav.js` (the sidebar list keeps the original
  items, order and paths; no tabs-as-pages, no redirects). Add the
  URL to `scripts/qa-ui/pages.mjs`. `/dev/ui-kit` shows every component.
- **More rules.** `copyLiterals.test.mjs` fails on literal UI text; no HUD ornaments; icons
  from `lucide-react`; one `<h1>` per page via `PageHeader`; status = icon + word, never
  colour alone.
- **Gates.** `bun run qa:contrast` must stay green when touching `tokens.css`; `bun run qa:ui`
  (axe, reflow, console, keyboard probes, build isolation — it fails if the map CSS changes
  or React reaches the map). Run `qa:ui --only <page-id>` for the page you change with your
  own `--port` (default 4461 collides when runs share a machine). JSX is tested through
  `src/testing/jsxLoader.mjs` + `react-dom/server`; pure view-models get their own
  `*.test.mjs`.

### `vite.config.js` — the proxy/secrets boundary

The server plugins are assembled in `src/server/serverPluginAssembly.mjs`, shared
by `vite.config.js` (dev) and the single-file binary (`src/server/standaloneServer.mjs`);
register new proxy routes there, not inline in `vite.config.js`. Server code must
never import `vite` or `vite.config.js` (`src/server/serverImportGraph.test.mjs`
enforces it). Together they register dev-server proxy
middleware for every upstream API that needs CORS bypass, an API key, or
response shaping/caching: OpenSky, CelesTrak, Overpass (OSM), GBFS, CCTV
frame/media fetches, adsb.lol, AISStream (websocket-backed), Re:Earth terrain
heights, TomTom traffic tiles, NASA FIRMS, military-installation context,
regional briefing (place/weather/news), Open-Meteo weather, Launch Library 2,
Radio Browser, and Google (Photorealistic 3D Tiles at `/api/google/3dtiles/*`
in `src/data/googleTilesProxy.mjs`, Geocoding at `/api/google/geocode` in
`src/data/googleGeocodeProxy.mjs`, Places at `/api/google/nearby-places` and
`/api/google/text-search`). It also defines which env vars get exposed to the
client bundle via `import.meta.env.*` — only `CESIUM_ION_TOKEN` is ever
browser-exposed by design; every other key (`GOOGLE_MAPS_API_KEY`,
`OPENAI_API_KEY`, `AISSTREAM_API_KEY`, `TOMTOM_API_KEY`, `FIRMS_MAP_KEY`,
OpenSky credentials) is server-side only, and the browser receives only
same-origin proxy routes (e.g. `/api/live/session` for the GPT-Live SDP exchange) or
same-origin cached responses. For Google the browser gets just the boolean
`import.meta.env.GOOGLE_MAPS_PROXY_AVAILABLE`. The Google tile proxy is the
one deliberate exception to "cache it": Google's Map Tiles policy forbids
storing tiles outside HTTP caching, so it streams with no server-side cache.

When adding any new external data source: add the proxy route here, add the
source allowlist server-side (never trust a client-supplied upstream URL —
see the CCTV/Overpass proxies for the pattern), and cache/rate-limit it the
way the existing proxies do — this app is designed to survive an afternoon of
exploration without torching a free-tier API budget (OpenSky credit
governor, TomTom daily tile budget, disk-cached TLEs, etc.).

### Login, roles and the request guard (`src/auth/`)

Email + password login (Better Auth 1.7.25, **no admin plugin**), required on
every run, also on localhost; Google only for super_admin. Full reference:
`docs/CURRENT-STATE.md` §"Login (email + password, three roles, route gates)";
rationale: `docs/DECISIONS.md` 2026-11-17 "Auth v2"; plan: `plan/auth/`.

- **Routes:** `/` landing (public), `/login`, `/app` (map, `index.html`),
  `/admin/*` (admin+), `/dev/*` (super_admin; same `admin.html` bundle),
  `/account*` (`login.html` bundle). One pure table: `pageRoutes.mjs`; unknown
  paths and non-allowlisted files (`assetAllowlist.mjs`) are 404.
- **Roles:** `user` | `admin` | `super_admin` (`authRoles.mjs`; `homeFor`).
  super_admin = email in `SUPER_ADMIN_EMAILS` AND (Google OR a password set by
  `bun run auth:set-password`). `ADMIN_EMAIL` is gone. User toggles
  `layers`/`ai`/`premium` (`authCapabilities.mjs`); admins hold all.
- **Every `/api/*` route is mounted with `registerApiRoute(server, prefix, gate,
  handler)`** (`apiRouteRegistry.mjs`), gate `layers|ai|premium|open|admin|super`.
  Never `middlewares.use('/api/…')` directly — `apiRoutes.discovery.test.mjs`
  fails, and the guard 404s unregistered paths. New `/api/admin/*` prefixes go
  in `ADMIN_API_PERMISSIONS` (`apiGates.mjs`; unmapped → `super` only). Add a
  new route to the discovery test's gate table.
- **Account management** only through `accountService.mjs` (every method calls
  `authorizeUserAction`, `authHierarchy.mjs`); never call Better Auth's
  `internalAdapter` from a route. Handlers read `req.gevActor` / `requireActor(req, 'admin'|'super')`.
- **`/api/auth/*`** is an exact allowlist (`authEndpointPolicy.mjs`); hooks
  (`authHooks.mjs`) enforce Google-only-for-super_admin, password policy,
  throttle. **Data:** SQLite `.gev-data/auth.db` (`bun:sqlite`/`node:sqlite` —
  keep both working), migrations in `authMigrations.mjs` (`PRAGMA user_version`).
- **Logging:** user ids only (emails masked/hashed), never passwords or tokens.
- **Harnesses:** `bun run test:track` mints a real session for
  `track-harness@example.invalid` (every toggle) via `scripts/authCheckout.mjs`,
  which also points the harness at `/app`; start the server from the same
  checkout/env. The other `scripts/qa-*.mjs` harnesses do not sign in yet.

### Keys and local dev config

No provider key is required to start (the login settings above are) — the
app boots on keyless Esri World Imagery + keyless terrain, with automatic OSM
fallback. Provider keys are runtime upgrades, set by a super_admin in
`/dev` → API Keys (writes to `.env`, or `pinokio/ENVIRONMENT` under the
Pinokio launcher — both made owner-only before a secret is written), or via
`.env` / shell env / macOS Keychain for headless/scripted setups. `bun run doctor` reports what's configured and where, without ever
printing credential values. Full key map and proxy-route ownership: `README.md`
§API Keys, `docs/CURRENT-STATE.md` §Auth + Launch.

### Testing conventions

- `node:test` + `node:assert/strict`, one `*.test.mjs` per source file,
  colocated (not in a separate `__tests__` tree).
- Prefer testing pure helper functions extracted from a layer/UI module over
  testing the stateful module directly (see `src/data/traffic.js` +
  `trafficFeedPresentation`/`deriveTrafficFlowError` for the pattern: the
  layer's `getStats()` is a thin caller over an independently tested pure
  function).
- `TESTING.md` documents a separate manual field-test script for voice/
  tracking scenarios (not part of the automated gates) — useful context if
  touching voice annotation or live-tracking-camera behavior, but not
  something to run for ordinary changes.

## Conventions

- ES modules, 2-space indent, single quotes, semicolons.
- JSDoc on exported/public functions.
- Conventional-commit-style prefixes (`feat:`, `fix:`, `perf:`, `docs:`) are
  appreciated, not required by tooling.
- If a change alters runtime behavior, update `docs/CURRENT-STATE.md` and
  `CHANGELOG.md` in the same change set — state the new behavior in present
  tense, don't append a dated entry. If the change has non-obvious rationale
  (why this value/approach over an alternative), add it to
  `docs/DECISIONS.md` instead, with a short pointer back from the relevant
  `docs/CURRENT-STATE.md` section. If it adds/changes a data source, update
  `DATA_SOURCES.md` with license/attribution — don't bundle
  redistribution-restricted data; fetch it at runtime instead.
- UI language is English: every string a person reads lives in `src/copy/en/` (React surfaces) or the map's own markup, and
  `src/copy/en/englishOnly.test.mjs` fails on Indonesian words. Menu/page names follow `src/copy/en/glossary.js`. The voice
  persona and core-rule text is sent to the model and is the one deliberate exception (it keeps its language).
- Product boundary (enforced in review, not code): this project models
  events/assets/infrastructure/systems (aircraft, vessels, satellites, fires,
  cameras, cities) — not named-person search, face recognition, or
  individual tracking. PRs crossing that line aren't merged.
