# Changelog

This changelog records public product changes. For the authoritative description
of current runtime behavior, see [`docs/CURRENT-STATE.md`](docs/CURRENT-STATE.md).

## [Unreleased]

### Changed

- **Opening a CCTV camera never flips the map.** In 2D the view goes straight down with north up, with no rotation. In 3D it looks along the
  camera's heading, turned 180° when that would put the labels upside-down. The video screen and coverage area still follow the camera's real direction.
- **An open CCTV video screen no longer shows the camera's name label over the picture.** This holds in every state, also while the feed is loading, failed or stalled. Other cameras
  keep their labels, and the camera's own label comes back when the screen closes.
- **The CCTV video screen follows the view mode.** In 2D (top-down) the screen is a flat card facing you, top toward the screen top; in 3D it turns
  to face the map camera heading and stays upright. Switching mode or turning the map eases over about 300 ms. While you calibrate (CAL) the screen
  keeps its calibrated pose. The small camera icons are unchanged.
- **Cockpit CONTACT and LIVE SIGNALS panels have the same width.** The accordion column is one fixed 320 px instead of 260 px that
  widened when LIVE SIGNALS opened.
- **Voice errors are now short and plain.** The error toast says "Voice error / Voice is unavailable right now. Please try again later." (or
  "Microphone permission is blocked..." when the browser denies the mic). Provider names, HTTP codes and upstream messages no longer reach the
  screen; the status code and a short reason code are in the Server Log (`voice.session_failed`).
- **The Visual panel now stays open until you close it.** The small pin icon is replaced by a Close (X) button. The panel no longer
  closes when the pointer leaves it or when you click elsewhere on the map; it closes with the X, Esc, its rail button, or when
  another rail panel opens (which also stops Context stacking over it).
- **Switching Space Missions no longer needs a close first.** Click any dot, including a dimmed one, to jump to that mission. When
  several missions share a launch site, the click opens a small list ("N missions here") to choose from. Hovering a dot shows its
  name and date. The mission panel header has `‹ N of M ›` buttons to step through missions, and a hint line explains the options.

### Fixed

- **Admin user dialogs clear a field's server error when you edit it.** After "This email is reserved..." or "already registered", the red message
  and border under Email now disappear as soon as the address changes (Create user, Edit user); the same holds for the name and password fields.
  A new rejection still shows after Create/Save.
- **The Visual panel's Close (X) button is clearly visible.** The icon uses the panel's text colour (it was dark on dark), with a
  visible border, a hover fill and a focus ring.
- **Searching "benua asia" or "benua afrika" now flies to the continent.** Indonesian continent and ocean names (benua, samudra,
  lautan) are understood, instead of landing on a bank or finding nothing.
- **No camera name card sits on a CCTV cluster pin.** The selected camera's name card is hidden whenever a numbered pin is drawn
  over it (also while the camera is still flying and at low altitude), and clicking a pin no longer leaves its camera selected; the
  pin shows only its number. A single-camera pin and the selected camera outside a pin keep their cards.
- **A CCTV cluster pin is no longer named after one camera.** A pin standing for many cameras shows only its number; hovering
  it shows the count ("108 cameras") and the first camera names. A single-camera pin keeps its camera name.

- **The imagery credit (Google / Cesium) is no longer cut off at the right edge.** The full Cesium logo and the "Data
  attribution" link now sit inside the screen, in the normal map and in Cockpit. The credit line used to be laid out beside
  its box instead of inside it, so only the start of the logo showed; a line wider than its box also runs leftwards.
- **Dams and Datacenters layers no longer fail to load intermittently in dev.** Their data files are now referenced as plain assets
  instead of module imports, so the browser never receives them with an empty MIME type.
- **Invalid emails now show an error.** An address like "name.gmail.com" (no @, no domain dot, spaces) is flagged in red under the
  email field on the admin Create/Edit account dialogs and the sign-in form: on leaving the field and on submit, then live
  while you fix it. The server refuses the same addresses with a field error.

### Added

- **Commonly used passwords are refused.** Creating, resetting or changing a password (admin dialogs, `/account/password`
  and `auth:set-password`) now rejects a password found in a bundled list of the 10,000 most common ones, in any letter
  case and with trailing digits or symbols ("Password2024!"). The password checklist gains a "Not a commonly used
  password" row.

### Changed

- **Cockpit panels are an accordion; the left rail is hidden in Cockpit.** CONTACT and LIVE SIGNALS open directly below
  their card in one right-hand column (one at a time, click again to close). The left shell rail is hidden while in
  Cockpit, so its panels no longer open there; leaving Cockpit brings everything back as it was.
- **Map UI polish.** The View panel icons (Clean view, HUD, Detection, 3D, Bloom, Sharpening) are one icon set
  and centred with their labels. The imagery attribution (Google / Cesium credit) moved left of the corner at full
  opacity with room for the logo and data-attribution link. The Data Layers group heading "Kota" reads "City".
- **Place search needs Premium.** An account without the "Premium map & search" toggle can no longer search places: the
  search boxes are disabled with the reason, voice says search needs Premium instead of flying, and the server refuses
  the search route. Preset cities and curated points of interest still work, and admins are unaffected. This replaces
  the earlier fallback that kept search working on a free map.
- **The show/hide eye button on password fields no longer animates.** It has no transition or press nudge; the focus ring is unchanged.
- **Location search shows a loading spinner.** When a lookup takes longer than about 250 ms, the magnifier in the top-bar
  search turns into a spinner (a static ring with reduced motion) and screen readers hear "Searching…". Quick lookups show
  nothing, and the indicator clears on success, no result, error or a newer search.

### Fixed

- **Action Log table has clear column spacing.** User ids are shortened (full id on hover), Duration is right-aligned in its own column and long arguments wrap inside their cell.
- **Cockpit rail buttons all work.** Camera, Scenes, View and Context now open in Cockpit, in the left lane next to the
  rail (previously only Data Layers and Visual did anything).
- **Imagery credit is visible in Cockpit.** The Google/Cesium attribution is no longer covered by the position readout
  and navigator, which now sit above it.
- **Password checklist is accurate and follows the usual pattern.** In the Create user, Reset password and Change password
  forms, "Different from email and name" no longer shows as met while the password is empty, too short or equal to the
  email. Each rule now has three states: not checked yet (nothing typed), not met (red, with an X) and met (green, with a
  check). The "At most 128 characters" line appears only when the password is too long, and screen readers hear each
  change.

### Changed

- **Cockpit HUD is re-laid out on one grid.** FIRST PERSON is a one-line chip at top-left, RESET and EXIT COCKPIT are a row at
  top-right, and the vision PREVIOUS/CURRENT/NEXT navigator moved to the bottom-right above the position readout. Nothing in
  Cockpit sits under the left rail any more.
- **Cockpit is decluttered.** The top-left mission/summary readout, the bottom-left MGRS and lat/lon block, the bottom-right
  GSD/NIIRS/ALT/SUN/AIS block, the vertical edge texts, the VIEW / RADIO strip and the "ESC EXIT / C SWITCH" hint are gone. CONTACT
  and LIVE SIGNALS are now two toggle cards under RESET / EXIT, one open at a time, instead of edge tabs. Radio and the display
  controls stay in the normal panels.

### Fixed

- **Left menus in Cockpit open at full size.** Data Layers and the other rail panels used to open as a one-line bar and could
  not be used; they now get the whole available height.

### Added

- **Space Missions: clicking a dot opens the mission panel and makes switching easy.** The Context panel opens at once with the
  mission's name, time and orbit, and lists the nearest other missions so you can jump to one with a single click. The map
  cards of the selected mission no longer cover each other.
- **Moving to a new area shows the loading card.** With Traffic already on, flying to an area that has no data yet now shows the
  loading card instead of the small "Updating live data" and "Syncing live traffic flow" chips. Areas already loaded do not show
  it, and the chip stays only for routine syncs of data already on screen.
- **Selecting a space mission keeps the others visible.** The other missions stay on the globe as small faded dots without
  labels or orbits, and the selected mission is highlighted. Press Esc, click empty map, or use "Show all" to clear the
  selection and bring everything back.
- **A loading overlay shows what is loading.** When you turn on a layer (or a saved layer is restored), a dimmed card now appears
  over the map listing each layer that is still loading and for how many seconds, with the wait reason when a layer has one.
  Press "Continue in background" or Esc to drop the dimming; a small corner card stays until loading finishes, so you can see
  data is still arriving (its close button hides it). The side rail, dock and search keep working, so you can also turn the
  slow layer off. After 15 seconds it shrinks to the same corner card. Routine refreshes of layers that are already on do not
  show it.
- **CCTV is readable from high up.** Above about 4.5 km the ~3,100 camera icons and their overlapping labels are replaced by one
  pin per toll corridor or city. Pins that would touch merge into one. Hover a pin for its name and first camera names; click it
  to fly into that area, where the individual cameras appear. The selected camera stays visible at any height, and the camera
  list, search and counts are unchanged.

### Fixed

- **Style panel icons are readable.** The Celestial, Clean view, Scope, 3D and Bloom icons no longer blend into the dark card; they use the panel text colour, and the accent colour when on.
- **Clicking a submarine cable or landing point now centres what you clicked.** The camera used to fly to the average of the
  cable's points and stop about 5 km short of the target. It now looks at the exact spot you clicked on a cable (or the landing
  point itself), and cables that cross the date line no longer pull the label to the wrong side of the world.
- **Side panels no longer stack on top of each other.** The style and Map Source tray now closes whichever panel was open (and
  the other way round), and opening Context replaces Layer data. Only one panel from the left rail is open at a time.
- **Picking a visual style no longer pops open the View panel** over the Map Source tray. Open View from the rail to adjust the
  style's sliders.
- **Searching for an island, sea, province, lake or mountain no longer drops you into an unreadable close-up.** The camera now
  flies to a height that fits the whole place: Sulawesi, Java or Flores from about 1,500 km, a province from about 1,000 km,
  Lake Toba from 40 km, Mount Everest from 12 km. Countries with far-away territories (New Zealand, Norway, France, the United
  States) no longer show the whole planet. Provinces such as Sulawesi Selatan or Jawa Barat are no longer squeezed into a
  40 km box.
- **Asking the voice agent for a big place keeps your overview.** "Show me Sulawesi" (or Kalimantan, Papua, New Zealand, Japan)
  is no longer thrown out because the agent's idea of the centre is far from the map's, and an overview is never a 250 m
  close-up.
- **Arriving over mountains no longer ends inside the hill.** A search or voice flight keeps the camera at least 200 m above the
  ground, using the terrain height where the map gives none.

### Removed

- **Duplicate Radio button in the Context header.** The small radio button next to the CONTEXT title opened the Radio panel a
  second time. The RADIO section at the bottom of the Context panel is now the only entry.

### Changed

- **Cockpit docks start closed and open one at a time.** The contact panel and the briefing stream are collapsed on entry; opening one closes the other, and the contact panel clears the left rail.
- **CCTV pins now group nearby cameras at every height.** Cameras close together on screen merge into one numbered pin whenever
  more than about 80 cameras are in view, not only above 4.5 km. Clicking a pin flies to a height where it splits into smaller
  numbered pins (their counts add up to the pin you clicked), and individual camera icons appear once few cameras are in view
  or you are below about 1.5 km. A click always gets closer, so you no longer land on a crowd of hidden cameras.

- **Searching a country, province or island flies to its capital or main city.** "Jawa Timur" now lands on Surabaya, "Sulawesi
  Selatan" on Makassar, "New Zealand" on Wellington and "Sulawesi" on Makassar, instead of the middle of the area, which was
  often sea or mountains. The height of the view is unchanged. Places without a clear main city (for example Kalimantan) and
  places the list does not cover keep the old centre. Voice searches behave the same way.
- **Data Layers shows each layer's source and freshness all the time.** The line under the status (for example
  "CelesTrak · 6m ago") no longer waits for the pointer; it is visible in List and in Grid, where it is cut with an
  ellipsis and the full text shows on hover. In Grid the count and the switch now sit in a footer at the bottom of every
  tile, so the tiles line up whatever the length of their names.
- **The small "Loading live data" pill at the top is gone.** The loading overlay shows the same information, including the
  "queued at the OSM map server" wait note, so the pill and the second queue pill under it were removed. Refreshes still show
  "Updating live data".
- **The Data Layers panel is twice as wide.** It is 560 px (it was 280 px) in both List and Grid, so layer names no longer
  wrap to three lines or get cut off, and Grid shows three columns. On narrow screens it behaves as before. The header no
  longer lets "DATA LAYERS" run into the "N active" pill: the title or the pill is shortened instead, and the close button
  stays in place.
- **CCTV groups appear as pins with a camera icon and a count.** The group markers are now blue map pins with a white camera
  glyph and the number of cameras on the pin ("7", "1.2k"); busier groups get bigger pins. Only the largest few show their name
  beside the pin, and only when there is room; hover any pin for its name. The floating thumbnail cards stay hidden while the
  pins show and return as you zoom in.

### Fixed

- **Searching a place finds the place, not a namesake near you.** From a Bali view, "Lombok" used to fly to a street called
  Jalan Pulau Lombok, "Mentawai" to an art shop, "Nusa Penida" to a ferry terminal, "Monas" to a noodle cafe and "Zürich" to
  an insurance office. Search now prefers the place whose name is what you typed (ignoring case, accents and words like
  "pulau", "kota" or "island"), so islands, regions and countries win over a street or shop of the same name. "Papua" finds
  the Indonesian province, "Scandinavia" the region, and "the New Zealand" or "New Zealand country" the country. When two
  places share the name, the one in view still wins.
- **A failed search no longer says "Location not found".** If the search service is down, busy or unreachable, the search box
  now says "Search failed. Try again." and keeps "Location not found" for places that really are not there.
- **Search results are labelled in English.** Place names come back as "Russia" and "China" instead of "Россия" and "中国".
- **The 2D/3D switch no longer covers the top-right buttons.** With the Admin and Sign out buttons shown, the switch used to
  sit on top of the reset button; it now moves left to make room for however many buttons there are.
- **The loading overlay shows every time a layer waits for data.** It used to appear only the first time a layer was turned
  on; switching a layer off and on again showed nothing. It also now sits in front of the layers menu and every other panel
  instead of hiding behind them.
- **CCTV labels no longer overlap.** Over a dense stretch of cameras (a toll corridor, for example) the text callouts used to pile
  on top of each other. Now a label that would cover another one is left out; its camera marker stays and can still be hovered or
  clicked, and camera counts and lists are unchanged. Zoom in and more labels fit. Other layers are not affected.

- **CCTV shows up in seconds instead of minutes.** Turning on CCTV now clears the loading chip as soon as the cameras in view are
  placed (a few seconds), instead of waiting until all ~3,100 cameras worldwide were placed (about 100 seconds). The rest keep
  loading in the background, nearest first, and whatever you fly to next is placed first. Camera floor heights are looked up in a
  handful of batched requests instead of ~1,500 single ones. After a restart the camera list is served at once from a local copy
  (`.gev-cache/cctv-catalog.json`, owner-only) while it refreshes in the background, and a slow or unreachable camera feed
  (Caltrans, Austin, TfL) no longer holds up the list: it gets 3 seconds and is skipped for a while after it fails.

- **Voice navigation goes where you asked.** Asking the voice assistant for a place that is not a preset city (for example Singaraja
  or Buleleng in Bali) no longer flies to the nearest preset (Denpasar); the camera goes to the place you named. A preset city you ask
  for by name frames the whole city again instead of a 1 km close-up: a camera distance is used only when you say a height or distance.
- **A town or region you ask for by voice is shown whole.** "Take me to Singaraja" now frames the whole town instead of a 250 m
  close-up of one point; landmarks still get the close view. If the place lookup fails or finds a different place far away, the
  assistant's own coordinates are used.
- **Search no longer jumps to a shop with the same name.** When a searched place is far from where you are looking, a nearby result
  replaces it only if it is really that place or a landmark of that name (for example "the Capitol" while viewing Austin), never a
  shop, hotel or street that happens to carry the name.

### Changed

- **"Open map" and the area switch are in the side menu.** In the admin and developer areas, "Open map" and the link to the other
  area (super admins only) now sit in their own "Switch to" group below the menu instead of inside the account menu, which keeps
  your email, role and "Sign out". They also work in the icon-only sidebar and the mobile menu.
- **The first-launch dialog has a close button.** A visible X at its top-right closes it exactly like Esc does.
- **Data Layers can show as a grid.** A List / Grid switch next to the "N active" pill lays the layers out as compact tiles
  (icon, name, status and the on/off switch); your choice is remembered. List stays the default.
- **The map appears sooner; 3D tiles load in after.** The loading screen lifts as soon as the base map is drawn instead of
  waiting for Google Photorealistic 3D Tiles. Google 3D loads in the background; picking it before it is ready waits for it.
- **Sign out asks first.** Every "Sign out" (landing, map, account page and the admin and developer menu) now opens a "Sign out?"
  confirmation with Cancel and Sign out. Cancel, Esc or a click outside keeps you signed in and returns you to where you were.
- **Landing profile menu.** Signed-in visitors no longer see a "Developer Console" (or similar) button in the landing header. A profile
  avatar opens a menu with Open map, Admin Panel, Developer Console (by role), Account and Sign out. The hero shows a single
  "Open map" button for every role. The admin and developer sidebar menu and the account page show the Google profile photo when the
  account has one, and initials otherwise.

### Added

- **A way to the developer login from the login page.** When Google sign-in is set up, the login page has a "Developer login"
  link under the form (it opens `/login?next=/dev`, where the Google button shows), and "Standard login" takes you back.

- **Action Log shows how a destination was chosen.** Voice "fly to" and location-search records now include which path decided the
  destination (preset city, coordinates, curated landmark, geocoder or nearby-place recovery) and why.
- **Google profile photo through our own server.** An account that signed in with Google now gets its photo from `GET /api/me/avatar` (and `/api/me` reports `avatarUrl`), so the browser never contacts Google. Only your own photo is served, from Google's photo hosts, at most 512 KB, cached for a day; accounts without one keep initials.
- **Action Log.** A super_admin can now see what happened in a session and in what order: `/dev` → Server Log → Action Log lists
  every voice tool call (with the camera position it ended on), search, layer, style, basemap, tracking, selection, scene, CCTV and
  share action, plus sign-ins, sign-outs and admin audits. Filter by feature, action, outcome, user, page load (tab) and time, and open a
  row to see its details. Place queries are kept but numbers of 3 or more digits are hidden, and emails, tokens, voice transcripts and
  labels are never recorded. Records are kept 14 days in `.gev-cache/action-log.jsonl` (`GEV_ACTION_LOG=off` turns it off,
  `GEV_ACTION_LOG_MAX_MB` and `GEV_ACTION_LOG_RETENTION_DAYS` tune it). A camera that comes to rest upside down is flagged in both logs.
- **Single-file binaries.** `bun run build:binary` builds one self-contained `eagleeye` executable per platform (macOS Intel, Linux x64 and
  macOS Apple Silicon; `--target darwin-x64|linux-x64|darwin-arm64` builds just one) into `dist-bin/<target>/eagleeye`, with a
  `SHA256SUMS` file. The map and its certificates are inside the file; keys and data stay in the `.env`, `.gev-data/` and `.gev-cache/` next to
  it (`--root <dir>` or `GEV_HOME` points elsewhere). It listens on `127.0.0.1:4173` unless `--host`, `--port`, `HOST` or `PORT` say otherwise.
  The build fails, naming the variable, if a configured key value would end up in the client or the binary. Steps and flags are in
  `docs/CURRENT-STATE.md` ("Single-file binary").
- **`bun run smoke:binary`** starts a built binary in a throwaway folder and checks the pages, sign-in, caching, compression and shutdown
  (`--docker` runs the Linux binary in a container, `--online` adds upstream routes).

### Changed

- **Saving API keys no longer restarts the server in the single-file binary.** The API Keys and AI Provider pages show "Keys applied"
  instead of "Server is restarting"; the new keys work at once, and a changed Cesium ion token reaches the map on its next page load.
  Under `bun run dev` the page still says "Server is restarting".
- **`.env` files are read the same way everywhere.** The API Keys store and the binary read them with a parser that matches the dev server's (dotenv), so a
  line such as `KEY: value`, a quoted value with a trailing comment or a Windows line ending means the same in each.
- **CCTV cameras behind an incomplete certificate chain also load on Bun** (the binary's runtime); before, only Node trusted the bundled
  intermediate certificates.
- **Bun is now the package manager and script runner; Node remains the runtime.** Install with `bun install` (the lockfile is
  `bun.lock`; `package-lock.json` is gone) and run every command as `bun run …` — `bun run dev`, `bun run doctor`,
  `bun run test`, `bun run build`. The app, its scripts and its tests still run on Node 24.14+/26, so nothing changes at
  runtime; dependency versions are identical to before. `bun run doctor` now checks for Bun instead of npm and says how to
  install it when it is missing. The Pinokio one-click install uses Bun as well: Pinokio provides it, and the install needs
  Bun 1.4.0 or newer — with an older Pinokio it stops with a message naming the Bun it found and asking you to update Pinokio.
- **The Indonesian CCTV camera list is a local file, not part of the repository.** Put your copy at
  `.gev-data/cctv/indonesia_unofficial.json` (same format as before; or point `CCTV_INDONESIA_UNOFFICIAL_FILE` at it) and the
  Indonesian cameras appear as before. Without it the app starts normally and the CCTV layer shows the other cities;
  `npm run doctor` says whether the pack is installed. Lists of camera stream URLs were removed from the repository, and the
  docs now name each camera portal by operator instead of by address.
- **Simpler theme switch on the landing page.** The header offers just Light and Dark icons (the System button is gone); the
  first visit still follows the device setting, and your pick is remembered. The hero (headline, Sign in button and globe) sits
  higher, so it is fully visible on a laptop screen without scrolling.
- **Test connection is visible again for every API key.** Each key that is set has a "Test connection" button next to "Change key"
  (API Keys, its mobile cards, and the OpenAI key card on AI Provider); the result shows right in the "Last connection test" cell.
  The "Sources" column (".env", "Keychain or shell") is gone from the API-key screens.
- **Cleaner admin chrome.** The collapsed sidebar shows only the logo (no leftover bit of the brand name). The theme menu in the
  header offers just Light and Dark (the first visit still follows the device setting), and the duplicate theme item is gone from
  the account menu.
- **The OpenAI key is managed on AI Provider**, not in API Keys: the card there has Change key / Add key, test and delete. API
  Keys now lists only the other providers. The Voice and Model backend selects show the value in use (for example
  "marin (default)") instead of a generic "Default", with a "Use default" item to clear an override.
- **The whole interface is now in English.** The map console, the public landing page, the login and account pages, the
  `/admin` and `/dev` consoles, error messages, tooltips and screen-reader labels were Indonesian; they now read in English.
  Menu and page names are Overview, Users, Login Log, Audit, Kill switch, Usage, API Keys, AI Configuration (General, AI Provider,
  Persona, Usage & Cost), Server Log and System Health, and the buttons are "Sign in" / "Sign out". Times and numbers follow
  English formatting ("5 min ago", "1,000"). The voice assistant's persona rules are unchanged and still shown in their
  original language.
- **The landing hero is now a slowly rotating dot-matrix globe**, with thin arcs between cities and pulsing markers. It follows the
  light/dark theme and stays still when the device asks for reduced motion. The "Data layers" legend card is gone.

### Fixed

- **The map no longer ends up upside-down after the app moves the camera.** Flying somewhere by voice, search or the Locations
  menu, switching 2D/3D, or clicking a vessel or fire used to be able to land facing south (for example "fly to Surabaya" put
  Madura below the city and every map label upside-down). The camera now always lands facing somewhere between east and west
  through north; a landmark that was framed from the north side is shown from the south side instead, still centred. Turning
  the map yourself, a voice "rotate"/"orbit", the cockpit, aircraft follow and the CCTV view still point wherever they point.

### Added

- **Password sementara tampil sekali** dan harus dikonfirmasi sudah disalin sebelum dialog bisa ditutup; tombol "Salin pesan"
  menyiapkan pesan siap kirim.
- **Log Login dan Audit bisa difilter** menurut rentang waktu (24 jam, 7 hari, 30 hari), hasil, dan akun; menu baris pengguna
  langsung menuju catatan akun itu.
- **Peringatan perubahan belum disimpan** di pengaturan Umum, Persona, dan Penyedia AI; **konfirmasi** sebelum "Keluar dari
  perangkat lain"; syarat password tampil langsung saat mengetik.
- **Beranda publik di `/`.** Halaman perkenalan EagleEye View dalam Bahasa Indonesia: data yang bisa dilihat,
  kendali suara, gaya visual dan scene, sumber data beserta lisensinya, serta batasan produk (bukan pelacakan
  orang, pencarian nama, atau pengenalan wajah). Tombolnya mengikuti sesi: **Masuk** bila belum login, atau
  langsung ke Konsol, Panel Admin, Developer Console, atau Ganti Password sesuai akun, plus **Keluar**. Link
  share lama (`/#lat=…&lon=…`) dan `/?welcome=` / `/?trafficDebug=` otomatis diteruskan ke peta di `/app`.
- **Login email + password untuk peta, /admin dan /dev.** Semua halaman kecuali beranda publik (`/`) dan
  `/login`, serta semua layanan `/api/*`, butuh akun yang sudah masuk — juga di komputer sendiri. Tidak ada
  pendaftaran mandiri: admin membuat akun, mengaktifkan/menonaktifkan, mengganti password, dan menghapus.
  Akun yang dinonaktifkan langsung keluar dari semua perangkat. Sesi berlaku 3 hari dan diperpanjang saat
  dipakai. "Lupa password?" → hubungi admin.
- **Tiga role dengan area sendiri.** `user` → peta di `/app`; `admin` → `/admin` (kelola akun user);
  `super_admin` → `/dev` (sistem: API key, konfigurasi AI, Server Log, kesehatan sistem) — satu konsol
  dengan dua menu. Membuka area lain mengarahkan ke area sendiri. `super_admin` hanya dari
  `SUPER_ADMIN_EMAILS` dan masuk lewat **Google** (tombol muncul bila datang dari `/dev`) atau password
  darurat `npm run auth:set-password -- --email …`.
- **Izin per user: Layer data, Voice & AI, Peta premium & search.** Layanan yang tidak diizinkan dijawab
  "Fitur belum diaktifkan admin" oleh server. Akun baru: Layer data dan Voice & AI aktif, Peta premium
  mati. Admin dan super admin selalu mendapat semuanya.
- **Peta mengikuti izin akun.** Fitur yang belum diizinkan tampil terkunci (ikon gembok, tooltip "Belum
  diizinkan admin"), bukan tombol mati: tanpa Layer data semua layer tidak bisa dinyalakan (termasuk gempa
  USGS dan data bawaan); tanpa Voice & AI mikrofon terkunci dan ringkasan AI di HUD tidak meminta ke server;
  tanpa Peta premium hanya peta dasar tanpa kunci, pencarian memakai Nominatim, dan layer instalasi militer
  tanpa kandidat Google Places. Satu banner "Beberapa fitur belum diaktifkan admin" menyebut fitur yang
  mati dan bisa ditutup (sekali per sesi). Bila izin dicabut atau fitur dimatikan developer saat peta
  terbuka, fitur itu langsung dikunci dengan satu pemberitahuan — tanpa permintaan berulang ke server.
- **Sesi suara maksimal 30 menit** per sesi, juga bila batas durasi di AI Configuration lebih panjang atau mati.
- **Perlindungan login.** Setelah 5 password salah, akun (juga email yang tidak terdaftar) harus menunggu
  1, 2, 4, 8 hingga maksimal 15 menit — hilang sendiri, atau `npm run auth:unlock -- --email …`. Pesan
  gagal selalu "Email atau password salah". Setiap percobaan masuk dan setiap tindakan admin tercatat
  (log login dan audit).
- **Halaman login yang lebih jelas.** Tombol tampilkan/sembunyikan password, status memproses, dan pesan
  Bahasa Indonesia untuk setiap hasil (password salah, akun dinonaktifkan, akun Google, sesi berakhir,
  login belum dikonfigurasi). Link berbagi peta (`/app#…`) tetap utuh setelah harus login dulu.
- **Halaman akun (`/account`).** Ubah nama tampilan, ganti password, "Keluar dari perangkat lain", dan
  keluar. Password yang diatur admin wajib diganti di `/account/password` sebelum memakai aplikasi;
  setelah berhasil langsung diarahkan ke area masing-masing. Akun Google tidak punya bagian password.
- **Super admin yang dibuat lewat CLI bisa menambahkan Google** cukup dengan masuk lewat Google sekali.
  Akun lain dengan email yang sama (password dari admin) tetap ditolak.
- **Kelola akun di /admin dan /dev.** Halaman Pengguna (cari, filter, halaman) untuk membuat akun,
  mengubah nama/email/izin fitur, menonaktifkan, reset password, mengeluarkan dari semua perangkat dan
  menghapus (ketik email untuk konfirmasi). Password sementara tampil sekali dengan tombol "Salin pesan"
  berisi alamat login, email dan password untuk dikirim ke pemilik akun. Di `/dev` super admin juga
  bisa menjadikan pengguna admin atau sebaliknya (konfirmasi dengan password sendiri). Ringkasan
  menampilkan jumlah akun aktif/nonaktif/ter-throttle dan login 24 jam; Log Login dan Audit bisa
  difilter per akun. Admin hanya melihat akun pengguna, bukan admin lain.
- Pengaturan `.env`: `BETTER_AUTH_SECRET` dan `SUPER_ADMIN_EMAILS` wajib; opsional `GOOGLE_CLIENT_ID`/
  `GOOGLE_CLIENT_SECRET` (khusus super admin), `BETTER_AUTH_URL`, `AUTH_TRUSTED_PROXIES`,
  `AUTH_DATABASE_FILE` (default `.gev-data/auth.db`). `npm run auth:migrate` menyiapkan/memutakhirkan
  database login secara manual (server juga melakukannya saat start).

- **Server Log** di /admin kini menampilkan error dari seluruh sistem, lengkap dengan lokasi dan
  penyebabnya:
  - Setiap peringatan/error dari server (misalnya data satelit, kebakaran, lalu lintas, CCTV, atau Overpass
    gagal diambil) tercatat dengan nama komponen dan file:baris asalnya.
  - Setiap jawaban gagal (5xx) atau kena batas (429) dari layanan `/api/*` langsung tercatat per route,
    tidak lagi menunggu tiga kali gagal berturut-turut.
  - Layer data yang berubah menjadi "Terganggu" di browser pengguna (sumber tidak tersedia, data usang,
    sumber cadangan, gagal diaktifkan) dilaporkan dengan nama layer dan alasannya, begitu pula saat
    pulih kembali. Sumber baru di filter: **Layer data** dan **Server (console)**.

- **Kill switch di /dev.** Super admin bisa mematikan *Layer data*, *Voice & AI*, atau *Peta premium & search*
  untuk SEMUA akun sekaligus — termasuk super admin sendiri — misalnya saat biaya melonjak. Berlaku dalam
  ≤2 detik dan tetap mati setelah server restart. Perlu alasan dan konfirmasi password; tiap perubahan
  tercatat di audit. Sesi voice yang sedang berjalan tidak diputus.
- **Ringkasan sistem di /dev**: versi, runtime, uptime, status login dan Google sign-in, ada/tidaknya API
  key per provider (tanpa nilai), status kill switch, jumlah error Server Log 24 jam, dan peringatan doctor.
- **Pemakaian & budget di /dev**: kredit OpenSky (dan TTL cache governor), budget tile TomTom harian, serta
  menit dan estimasi biaya voice OpenAI hari ini dan 7 hari — dalam satu halaman, dengan keterangan bila
  key belum diisi.
- **`npm run doctor` memeriksa kesiapan login** tanpa menampilkan nilai rahasia: secret, `SUPER_ADMIN_EMAILS`,
  email super admin mana yang benar-benar bisa masuk, entri `role.reconcile.blocked`, dan peringatan bila
  server terbuka ke publik (`HOST=0.0.0.0` / `BETTER_AUTH_URL` publik) sementara admin hanya memakai password.

### Changed

- **Tampilan baru untuk login, akun, `/admin`, `/dev`, dan beranda.** Mengikuti standar shadcn/ui dengan tema terang dan gelap
  (ikut pengaturan perangkat, bisa diganti kapan saja), nyaman di ponsel, dan bisa dioperasikan penuh dengan keyboard. Peta tidak
  berubah.
- **Teks antarmuka seragam.** Semua teks Bahasa Indonesia dengan istilah yang konsisten (aktif/nonaktif untuk akun dan pengaturan,
  menyala/dimatikan untuk Kill switch); kode galat dan status HTTP tidak lagi tampil mentah.
- **Tampilan baru untuk `/admin` dan `/dev`, terang dan gelap.** Menu samping yang bisa dilipat (di HP jadi
  panel geser berisi semua menu), breadcrumb, tautan "Lewati ke konten", dan menu akun berisi tema
  (Terang / Gelap / Sistem), "Buka peta", pindah area, dan "Keluar". Pilihan tema tersimpan dan dipakai
  bersama oleh halaman login, admin, dan beranda tanpa kedip saat dibuka. Font Geist dimuat dari server
  sendiri, tanpa permintaan ke pihak ketiga. Isi tiap halaman masih tampilan lama; dirombak bertahap.
- **Menu samping `/admin` dan `/dev` tetap seperti semula.** Hanya tampilannya yang baru; daftar menu, urutan, pengelompokan
  (Konfigurasi AI dan Server Log), nama (Kill switch, Server Log, Audit Log, Kesehatan Sistem, Pemakaian, Pemakaian & Biaya) dan alamat
  halaman sama seperti sebelum perombakan tampilan.
- **Semua layanan data (`/api/*`) kini menolak permintaan tanpa login** (`401`), dari akun yang menunggu
  persetujuan atau diblokir (`403`). Halaman `/admin` hanya untuk admin aktif; pengelolaan API key hanya
  untuk super admin (admin tetap bisa memilih model dan suara di Penyedia AI). Audit Log mencatat id
  pengguna yang melakukan perubahan.
- Login admin lama (`/api/admin/auth/*`, cookie khusus admin) diganti login bersama. `ADMIN_EMAIL` dan
  `ADMIN_SESSION_SECRET` masih dibaca sebagai cadangan; admin perlu masuk ulang sekali.
- **Key Google Maps kini tidak lagi dikirim ke browser.** Tile 3D Google (Photorealistic 3D) diambil lewat
  server aplikasi (`/api/google/3dtiles`), dan pencarian alamat Google (mode `GEOCODE_PROVIDER=google`,
  penanda peta lewat suara, konteks lokasi suara) lewat `/api/google/geocode`; server yang menambahkan key.
  Key tidak lagi terlihat di devtools atau di hasil `npm run build`. Atribusi Google kini selalu tampil di
  layar saat Google 3D aktif. Jika key Anda dibatasi dengan **HTTP referrer**, ganti pembatasannya ke
  pembatasan API (dan IP server bila di-hosting), karena permintaan kini datang dari server.
- Tile Google 3D lewat jalur langsung kini benar-benar memakai pengaturan detail yang lebih hemat GPU
  (`maximumScreenSpaceError` 24) yang sebelumnya tidak terpakai.
- Menu di rail kiri kini satu-satu: membuka Layer data, Kamera, Skenario, Tampilan, atau Konteks menutup
  menu lain yang sedang terbuka, jadi panel tidak lagi menumpuk di atas peta.
- Panel **Kamera** (CCTV) kini hanya terbuka saat ikon kamera di rail kiri diklik. Memilih atau
  berganti kamera CCTV di peta tidak lagi membuka panel itu dengan sendirinya.
- Peta default saat aplikasi dibuka kini **Bing (Aerial with Labels)** — citra satelit dengan nama tempat —
  bila `CESIUM_ION_TOKEN` terpasang. Tanpa token, atau bila Bing gagal dimuat, peta tetap Esri Satellite
  seperti sebelumnya, jadi aplikasi tetap bisa dibuka tanpa key.
- **Lalu lintas** di Denpasar–Badung, Kupang, dan Labuan Bajo bisa disiapkan lebih dulu di server dengan
  `node scripts/warm-overpass-cache.mjs --regions denpasar-badung,kupang,labuan-bajo`, sehingga saat peta
  dibuka di sana data jalan langsung tampil dari cache, tanpa menunggu server OSM. Data jalan kini juga
  dikirim terkompresi (±5× lebih kecil), dan jawaban error dari server OSM tidak lagi tersimpan sebagai
  data jalan.
- **Sepeda Bersama** kini juga mencakup Montréal, Ciudad de México, Oslo, Bergen, Berlin, Wina, Lyon, dan
  Tokyo (sebelumnya hanya kota di AS). Lima feed AS yang sudah mati (Fort Lauderdale, Tucson, Fort Worth,
  Buffalo, Columbus) dihapus. Bila tidak ada stasiun yang tampil, baris layer kini menjelaskan sebabnya:
  "Perbesar peta (di bawah ±48 km)…" atau "Tidak ada sistem sepeda bersama di area ini — terdekat: Tokyo,
  ±5.800 km".
- **Misi Antariksa** tidak lagi menyalakan layer **Satelit**. Tombol Satelit kini tetap sesuai pilihan Anda
  (sebelumnya ikut ON tapi titiknya tidak tampil). Mematikan Satelit tidak lagi mengakhiri Misi Antariksa,
  dan Satelit yang Anda nyalakan sendiri selama misi tetap menyala setelah misi selesai. Orbit misi tetap
  dicocokkan dari data orbit CelesTrak yang diambil misi itu sendiri.

### Fixed

- Tabel Pengguna kini terpakai di ponsel (tampil sebagai kartu), menu baris bisa dibuka dengan keyboard, dan fokus kembali ke
  tempat semula setelah dialog ditutup.
- Banner akun di peta tidak lagi menutup kotak pencarian di ponsel.
- Tab tidak lagi muncul di atas judul halaman.
- Masuk lewat Google dengan email yang tidak terdaftar tidak lagi membuat server login macet untuk semua
  orang (permintaan sebelumnya menggantung dan mengunci database login).
- **Keamanan:** server aplikasi tidak lagi menyajikan file data internal ke siapa pun yang membuka URL-nya
  langsung. Audit trail admin, Server Log, pengaturan & pemakaian suara, transkrip percakapan suara
  (`.gev-cache/`, `.gev-logs/`), database login (`.gev-data/`, `data/auth.db`), log pm2 (`logs/`), serta file
  `*.db`/`*.sqlite`/`*.jsonl`/`*.log` kini dijawab 403. Endpoint `/__open-in-editor` bawaan Vite juga dimatikan.
  Bila instance Anda pernah terbuka ke internet, anggap isi file-file tersebut sudah bocor.
- Pencarian nama kota kini menuju kota yang dimaksud, bukan tempat kecil bernama sama di dekat tampilan. Contoh:
  "kupang" dari tampilan Jakarta atau Lampung kini menuju Kota Kupang (NTT), bukan jalan TLK Kupang atau
  kelurahan Kupang Kota. Nama jalan dan landmark tetap memilih yang ada di layar. Pencarian jalan/landmark
  bisa ±1 detik lebih lama karena ada pengecekan tambahan.
- Kotak **Cari lokasi** di bilah atas kini kosong kembali begitu kamera sampai di lokasi yang dicari
  (sebelumnya teks pencarian tetap tertinggal). Bila lokasi tidak ditemukan, teksnya tetap ada supaya
  bisa diperbaiki.
- Tombol layer di panel **Layer Data** kini langsung ON begitu diklik, walau layer masih "Memuat"
  (sebelumnya tetap OFF dan tidak bisa diklik sampai selesai memuat). Klik lagi selama memuat
  membatalkan layer tersebut. Berlaku untuk semua layer.
- Tombol **2D / 3D** kini mengikuti posisi kamera. Setelah pindah lokasi yang membuat kamera menghadap
  lurus ke bawah, tombol menunjukkan 2D, dan satu klik 3D langsung memiringkan kamera (sebelumnya tetap
  menyala 3D sehingga harus klik 2D lalu 3D).
- **Lalu lintas**: saat peta digeser sementara server OSM lambat, permintaan untuk area yang sudah
  ditinggalkan kini dibatalkan, sehingga area yang sedang dilihat tidak lagi menunggu di belakangnya
  dan jauh lebih jarang mendapat "Overpass proxy busy" (HTTP 503).
- **Titik Api (NASA FIRMS)** tidak lagi tampil "Live" dengan peta kosong saat pengambilan data dari NASA
  gagal. Sebelumnya, bila dua satelit utama gagal dan satelit ketiga sedang tanpa data, hasil kosong
  disimpan sebagai data baru selama 30 menit. Kini titik api terakhir tetap ditampilkan (ditandai usang),
  layer berstatus "Terganggu" bila sebagian sumber gagal, dan alasan tiap sumber tercatat di Server Log.
- **Misi Antariksa** dan **Satelit** kini aktif tanpa menunggu server CelesTrak / Launch Library. Data yang
  sudah tersimpan langsung dipakai dan diperbarui di latar belakang; sebelumnya setiap 15 menit (data
  peluncuran) dan 6 jam (data orbit) aktivasi tertahan 6–20 detik menunggu server tersebut.
- **Instalasi Militer** (dan data jalan lalu lintas) tidak lagi gagal seketika dengan "sumber tidak tersedia"
  saat peta digeser. Server Overpass hanya melayani 2 permintaan bersamaan per server; aplikasi dulu mengirim
  lebih banyak sehingga sisanya langsung ditolak. Kini permintaan antre, permintaan untuk area yang sudah
  ditinggalkan dibatalkan, dan bila Overpass tetap gagal, Server Log mencatat alasannya per mirror
  (mis. "overpass-api.de: HTTP 502; lz4.overpass-api.de: tidak menjawab dalam 34 dtk").
- Mengaktifkan **Instalasi Militer** saat globe masih terlihat jauh tidak lagi langsung memunculkan
  "MUAT GAGAL". Saat tampilan terlalu lebar, layer memang hanya meminta Anda memperbesar peta; petunjuk itu
  kini tertulis di baris layer ("Data statis · Perbesar untuk memuat…") tanpa dianggap kegagalan. Kegagalan sungguhan (server tidak tersedia) tetap
  diberitahukan.
- Layer Kapal (AIS) kini memuat kapal di server yang diakses lewat domain publik. Sebelumnya data kapal
  (±2,8 MB) dikirim tanpa kompresi dan butuh lebih dari 10 detik, sehingga layer selalu tampil
  "Terganggu · sumber tidak tersedia" meskipun Test Koneksi berhasil. Data kini dikompres dan batas
  waktunya 20 detik; bila tetap habis waktu, alasannya tertulis jelas ("waktu habis memuat AIS live").
- Panel Gaya Visual (dan Lokasi) yang dibuka lewat perintah suara atau tautan bagikan tidak lagi menutup
  sendiri sesaat kemudian bila panel itu baru saja ditutup dengan fokus masih di dalamnya.
- Titik lalu lintas di peta Esri/OSM kini menempel di jalannya, termasuk di jalan permukiman yang sempit.
  Sebelumnya tinggi titik diperkirakan per petak ±111 m dan sering ikut tinggi atap atau pohon, sehingga
  saat kamera miring titiknya tampak jatuh di atas rumah di samping jalan.

- Panel Konteks tidak lagi lompat ke atas setiap kali tombol Radio diklik (Putar/Jeda, Berikutnya,
  Sebelumnya, Berhenti, Volume). Posisi gulir panel kini tetap di tempatnya.
- Memilih **Tag Stasiun** di panel Radio kini benar-benar mengganti stasiun: dipilih stasiun terdekat di
  tag itu (bukan yang sedang aktif bila tag punya pilihan lain). Kalau radio sedang memutar, stasiun baru
  langsung diputar; kalau sedang berhenti atau dijeda, hanya pilihannya yang berganti.
- Data jalan yang sudah tersimpan di disk kini benar-benar disimpan 60 hari seperti seharusnya. Sebelumnya
  aturan itu tidak pernah berlaku sehingga data jalan kedaluwarsa setelah 7 hari dan harus diambil ulang dari
  server OSM.
- Data jalan lalu lintas kini lebih sering diambil dari cache saat kembali ke area yang sama dari ketinggian
  rendah. Sebelumnya ukuran area permintaan berubah sedikit setiap kali kamera bergerak, sehingga cache
  hampir selalu meleset dan harus menunggu server OSM lagi.
- Titik lalu lintas kini tetap di jalannya saat peta digeser. Sebelumnya jalan yang data ketinggiannya belum
  siap digambar di ketinggian 0 m (ratusan meter di bawah permukaan di Jawa Tengah), sehingga titiknya
  terlihat bergeser dari jalan saat kamera bergerak.

### Changed

- Tombol suara kini bergaya neon: mik di dalam cincin biru bercahaya. Saat menghubungkan, busur terang
  berputar di sekeliling cincin; saat sesi suara aktif, gelombang muncul di kiri dan kanan mik dan ikut
  bergerak ketika Anda atau asisten AI berbicara.
- Pemilih gaya visual (Normal, CRT, NVG, FLIR, dan lainnya, beserta Sumber Peta) pindah dari dock bawah ke
  bilah ikon kiri sebagai tombol palet; panelnya terbuka di samping bilah. Dock bawah kini hanya berisi
  tombol suara.
- Tombol Bagikan di bilah ikon kiri dihapus; tautan bagikan tetap ada lewat tombol 🔗 di kanan atas.
- Batas sesi suara kini aktif secara bawaan: 60 menit suara per hari, sesi maksimal 30 menit, dan sesi
  ditutup setelah diam 300 detik. Batas yang sengaja dikosongkan lalu disimpan tetap mati.
- Tampilan **/admin** kini bergaya HUD seperti konsol peta, dengan logo EagleEye, lencana status berwarna
  (Terisi / Kosong / Ditolak), dan mode terang yang tetap ada. Teks admin kini berbahasa Indonesia; istilah
  teknis seperti Server Log, API Key, dan Persona tetap dalam bahasa Inggris.
- Kolom key menampilkan `•••• tersimpan` atau `Belum diisi`, jadi terlihat apakah key sudah terisi tanpa
  menampilkan isinya. Tombol mata hanya memperlihatkan key baru yang sedang diketik.
- Admin tanpa header atas: tombol kembali ke peta, akun, mode terang/gelap, dan Keluar pindah ke sidebar.
  Latar kini bergrid ala peta, kartu tersusun dua kolom di layar lebar, dan nama izin tools berbahasa Indonesia.
- Batasan topik pindah dari halaman Umum ke halaman Persona.
- Sisa teks berbahasa Inggris di konsol peta kini berbahasa Indonesia: status peluncuran pertama, pemilih
  dan impor skenario, chip grid CCTV, ringkasan kamera CCTV, keterangan kelas satelit, label rute (mis.
  "15 min berkendara", "garis lurus (tanpa rute)"), status "di darat" di kokpit, dan pesan Google Places
  di Instalasi.
- Kamera CCTV dari portal pemda dan operator tol tidak lagi diberi lencana "⚠ UNOFFICIAL SOURCE". Lencana kini
  menampilkan jenis stream dan status (mis. `HLS · LIVE`), dan baris info menampilkan nama operator beserta
  ketepatan lokasinya. Panel kredit data kini hanya mencantumkan sumbernya (portal CCTV publik pemda dan
  operator tol), tanpa peringatan.
- Label kamera CCTV kini bersih: nama tanpa akhiran "(… — Live — Unofficial)", label di peta hanya nama
  kamera alih-alih ID mentah, dan kartu yang videonya belum muncul menampilkan satu baris "MEMUAT VIDEO" yang
  terbaca, bukan teks kecil di pojok.
- Judul pilihan "ENVIRONMENTAL" di layar peluncuran pertama kini "LINGKUNGAN".
- Daftar pilihan kamera CCTV tidak lagi memberi tanda "⚠" pada kamera portal pemda.
- Peta digambar jauh lebih cepat: anti-aliasing kini memakai FXAA alih-alih MSAA 4×. Di layar ±1920×1000
  dengan lalu lintas dan CCTV menyala, kecepatan render naik dari ±28 ke ±39 frame per detik tanpa beda
  tampilan yang terlihat.
- Label deteksi di gaya Normal tidak lagi memakai efek cahaya (glow) layar penuh yang berat; kecepatan render
  naik lagi ke ±43 frame per detik. Gaya CRT/NVG/FLIR tetap bercahaya.
- Konsol lebih ringan saat CCTV menyala: panel tidak lagi menghitung ulang tata letak setiap kali teksnya
  berubah, dan status ribuan kamera tidak lagi dibangun ulang penuh setiap beberapa ratus milidetik.
- Chip status pemuatan kini berbentuk pil rapi dengan titik status dan teks biasa (bukan huruf kapital
  renggang), memakai nama layer berbahasa Indonesia, dan pesan antre server OSM hanya tampil sekali.

### Added

- Permintaan data jalan untuk area kecil kini bisa dijawab langsung dari data area lebih besar yang sudah
  tersimpan (dipotong sesuai area), tanpa menunggu server OSM. Contoh: area kecil di Yogyakarta terjawab dalam
  24 ms dari data yang sudah ada.
- Halaman **/admin** (kerangka awal): menu Server Log, AI Configuration, dan API Keys, dengan mode gelap dan
  terang. Peta tidak berubah.
- Login **/admin** memakai akun Google. Hanya email di `ADMIN_EMAIL` yang bisa masuk; sesi berlaku 24 jam dan
  login wajib juga di komputer lokal. Perlu `ADMIN_SESSION_SECRET` (minimal 32 karakter) di `.env`.
- Pengaturan suara disimpan lokal, terpisah dari kunci API (kunci tidak pernah ditampilkan atau diubah dari
  sana). Jika belum pernah disimpan, suara berperilaku persis seperti sebelumnya.
- **/admin → AI Configuration → General**: saklar suara, nama asisten, catatan kepribadian, pembatasan
  topik, lima kelompok izin tool (baca-saja, kamera, tampilan/layer, media CCTV/radio, menggambar di peta),
  serta batas menit suara harian, durasi maksimum sesi, dan tutup otomatis saat diam. Kelompok yang
  dimatikan tidak bisa dipakai asisten sama sekali.
- **/admin → Server Log**: satu log untuk server dan semua browser. Isinya error JavaScript, sesi dan tool suara
  yang gagal, kamera CCTV/radio/basemap yang gagal, layanan luar yang gagal beruntun, kuota hampir habis, akses
  admin yang ditolak, login admin, dan perubahan pengaturan. Bisa difilter per level/sumber, entri berulang
  digabung, disimpan 30 hari, dan ada tombol bersihkan. Key, token, email, dan isi percakapan tidak pernah
  disimpan.
- **Penilai jawaban suara**: setiap jawaban suara tanpa tool (atau setelah tool gagal) dinilai model kecil di
  server, lalu hasilnya dicatat di Server Log (misal menjawab di luar topik, atau mengaku berhasil padahal gagal).
  Hanya mencatat, tidak menahan jawaban. Biayanya tampil di Usage & Cost; bisa dimatikan dengan
  `GEV_VOICE_JUDGE=off`.
- **/admin → AI Configuration → Persona**: 37 aturan inti asisten suara (Larangan → Gantinya) yang selalu
  berlaku dan terkunci, termasuk batasan topik yang kini hidup secara bawaan: asisten hanya membahas konsol ini,
  tetapi perintah aplikasi dan pertanyaan tentang peta tetap selalu dilayani. Pemilik bisa menambah sampai 20
  larangan tambahan; larangan tambahan hanya bisa memperketat, tidak melonggarkan.
- **/admin → AI Configuration → AI Provider**: pilih suara (31 suara bawaan) dan model backend asisten suara.
  Kosong berarti tetap memakai `.env` atau bawaan; halaman menunjukkan nilai yang sedang dipakai.
- **/admin → Audit Log**: riwayat semua perubahan dari /admin — kunci diganti/dihapus/diuji, pengaturan suara
  disimpan (bagian mana yang berubah), login admin (berhasil/ditolak), dan Server Log dibersihkan. Bisa
  difilter. Tanpa nilai kunci atau email.
- **/admin → System Health**: satu halaman status — kunci (hasil uji terakhir), feed kapal AIS, layanan luar
  yang sedang gagal, kuota OpenSky/TomTom, menit suara dan panggilan penilai hari ini, serta file log. Tidak
  memanggil penyedia mana pun.
- **/admin → API Keys**: status tiap kunci penyedia data, isi/ganti/hapus, dan tombol **Test connection**
  yang memeriksa kunci langsung ke penyedianya (Google Maps tidak bisa diuji dari server). Kunci OpenAI
  dikelola terpisah di **AI Configuration → AI Provider**. Nilai kunci
  tidak pernah ditampilkan. Kunci yang diset di luar aplikasi (shell, Keychain) tampil hanya-baca.
- Perubahan kunci, uji koneksi, dan penyimpanan pengaturan suara dicatat ke jejak audit lokal (hanya
  nama variabel, tanpa nilai atau email).
- **/admin → AI Configuration → Usage & Cost**: menit dan perkiraan biaya suara hari ini dan per hari
  (7/30/90 hari), sisa menit harian, serta peringatan dan batas keras biaya per sesi. Angka adalah
  perkiraan dari meteran mic, bukan tagihan OpenAI.
- **Pembatasan topik** suara (bawaan mati): daftar topik yang diizinkan dan satu kalimat penolakan. Perintah
  aplikasi dan pertanyaan seperti "ini di mana" tidak pernah ditolak. Ini panduan berbasis prompt (usaha
  terbaik), bukan pengaman mutlak.

### Removed

- Panel **POWER UP** (chip di kanan bawah, tab KUNCI dan SUARA, `?setup=1`) beserta rute `/api/setup/*`.
  Kunci kini dikelola di **/admin → API Keys** (kunci OpenAI di **AI Configuration → AI Provider**) dan
  pengaturan suara di **/admin → AI Configuration**. `/admin` perlu login Google sekali disiapkan di `.env`;
  tanpa itu, kunci tetap bisa ditulis langsung ke `.env`. Tab peta membaca ulang pengaturan suara saat
  tab itu kembali terlihat.

### Changed

- Pil **2D/3D** kini berada di kanan-atas, tepat di kiri tiga ikon aksi globe, lebih kecil dari
  sebelumnya.
- Logo dan tulisan EAGLEEYE VIEW diberi lapisan gelap tipis yang memudar di belakangnya, supaya
  tetap terbaca di atas citra yang terang (warna merek tidak berubah).
- Label kontrol **Sudut** kini **2D** (tegak lurus dari atas) dan **3D** (miring, bawaan).
- Saat pertama dibuka tidak ada menu/panel yang terbuka. Menyalakan CCTV pertama kali juga
  tidak lagi membuka panel CCTV sendiri.
- Pil gaya visual ("Normal", dsb.) kini dibuka dengan **klik** saja, bukan hover — menu sumber
  peta tidak lagi ikut menempel ke kursor saat bergeser ke kiri mik.
- Saat suara aktif dan Anda berbicara, ikon mik berubah menjadi **gelombang suara** yang
  bergerak mengikuti volume suara Anda.
- Suara sekarang **sepenuhnya memakai GPT-Live** (full-duplex, bicara bebas tanpa tombol tahan),
  dan membaca layar lewat **gpt-5.6-luna**. Tray suara tinggal satu tombol mik + readout biaya.
  Radio tetap diredam saat suara aktif dan diserahkan kembali saat Anda memutar radio.
- Saat jalan raya (Traffic) menunggu server peta OSM yang antre di area baru, banner status kini
  menjelaskannya — "menunggu server peta OSM (antre, bisa ~45 dtk) · N dtk" — lengkap dengan
  hitungan detik, bukan lagi sekadar "MEMPERBARUI DATA LIVE" yang tampak macet. Teks baru muncul
  setelah 4 detik; area yang sudah pernah dibuka tetap instan dan tidak menampilkan apa-apa.

### Added

- Skrip `scripts/warm-overpass-cache.mjs` memanaskan cache jalan untuk kota-kota di daftar lokasi
  (atau `--cities jakarta,tokyo`) lewat server dev yang sedang berjalan, sehingga kunjungan pertama
  ke kota itu langsung terbaca dari cache disk, bukan antre ±45 detik di server OSM publik.
  Data diambil saat dijalankan dan tidak disertakan dalam repo.

### Added

- Permintaan data jalan untuk area kecil kini bisa dijawab langsung dari data area lebih besar yang sudah
  tersimpan (dipotong sesuai area), tanpa menunggu server OSM. Contoh: area kecil di Yogyakarta terjawab dalam
  24 ms dari data yang sudah ada.

### Fixed

- Data jalan yang sudah tersimpan di disk kini benar-benar disimpan 60 hari seperti seharusnya. Sebelumnya
  aturan itu tidak pernah berlaku sehingga data jalan kedaluwarsa setelah 7 hari dan harus diambil ulang dari
  server OSM.
- Data jalan lalu lintas kini lebih sering diambil dari cache saat kembali ke area yang sama dari ketinggian
  rendah. Sebelumnya ukuran area permintaan berubah sedikit setiap kali kamera bergerak, sehingga cache
  hampir selalu meleset dan harus menunggu server OSM lagi.
- Mengarahkan kursor ke tombol mik di dock tidak lagi ikut menyalakan pil gaya visual ("Normal") di
  sebelahnya, dan mengklik mik tidak lagi ikut membuka menu gaya peta: area klik pil kini persis seukuran
  pilnya. Efek hover mik hanya menebalkan cincin cahayanya, tanpa membesarkan tombol.

- Bagian **Radio** di panel Konteks yang tertutup kini memakai panah buka/tutup (bukan ikon ×), sehingga
  jelas bahwa mengkliknya membentangkan pemilih stasiun, filter, dan tombol putar.

- Tanda panah di pil gaya visual ("Normal ▾") tidak lagi tampil sebagai `â-¾`; semua glyph dekoratif
  CSS kini memakai escape, jadi tidak rusak walau browser salah menebak encoding.

### Removed

- Backend suara **OpenAI Realtime** dan **Claude (Anthropic) + Web Speech** dihapus, beserta
  tombol pemilih backend, toggle STD/MINI, push-to-talk (Space), visualizer audio,
  `ANTHROPIC_API_KEY`, `OPENAI_REALTIME_*`, dan rute `/api/realtime/*` + `/api/anthropic/*`.
  Variabel suara kini `OPENAI_LIVE_MODEL`, `OPENAI_LIVE_BACKEND_MODEL`, `OPENAI_LIVE_VOICE`.

### Added

- Pilihan baru **Sudut**: **Atas** atau **Samping**, ada di kanan atas tepat di sebelah
  kiri tombol bola dunia — tanpa perlu membuka panel apa pun. **Menekannya langsung
  memiringkan kamera di tempat:** pemandangan yang sedang Anda lihat tetap di tengah
  layar, lokasi, ketinggian, dan arah hadap tidak berubah — hanya sudutnya yang beralih,
  dengan animasi singkat. Jadi kalau sedang melihat Jakarta lalu menekan **Atas**, Jakarta
  itu juga yang langsung terlihat dari atas. Pilihan itu juga tersimpan dan ikut berlaku
  untuk semua perpindahan kamera berikutnya — tombol bola dunia, terbang ke kota atau
  landmark, fokus ke kapal/kebakaran, dan saat mengaktifkan CCTV — jadi tidak ada tombol
  yang "lupa" mode yang sedang dipilih.
  - Kamera tidak dimiringkan saat mode **kokpit** aktif atau saat sedang mengunci sebuah
    target, karena di dua keadaan itu kamera sudah dikemudikan oleh hal lain. Mode tetap
    tersimpan, hanya gerakannya yang ditunda sampai perpindahan kamera berikutnya.
  - **Samping** adalah pilihan awal dan tidak mengubah apa pun dari perilaku sebelumnya:
    kamera tetap miring seperti saat CCTV aktif, dan sudut yang sudah dipilih khusus untuk
    tiap landmark tetap dipakai (Empire State tetap dilihat dari sisi gedung, bukan dari
    atap). Tombol bola dunia kini memperlihatkan bola Bumi dari samping dengan lengkung
    cakrawala terlihat, bukan lagi datar dari atas.
  - **Atas** membuat kamera tegak lurus dari atas, seperti melihat peta. Arah hadap dan
    jarak kamera tidak berubah, jadi dari atas Anda masih melihat ke arah yang sama —
    misalnya area jangkauan sebuah kamera CCTV terbaca sebagai bidang, bukan kehilangan
    arah.
  - Pilihan ini ikut tersimpan di tautan bagikan, jadi penerima tautan mendapat mode yang
    sama. Posisi kamera di tautan tetap persis seperti yang pengirim lihat — saat memulihkan
    tautan, mode **tidak** memiringkan kamera, karena itu justru akan menggeser pemandangan
    yang memang jadi alasan tautan itu dibagikan. Mode baru bekerja saat Anda menekannya
    sendiri atau pada perpindahan kamera selanjutnya.
  - **Catatan jujur satu hal:** mencari sebuah kota secara keseluruhan (misalnya mengetik
    "Jakarta") tetap memakai pandangan dari atas di kedua mode. Penerbangan jenis itu
    membingkai sebuah kotak area, bukan satu titik, sehingga tidak punya sudut kamera untuk
    diatur. Ini belum berubah dan sudah dicatat sebagai pekerjaan lanjutan.

- Agen suara kini menjawab dalam bahasa yang Anda pakai, termasuk Bahasa Indonesia, dan
  tetap mengikuti jika Anda berganti bahasa di tengah sesi. Sebelumnya tidak ada instruksi
  bahasa sama sekali, jadi bahasa jawaban hanya bergantung kebetulan. Nama perintah internal,
  serta kode yang harus dibacakan apa adanya (callsign, registrasi, kode bandara/stasiun),
  tetap seperti aslinya supaya aplikasi tetap mengenalinya.

### Changed

- Membuka ulang halaman atau membuka tautan bagikan kini **sekitar dua kali lebih cepat
  sampai aplikasi terlihat**: layar pembuka terangkat pada 3,5 detik, sebelumnya 6,4 detik
  (diukur 5 kali jalan pada aplikasi hasil build, ambil nilai tengah). Penyebabnya bukan
  pengambilan data: ada dua jeda tetap di jalur pemulihan tautan — tunggu 1,5 detik sebelum
  kamera dipindahkan, lalu animasi terbang 3 detik — yang sekarang menjadi 0,5 detik dan
  1,2 detik. Dua jeda itu dulu dipertahankan dengan alasan supaya penerima tautan "melihat
  posisi kamera beranimasi masuk"; setelah diukur ternyata animasinya berjalan penuh di
  balik layar pembuka yang tidak tembus pandang, jadi tidak pernah ada yang melihatnya.
  Posisi kamera akhir, isi tautan, dan lapisan data yang ikut dipulihkan sama sekali tidak
  berubah — hanya waktu tunggunya yang hilang. Jeda yang tersisa tetap ada supaya gerakan
  kamera Anda sendiri pada saat itu masih menang atas pemulihan tautan.
- Lalu lintas jauh lebih jarang mengambil ulang data jalan saat peta digeser sedikit-sedikit.
  Sebelumnya setiap gerakan kamera meminta kotak area yang berbeda beberapa meter, sehingga
  selalu dianggap area baru dan harus diambil dari server. Sekarang titik pusat permintaan
  dibulatkan ke petak tetap ~1,4 km, jadi geseran kecil memakai data yang sudah tersimpan —
  pada geseran pelan sejauh ~1 km, 24 pembaruan kamera kini hanya butuh 2 permintaan server
  (sebelumnya 24). Jalan yang tampil tetap area yang sedang dilihat, dan kepadatan titik
  lalu lintas tidak berubah.
- Data jalan dari area yang pernah dibuka kini tersimpan 60 hari (sebelumnya 7 hari), sehingga
  lalu lintas tetap tampil di area yang sudah pernah dikunjungi walau server peta jalan (Overpass)
  sedang mati total. Jaringan jalan berubah dalam hitungan bulan, bukan minggu, jadi data sepekan
  lalu sama validnya. Area yang belum pernah dibuka tetap butuh server hidup.
- Cache peta di disk sekarang punya batas ukuran 600 MB. Sebelumnya tidak ada yang pernah menghapus
  isinya, jadi folder cache hanya tumbuh (terukur 369 MB dalam 47 hari pemakaian). Jika batas
  terlampaui, entri paling lama dibuang lebih dulu — hanya berarti satu kali pengambilan ulang saat
  area itu dibuka lagi. Pemakaian normal tidak akan mencapai batas ini.

### Added

- Permintaan data jalan untuk area kecil kini bisa dijawab langsung dari data area lebih besar yang sudah
  tersimpan (dipotong sesuai area), tanpa menunggu server OSM. Contoh: area kecil di Yogyakarta terjawab dalam
  24 ms dari data yang sudah ada.

### Fixed

- Data jalan yang sudah tersimpan di disk kini benar-benar disimpan 60 hari seperti seharusnya. Sebelumnya
  aturan itu tidak pernah berlaku sehingga data jalan kedaluwarsa setelah 7 hari dan harus diambil ulang dari
  server OSM.
- Data jalan lalu lintas kini lebih sering diambil dari cache saat kembali ke area yang sama dari ketinggian
  rendah. Sebelumnya ukuran area permintaan berubah sedikit setiap kali kamera bergerak, sehingga cache
  hampir selalu meleset dan harus menunggu server OSM lagi.
- Tanda panah di pil gaya visual ("Normal ▾") tidak lagi tampil sebagai `â-¾`; semua glyph dekoratif
  CSS kini memakai escape, jadi tidak rusak walau browser salah menebak encoding.

- Lalu lintas kini muncul lagi di area yang belum pernah dibuka. Sebelumnya layarnya kosong dan
  server menjawab galat setelah ~45 detik, seolah server peta jalan (Overpass) sedang mati —
  padahal server itu hidup dan jawabannya sudah di jalan. Penyebabnya: aplikasi menunggu paling
  lama 22 detik, sementara server peta jalan mengantre permintaan dan baru menjawab di detik
  37–55. Jadi setiap jawaban yang benar justru diputus di tengah jalan, lalu semua mirror dianggap
  mati dan dilewati sampai 15 menit. Sekarang batas tunggunya 60 detik per mirror, dengan batas
  total 75 detik untuk satu permintaan supaya server yang menggantung tanpa jawaban tidak bisa
  menahan Anda bermenit-menit. Pemuatan pertama di area baru memang terasa lama sekali (terukur
  32,8 detik), tetapi kunjungan berikutnya ke area yang sama instan (22 milidetik) karena hasilnya
  disimpan.
- Fitur suara tidak lagi mati dengan pesan "OPENAI_API_KEY is not set" padahal kuncinya sudah
  benar ada di `.env`. Penyebabnya: variabel kosong yang tertinggal di shell (`export OPENAI_API_KEY=`)
  dianggap sebagai pilihan yang menimpa `.env`, padahal itu berarti "tidak ada nilai". Sekarang
  variabel kosong diperlakukan sebagai tidak diisi, jadi nilai dari `.env` tetap dipakai. Nilai
  shell yang benar-benar berisi masih tetap menang seperti sebelumnya, dan kunci yang memang
  kosong di `.env` tetap dilaporkan belum dikonfigurasi. Berlaku untuk semua kunci, bukan hanya suara.
- Lalu lintas tidak lagi menggantung lama saat server peta jalan (Overpass) bermasalah. Dua dari
  empat alamat mirror ternyata mesin yang sama, sehingga setiap permintaan yang gagal menunggu dua kali
  untuk satu server mati; alamat ganda itu dihapus. Mirror yang baru saja gagal kini diingat dan
  dilewati sebentar (1, lalu 5, lalu 15 menit) alih-alih dicoba ulang setiap kali peta digeser, dan
  saat semua mirror mati aplikasi berhenti mencoba dalam hitungan detik, bukan ~45 detik. Mirror yang
  sudah pulih tetap dicoba kembali, dan satu permintaan berat yang ditolak server tidak lagi membuat
  seluruh mirror ikut dilewati. Jika semua mirror benar-benar mati dan area itu belum pernah dimuat,
  jalan tetap tidak muncul — perubahan ini mempercepat pemberitahuannya, bukan mengada-adakan data.

### Changed

- The CCTV camera picker shows a chevron, so it reads as a dropdown (the chevron flips while the list is open).
- In the CCTV panel, FOKUS, CAKUPAN, LOMPAT OTOMATIS, PROYEKSI and the calibration chip are grouped under a
  closed "Opsi lanjutan" disclosure, each with a tooltip saying what it does. The panel opens with only
  CCTV on/off, Terdekat, the picker and Sebelumnya/Berikutnya.

### Changed

- Every user-visible label is now Indonesian, matching the layer panel: the control panels, HUD and cockpit
  text, CCTV and scene controls, radio, key setup, first-run chooser, map-source messages, status and error
  texts, tooltips and aria-labels. Brand names, abbreviations (CCTV, HUD, NVG, FLIR, CRT, AIS, UTC, ADS-B,
  FOV), units and provider names stay as they are. Layer names that voice focus reads, the voice prompts and
  tool schemas, and names that come from upstream data stay English.
- Toasts and status/error messages shown to the user (Context mode, Space Missions, key setup, CCTV source
  health, AIS watchdog, cockpit navigation) are Indonesian too. Messages returned to voice tools and server
  proxy errors stay English.

### Added

- Permintaan data jalan untuk area kecil kini bisa dijawab langsung dari data area lebih besar yang sudah
  tersimpan (dipotong sesuai area), tanpa menunggu server OSM. Contoh: area kecil di Yogyakarta terjawab dalam
  24 ms dari data yang sudah ada.

### Fixed

- Data jalan yang sudah tersimpan di disk kini benar-benar disimpan 60 hari seperti seharusnya. Sebelumnya
  aturan itu tidak pernah berlaku sehingga data jalan kedaluwarsa setelah 7 hari dan harus diambil ulang dari
  server OSM.
- Data jalan lalu lintas kini lebih sering diambil dari cache saat kembali ke area yang sama dari ketinggian
  rendah. Sebelumnya ukuran area permintaan berubah sedikit setiap kali kamera bergerak, sehingga cache
  hampir selalu meleset dan harus menunggu server OSM lagi.
- Penanda stasiun radio terpilih tidak lagi tembus bola bumi. Saat kamera diam — memilih stasiun lewat
  suara, klik tuner, atau Berikutnya tanpa rotasi — penanda dan braket stasiun di sisi belakang bumi tetap
  tergambar sampai kamera digerakkan lagi.
- Space Missions turns on again: its replay speed slider referenced two constants it never imported, so the
  layer failed during start-up and Contacts → Space Missions always ended in a failure toast.
- The KOKPIT button appears again once Contacts has a tracked aircraft. The cockpit controller was never
  given its data-layer accessor, so it could not see the tracked contact and kept the entry button hidden
  even while the aircraft was being followed.
- Voice and the radio no longer talk over each other. Starting voice pauses the playing station and
  releases it afterwards, holding Space or the assistant speaking pauses it too, and pressing Play
  yourself takes the speaker back and closes the voice session without cutting the stream. None of this
  worked: voice looked up the radio before the radio had loaded, found nothing, and kept that answer for
  the rest of the session.
- The bottom dock is smaller, matching the mockup: it was about 60 px tall and stretched its menu to that
  height; it is now about 48 px with a 28 px style menu. The microphone icon sits in the middle of the
  round button instead of low and to the right.
  The style menu's icon and label sit in the middle of the pill instead of on its bottom edge.
- Picking a camera in the "Cari kamera CCTV" search now flies to it (it used to select the camera
  and leave the view where it was). The "Cari manual" button is gone; the manual controls are always shown.
- Running `npm test` no longer breaks a running dev server. The traffic timing test started its own
  Vite server on the same dependency cache and wiped it, so the open app got `504 Outdated Optimize Dep`
  for hls.js, pbf and @mapbox/vector-tile (CCTV video and the traffic layer failed to load). The test now
  uses a private temporary cache.
- `scripts/dev-fresh.sh` starts again. Its CCTV wiring check looked for a registration call that
  lazy loading had replaced, so it stopped with "CCTV layer not wired" before starting the server.

### Changed

- The console has a new look: a calm dark theme with one blue accent, no glowing text
  and no "TOP SECRET" banner. It has a top bar (search, source-health summary, UTC clock),
  a left icon rail and a bottom status bar with coordinates, MGRS and altitude.
  Imagery attribution stays visible in the status bar.
- The top bar has no background and its search finds locations only. The left icon rail is a
  translucent bar centred on the screen and also opens Display and Context. The collapsed panel
  title cards are gone. The attribution no longer overlaps the coordinates, and the bottom dock
  is a location pill, a style pill and a round blue mic.
- The top bar keeps only the search; the brand is larger; the status bar has no background; the
  attribution sits small in the bottom-right corner; the top-left HUD text block is gone. Display and
  Context now open next to the left rail, and opening one closes the others. Camera opens on the right.
- The left rail no longer has the globe-reset button (the top-right one does the same). The small
  vertical COLL/ONA readout on the left edge is hidden. The three top-right icons have no background,
  and the icons, coordinates and attribution switch to dark text over the bright OSM map
  and stay light over satellite, 3D and dark maps. Display and Context open at a fixed width instead of
  being cut off at the screen edge.
- The dock no longer shows the location pill (search is in the top bar). The style menu has an icon and an
  accent border when open, and the mic is a ringed gradient button.
- The camera panel shows the camera screen first, then a "Cari kamera CCTV" search box (name, city,
  id or operator). The detail block (badges, operator, direction, format, nearby cameras, centre and
  calibrate buttons) is removed; the earlier previous/next/picker/calibration controls stay shown below.
- The "Cari kamera CCTV" search lists every matching camera instead of the first 8, so a city
  such as Denpasar shows all of its cameras. A count line sits above the list ("90 kamera ditemukan");
  past 200 matches it reads "Menampilkan 200 dari N kamera, persempit pencarian".
- The side panels (Layer data, Kamera, Skenario, Tampilan, Konteks) close with an "×" icon at the
  header's right corner instead of a text arrow or +/−.
- The bottom dock is smaller (34 px mic, 32 px style menu). The EAGLEEYE VIEW wordmark uses the
  logo's cyan on every map.
- The layer panel groups layers into Pergerakan, Lingkungan and Kota. Each layer shows an
  honest status: Live, Terganggu, Mati, Memuat, or Data statis for bundled datasets.
- The CCTV panel opens with the camera screen, then a "Cari kamera CCTV" search, then the earlier
  controls.
  While a camera's video shows, its 3D frustum stays hidden unless you are calibrating.

### Added

- Permintaan data jalan untuk area kecil kini bisa dijawab langsung dari data area lebih besar yang sudah
  tersimpan (dipotong sesuai area), tanpa menunggu server OSM. Contoh: area kecil di Yogyakarta terjawab dalam
  24 ms dari data yang sudah ada.

### Fixed

- Data jalan yang sudah tersimpan di disk kini benar-benar disimpan 60 hari seperti seharusnya. Sebelumnya
  aturan itu tidak pernah berlaku sehingga data jalan kedaluwarsa setelah 7 hari dan harus diambil ulang dari
  server OSM.
- Data jalan lalu lintas kini lebih sering diambil dari cache saat kembali ke area yang sama dari ketinggian
  rendah. Sebelumnya ukuran area permintaan berubah sedikit setiap kali kamera bergerak, sehingga cache
  hampir selalu meleset dan harus menunggu server OSM lagi.
- A data layer whose code failed to download (for example CCTV, after a network
  change while the page was open) can now be turned on again without reloading the
  page. Before, one failed download stayed cached and every later toggle failed the same way.
- The empty green placeholder cards (for example "Malioboro North" beside live
  Yogyakarta cameras) no longer appear in cities that have live cameras. The 10
  synthetic seed cameras for Jakarta, Bandung, Denpasar, Surabaya and Yogyakarta
  were removed (Semarang's 2 followed once it gained live cameras); Medan and
  Makassar keep theirs because they have no live source yet. `cctvLive.md` lists every live camera by city.

### Added

- 36 more Bina Marga toll cameras (UNOFFICIAL SOURCE, demo only, `APPROX. LOCATION`) on six corridors that were skipped before: Terbanggi Besar-Kayu Agung 10, Cimanggis-Cibitung 14, Ngawi-Kertosono 4, Kertosono-Mojokerto 3, Manado-Bitung 3 and Semarang-Solo 2. Positions use the same piecewise KM calibration against OSM interchange refs (about 1 km residual). All 36 passed three playlist polls and the app proxy. The pack now holds 2584 cameras across 35 toll corridors; gates and ramps without a KM, Terpeka KM 326 and the corridors without a usable OSM chain stay out. Per-site detail in `cctvLive.md`.
- 57 more Bina Marga toll cameras (UNOFFICIAL SOURCE, demo only, `APPROX. LOCATION`) and 108 repaired toll URLs. The portal rotated the stream UUIDs of
  `<Jasamarga live host>`, so old toll rows no longer played; 108 of them now point at the current stream (matched by ruas, KM and A/B suffix, positions unchanged).
  New cameras: Pejagan-Pemalang 22, Ciawi-Sukabumi 6, Palimanan-Kanci 4 and Pemalang-Batang 3 (four new corridors), plus Pekanbaru-Dumai +11, Medan-Tebing Tinggi +8,
  MBZ, JORR South and Semarang-Batang +1 each. The four new corridors are positioned by a piecewise KM calibration against OSM interchange refs (matching the Wikipedia interchange KMs) rather than an assumed origin; residual error is about 1 km. All 165 changed or new rows passed three playlist polls and the app proxy. After that batch the pack held 2548 cameras across
  29 toll corridors. 149 older toll rows have no live replacement and are still listed. Banyuwangi stays excluded: its host answers with a Cloudflare challenge
  that is not bypassed. Per-site detail in `cctvLive.md`; the URL list in `urlcctv.md` and `urlcctv.csv`.
- New layer "Tsunami Shelters & Sirens (Sumbar)" (`local-sumbar-tsunami`): 58 shelter buildings and 86 tsunami sirens in West Sumatra, read live from two shared Google
  My Maps documents (UNOFFICIAL SOURCE, demo only). Each point's card shows the siren condition (AKTIF / TIDAK AKTIF / Tidak Berfungsi, where the map states it) or the shelter
  capacity and function. The data is fetched through an allowlisted proxy (`/api/mymaps/sumbar-tsunami`) and not bundled. The layer is on the voice layer list ("tsunami sirens",
  "tsunami shelters"). Not yet checked in a browser.

- 119 more live ATCS CCTV cameras from a full re-check of every camera that had been marked "not re-checked" (UNOFFICIAL SOURCE, demo only). A camera is
  added only when three playlist polls show an advancing media sequence and it then plays through the app proxy. Added: Surakarta 58 FLV (76 to 134), Banten 23,
  Semarang 13, Banyumas 5, Pekanbaru 3, Yogyakarta 2 and Magelang 1, plus a new Cipali toll corridor (`bmtol-unofficial-cipali-*`, 15 cameras, `APPROX. LOCATION`).
  The pack now holds 2491 cameras. Not added: cameras that are only recordings (ENDLIST), still answer 404, use the VP6 FLV codec, or (Surabaya, 4 cameras) sit on a
  plain-http host without coordinates. Per-site detail in `cctvLive.md`; the URL list in `urlcctv.md` and `urlcctv.csv`.

- 420 more live ATCS CCTV cameras from a sweep of all regencies and cities (UNOFFICIAL SOURCE, demo only, plain HLS, no login or cookie): Nganjuk 289,
  Banjarbaru 47, Jambi 19, Garut 15, Ciamis 14, Karo 12, Lebak 10 and Pemalang 12, plus 2 new Balangan cameras. Nganjuk, Banjarbaru, Jambi, Garut, Karo and Lebak
  carry source-published coordinates; Ciamis and Pemalang have none, so their markers are `APPROX. LOCATION` (Pemalang also 3 `CITY-LEVEL ONLY`). Karo is served over
  plain http. The CCTV catalog cap rises from 3000 to 4000 (`DEFAULT_CCTV_MAX_SOURCES`) so the 2372-camera pack fits (it now holds 2491). Not added: Wonosobo, Brebes, Kudus,
  Samarinda, Sukoharjo (per-viewer tokens, login or challenge pages). Per-site detail in `cctvLive.md`; the URL list is in `urlcctv.md` and `urlcctv.csv`.

- 189 live ATCS CCTV cameras (UNOFFICIAL SOURCE, demo only), all plain HTTPS HLS with no login or cookie.
  168 carry their source-published coordinates: Banda Aceh 47, Balangan 36, Banjarmasin 33,
  Kotawaringin Barat 22, Tanah Bumbu 11, Situbondo 19 (on-demand streams that can drop out). 21 more have no
  published coordinates, so their markers are labelled `APPROX. LOCATION` (Kediri 15, placed from the place
  named in each stream path; Pati 4, placed from the `<CCTV aggregator site>` listing) or `CITY-LEVEL ONLY` (Kediri 2).
  Only cameras that served live video in repeated probes and through the app's proxy are included. Not added:
  Kutai Timur, Jatim Pelayaran, Pontianak, Kaltim (streams need a challenge, YouTube support or credentials). Per-site detail in `cctvLive.md`; the full
  URL list is in `urlcctv.md`.

- 20 live Kota Serang ATCS CCTV cameras (UNOFFICIAL SOURCE, demo only, `serang-atcs-*`, source-published
  coordinates, plain HLS from `<Kota Serang host 2>`). The site's server omits its TLS intermediate, so the
  dev proxy now also trusts the public GlobalSign GCC R6 AlphaSSL CA 2025 intermediate (`config/ca/`, valid to
  2027-05-21); certificate verification stays on. 3 of the 23 listed cameras are down at the source.

- 71 more live ATCS CCTV cameras (UNOFFICIAL SOURCE, demo only) from two sites whose streams are not plain static
  HLS, all with source-published coordinates: Gresik 55 (`gresik-atcs-*`) and Jombang 16 (`jombang-atcs-*`).
  Gresik runs a camera only while someone watches, so the dev proxy now opens an anonymous viewer session per
  camera (start, 20 s heartbeat, stop after 60 s idle) and the CCTV panel plays it as normal HLS. Jombang serves
  ZoneMinder MJPEG behind a 2-hour token printed on its public page; the proxy reads that token at run time,
  keeps it in memory only, and serves one JPEG per poll, so the panel shows these as a refreshing image.
  Dead monitors that return a "Unable to stream" picture are rejected. 19 Gresik cameras and 9 Jombang monitors
  are left out because they are down at the source. Catalog rows gain optional `onDemand` / `pageToken` fields
  (same-origin only, never sent to the browser).

- 260 live Java and Banten ATCS CCTV cameras (UNOFFICIAL SOURCE, demo only), all plain
  HLS with no login or cookie: Magelang 74, Semarang 47, Cianjur 44, Tangerang
  Kabupaten 28, Banjar 20, Tasikmalaya 18, Banyumas 15, Banten province 14 (Lebak,
  Bapenda, KP3B). The sources publish each camera's coordinates, so rows carry
  `SOURCE-PUBLISHED LOCATION` (heading unknown). Only cameras that served a valid video
  segment in the final probe and again through the app's own proxy are included; many
  more are listed on those sites but answer 404 or time out. The old city-level Cianjur
  camera is replaced by its located twin. Kota Serang is added in
  the entry above. Not added: Ciamis and Kudus (no published
  coordinates), Medan, Kabupaten Bogor, Jawa Tengah Dishub and Grobogan (a login or
  client secret is needed, or no stream list is public). Per-site detail in `cctvLive.md`.

### Changed

- The CCTV catalog cap rises from 2000 to 3000 cameras (`DEFAULT_CCTV_MAX_SOURCES`);
  the merged catalog is now about 2330, and the extra health-map memory is small.

- 45 live Kabupaten Bandung Barat CCTV cameras (UNOFFICIAL SOURCE, demo only) from
  the Dishub KBB ATCS page, all plain HLS with no login or cookie. The source
  publishes each camera's coordinates, so they carry the `SOURCE-PUBLISHED LOCATION`
  label (heading unknown). 13 of its 58 cameras are left out because their streams
  answer 404. The two Padalarang Flyover cameras (Cimareme, KBP) flip between 404
  and live; they are included because they served in every probe just before
  they were added, and they may drop out again.
- 106 live West Sumatra city CCTV cameras (UNOFFICIAL SOURCE, demo only) from the
  Sumbar disaster dashboard's list of city portals: Bukittinggi 39, Padang 28,
  Solok 18, Padang Panjang 14, Pesisir Selatan 7. All plain HLS, no login or
  cookie. Only cameras that served a video segment in a probe are included.
  Bukittinggi, Padang Panjang and Pesisir Selatan publish the coordinates of each
  site, so those rows are labelled `SOURCE-PUBLISHED LOCATION` (the source's own
  position, not surveyed; heading unknown); Padang and Solok publish none
  (`APPROX. LOCATION` / `CITY-LEVEL ONLY`). Padang's Low-Latency HLS plays through
  the existing proxy. Padang Panjang's server sends an incomplete TLS chain, so
  the missing public Sectigo intermediate was added to `config/ca/`. Padang
  Pariaman (PLN session URLs, all 502) and Payakumbuh (YouTube only) are not
  included.
- 29 live Pekanbaru city CCTV cameras (UNOFFICIAL SOURCE, demo only) from the
  public city page `<Kota Pekanbaru host>` (plain HLS, no cookie or login, no
  new dependency or proxy change). The page lists 86 cameras but its origin is
  slow and unstable: 54 answer 404 and the rest time out now and then, so only
  the 29 that served a valid video segment in at least one of three probes are
  included; the others can be added later. The page publishes no coordinates:
  23 positions are guesses from the street names (a road crossing or place
  search in Kota Pekanbaru, `APPROX. LOCATION`), 6 sit on a ring around central
  Pekanbaru (`CITY-LEVEL ONLY`). Pekanbaru has no placeholder camera.
- 76 live Surakarta city CCTV cameras (UNOFFICIAL SOURCE, demo only) from the
  public ATCS Kota Surakarta streams (anonymous HTTP-FLV, no cookie or login).
  They play in the same CCTV panel and 3D monitor as the HLS cameras, using the
  new `mpegts.js` player (loaded only when an FLV camera is shown) with the same
  self-healing reconnect as HLS. The operator's 95 URLs held 76 that answer; 19
  never respond and were left out. Positions are guesses from the label: 56
  anchored on a place search (`APPROX. LOCATION`), 20 on a ring around central
  Surakarta (`CITY-LEVEL ONLY`). The proxy gained a path for endless streams
  (closes the upstream when you close the camera, cuts a silent upstream after
  15 s). Real-browser playback has not been exercised yet.
- 131 live Yogyakarta city CCTV cameras (UNOFFICIAL SOURCE, demo only) from the
  public JSS portal (`<Kota Jogja host>`, plain HLS, no cookie or login).
  The operator's 137 URLs held 133 distinct streams; 2 failed a liveness probe
  and were left out. The pack uses each stream's stable `playlist.m3u8`, not the
  `chunklist_wNNN` URL the browser shows (that number is a per-session id and
  changes on every request). Positions are guesses from the label: 97 anchored
  on a place search (`APPROX. LOCATION`), 34 on a ring around central Yogyakarta
  (`CITY-LEVEL ONLY`). The default camera catalog cap rises from 1600 to 2000
  (the catalog is 1657 rows; at 1600 it truncated Yogyakarta to 74 cameras).
- 199 live Malang city CCTV cameras (UNOFFICIAL SOURCE, demo only) from the public
  Malang ATCS portal. The portal refuses its streams (403) unless the page was
  visited first, so the dev proxy now fetches that page anonymously, keeps the
  cookie it receives for up to 30 minutes and replays it with a `Referer` (no
  login, no credential; opt-in per source with `portalSession`). Positions are
  guesses from the street in the label: 167 are anchored on a place search
  (`APPROX. LOCATION`), 32 sit on a ring around central Malang
  (`CITY-LEVEL ONLY`). The operator's ~210 lines held 199 distinct URLs (10 URLs
  carried two different labels; the first is used). The default camera catalog
  cap rises from 1400 to 1600 (it truncated Malang to 73 cameras at 1526 rows).
- 31 live Pasuruan (Kabupaten) and 35 live Sumedang city CCTV cameras (UNOFFICIAL
  SOURCE, demo only) from the public Dishub ATCS streams. Positions are guesses
  from the label: 44 are anchored on a place search (`APPROX. LOCATION`), 22 sit
  on a ring around the regency centre (`CITY-LEVEL ONLY`). 2 Pasuruan URLs
  (Exit Tol Purwodadi, Exit Tol Gempol) return 404 and were left out.
- 12 live Mataram (Lombok) city CCTV cameras (UNOFFICIAL SOURCE, demo only) from the
  public Mataram ATCS portal. 6 are placed from the intersection name
  (`APPROX. LOCATION`), 6 sit on a small ring around central Mataram
  (`CITY-LEVEL ONLY`).
- 1 live Cianjur city CCTV camera (UNOFFICIAL SOURCE, demo only) from the public
  Cianjur ATCS page. The street could not be identified, so it sits at the centre of
  Cianjur town and is labelled `CITY-LEVEL ONLY`.
- 141 live Surabaya city CCTV cameras (UNOFFICIAL SOURCE, demo only) from the
  public Surabaya ATCS portal. 133 are placed from the street or intersection
  in their label (`APPROX. LOCATION`, roughly 1-3 km of error); 8 whose street
  could not be identified sit on a ring around central Surabaya
  (`CITY-LEVEL ONLY`). 16 of the 157 supplied URLs were left out (7 return 404,
  8 never advance, 1 is a duplicate), and the Cianjur URL was added separately once its server answered. The default camera catalog cap rises from
  1200 to 1400 to fit them.
- 436 live toll cameras from the Bina Marga CCTV Tol portal (24 corridors,
  including Jakarta-Cikampek, Serpong-Balaraja, Jalan Layang MBZ, JORR, Jagorawi,
  Cipularang, Semarang-Batang, Balikpapan-Samarinda, Pekanbaru-Dumai, Medan-Tebing
  Tinggi, Palembang-Indralaya, Sigli-Banda Aceh, Binjai-Langsa and Jakarta Dalam Kota) are
  now in the unofficial Indonesia pack. They are labelled UNOFFICIAL and
  APPROX. LOCATION: positions are placed by KM along the toll centerline, not
  surveyed. The default camera catalog cap rises from 900 to 1200 to fit them (later 1400, see below).

### Changed

- Internal: `cctvProxy.mjs` (458 lines, close to the 500-line limit) lost its health
  store, `/sources` + `/stream` payload shaping and Street View fallback to
  `cctvHealthStore`, `cctvProxyPayloads` and `cctvStreetView` (371 lines left). The
  Indonesia pack test (374 of 400 lines) moved its West Sumatra and toll-road
  checks into `cctvIndonesiaSumbarPack.test.mjs` and `cctvIndonesiaTollPack.test.mjs`
  (257 lines left). No behavior change; the extracted modules gained unit tests.
- Internal: `cctvProxy.mjs` (1445 lines) was split into `cctvSourceCatalog`,
  `cctvOpenDataSources` (itself one module per provider: Austin, Caltrans, TfL),
  `cctvAustinParse`, `cctvSourceNormalize`, `cctvFrameFetch`
  and `cctvSyntheticFrame` (446 lines left: the route handlers). No behavior
  change; the extracted parsers gained unit tests.
- Internal: `cctvProjectionRuntime.js` (489 lines) and `cctvHlsSelfHeal.js` (223
  lines) were split below the project size limits (`cctvProjectionVideo.js`,
  `cctvHlsStall.js`, `cctvHlsBackoff.js`). No behavior change.
- Every load and reload now lands on Esri Satellite. The URL hash no longer stores
  or restores the basemap (`map=`), so a tab that was last on Google 3D no longer
  loads Esri and then Google 3D on top of it. Google 3D and the other basemaps are
  still one click (or one voice command) away, but are no longer remembered across
  reloads, and an old link carrying `map=photoreal` opens on Esri.

### Added

- Permintaan data jalan untuk area kecil kini bisa dijawab langsung dari data area lebih besar yang sudah
  tersimpan (dipotong sesuai area), tanpa menunggu server OSM. Contoh: area kecil di Yogyakarta terjawab dalam
  24 ms dari data yang sudah ada.

### Fixed

- Data jalan yang sudah tersimpan di disk kini benar-benar disimpan 60 hari seperti seharusnya. Sebelumnya
  aturan itu tidak pernah berlaku sehingga data jalan kedaluwarsa setelah 7 hari dan harus diambil ulang dari
  server OSM.
- Data jalan lalu lintas kini lebih sering diambil dari cache saat kembali ke area yang sama dari ketinggian
  rendah. Sebelumnya ukuran area permintaan berubah sedikit setiap kali kamera bergerak, sehingga cache
  hampir selalu meleset dan harus menunggu server OSM lagi.
- CCTV live HLS video no longer freezes a few seconds after it starts on
  current Chrome. The player was picked by `canPlayType()`, which Chrome now
  answers "maybe" even though its native HLS engine cannot parse these feeds, so
  hls.js (and its recovery) was never used. hls.js is now always tried first;
  the native engine is only the fallback when hls.js cannot run.
- Pasuruan streams (and any other host that sends an incomplete TLS certificate
  chain) no longer fail with "Media proxy failed" in the dev proxy. Browsers
  repair the missing intermediate certificate on their own; Node did not.
  Certificate verification stays on.
- CCTV HLS video no longer stays black until the camera is reselected. After hls.js
  exhausts its in-place recoveries the player is rebuilt with exponential backoff
  (2 s up to 30 s; up to 120 s for a source reported offline). A network error now
  restarts from the live edge (fresh playlist) instead of resuming from the stale
  playhead, and a feed whose playhead stops for 25 s is restarted automatically.
- CCTV cameras whose source answers 200 with an empty playlist (all 236 toll cameras on
  `<Jasamarga live host>` measured 2026-10-08) are no longer reported "Live stream
  connected". The proxy marks them `degraded` ("Source sent an empty playlist") and
  answers 502; the plane and badge say `SOURCE SENT EMPTY PLAYLIST` instead of waiting
  forever. A feed that buffers nothing for 20 s is reported `NO DATA FROM SOURCE ·
  RETRYING` and rebuilt with backoff, for hls.js and for natively played HLS alike.
- CCTV monitor plane and panel badge no longer claim "Live stream connected" over a
  dark plane. The plane reads `WAITING FOR VIDEO`, `STREAM INTERRUPTED · RECOVERING`
  or `STREAM STALLED · RETRYING (#n)`, and the panel badge follows (`STREAM ·
  CONNECTING`, `⚠ STREAM STALLED · RETRYING`). A frozen last frame is no longer shown
  as live while the player is retrying.

- CCTV: a camera whose provider has taken the feed down (the stream URL answers
  404/410, or the host no longer exists) is now labelled `⛔ CAMERA OFFLINE ·
  SOURCE DOWN` instead of a generic degraded/error state, so a dead source is no
  longer mistaken for a fault in the app.
- CCTV: working streams no longer show `UPSTREAM · DEGRADED … Unexpected media
  type application/x-mpegURL`. The media-type check was case-sensitive and
  rejected the mixed-case type that the Bandung (Pelindung) servers send, and it
  also rejected `.m3u8` feeds that omit Content-Type.
- The "Restoring shared view..." startup screen no longer waits for every saved
  layer to finish restoring. It lifts once the shared camera, visual settings and
  first rendered frame are ready; heavy layers such as CCTV keep loading behind the
  visible app with their existing loading chip.
- CCTV live video now restarts from the live edge when the tab comes back after being
  hidden for 10 s or more. A hidden tab throttles the player's timers, so on return it
  asked the stream for segments that had been deleted in the meantime (404 and a freeze).
  Only the selected camera's feed is reloaded.
- CCTV live video no longer sits so far behind the live edge on short-segment streams
  (Denpasar, Mataram and several toll feeds): the fixed 5-segment live-sync distance
  left only a few seconds before the segment being fetched rolled off the upstream
  playlist. This is not the fix for the stale-segment 404s seen after a tab sat in the
  background (see "reload on tab return" below).
- Mataram's low-latency HLS playlists no longer make the player hammer the stream
  with reloads: the CCTV proxy now serves them as plain live playlists.

### Changed

- With a CCTV camera selected, its live monitor frame is now shown clean: no
  frustum wireframe or viewshed fill from the selected camera or its neighbors
  is drawn across it, and other cameras show only their icon. ADJUST mode still
  shows the selected camera's frustum so it can be edited. Camera icons that
  would be drawn on top of the live frame are hidden as well, and reappear when
  they move outside it or the camera is deselected.

### Removed

- The 3 ATCS Bandung demo cameras (Samsat, Buahbatu, Pasteur) were removed from
  the unofficial Indonesia pack: their upstream streams return 404 and no
  longer play.

### Added

- **58 more live Denpasar CCTV cameras (UNOFFICIAL SOURCE, demo only)** from the
  public ATCS Denpasar page (95 ATCS Denpasar cameras in total). Positions are
  guesses, as before: 38 are placed from the street or intersection name
  (`APPROX. LOCATION`), and 20 whose street is unknown sit on a ring around
  central Denpasar (`CITY-LEVEL ONLY`).
- **37 more live Denpasar CCTV cameras (UNOFFICIAL SOURCE, demo only)** from the
  public ATCS Denpasar page. Their positions are guesses: 21 are placed from
  the street name (`APPROX. LOCATION`), and 16 whose street is unknown sit on
  a ring around central Denpasar (`CITY-LEVEL ONLY`) and do not show where the
  camera really is.
- **14 live Jakarta toll-road cameras (UNOFFICIAL SOURCE, demo only)** from the
  Bina Marga CCTV Tol page (Akses Tanjung Priok and Becakayu; four Becakayu ramp cameras are placed even more roughly). The source has
  no coordinates, so their positions are **approximate** (interpolated from
  the KM marker, off by about 2 km or more) and every name says
  `APPROX. LOCATION`.
- **60 more live Bandung CCTV cameras (UNOFFICIAL SOURCE, demo only)** from
  `<Kota Bandung Pelindung host>`, spread across the city. They carry the same amber
  `⚠ UNOFFICIAL SOURCE` badge as the other Indonesian cameras and can be
  switched off with `CCTV_INDONESIA_UNOFFICIAL_ENABLED=0`. Camera heading is
  unknown, so their view cones are rough placeholders.

### Changed

- **Scenes dropdown is shorter and closes on scroll.** The popup is capped at
  about five rows (longer lists scroll inside it) so it no longer covers the
  shot list, and scrolling the panel or page closes it instead of leaving it
  floating.
- **Panel scrollbars now use the CCTV panel's cyan style** (Scenes panel and
  shot list, Context and Contacts panels, and the left/right panel stacks)
  instead of the native white bar.
- **Scope Intensity starts at 0%** on a fresh open (was 100%). Links that
  already carry an intensity value, and old links with none, restore as before.
- **New eagle logo** in the title bar, the loading screen and the browser tab
  icon, recolored cyan so it reads on the dark background. The old eye logo's
  pointer-following gaze effect no longer applies (the eagle is static).
- **Scene dropdown no longer clips long scene names.** The popup is at least
  as wide as the button and grows to fit the longest name.
- **A fresh start now opens on Esri Satellite instead of Google 3D.** Google
  3D is still available from the map-source row; its tiles stay hidden (and
  do not stream) until you pick it. Links without a `map=` choice also mean
  Esri.
- **Turning CCTV ON with no camera selected now lands on the live Denpasar
  camera instead of Austin.** If the catalog has no live Denpasar camera it
  uses a Denpasar seed, then the first camera.
- **The Scenes panel's scene dropdown now matches the CCTV camera dropdown**
  (dark, blurred, themed scrollbar) instead of the native white OS popup.

### Refactored

- **Sixteen oversized source files are now small modules with no behavior
  change.** `cctv`, `flights`, `militaryFlights`, `rocketLaunches`, `traffic`,
  `satellites`, `radio`, `aisLiveVessels`, `militaryAwareness`, `worldOverlay`,
  `gevRealtime`, `cockpitViewController`, `manager`, `ui`, `gevActions` and
  `annotationResolver` each become a thin parent (94–1,121 lines, e.g.
  `cctv.js` 5,453 → 446, `flights.js` 4,808 → 312, `ui.js` 4,426 → 809) plus
  sibling modules. Layer state moves into one `S` object per layer, classes
  use mixins, and every export and `*ForTest` hook stays on the parent.
  Source-text tests read the parent plus its modules through
  `readLayerSourceText`. The one-shot codemods used for the split are
  archived in `archive/split-codemods-2026/` and should not be rerun without
  review. See `docs/CURRENT-STATE.md` §Source layout.
- **`npm run test:track` no longer fails spuriously on a loaded machine.**
  Its frame-sampling windows and render-settle waits assumed a render rate
  that headless software GL does not reach at machine load above 8, which
  produced 2–9 false failures per run (ground-3d sampling windows, weld,
  display-floor). Windows now scale with real frame time; assertions are
  unchanged and three consecutive runs at load 9–11 passed 108/108.
- **`flights.js` and `militaryFlights.js` shared their dead-reckoning math as
  two near-duplicate private copies; it is now one shared module.** Extracted
  the ENU-frame extrapolation/interpolation engine (bracketing-fix
  interpolation, constant-rate-turn extrapolation, warm-up detection) into
  `src/data/deadReckoning.js` (`createDeadReckoning()`), using the same
  per-layer factory-closure pattern already established by
  `groundSnap.js`/`trailRenderer.js` — each layer creates its own instance
  with its own `renderDelaySec` and field-name readers (OpenSky's
  `velocity`/`true_track` vs. adsb.lol's `speedMps`/`track`), so the caches
  stay per-layer while the math is shared. No behavior change: the
  zero-allocation module-scratch discipline is preserved via a persistent
  `last` object callers read immediately after calling `deadReckon()`, and
  `flights.js`'s dev-only focus-evidence QA override becomes an optional
  constructor param the military layer omits. Also moved `approxDistanceKm`
  into the new module — it turned out to only ever exist in `flights.js`,
  not duplicated in `militaryFlights.js` as originally scoped, so this makes
  it available to both rather than de-duplicating it. `flights.js` drops
  from 5,338 to 5,172 lines, `militaryFlights.js` from 3,876 to 3,744 lines.
- **`flights.js` and `militaryFlights.js` shared their billboard/model
  presentation logic as two near-duplicate private copies; it is now one
  shared module.** Extracted the fleet-billboard visual contract (normal
  vs. Cockpit-far-dot rendering, rotation reset, TR-3B sprite-kind
  resolution, IR-boost model reload batching, TR-3B re-render on
  conversion/style change) into `src/data/aircraftPresentation.js`
  (`createAircraftPresentation()`), using the same per-layer factory-closure
  pattern as `deadReckoning.js`/`groundSnap.js`/`trailRenderer.js`: each
  layer creates its own instance, passing accessor closures for
  reassignable per-layer state (billboards/flight-data/tracked-icao maps
  get replaced wholesale by test-reset/destroy paths, so a captured
  reference would go stale) plus required callback params for genuine
  behavioral divergence (`resolveFleetColor`, `resolveFleetScale`,
  `cockpitFarColor`, `getModelSpec`). `militaryFlights.js` passes the same
  function for both `resolveFleetColor` and `cockpitFarColor` — its
  cockpit-far dot has no separate civilian-color branch, unlike
  `flights.js`. Deliberately **not** moved: `_modelSpec`/`_modelColor`/
  `_modelMatrix`/`_ensureModel`/`_updateTrackedModel` stay fully per-layer —
  their branch structures and asset catalogs genuinely differ, so unifying
  them would trade duplication for a leaky abstraction. As part of this
  extraction, two pre-existing inline-duplicate call sites in
  `militaryFlights.js` (the tracked-restore block in `_clearTracking`, and
  the poll-path billboard-add block) were routed through the new shared
  callbacks instead of being left as separately-flagged debt — this also
  resolves a pre-existing inconsistency between those sites and the
  layer's own fleet-tick presentation logic. `flights.js` drops from 5,338
  to 5,263 lines, `militaryFlights.js` from 3,876 to 3,824 lines. New
  `aircraftPresentation.js`: 294 lines.
- **`flights.js` and `militaryFlights.js` shared their model-ground-handoff
  logic as two near-duplicate private copies; it is now one shared
  module.** Extracted the world-transform builder, the ground-sample
  exclusion list, the grounded display-position resolver, the gap-proof
  billboard→model handoff, the model-ownership predicate pair, and the
  stale-grounded-contact re-floor sweep into `src/data/modelGroundHandoff.js`
  (`createModelGroundHandoff()`), using the same per-layer factory-closure
  pattern as `deadReckoning.js`/`groundSnap.js`: each layer creates its own
  instance via accessor closures for reassignable per-layer state
  (billboards/flight-data/tracked-icao maps get replaced wholesale by
  test-reset/destroy paths) plus required params for genuine divergence
  (`headingOffsetDeg`, `getModelSpec`). `militaryFlights.js`'s fleet handoff
  keeps a thin per-layer wrapper around the shared `driveFleetModelHandoff`
  so it can still apply its own per-class heading override, which the
  shared engine's default does not cover. The two files' stale-re-floor
  sweeps had one discovered behavioral discrepancy —
  `militaryFlights.js`'s inline "Round 6" loop skipped a contact a model
  already owns, `flights.js`'s did not — preserved verbatim via a required
  `gateStaleRefloorOnModelOwnsVisual` option rather than silently
  reconciled; which behavior is correct is left as an open follow-up, not
  decided by this extraction. Deliberately **not** moved: `flights.js`'s
  held-floor/corridor-warming system, which has zero `militaryFlights.js`
  counterpart and stays there, unshared, by design. As part of this
  extraction, a dead `GROUND_FLOOR_LIFT_M` import in `militaryFlights.js`
  (only used by the now-removed inline Round 6 loop) was trimmed.
  `flights.js` drops from 5,338 to 5,210 lines, `militaryFlights.js` from
  3,876 to 3,833 lines. New `modelGroundHandoff.js`: 265 lines.

### Added

- Permintaan data jalan untuk area kecil kini bisa dijawab langsung dari data area lebih besar yang sudah
  tersimpan (dipotong sesuai area), tanpa menunggu server OSM. Contoh: area kecil di Yogyakarta terjawab dalam
  24 ms dari data yang sudah ada.

### Fixed

- Data jalan yang sudah tersimpan di disk kini benar-benar disimpan 60 hari seperti seharusnya. Sebelumnya
  aturan itu tidak pernah berlaku sehingga data jalan kedaluwarsa setelah 7 hari dan harus diambil ulang dari
  server OSM.
- Data jalan lalu lintas kini lebih sering diambil dari cache saat kembali ke area yang sama dari ketinggian
  rendah. Sebelumnya ukuran area permintaan berubah sedikit setiap kali kamera bergerak, sehingga cache
  hampir selalu meleset dan harus menunggu server OSM lagi.
- **Traffic/aircraft/vessel detection labels (e.g. `VEH-XXXX` vehicle IDs)
  drew through the 3D CCTV monitor plane instead of being hidden behind
  it.** Root cause: the Universal Detection Overlay (`src/data/detection.js`)
  paints on a 2D canvas layered above the WebGL scene and only tested
  horizon/ellipsoid occlusion (`EllipsoidalOccluder.isPointVisible`) — it had
  no awareness of any 3D scene geometry, so an object's on-screen bracket/
  label always composited above whatever 3D geometry happened to be in front
  of it, including an active CCTV monitor plane. First fix attempt added a
  per-frame, per-object 3D line-of-sight test against the plane's real
  geometry (ray-vs-finite-rectangle intersection) — this correctly hid
  objects strictly behind the plane, but CCTV planes sit at the real-world
  coordinates of the road they're monitoring, so most nearby vehicle dots
  are naturally at similar-or-nearer camera depth than the plane and stayed
  unmasked, even while visibly overlapping it on screen (field report: the
  contamination was still visible after the depth-based fix shipped).
  Superseded with **screen-space masking**: the plane's four corners are
  projected into 2D screen space once per frame
  (`src/data/detectionPlaneOcclusion.js`, `projectPlaneScreenQuad`/
  `computeOcclusionPlaneScreenQuads`), and any object whose own on-screen
  position falls inside that projected rectangle (`isPointMaskedByPlanesOnScreen`)
  is masked — regardless of its 3D depth relative to the plane. Still zero
  scene raycasts (plane corners projected through the same per-frame
  view-projection matrix `detection.js` already uses for every object's own
  screen position), preserving the CCTV subsystem's existing "one raycast
  per activation, never per frame" invariant. Scoped to this one check only;
  every other layer's intentional "see contacts through terrain" behavior
  (`disableDepthTestDistance`) is unaffected. At most one CCTV plane can
  ever be showing at a time, so the check is a no-op whenever no CCTV plane
  is active.
- **Traffic/aircraft/vessel label CARDS (the text callout, not the bracket)
  still rendered inside the CCTV monitor plane after the screen-space-quad
  fix above shipped.** Field report: on the Jakarta "CCTV-DISKOMINFOTIK
  #JagaJakarta" (Gatot Subroto) camera, `VEH-XXXX` label cards still drew
  inside the plane's rectangle — reproducible on any camera/city, not
  specific to that one feed. Root cause: the screen-space-quad fix only
  ever tested a detectable object's raw bracket-anchor POINT against the
  plane's quad; it never tested the bracket's own drawn rectangle, nor the
  label card's own placed rectangle. A card is offset from its anchor by
  the bracket's half-extent plus an 8-12px gap plus the card's own width/
  height — routinely 40-100+ px away — so an anchor correctly outside the
  plane left the card free to still land on top of it. Fixed by adding
  `isRectMaskedByPlanesOnScreen()` (`src/data/detectionPlaneOcclusion.js`),
  a proper Separating Axis Theorem convex-polygon overlap test (an
  off-angle CCTV plane's screen quad is not necessarily axis-aligned, so a
  plain AABB check would be wrong), applied at both levels that were
  missing it: the bracket's own drawn rectangle (`detection.js`'s per-object
  loop) and every candidate corner placement's card rectangle inside
  `buildLabelPlacements()` (`src/data/detectionLabelGeometry.js`) — the
  latter is the actual fix for the reported bug. A label whose every corner
  is blocked by the plane is dropped for that frame rather than forced onto
  a corner that still overlaps it.
- **CCTV live-video monitor plane still flickered during playback after the
  decoded-frame dedup fix below.** Root cause: even deduped, every genuinely
  new video frame still swapped the plane's canvas-backed double-buffer
  texture, and Cesium fully destroys and recreates the GPU texture on every
  such reference reassignment (confirmed against Cesium's own `Material.js`
  source) — a real flash opportunity regardless of swap frequency. Fixed by
  binding the plane's material ONCE, at creation, to a hidden proxy `<video>`
  fed by `canvas.captureStream(12)` (`createProjectionProxyVideo()`) instead
  of the canvas directly — Cesium's native `HTMLVideoElement` texture path
  updates in place (`copyFrom`, no destroy/recreate) rather than swapping
  references, matching the 2D panel's `<video>` preview, which never
  flickered. The proxy's own source is the fixed-size projection canvas, so
  it's structurally immune to the two failure modes that ruled out binding
  the plane directly to the live upstream video (the 2026-09-22 fix below):
  a mid-stream decoded-size change, or an hls.js `recoverMediaError()`
  MediaSource reset. Falls back to the unchanged double-buffer swap if
  `canvas.captureStream` is unavailable. See `docs/DECISIONS.md` (2026-09-28
  entry) for the full root-cause history and the rejected higher-risk
  alternative (a manual `Cesium.Texture` + `copyFrom`).
- **CCTV live-video monitor plane flickered/flashed during playback, in every
  map regime.** Root cause: `drawProjectionFrame()`'s video branch bumped
  `canvasStamp` on every RAF tick whenever `video.readyState>=2`, with no
  check that the video had actually decoded a new frame since the last
  tick — unlike the image-feed path, which only redraws when
  `projectionFrameSignature()` detects genuinely different pixels. Every
  `canvasStamp` bump forces a double-buffer swap and a `planeMaterial.image`
  reassignment, and every such reassignment is a documented flash
  opportunity while Cesium rebinds the texture (same root cause already
  identified for image feeds' 2026-07 white-flash fix) — so a stalled/
  buffering HLS segment (when nothing new had actually decoded) still
  triggered a flash every single frame. Fixed by skipping the redraw/rebind
  when `video.getVideoPlaybackQuality().totalVideoFrames` hasn't advanced
  since the last tick — the same dedup philosophy as the image path, sized
  for video's ~12fps swap cadence (a per-tick pixel hash, as image mode
  uses, would be too costly at that rate). Falls back to the pre-fix
  always-redraw behavior when `getVideoPlaybackQuality` is unavailable, so
  nothing regresses on an environment without it.
- **Investigated and ruled out: CCTV monitor plane appearing "half-filled" in
  Google Photorealistic 3D Tiles mode (not reproducible in Esri satellite
  mode).** Hypothesized root cause was 3D-tile depth-test occlusion of the
  plane (it has no `disableDepthTestDistance` override, unlike the camera
  billboard). Built and ran an empirical raycast probe against the exact
  reported camera (Jakarta "JPO Gatot Subroto") sampling a 5×5 grid across
  the live plane geometry in both map regimes: 0/25 points occluded in
  `google-3d`, 0/25 in `esri-imagery` — identical, falsifying the occlusion
  hypothesis. No fix applied for this symptom; root cause remains open.
- **Splash screen ("Initializing photorealistic world...") stayed up for a
  flat, unconditional 1000ms on every ordinary boot**, even though the scene
  was already rendering well before that. Root cause: the loading-screen
  hide gate waited on `Promise.all([initialRestorePromise, timeout(1000)])`
  — a hardcoded timer with no relationship to actual render readiness.
  Replaced with a real first-painted-frame signal (`viewer.scene.postRender`,
  one-shot, with a bounded 5s fallback for WebGL context loss/headless
  environments) plus a much smaller 250ms minimum-visible floor purely to
  avoid a flash on unusually fast boots (`src/splashGate.js`, new). Removes
  ~750ms of pure artificial latency from a typical boot. The share-link
  recipient path's own separate ~1500ms "Restoring shared view..." delay is
  a deliberate, unrelated UX choice and is unchanged.
- **The app/tab could crash after load when several previously-enabled
  layers restored at once** (returning users, share-link recipients,
  Context-mode session restore, and Contacts/Global Context entry). Root
  cause: no cross-layer concurrency gate existed anywhere — bulk restore
  fanned out ALL saved-enabled layers' full `init/enable/update` lifecycles
  simultaneously via unthrottled `Promise.allSettled`, and CCTV alone can
  internally fan out up to 14 concurrent viewshed frustums on its own first
  update (~19.6s / ~193MB heap cold). Several such lifecycles running at
  once could exhaust GPU/memory and crash the tab. Fixed with one shared
  `p-queue`-backed concurrency gate (`RESTORE_CONCURRENCY = 4`) owned by
  `DataLayerManager`, applied at every bulk fan-out site: page-load restore,
  Context-mode session restore, Context-mode exit's layer teardown, and
  Contacts' own dependency auto-enable (previously self-bounded locally at
  4, now sharing the same global bound so it can't stack with a concurrent
  page-load restore). A single explicit user toggle is never delayed by
  this gate even while it's saturated by an in-flight bulk restore of other
  layers. Restoring many saved-enabled layers is now intentionally slower
  wall-clock (throttled, not parallel) — the correct tradeoff, not a
  regression.
- **CCTV coverage wireframe green flicker, reported on a laptop GPU (not
  reproducible on this project's own hardware).** Root cause: the frustum
  wireframe's corner rays and mount point could sit near-coincident with
  terrain/3D-tile depth (the ground-clamp only lifts the far-cap center, not
  the bottom corner pair — see the existing "true pyramid" clamp behavior),
  compounded by the wireframe's `depthFailMaterial` depending on the
  `EXT_frag_depth` WebGL extension, which Cesium's own docs warn can produce
  artifacts where unsupported/inconsistently supported — more likely on
  integrated laptop GPUs. Fix: lift the wireframe's corner/mount vertices
  (and, by design, the viewshed fill volume that shares them) a small
  constant distance off the surface along the local ellipsoid normal before
  they become entity positions (`WIREFRAME_ZFIGHT_LIFT_M`, `src/data/cctv.js`
  — same technique as `VESSEL_LIFT_M`/`GROUND_FLOOR_LIFT_M` elsewhere in the
  codebase). The monitor plane's `capCenter` is left unlifted, preserving
  the existing corner/plane coincidence invariant. This addresses a
  well-evidenced root-cause hypothesis via static analysis; it has not been
  visually confirmed against the actual laptop that reported the flicker.
- **`glCopySubTextureCHROMIUM` GL error still occurring on the 3D CCTV
  monitor plane despite two prior size-guard fixes** (rebuild-on-decoded-
  size-change, then a two-tick debounce, then an immediate park-on-mismatch
  guard — all now removed as dead code). Root cause: the plane's material
  was bound directly to the live `<video>` element, and Cesium's
  `Material.js` copies the video's current frame into that texture every
  render tick with **no size check at all** — while hls.js's
  `recoverMediaError()` (hit periodically on these unofficial feeds) resets
  the `MediaSource` with **no corresponding `videoWidth`/`videoHeight`
  change**, a window no JS-side size guard could ever detect. Fix: the
  monitor plane's material is now bound to the same fixed-size offscreen
  canvas used for image feeds from creation, and **never rebinds to the raw
  `<video>` element at any point** — video frames reach the plane only via
  `drawImage` (auto-scales any decoded size, eliminating the GL error class
  by construction) at a faster ~12fps double-buffer swap rate
  (`PROJECTION_VIDEO_SWAP_MS`) instead of image feeds' 1Hz. This entry
  supersedes and folds in the two prior "half frame" and repeat-GL-error
  changelog entries for the same root cause.
- **Street Traffic could freeze the tab ("Page Unresponsive") when zoomed
  into a dense city block.** The detailed road fetch (triggered close to the
  ground, including residential streets) could return thousands of OSM ways;
  the parser's cold-cell fallback height called a real, expensive raycast
  (`scene.sampleHeight()`) synchronously once per road with no cap, unlike
  every other scene query in the app. That fallback is now capped at 40 calls
  per fetch (`MAX_HEIGHT_FALLBACK_SAMPLES` in `src/data/traffic.js`); roads
  past the cap still get correct height moments later from the same batched
  ground-floor resolution every other road already relies on. See
  `docs/CURRENT-STATE.md` for details.
- **CCTV camera picker rendered as a plain white dropdown on Windows.** The
  picker was a native `<select>`; its open `<option>` popup is rendered by
  the OS/browser and ignores author CSS — Windows Chrome rendered it opaque
  white regardless of the dark closed-state styling, while macOS Chrome's
  native popup happened to honor the styling. Replaced with a custom
  `role="listbox"` control (`src/cctvCameraListbox.js` +
  `src/cctvPanelMixin.js`) so the open popup is ordinary page HTML/CSS,
  rendering identically on every platform. Full keyboard support (arrow
  keys, Home/End, Enter/Space, Escape) and click-outside-to-close are
  unchanged in behavior from a native `<select>`; see
  `docs/CURRENT-STATE.md` for details.
- **Follow-up: the new camera picker popup rendered as a large mispositioned
  dark rectangle over the panel.** The listbox's `position: fixed`
  coordinates were computed relative to the viewport, but
  `.cctv-panel-inner`'s `backdrop-filter` makes it the CSS containing block
  for `position: fixed` descendants — so the coordinates resolved against
  the panel instead of the screen. Fixed by reparenting the popup onto
  `document.body` at init (`src/cctvPanelMixin.js`), clear of any
  `backdrop-filter` ancestor.
- **Follow-up: the camera picker popup was too narrow, truncating every
  camera label.** The popup was sized to the trigger button's own width,
  but the trigger is only ~1/3 of the panel's width (it sits between PREV
  and NEXT). The popup now matches the CCTV panel's full content width
  instead (`src/cctvPanelMixin.js`).

### Refactored

- **Extracted `worldOverlay.js`'s source/domain registry and entry-normalizing
  validators into their own module, `src/overlays/worldOverlaySourceRegistry.js`.**
  File-split program, Wave 3 item #32. Moved verbatim: the `_sources`/
  `_domains` Maps and their append-only iteration-order lists (now exported
  named bindings `registrySources`/`registrySourceList`/`registryDomains`/
  `registryDomainList` — a stable `const` direct reference, not a per-layer
  factory closure like items #28-#31, since `worldOverlay.js` is a true
  module-level singleton and these bindings are never reassigned), every
  pure entry-normalizing/validating helper (`normalizeOverlayEntry`,
  `paintLaneForOverlayEntry`, `selectBoundedOverlayCohort`, `isProtected`,
  `normalizeDistanceScale`, `normalizeAltitudeScale`, `normalizeSourceOptions`,
  `snapshotCullPosition`, `assertSourceId`, `entryKey`, `compareStableKeys`),
  and the registry's own CRUD (`getOrCreateSource`, `getOrCreateDomain`,
  `rebuildSourceCohorts`). `normalizeOverlayEntry` is Cesium-agnostic in the
  registry (the host's `Cesium` namespace is threaded through as an explicit
  first argument rather than imported a second time); `worldOverlay.js` keeps
  its existing public `normalizeOverlayEntry(sourceId, entry)` export and
  signature as a one-line wrapper. `WORLD_OVERLAY_PAINT_LANES` moved to the
  existing shared-tokens module, `src/overlays/worldOverlayTokens.js` (both
  `worldOverlay.js`'s per-frame paint pipeline and the new registry need it,
  and `worldOverlay.js` imports from the registry, so defining it in either
  of those two would create an import cycle); `worldOverlay.js` re-exports it
  unchanged for `worldOverlay.test.mjs` and any other existing consumer.
  Host-owned state stays entirely in `worldOverlay.js` by design (see that
  module's own "Scope note" and the registry's docstring): the per-frame
  projection/solve/paint pipeline, `_records` (pooled paint-rect cache),
  `_customPaintLanes`/`_customPaintLaneList` (source-owned painters in fixed
  lanes), `invalidateHost`/`updateEntryDiagnostics`/`_diagnostics`, and the
  five public entry-mutation exports (`setOverlayEntries`, `upsertOverlayEntry`,
  `removeOverlayEntry`, `clearOverlaySource`, `setOverlaySourceVisible`), which
  now call into the registry's primitives and then do their own host-owned
  cleanup. No change to any of this module's ~8 existing public export names
  used by its 13 other importers. `worldOverlay.js`: 2393 → 1986 lines. New
  `worldOverlaySourceRegistry.js`: 467 lines. A sibling branch,
  `refactor/worldoverlay-ui-occluder-tracking-split` (item #24, splitting
  this same file's UI-occluder tracking into `worldOverlayOccluder.js`),
  forked from the same `main` commit and independently touched the same
  import block and constant-declaration region of `worldOverlay.js`; merging
  both into `main` produced a genuine two-location merge conflict, resolved
  by combining both sides' additions (both sets of imports/exports/the
  `normalizeOverlayEntry` wrapper are needed simultaneously) and dropping
  this branch's stale reintroduction of `OCCLUDER_PADDING_PX`/
  `OCCLUDER_REFRESH_MS`, which item #24 had already relocated to
  `worldOverlayOccluder.js`.
- **Extracted `flights.js`'s adsbdb type/route enrichment queue into its own
  module, `src/data/enrichmentQueue.js`.** File-split program, Wave 3 item
  #31 — the plan's own wording called this the "OpenSky enrichment
  queue/throttle," but the actual subsystem enriches via the community
  **adsbdb** API (type/registration/route lookups), a distinct upstream from
  OpenSky (which only supplies live position); the module and this entry are
  named for what the code actually does. Unlike Wave 3 items #28-#30, this is
  a `flights.js`-only relocation, not a two-file reconciliation:
  `militaryFlights.js` carries no adsbdb enrichment code at all (its aircraft
  are pre-classified from the military registry), confirmed via exhaustive
  grep before starting. Moved verbatim: the bounded fan-out queue (max 4
  concurrent, ≤5/s dispatch drip, priority lane for tracked/model-eligible
  planes, per-session dedup), the rolling token-bucket ambient-sweep budget,
  and the nearest-on-screen-first ambient fleet type-classification sweep.
  Same per-layer factory-closure pattern as `groundSnap.js`/
  `modelGroundHandoff.js`: `flights.js` instantiates its own
  `createEnrichmentQueue()` via accessor closures for its reassignable state
  (flight-data/billboard maps, tracked icao/entity, viewer, billboard
  collection) plus its own `applyFleetBillboardPresentation`/
  `syncModelToClass`/`updateTrackedLabelModel` callbacks. The
  `window.__GEV_ENRICH_AMBIENT_QA` seam `scripts/qa-enrich-ambient.mjs` drives
  is preserved unchanged. `flights.js`: 5338 → 5179 lines. New
  `enrichmentQueue.js`: 273 lines.

### Changed

- **All 13 data layers are now lazy-loaded.** Previously every layer module
  (flights, military, satellites, traffic, CCTV, radio, bikeshare, AIS
  vessels, rocket launches, military installations, military awareness/
  Contacts, earthquakes) was statically imported and registered eagerly at
  boot, regardless of whether the user ever enabled it. Each now registers
  via `DataLayerManager.registerLazy()` with a dynamic `import()` loader
  that only resolves the first time the layer is actually enabled (by UI
  toggle, voice command, or restored state). `ui.js` and
  `voice/gevActions.js` no longer reach directly into layer-module
  internals (`dataManager.layers.get(id).module...`) — both now go through
  a `DataLayerManager` facade (`callLayerMethod`, `getTrackedInfo`,
  `getContextSnapshot`, `subscribeLayer`, etc.), per this project's own
  stated layer/UI separation rule. `earthquakes`, `bikeshare`, `traffic`,
  `radio`, `rocket-launches`, and `cctv` achieve real separate-chunk code
  splitting; `flights`, `militaryFlights`, `satellites`, `aisLiveVessels`,
  `militaryInstallations`, and `militaryAwareness` stay bundled together
  because `militaryAwareness.js` and a few `gevActions.js` call sites read
  live, non-pure module state from them internally — an accepted, explicit
  tradeoff (`src/data/layerMetadata.js`, `docs/CURRENT-STATE.md`) rather
  than a risky internal extraction. `localLayers.js`'s bundled static
  datasets (dams, datacenters, submarine cables) stay eager by design —
  already lightweight, out of scope.
- **Closed the remaining EagleEye View rebrand gaps.** A prior rebrand pass
  renamed display-only text but deliberately left several things unchanged;
  this closes those gaps:
  - `localStorage` keys that still used the old dotted `godsEyeView.<feature>.<field>`
    convention (panel positions/collapsed state, CCTV calibration, scene
    project, voice cost tier/limits, cockpit weather toggle) are now on the
    existing colon `gev:<feature>:<version>` convention. A one-time,
    idempotent boot migration (`src/storageKeyMigration.js`, wired into
    `main.js`) carries a returning user's existing values forward under
    their new keys — nothing is lost, and the migration is safe to run more
    than once.
  - The voice assistant's spoken self-identification changed from "GEV Voice
    Control" to "EagleEye Voice Control" (`src/voice/voiceSystemPrompt.js`).
  - Remaining cosmetic old-brand text in `style.css`, `.env.example`, dev
    scripts (`dev-fresh.sh`, `dev-cctv.sh`, `dev-secure.sh`), internal Cesium
    `PostProcessStage` names, and outbound `User-Agent` strings in
    `vite.config.js` (proxy identification only — the embedded GitHub URLs
    and `Referer` header are unchanged, since the repository itself is not
    being renamed).
  - **Unchanged by design**: the `LICENSE` file's Bilawal Sidhu copyright
    notice (a legal requirement of the MIT license), the media credits in
    `docs/media/README.md`, the maintainer attribution and YouTube "God's
    Eye View" series links in `README.md`/`CONTRIBUTING.md`/`SECURITY.md`,
    `package.json`'s `name`/`author`/repository URLs (kept truthful to the
    real, unrenamed `bilawalsidhu/gods-eye-view` GitHub repository), and the
    internal `window.__godsEyeView` debug global (not user-visible).
- **Reduced token cost of working in this repo — doc restructuring + two
  small module extractions, no runtime behavior change.**
  - `docs/CURRENT-STATE.md` is now a present-tense reference only; the
    dated rationale/history it used to carry (performance-wave notes,
    threshold-change history, milestone asides) moved to the new
    `docs/DECISIONS.md`, added to the Canonical Docs Order in both
    `docs/CURRENT-STATE.md` and `CLAUDE.md`.
  - `CockpitViewController` moved out of `src/ui.js` into its own
    `src/cockpitViewController.js` (mechanical relocation, `ui.js` now
    imports it — no behavior change).
  - Global Context mode (the Contacts / Space Missions exclusive-layer
    session capture/restore, mode state machine, layer-change reaction
    handler, and panel button sync) moved out of `src/ui.js`'s
    `StyleManager` into a fourth prototype mixin,
    `src/contextModeMixin.js`, composed back in via `Object.assign` the
    same way as the three existing mixins (`panelAdaptiveLayoutMixin.js`,
    `cctvPanelMixin.js`, `radioPanelMixin.js`) — no behavior change.
    `ui.js` drops from 6,118 to 5,402 lines.
  - Navigation Authority (the camera-ownership generation/handoff system)
    and the Location Bar (city pill / POI / world-jump-transition /
    mini-status UI) moved out of `src/ui.js`'s `StyleManager` into a fifth
    prototype mixin, `src/navigationLocationMixin.js`, composed back in the
    same way as the four existing mixins — no behavior change. Orbit mode
    and `setOrbit()` stay in `ui.js` (same rationale as `setContextMode()`
    staying behind for the Context mixin: it's a distinct concern that only
    reads the navigation/location fields, not a part of navigation/location
    itself). `ui.js` drops from 5,402 to 4,916 lines.
  - `regionalBriefProxy()`/`weatherEffectsProxy()` and their fetch/cache
    helpers moved out of `vite.config.js` into
    `src/data/regionalProxyHandlers.mjs`; `vite.config.js` re-exports the
    two symbols `src/data/regionalProxy.test.mjs` imports directly, and
    imports back the shared Nominatim request queue so
    `nominatimSearchProxy()` (which stays in `vite.config.js`) keeps
    sharing one throttle with the moved reverse-geocode path, matching
    prior behavior exactly.
  - `.gitattributes` now routes new `docs/media/**/*.gif`/`*.png` through
    Git LFS (existing history is untouched — this only stops the repo
    growing further on new media); see `CONTRIBUTING.md` for the
    one-time `git lfs install` contributors need before adding new media.

### Performance

- **Continuous-render holds on the AIS Vessels, Street Traffic, Satellites,
  and Rocket Launches (mission-replay mode) layers are now conditional**,
  matching the pattern the render governor already used for detection and
  military awareness. Each of these previously forced the scene to repaint
  every vsync for its entire enabled lifetime, even while showing nothing
  that was actually moving on screen — the same measured cost class
  documented for the render governor itself (~60% GPU / ~54% of a CPU core
  idle-with-nothing-enabled before it existed). Now each layer holds
  continuous render only while it genuinely needs it (something visibly
  animating on screen) and releases it the rest of the time, so more layers
  can run together without the frame cost stacking up:
  - AIS Vessels holds only during an active focus/de-emphasis transition.
  - Street Traffic holds only while moving dots exist for the loaded viewport.
  - Satellites holds only while a catalog point is actually on screen.
  - Rocket Launches' mission-replay chase camera gets its own hold, scoped to
    just the replay's own duration, separate from the layer's existing
    always-on hold (unchanged) — the replay's per-frame occlusion sweep
    itself is intentionally not part of this change.
  Flights and Military Flights were audited too and intentionally left
  unconditional this round — their hold is currently load-bearing for the
  Intelligence HUD's aircraft brackets staying repainted; fixing that
  properly needs its own follow-up. See `docs/CURRENT-STATE.md` for the full
  per-layer breakdown.

### Added

- **New keyless basemap: Esri Dark Gray Canvas.** A muted, dark-styled ArcGIS
  Online basemap alongside the existing Esri Satellite/Bing/OSM/Google 3D map
  stacks — no API key required, pairs well with the app's HUD visual styles.
  Available as a chip in the bottom MAP SOURCE tray, via voice ("dark gray" /
  "dark mode" / "esri dark gray"), and via `set_map_stack`'s `esri-dark-gray`
  value. Falls back to OSM automatically if Esri is unreachable, same as the
  existing Esri Satellite stack.
- **Claude (Anthropic) voice backend — a temporary, opt-in alternative to
  OpenAI Realtime**, for users without an OpenAI voice budget. Since
  Anthropic has no speech-to-speech API, it's paired with the browser's own
  Web Speech API (`SpeechRecognition`/`SpeechSynthesis`) — turn-based
  (push-to-talk) rather than always-listening, and $0 per-turn cost for
  audio since STT/TTS never touch Claude. A `[GPT|CLAUDE]` pill appears next
  to the existing STD/MINI tier toggle in the voice tray, but only once an
  `ANTHROPIC_API_KEY` is configured (via **POWER UP**, `.env`, or Keychain)
  *and* the browser actually supports Web Speech (Firefox lacks it by
  default, so the pill simply doesn't appear there). Both backends share one
  mic button, one cost readout, and the exact same 28 GEV tool
  implementations (`src/voice/gevActions.js`) — Claude calls the same
  action runner OpenAI Realtime does, so nothing the app can do depends on
  which backend is talking. A bounded multi-turn tool loop
  (`src/voice/claudeToolLoop.js`) handles Anthropic's tool-use shape, which
  — unlike this app's single-shot treatment of OpenAI function calls — can
  ask for more tool calls after the first batch resolves. This is
  explicitly a stopgap: switch back to OpenAI Realtime once voice budget
  allows. See `docs/CURRENT-STATE.md`'s new "Voice Backend #2" section for
  the full design and known limitations (Space push-to-talk still only
  targets OpenAI; no automated end-to-end voice-loop test — see
  `TESTING.md`).
- Real, live HLS video for 5 Indonesian CCTV cameras (Jakarta, Bandung ×3,
  Denpasar) — an **UNOFFICIAL, internal-demo-only** source pack layered on
  top of the existing fictional seed cameras. Stream URLs were
  reverse-engineered via manual browser network inspection of public city
  CCTV portals (Jakarta Smart City, Bandung Dishub ATCS, Denpasar ATCS);
  there is no formal data-sharing agreement with any of these city
  governments, and this is not vetted for public/commercial deployment. A
  new server-side manifest-rewrite proxy (`src/server/hlsManifestProxy.mjs`
  + a `/api/cctv/media/:id/rel` sub-route in `vite.config.js`) resolves the
  multi-level relative-path HLS manifests these sources use, keeping the
  real upstream host server-side only; client playback goes through hls.js
  for browsers without native HLS support
  (`createProjectionRuntime`/`destroyProjectionRuntime` in
  `src/data/cctv.js`). The CCTV panel badge reads "⚠ UNOFFICIAL SOURCE" for
  every camera in this pack (`src/cctvPanelMixin.js`). Revoke at any time by
  setting `CCTV_INDONESIA_UNOFFICIAL_ENABLED=0` or deleting
  `config/cctv_sources.indonesia_unofficial.json` — see `DATA_SOURCES.md`
  for the full disclosure. The camera dropdown sorts these unofficial
  sources to the top (with a ⚠ prefix on the label) instead of leaving them
  buried among the ~500 live open-data cameras
  (`orderCctvCameraOptions` in `src/cctvPanelMixin.js`).
- Automatic fallback when Google Photorealistic 3D has no photo coverage at
  the current view. Google's photo-textured tiles only cover ~2,500 cities
  worldwide; elsewhere the map used to show a flat, near-white viewport with
  no indication anything was wrong (reported: interior Kalimantan,
  Indonesia). The app now detects this after the camera settles and
  silently switches to Esri Satellite imagery, with a toast explaining why.
  Flying back to a covered city and re-selecting Google 3D re-arms the
  detector.

### Added

- Permintaan data jalan untuk area kecil kini bisa dijawab langsung dari data area lebih besar yang sudah
  tersimpan (dipotong sesuai area), tanpa menunggu server OSM. Contoh: area kecil di Yogyakarta terjawab dalam
  24 ms dari data yang sudah ada.

### Fixed

- Data jalan yang sudah tersimpan di disk kini benar-benar disimpan 60 hari seperti seharusnya. Sebelumnya
  aturan itu tidak pernah berlaku sehingga data jalan kedaluwarsa setelah 7 hari dan harus diambil ulang dari
  server OSM.
- Data jalan lalu lintas kini lebih sering diambil dari cache saat kembali ke area yang sama dari ketinggian
  rendah. Sebelumnya ukuran area permintaan berubah sedikit setiap kali kamera bergerak, sehingga cache
  hampir selalu meleset dan harus menunggu server OSM lagi.
- Indonesia unofficial HLS cameras' 3D monitor plane no longer goes solid
  BLACK instead of live video (a separate bug from the Viewshed-occlusion
  fix below, which only addressed the plane being COVERED by a colored
  block — this one is the plane's own texture never updating at all). Root
  cause, confirmed via a live browser diagnostic session: Cesium's
  `ImageMaterialProperty` rebuilds its GPU texture only when the bound
  `HTMLVideoElement`'s *identity* changes, not when the video's decoded
  `videoWidth`/`videoHeight` changes mid-stream. These unofficial,
  reverse-engineered feeds do not guarantee a constant decoded frame size
  across HLS segments (observed non-16:9 sizes on the Bandung sources, e.g.
  704×576 then 640×480) — once a segment decodes at a different size than
  the one the texture was originally built at, every subsequent
  `copyFrom` texture upload silently fails
  (`GL_INVALID_OPERATION: glCopySubTextureCHROMIUM: the destination level of
  the destination texture must be defined`), freezing the plane on its last
  successfully-uploaded frame or leaving it black if that never happened.
  The 2D panel's canvas mirror was unaffected (`drawImage` auto-scales any
  source size to the fixed canvas), which is why the 2D preview stayed live
  while the 3D plane went dark. Fix: `drawProjectionFrame()`
  (`src/data/cctv.js`) now calls `rebuildVideoPlaneMaterial()` every
  projection tick, which tracks the decoded size the plane's current
  material was built at and, on a change, hands the plane a fresh
  `ImageMaterialProperty` instance bound to the same video element — forcing
  Cesium to treat it as a new bind and rebuild the texture at the new size.
- Indonesia unofficial HLS cameras' 3D monitor plane no longer renders as a
  solid hue-colored block (e.g. red for Bandung "Buahbatu") instead of live
  video when Viewshed coverage mode is on. Root cause: Viewshed mode's
  translucent per-camera fill volume (`createFrustumVolumePrimitive`) is
  welded to the exact same far-cap corners as the monitor plane, and renders
  with `cull: { enabled: false }` (both faces visible) — for the active
  camera, that fill sat directly over the plane's live video texture and,
  viewed from most angles, read as fully opaque. Fix: `refreshCoverageStyles()`
  (`src/data/cctv.js`) now skips building a fill volume for the active
  camera specifically while its monitor plane is showing; the hue-tinted
  wireframe (which doesn't occlude anything) still renders, so Viewshed
  mode's per-camera coverage-color identity is preserved for every other
  camera and restored for this one the moment its plane is hidden again.
- Indonesia unofficial HLS cameras' status badge no longer reads DEGRADED
  while their live stream is actually healthy. Root cause: the server-side
  health record (`vite.config.js`) is a single map keyed by camera id, shared
  between `/api/cctv/media/:id` (the real video stream) and
  `/api/cctv/frame/:id` (a still-image thumbnail endpoint). Video/HLS
  cameras have no still-image candidate — their `url` is an HLS manifest,
  not a JPEG — so `/frame/:id` always fell through to a Street
  View/synthetic fallback, which unconditionally set `status: 'degraded'`.
  The CCTV panel's preview `<img>` polled `activeCamera.frameUrl` (built
  unconditionally for every camera) on every ~10s UI refresh, so the
  fallback kept re-firing and stomping the healthy `status: 'ok'` that
  `/media/:id` had just set. Fix: `getPublicCameraState()`
  (`src/data/cctv.js`) now omits `frameUrl` for video-type cameras
  (`mp4`/`hls`/`webm`) entirely — their live view is the `mediaUrl`-driven
  monitor plane instead, so the panel never polls the doomed endpoint for
  them. `fetchCardFrame()` gained the same guard as a defensive backstop for
  the protected active-camera ambient-card lane, which bypasses the normal
  video-camera filter in `selectCctvLod()`.
- CCTV camera catalog no longer drops every seed camera (Jakarta and the
  other 15 Indonesian seeds, plus the original 8 cities' 18 seeds) the
  moment any live source pack (Austin Open Data, Caltrans, TfL London)
  successfully loads. `cctvLayer.init()` previously picked EITHER the
  live-source catalog OR the seed catalog outright
  (`catalogFromSources.length ? catalogFromSources : seedCatalog()`); in a
  normally-networked deployment live sources are non-empty by default, so
  seeds silently never rendered — defeating the fictional-seed fallback's
  whole purpose. `mergeSeedAndSourceCatalogs()` (`src/data/cctv.js`) now
  unions both catalogs by camera id (live source wins on an id collision),
  so seed-only cities keep their coverage alongside successfully-loaded live
  cameras instead of being replaced by them.
- Indonesia unofficial HLS cameras (Jakarta especially) no longer freeze on
  a single stale frame after a few seconds of playback, and the CCTV panel's
  2D preview no longer goes solid black for these cameras. Root cause,
  confirmed by direct upstream timing measurements: the unofficial Jakarta
  source (`<Jakarta Smart City stream host>`) is itself capacity-constrained —
  measured segment download times ranged 1–14s against ~7.5s segment
  duration, both through our proxy and fetched directly from the upstream,
  so hls.js was starving for segments and freezing on the last decoded
  frame; on a fatal error it then destroyed the player outright instead of
  attempting recovery. The 2D panel went black separately as a side effect
  of the DEGRADED-badge fix above: video/HLS cameras have no `frameUrl` to
  poll, but the panel had no `<video>` element to show their live decoded
  frames either. Fix: `attachHlsJs()` (`src/data/cctv.js`) now runs a
  bounded network/media-error recovery loop (`hls.startLoad()` /
  `hls.recoverMediaError()`, reset on the next successful `FRAG_BUFFERED`)
  before falling back to a full `hls.destroy()`, and raises
  `liveSyncDurationCount` from hls.js's default of 3 to 5 segments of
  buffer headroom against the upstream's own inconsistent segment timing.
  The 2D panel gained a `<video>` element (`index.html`) that mirrors the
  3D monitor plane's already-decoded frames via
  `canvas.captureStream()` (`getProjectionMirrorStream()` in
  `src/data/cctv.js`, wired through `_syncCctvVideoMirror()` in
  `src/cctvPanelMixin.js`) rather than opening a second hls.js connection
  to the same rate-limited unofficial upstream.
- HUD summary's "NEAR &lt;landmark&gt;" locality tag no longer matches
  landmarks up to 150km away. `NEAR_POI_MAX_KM` (`src/hudLocality.js`)
  tightened 150km → 50km after a report of the HUD reading "NEAR PURA ULUN
  DANU BERATAN (DENPASAR) 102KM" while parked over Kawah Ijen, East Java — a
  real POI, but a 102km reading doesn't read as "near" anything. The wider
  Indonesian POI catalog spreads city landmarks farther apart than the
  original 8 cities (Denpasar's own POIs span up to ~50km), so the old bound
  started matching across regions instead of within one. 50km was chosen as
  the smallest bound that still keeps every one of the 16 catalogued cities'
  own in-view POI matches intact (worst case 39.1km, Dubai).
- Added fictional/synthetic seed CCTV cameras (`CAMERA_SEEDS` in
  `src/data/cctv.js`) for the 8 Indonesian cities (Jakarta, Surabaya, Bandung,
  Medan, Semarang, Yogyakarta, Makassar, Denpasar) — 2 per city, anchored to
  existing `CITY_POIS` landmarks, same pattern as the original 8 cities'
  seeds. No live open-data CCTV source exists for these cities yet (only
  Austin Open Data, Caltrans, and TfL London are wired), so without seeds
  their camera catalog was empty while the original 8 cities always showed
  coverage.

### Refactored

- Split `src/ui.js`'s `StyleManager` class (10,340 lines) by moving its
  Adaptive Panel Layout, CCTV panel, and Radio panel method groups into
  three new prototype-mixin files — `src/panelAdaptiveLayoutMixin.js`,
  `src/cctvPanelMixin.js`, `src/radioPanelMixin.js` — composed back in via
  `Object.assign(StyleManager.prototype, ...)`. No runtime behavior change;
  `ui.js` drops to 7,754 lines. Shared panel-position constants moved to a
  new `src/panelPositionConstants.js`. Global Context panel intentionally
  not split this round (no dedicated QA gate; deferred).
- Moved `src/cameraVerbs.js`'s `fly_route` cinematic dolly state machine
  (`createRouteFlight`/`advanceRouteFlight`, and every route-only tuning
  constant, scratch Cesium object, and helper they alone use — `arcPoint`,
  `horizontalChord`, `signedTurnRad`, `routeCorridorCells`,
  `warmRouteCorridor`, `routeColdSeedFloorM`, `acquireCorridorFloor`,
  `probeMeshFloorM`) to a new sibling module, `src/cameraVerbsRouteFlight.js`.
  A pure relocation, not a refactor: the state machine already took an
  explicit `state` object as its first argument before the split, so no new
  closure/factory pattern was introduced. `cameraVerbs.js` re-exports every
  moved symbol `routeCinematics.test.mjs` imports from it, so no test or
  external import changed. `ROUTE_M_S` (the speed-word lookup) is exported
  from the new module and re-imported into `cameraVerbs.js`, since `flyRoute`
  there still validates the speed word against the same table — single
  source of truth, same pattern used for `DEFAULT_MOVING_SOLVE_MS` in the
  `worldOverlay.js` split below. `cameraVerbs.js`'s tick loop, `_active`
  motion slot, orbit/pan/tilt/rotate verbs, and `flyRoute` itself stay put.
  `cameraVerbs.js`: 1007 → 426 lines. New `cameraVerbsRouteFlight.js`: 632
  lines.

### Changed

- **Tuned the Google Photorealistic 3D Tileset's level-of-detail settings**
  for better GPU headroom when many data layers are active at once
  (`maximumScreenSpaceError: 24` instead of Cesium's untuned default of 16,
  `dynamicScreenSpaceError: true` pinned explicitly). Trades a small amount
  of distant-tile crispness for lower GPU load under combined fleet-3D-model
  + detection-overlay + post-process-style usage — see
  `docs/CURRENT-STATE.md`'s new "Photoreal tileset LOD tuning" note. Esri/
  OSM/Bing basemaps are unaffected.
- Location search (search box, voice fly-to, voice Radio location) now
  defaults to OpenStreetMap Nominatim and no longer requires a Google Maps
  API key. This is a temporary, reversible switch — set
  `GEOCODE_PROVIDER=google` (with `GOOGLE_MAPS_API_KEY` configured) to use
  Google Geocoding instead. New provider-abstraction module
  `src/geocodeProvider.js` (`forwardGeocode()`) normalizes both providers to
  the same result shape so downstream navigation-mode/viewport-framing logic
  in `src/locations.js` is unaffected either way. Requests to Nominatim are
  proxied server-side (`/api/nominatim/search` in `vite.config.js`, new
  `GEV_RATELIMIT_NOMINATIM_PER_MIN` opt-in throttle) to satisfy its required
  `User-Agent` header and request-spacing policy. Out of scope, unchanged:
  click-to-annotate geocoding, HUD/scene-context reverse geocoding, and
  Google Places-based view recovery all remain Google-only as before. The
  8 preset Indonesian/US/etc. cities (`CITY_POIS`) are static data and
  unaffected.
- Renamed the app's display name from "God's Eye View" to "EagleEye View"
  (title, README, docs, UI copy, code comments, Pinokio launcher, voice-tool
  descriptions sent to the Realtime API). Display-only: `godsEyeView.*`
  localStorage keys, `package.json` identity fields, `gevActions.js`/
  `gevRealtime.js` filenames, the GitHub repo URL, and references to Bilawal
  Sidhu's "God's Eye View" YouTube series are unchanged.
- Changed the app's default initial camera view from Austin, TX to Jakarta,
  Indonesia. Added a `jakarta` entry to `CAMERA_PRESETS` in `src/camera.js`;
  the `austin`/`sf`/`nyc` presets remain available. Cosmetic only — no layer
  or data-source logic changed.
- Added Jakarta to the Location dropdown menu (`CITY_POIS` in
  `src/locations.js`), with 5 landmark POIs (Monas, Istiqlal Mosque, Wisma 46,
  Selamat Datang Monument, Fatahillah Museum). This is a separate registry
  from `CAMERA_PRESETS` above — it drives the Location pills, voice
  `fly_to_location`, and CCTV seed placement. Also added `'jakarta'` to the
  `locationId` enum of the `fly_to_location`, `select_nearest_aircraft`, and
  `control_radio` voice tools in `vite.config.js` so voice commands can select
  it too.
- Documented 8 Indonesian metro cities (Jakarta, Surabaya, Bandung, Medan,
  Semarang, Yogyakarta, Makassar, Denpasar) in a new
  `MONITORED_CITIES_NO_FEED` list in `src/data/bikeshare.js`, matching the
  CCTV registry's Indonesia coverage. Verified (2026-09-09) that no
  Indonesian bikeshare operator currently publishes a GBFS feed — Jakarta's
  prior system ceased operating in late 2022 — so these cities are not added
  to the live `RAW_GBFS_CITY_REGISTRY` (which requires a real, working feed
  URL pair); this only stops them being silently absent from the codebase
  and gives a single place to wire a real feed in once one exists.
- Added the remaining 7 Indonesian metro cities (Surabaya, Bandung, Medan,
  Semarang, Yogyakarta, Makassar, Denpasar) to the Location dropdown menu
  (`CITY_POIS` in `src/locations.js`), completing the 8-city set started
  with Jakarta — 5 landmark POIs each (Denpasar has 6), coordinates verified
  via web search (2026-09-09). Three landmarks are geographic outliers from
  their city center — Candi Prambanan (~17 km from Yogyakarta) and Pura Ulun
  Danu Beratan (~50 km from Denpasar, in Bedugul) — included at the user's
  explicit request as well-known city-associated landmarks; one uses a
  coarser city-center approximation (Puputan Badung Square, Denpasar — no
  dedicated geocode found). Also added all 7 city ids to the `locationId`
  enum of the `fly_to_location`, `select_nearest_aircraft`, and
  `control_radio` voice tools in `vite.config.js`.
- **Returning sessions and rich share links now restore layers through a
  concurrency-limited, light-layers-first queue instead of loading
  everything at once.** Previously, a returning user (or a share-link
  recipient) with most/all data layers enabled had every one of them start
  its full init/enable sequence simultaneously — CCTV cold activation,
  satellite TLE fetches, and the bundled local datasets all firing in the
  same tick. Light layers (flights, military, earthquakes, traffic,
  military-installations, military-awareness) now restore first, with a cap
  of 4 concurrent in-flight restores; heavier layers (CCTV, satellites,
  radio, the bundled local-* datasets, submarine cables) fill in behind the
  cap. Sessions with 4 or fewer enabled layers see no change in behavior.

### Added

- Added a new Intensity slider (`#scope-intensity-slider`, 0–100%) for the
  Scope mask (the radial dark-corner vignette effect), separate from the
  existing on/off toggle and Feather slider. At 0% the mask disappears
  completely — a fully unobstructed view — while at 100% it looks exactly as
  it always has. This is a plain multiplier on the mask's painted outside
  opacity (`resolvePaintedAlpha()` in `src/scopeMask.js`), independent of the
  mask's existing 94–100% terminus/override band (`SCOPE_TERMINUS_MIN_PCT`/
  `MAX_PCT`), which is unchanged and still cannot be fully transparent by
  design. Persisted to share links via a new `sci` hash parameter
  (`src/sharelink.js`) and to saved scenes via `getVisualState()`/
  `applyVisualState()` (`src/ui.js`).

### Added

- Permintaan data jalan untuk area kecil kini bisa dijawab langsung dari data area lebih besar yang sudah
  tersimpan (dipotong sesuai area), tanpa menunggu server OSM. Contoh: area kecil di Yogyakarta terjawab dalam
  24 ms dari data yang sudah ada.

### Fixed

- Data jalan yang sudah tersimpan di disk kini benar-benar disimpan 60 hari seperti seharusnya. Sebelumnya
  aturan itu tidak pernah berlaku sehingga data jalan kedaluwarsa setelah 7 hari dan harus diambil ulang dari
  server OSM.
- Data jalan lalu lintas kini lebih sering diambil dari cache saat kembali ke area yang sama dari ketinggian
  rendah. Sebelumnya ukuran area permintaan berubah sedikit setiap kali kamera bergerak, sehingga cache
  hampir selalu meleset dan harus menunggu server OSM lagi.
- Traffic dots (Street Traffic layer) no longer drift off the road into
  nearby buildings. `parseRoads()`/`parseRoadsTimed()` in
  `src/data/traffic.js` previously sampled terrain/building height once, at
  each road's first vertex, and applied that single height to every waypoint
  on the road — so on any road crossing varying terrain or building height,
  later waypoints rendered at the wrong elevation. Each waypoint's height is
  now read from its own cell in the shared ground-floor cache
  (`src/data/groundFloor.js` + `src/data/meshFloorSampler.js`), the same
  batch-warm-then-read infrastructure `flights.js` already relies on. A
  waypoint whose cell hasn't resolved yet falls back to the road's original
  first-vertex height, so behavior degrades gracefully rather than dropping
  to sea level.
- Intelligence HUD text (classification banner, mission ID, mode label,
  locality readout, coordinates, sensor metrics) is now legible over any
  basemap color instead of blending into bright satellite imagery. The HUD's
  text color was a low-opacity tint with only a soft glow for contrast, which
  read as transparent against sunlit rooftops. `#intel-hud *` in `style.css`
  now outlines every HUD glyph with a solid dark 4-direction shadow, and each
  shader mode's text color (`HUD_COLORS` in `src/hud.js`) is raised to near-
  full opacity — contrast now comes from the outline, not the hue, so it
  holds in NORMAL, NVG, FLIR, and CRT modes alike.

## [0.1.1] — 2026-09-01 — Installation and live-data fixes

### Changed

- Tightened the README opening around keyless setup, source freshness, modeled
  experiences, and the accessibility of the provider stack.

### Added

- Permintaan data jalan untuk area kecil kini bisa dijawab langsung dari data area lebih besar yang sudah
  tersimpan (dipotong sesuai area), tanpa menunggu server OSM. Contoh: area kecil di Yogyakarta terjawab dalam
  24 ms dari data yang sudah ada.

### Fixed

- Data jalan yang sudah tersimpan di disk kini benar-benar disimpan 60 hari seperti seharusnya. Sebelumnya
  aturan itu tidak pernah berlaku sehingga data jalan kedaluwarsa setelah 7 hari dan harus diambil ulang dari
  server OSM.
- Data jalan lalu lintas kini lebih sering diambil dari cache saat kembali ke area yang sama dari ketinggian
  rendah. Sebelumnya ukuran area permintaan berubah sedikit setiap kali kamera bergerak, sehingga cache
  hampir selalu meleset dan harus menunggu server OSM lagi.
- Pinokio now recognizes its nested successful-install marker, so a completed
  one-click install exposes Start instead of returning to Install.
- The keyless `dev-fresh.sh` startup summary now names Esri World Imagery with
  keyless terrain and identifies OpenStreetMap as the fallback.
- All three VIIRS sources now reach the Active Fires layer. Merging a source's
  detections used argument spread, which exceeds the engine's argument limit on
  the two largest sources and dropped them entirely — leaving roughly a third of
  global detections while reporting each dropped source twice, once as
  successful with its real count and once as failed.
- `./scripts/dev-fresh.sh` no longer crashes on stock macOS bash 3.2 when no
  provider keys are exported: expanding the empty external-keys provenance
  array under `set -u` was fatal there. Launches with exported keys are
  unchanged.

### Security

- GBFS proxy body-size cap now measures the response in bytes
  (`Buffer.byteLength`) instead of JavaScript string length, so the
  `GBFS_MAX_BODY_BYTES` limit holds for multi-byte payloads and cannot be
  overrun by non-ASCII upstream responses.

## [0.1.0] — 2026-08-31 — One-click install, keyless boot, Provider Settings

### Added
- **One-click install** via Pinokio. Keyless boot lands on a live Esri World
  Imagery satellite globe with keyless terrain; OSM takes over automatically if
  Esri is unreachable, and the globe continues without terrain if its source is
  unavailable.
- **Provider Settings** (the POWER UP panel): add, replace, or remove API keys
  inside the app. Credential files are made owner-only before any secret is
  written — verified on macOS and Windows — and keys configured outside the
  panel are shown read-only, never rewritten.
- **Keyless capability responses**: the optional HUD summary and place-search
  endpoints return a deliberate "not configured" success instead of errors, and
  never consume rate-limit quota.
- `.gitattributes` normalizes line endings, so Windows clones pass the full
  test suite out of the box (#81 — thanks @ethanstoner).

### Changed
- README rewritten keyless-first around the provider ladder: zero keys → free
  Cesium ion (eligible personal, non-commercial use) → billing-enabled Google
  Maps.
- Browser-built data modules no longer import `node:fs`; a repo-wide boundary
  scan test keeps it that way (#83 — thanks @ethanstoner).
- Aircraft-identity voice answers explicitly cover operator, type, and route,
  and say so plainly when enrichment is unavailable instead of guessing.

### Security
- Provider Settings answers only local, unproxied requests and disables itself
  entirely whenever the server is shared. Public datacenter and dam datasets
  omit contact-oriented fields (see the dataset READMEs).

## Pre-release development history

The dated entries and internal milestone numbers below predate the first
tagged GitHub Release. They are retained as project history and do not
represent previously published GitHub Releases.

## [Unreleased] — 2026-08-24

### Added

- Added honest aircraft identity narration: callsign, operator, registration,
  type, and route come only from selected-contact context, and missing operator,
  route, or type enrichment is named explicitly.
- Added local, publication-compatible copies of the two README PNGs, with source
  records and third-party-license boundaries in `docs/media/README.md`.
- Added regression coverage for aircraft identity narration and optional-key
  loading feedback.

### Changed

- First-run presentation now opens with Detection `DENSE` at 75%, `ELASTIC`
  allocation, Fade 7%, Outside 1%, scope feather 11%, and aircraft 3D models in
  `PROXIMITY`. Stored state and share links still override these baselines.
- The 17 selected README GIFs remain unchanged and are documented separately
  from the two owner-published PNGs.
- Bundled datacenter and dam snapshots now omit contact-oriented fields and
  note values containing email or phone identifiers. Feature geometry, names,
  operator/capacity/river metadata, counts, and ODbL terms are unchanged.
- Public documentation and the L9 release matrix no longer reference non-public
  planning material or repository history.

### Added

- Permintaan data jalan untuk area kecil kini bisa dijawab langsung dari data area lebih besar yang sudah
  tersimpan (dipotong sesuai area), tanpa menunggu server OSM. Contoh: area kecil di Yogyakarta terjawab dalam
  24 ms dari data yang sudah ada.

### Fixed

- Data jalan yang sudah tersimpan di disk kini benar-benar disimpan 60 hari seperti seharusnya. Sebelumnya
  aturan itu tidak pernah berlaku sehingga data jalan kedaluwarsa setelah 7 hari dan harus diambil ulang dari
  server OSM.
- Data jalan lalu lintas kini lebih sering diambil dari cache saat kembali ke area yang sama dari ketinggian
  rendah. Sebelumnya ukuran area permintaan berubah sedikit setiap kali kamera bergerak, sehingga cache
  hampir selalu meleset dan harus menunggu server OSM lagi.
- A missing optional FIRMS key no longer turns the complete Environmental
  mission into `LOAD FAILED`. The FIRMS row still reports `KEY REQUIRED`, while
  earthquakes continue to load. Real lifecycle and fetch failures retain
  failure priority.
- The mapped-installations layer retries after an unavailable request when it is
  enabled or the camera settles.
- Aircraft trails attach to the rendered aircraft transform and remain near the
  rear center across headings. Parked aircraft do not draw a moving head
  segment.
- Grounded aircraft keep validated floor evidence through temporary terrain
  outages and wait for measured photoreal-surface evidence before a 3D model
  takes over from its billboard.
- Cockpit altitude uses aviation MSL data rather than Cesium render height.

### Security

- Production transitive dependencies resolve to patched DOMPurify and
  protobufjs releases without changing the Cesium version or application APIs.
- Production dependency audit reports no known advisories; remaining audit
  findings are confined to development and QA tooling.

## [Unreleased] — 2026-08-23

### Added

- Added a first-run mission launcher for Contacts, Space Missions,
  Environmental, and manual exploration.
- Added terrain-validity gating and bounded last-known placement for grounded
  aircraft models.

### Changed

- Environmental consistently presents both earthquakes and NASA FIRMS fires,
  with honest optional-key degradation.
- The tracked aircraft trail acceptance bar is visual: roughly rear-center,
  stable across headings, with minor hull overlap allowed and no conspicuous
  top, bottom, or lateral projection.

## [Unreleased] — 2026-08-18 to 2026-08-22

### Added

- Added the four-source Map Source tray, share-link v2 state, cockpit/context
  voice parity, MSL altitude readouts, and close-range tracked aircraft models.
- Added the L9 release-candidate matrix, AIS feed watchdog, voice cost controls,
  satellite classes, and the shared world-overlay host.
- Added deterministic first-run, map-source, floor, overlay, tracking, and
  aircraft-model regression harnesses.

### Changed

- Consolidated world labels, cards, tracked readouts, CCTV thumbnails, cable
  labels, mission labels, and detection presentation under shared allocation and
  lifecycle rules.
- Reduced idle rendering through the render governor and explicit scope mask.
- Improved cockpit layout, context restoration, keyless feed honesty, and
  aircraft 2D/3D handoffs.

### Added

- Permintaan data jalan untuk area kecil kini bisa dijawab langsung dari data area lebih besar yang sudah
  tersimpan (dipotong sesuai area), tanpa menunggu server OSM. Contoh: area kecil di Yogyakarta terjawab dalam
  24 ms dari data yang sudah ada.

### Fixed

- Data jalan yang sudah tersimpan di disk kini benar-benar disimpan 60 hari seperti seharusnya. Sebelumnya
  aturan itu tidak pernah berlaku sehingga data jalan kedaluwarsa setelah 7 hari dan harus diambil ulang dari
  server OSM.
- Data jalan lalu lintas kini lebih sering diambil dari cache saat kembali ke area yang sama dari ketinggian
  rendah. Sebelumnya ukuran area permintaan berubah sedikit setiap kali kamera bergerak, sehingga cache
  hampir selalu meleset dan harus menunggu server OSM lagi.
- Fixed degenerate depth picks, map-source restore states, route-camera motion,
  bright-ground label readability, grounded display flooring, and cross-layer
  tracking cleanup.
- Fixed stale overlay callbacks, parked-idle render leaks, cable-label sweep
  starvation, and several share-link state conflicts.

## [Unreleased] — 2026-08-02 to 2026-08-16

### Added

- Added Global Context modes, Cockpit briefing surfaces, Radio context,
  satellite mission replay, and real per-class aircraft models with adjacent
  provenance records.
- Added a shared screen-space overlay system with bounded allocation for labels,
  cards, callouts, detection brackets, and selected-object presentation.

### Changed

- Unified right-side product controls and responsive cockpit/map layouts.
- Migrated public-safe neighborhood geometry to DataSF and tightened safe local
  development defaults.
- Improved proxy resilience, annotation outline bounds, CCTV enable pacing,
  contact de-emphasis, and deterministic visual stacking.

## [Unreleased] — July 2026

### Added

- Added live NASA FIRMS fires, optional live TomTom traffic, Caltrans and TfL
  CCTV packs, CCTV viewsheds and direct-manipulation calibration, citywide CCTV
  cards, Natural Earth regions, analyst queries, and voice routing QA.
- Added the end-to-end vertical-datum system for aircraft, vessels, CCTV,
  annotations, trails, and terrain-aware rendering.
- Added aircraft class silhouettes, path-derived display heading, ADSBDB
  enrichment, cached CelesTrak TLE lookup, and next-ISS-pass prediction.

### Added

- Permintaan data jalan untuk area kecil kini bisa dijawab langsung dari data area lebih besar yang sudah
  tersimpan (dipotong sesuai area), tanpa menunggu server OSM. Contoh: area kecil di Yogyakarta terjawab dalam
  24 ms dari data yang sudah ada.

### Fixed

- Data jalan yang sudah tersimpan di disk kini benar-benar disimpan 60 hari seperti seharusnya. Sebelumnya
  aturan itu tidak pernah berlaku sehingga data jalan kedaluwarsa setelah 7 hari dan harus diambil ulang dari
  server OSM.
- Data jalan lalu lintas kini lebih sering diambil dari cache saat kembali ke area yang sama dari ketinggian
  rendah. Sebelumnya ukuran area permintaan berubah sedikit setiap kali kamera bergerak, sehingga cache
  hampir selalu meleset dan harus menunggu server OSM lagi.
- Fixed elevated-airport aircraft placement, vessel sea-surface placement,
  close-zoom FIRMS anchors, antimeridian region framing, annotation resolution,
  cross-layer tracking ownership, and CCTV projection lifecycle issues.

## [Unreleased] — June 2026

### Added

- Added OpenAI Realtime voice control, scene-aware entity context, viewport image
  grounding, the AI HUD summary, live AIS vessels, infrastructure layers, map
  source switching, free-text navigation, and server-side data proxies.
- Added hybrid map annotations, 3D aircraft, panoptic detection, tracking
  harnesses, and public data attribution.
- Added MIT source licensing, security guidance, contribution guidance, data
  source notices, and third-party asset boundaries.

### Changed

- Removed the experimental AI video-edit style and retained seven deterministic
  visual styles.
- Moved Realtime text-history trimming to the server-side retention policy while
  keeping only the latest viewport image in conversation context.

## [0.7.0] — 2026-02-18

- Added the Bikeshare Pulse layer and panoptic label improvements.
- Improved tracked-item boxes, post-render alignment, and CCTV projection
  quality.
- Removed the experimental shift-drag CCTV calibration interaction.

## [0.6.0] — 2026-02-10

- Added the initial multi-layer 3D globe experience, visual styles, live
  aircraft, satellites, earthquakes, CCTV, traffic, FIRMS, infrastructure, and
  performance controls.
- Added entity inspection, tracking, scenes, keyboard controls, and shareable
  views.

## [0.1.0] — 2026-02-09

- Initial project version.
