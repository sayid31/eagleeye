# QC Sistem EagleEye View

> Checklist QC lengkap untuk seluruh sistem, dipakai owner dan tester sebelum rilis atau deploy staging.
> Sumber kebenaran perilaku: `docs/CURRENT-STATE.md` (lalu `docs/DECISIONS.md`, `CHANGELOG.md`). Dokumen ini hanya mengacu, tidak menggantikan.
> Versi `package.json` saat ditulis: `0.1.1`. Disusun 2026-12-04.

## Cara pakai

1. Kerjakan berurutan dari bagian 0. Bagian 1 (gate otomatis) harus hijau sebelum QC manual bagian 2-11 bernilai.
2. Setiap butir: **apa** yang dicek, **cara** (perintah persis, atau halaman/route + aksi), **hasil** yang diharapkan.
3. Centang `- [x]` hanya jika hasil sama persis. Beda satu hal pun: biarkan kosong, catat di tabel hasil (akhir dokumen).
4. Perintah dan label UI ditulis apa adanya (Inggris). Jangan diterjemahkan saat dicari di layar.
5. Jangan pernah menempel nilai key/secret/password ke catatan QC. Cek hanya nama, panjang, atau jumlah.

## Legenda

| Tanda | Arti |
|---|---|
| `- [ ]` | belum dicek |
| `RESULT:` | hasil yang diharapkan (harus cocok) |
| `OWNER-RUN` | hanya bisa dikerjakan owner (mesin/akun/key khusus); tester lain tandai SKIPPED |
| `(perlu dicek)` | klaim/angka belum terverifikasi terhadap dokumen/kode saat checklist ini ditulis |
| `[KEY]` | butuh API key; tanpa key hasil yang benar adalah status "KEY REQUIRED"/degraded, bukan gagal |
| `[NET]` | bergantung upstream publik; gagal sesaat belum tentu regresi (lihat bagian 13) |
| `$BASE` | origin server yang diuji, mis. `http://localhost:4173` |

---

## 0. Persiapan

- [ ] **Branch dan commit** tercatat. Cara: `git branch --show-current && git rev-parse --short HEAD && git status --short`. Hasil: branch rilis/staging yang dimaksud; tidak ada file tracked yang berubah (file untracked catatan boleh).
- [ ] **Dependensi sesuai lockfile**. Cara: `bun install --frozen-lockfile`. Hasil: selesai tanpa error dan tanpa mengubah `bun.lock`.
- [ ] **Versi Node/Bun**. Cara: `bun run doctor`. Hasil: Node memenuhi `>=24.14.0 <25 || >=26 <27`, Bun terdeteksi (minimal 1.4.0, CI memakai 1.4.4), tidak ada error dependensi. Doctor tidak mencetak nilai key.
- [ ] **Node 24 untuk benchmark alokasi**. Cara: `node --version`. Hasil: mayor 24 jika dua benchmark alokasi harus ikut (lihat 1.1); selain 24 keduanya di-skip dengan peringatan.
- [ ] **Key yang ada di `.env` (cek nama saja)**. Cara: `bun run doctor` (bagian provider keys), atau per nama `grep -cE '^OPENAI_API_KEY=.+' .env` (hasil `1` = terisi, `0` = kosong; jangan tampilkan baris). Ulangi untuk: `BETTER_AUTH_SECRET`, `SUPER_ADMIN_EMAILS`, `GOOGLE_MAPS_API_KEY`, `CESIUM_ION_TOKEN`, `AISSTREAM_API_KEY`, `TOMTOM_API_KEY`, `FIRMS_MAP_KEY`, `OPENSKY_CLIENT_ID`, `OPENSKY_CLIENT_SECRET`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`. Hasil: catat key mana yang terisi; bagian 5-6 menyesuaikan.
- [ ] **Login terkonfigurasi**. Cara: `bun run doctor` (bagian "Login (auth) readiness"). Hasil: `BETTER_AUTH_SECRET` ada dan >= 32 karakter, `SUPER_ADMIN_EMAILS` valid, `BETTER_AUTH_URL` valid, auth database terbaca; warning hanya informasi (exit code doctor tidak ikut).
- [ ] **Migrasi auth database**. Cara: `bun run auth:migrate`. Hasil: mencetak nama tabel dan versi, tanpa error (server juga melakukannya saat start).
- [ ] **Port dan origin cocok**. `PORT` (default `4173`) dan `BETTER_AUTH_URL` (default `http://localhost:<port yang didengar>`) harus satu origin. Port dev bisa diubah, mis. `3001`. Cara: set keduanya di `.env` (`PORT=3001`, `BETTER_AUTH_URL=http://localhost:3001`), lalu `bun run dev`. Hasil: halaman terbuka di `$BASE`. Salah cocok = semua `POST/PATCH/DELETE /api/*` dijawab `403 ORIGIN_NOT_ALLOWED`; ini bukan bug aplikasi. Tautan `127.0.0.1` juga ditolak (origin harus persis sama).
- [ ] **`test:track` membaca port dari `.env`**. `scripts/authCheckout.mjs` memakai `PORT`/`BETTER_AUTH_URL` dari `.env` yang sama dengan server; `--url` default `http://localhost:4173`. Hasil: jika port dev bukan 4173, jalankan `bun run test:track -- --url $BASE/app` atau samakan `.env`. Server harus dijalankan dari checkout dan env yang sama.
- [ ] **Jangan matikan dev server milik orang lain**. Gate memakai port privat sendiri (`--port`) dan hanya mematikan PID miliknya.
- [ ] **Akun uji tersedia**: satu `user`, satu `admin`, satu `super_admin` (email di `SUPER_ADMIN_EMAILS` + password via `bun run auth:set-password -- --email <email>`, atau Google). Dibuat lewat `/dev` → Users & Admins → Create account.

---

## 1. Gate otomatis

### 1.1 Unit suite, build, regresi tracking

- [ ] **Unit test**. Cara: `bun run test`. Hasil: 0 gagal. Jumlah total bergantung versi Node (dua suite alokasi hanya jalan di Node 24; di mayor lain dilewati, jumlah total berkurang 14). Satu skip pada Linux/macOS (`Windows production hardener ...`) normal.
- [ ] **Benchmark alokasi (Node 24 saja)**. `src/data/focusAllocations.test.mjs` dan `src/overlays/worldOverlayAllocation.test.mjs` dijalankan serial dengan `--expose-gc`. Hasil: lulus di Node 24. Di Node lain di-skip dengan peringatan, tandai "tidak terverifikasi" kecuali `GEV_REQUIRE_ALLOCATION_GATE=1` dipakai.
- [ ] **Satu file test**. Cara: `node --test src/data/traffic.test.mjs`. Hasil: lulus (cek runner node:test berfungsi; jangan `bun test`).
- [ ] **Build produksi**. Cara: `bun run build`. Hasil: `built in ...`, tanpa error. Satu peringatan chunk besar (>1500 kB) sudah ada sebelumnya, bukan regresi.
- [ ] **Regresi tracking (browser headless nyata)**. Prasyarat: dev server hidup dengan `.env` yang sama. Cara: `bun run test:track`. Hasil: `RESULT: <N> passed, 0 failed, <M> skipped` (rujukan terakhir di dokumen proyek: 108 passed, 0 failed), dan tidak ada error konsol baru. Cakupan: tidak ada jitter model 3D vs HUD, tidak ada pull-out saat ganti target, tidak ada entitas yatim antar-layer, init bersih semua layer.
- [ ] **Akun harness dibersihkan**. Setelah `test:track`, akun `track-harness@example.invalid` tidak tersisa di `/dev` → Users & Admins (dihapus otomatis di akhir run; sisa run yang crash dihapus pada start berikutnya).

### 1.2 Gate UI (React: `/login`, `/account`, `/admin`, `/dev`)

- [ ] **Kontras token**. Cara: `bun run qa:contrast`. Hasil: `contrast: N/N pairs pass` (tanpa `FAIL`), light dan dark. Wajib jika `src/ui/tokens.css` disentuh.
- [ ] **Gate UI per halaman**. Cara: `bun run qa:ui -- --only <page-id> --port <port-sendiri>` (default 4461 bisa bentrok bila dua run sejajar). Hasil: exit 0; axe (WCAG 2.2 AA serious/critical = 0), reflow 390 px, konsol bersih, probe keyboard lulus, isolasi build lulus.
- [ ] **Matriks penuh**. Cara: `bun run qa:ui -- --all-roles --port <port-sendiri>`. Hasil: exit 0, 0 halaman gagal. Memakan kira-kira 10 menit dan bisa flaky di bawah beban (probe timeout sekali lalu lulus saat diulang tercatat pernah terjadi); ulangi probe yang gagal sendiri sebelum menyimpulkan regresi.
- [ ] **Isolasi CSS peta**. Termasuk dalam `qa:ui`: CSS peta (`style.css`) tidak berubah dan Tailwind/React tidak masuk bundel peta. Gagal = ada yang mengedit `style.css` untuk UI admin/login.
- [ ] **Id halaman terdaftar** di `scripts/qa-ui/pages.mjs` (pakai pada `--only`): `landing`, `login`, `login-dev-google`, `login-session-notice`, `login-refused`, `login-not-configured`, `account`, `account-security`, `account-google`, `account-password`, `account-password-forced`, `admin-overview`, `admin-users`, `admin-login-log`, `admin-audit`, `dev-overview`, `dev-users`, `dev-login-log`, `dev-audit`, `dev-kill-switches`, `dev-usage`, `dev-ai-usage`, `dev-api-keys`, `dev-ai-provider`, `dev-ai-general`, `dev-ai-persona`, `dev-server-log`, `dev-server-log-audit`, `dev-server-log-actions-mixed`, `dev-server-log-actions-empty`, `dev-server-log-health`, `dev-ui-kit`, serta varian collapsed/avatar/mocked lainnya. Hasil: halaman yang baru ditambah sudah masuk daftar.

### 1.3 Harness `scripts/qa-*.mjs` (browser headless; jalankan satu per satu, jangan paralel)

> Hampir semua default ke `http://localhost:4173` dan **belum login** (CLAUDE.md: "The other `scripts/qa-*.mjs` harnesses do not sign in yet"). Terhadap server yang mewajibkan login, minta URL/port yang tepat lewat `--url <url>` atau env `QA_BASE_URL=<url>`, dan perlakukan "ditolak login" sebagai batasan harness, bukan bug (lihat bagian 13). Pengecualian: `test:track` dan `qa:boot-timing` mencetak sesi sendiri.

| Harness | Cakupan | URL |
|---|---|---|
| `scripts/qa-l9-matrix.mjs` | Gate rilis kandidat: grup A repo (unit, build, scan secret), B feed keyed, C satu sesi browser, D semua harness lain, M manual (selalu SKIPPED/OWNER-RUN). Exit 0 = tanpa FAIL, 1 = ada FAIL, 2 = target tak terjangkau | `--url`; opsi `--cheap`, `--only A,B`, `--skip`, `--list`, `--json out.json` |
| `scripts/qa-firstrun.mjs` | Launcher first-run (8 seksi) + kontrol negatif `--teeth` (exit 1 = kontrol sehat, 2 = tidak) | `--url` |
| `scripts/qa-map-source-tray.mjs` | Tray MAP SOURCE (enam chip), basemap, tautan `map=` lama diabaikan | `QA_BASE_URL` |
| `scripts/qa-cctv-v2.mjs` | Invarian CCTV v2: raycast sekali per aktivasi, geometri frustum, kalibrasi, frame loop | `--url` / `QA_BASE_URL` |
| `scripts/qa-traffic.mjs` | Layer Traffic TomTom live (butuh key) + fallback keyless (default port 4410) | `--url http://localhost:<port>/app` |
| `scripts/qa-firms.mjs` | FIRMS live, kartu, KEY REQUIRED, STALE (default port 4420, butuh key) | `--url http://localhost:<port>/app` |
| `scripts/qa-radio.mjs` | Layer Radio dengan fixture 750 stasiun | `--url` / `QA_BASE_URL` |
| `scripts/qa-voice-routing.mjs` | Perilaku tool suara lewat `__gevVoiceCommands.runner` tanpa model | `--url` |
| `scripts/qa-vessel-cards.mjs`, `qa-focus-evidence.mjs`, `qa-height-datum.mjs`, `qa-floor-hold.mjs`, `qa-cockpit-utility.mjs` | Kartu kapal, fokus/horizon, height-datum, floor hold, cockpit | `--url` / `QA_BASE_URL` |
| `scripts/qa-boot-timing.mjs` | Waktu boot (lihat bagian 11); mencetak angka, tidak lulus/gagal | `--url`, `--runs`, `--allow-dev` |

- [ ] **`qa-l9-matrix`**. Cara: `node scripts/qa-l9-matrix.mjs --url $BASE --json /tmp/l9.json`. Hasil: baris akhir `TOTAL ... 0 FAIL`, `0 HARNESS-CRASH`; item butuh key yang tidak ada = SKIPPED dengan tag OWNER-RUN (bukan FAIL).
- [ ] **`qa-firstrun`**. Cara: `node scripts/qa-firstrun.mjs --url $BASE`. Hasil: `RESULT: <N> passed, 0 failed`. Lalu `node scripts/qa-firstrun.mjs --url $BASE --teeth`: exit `1` (kontrol negatif sehat).
- [ ] **`qa-map-source-tray`**. Cara: `QA_BASE_URL=$BASE bun run qa:map-source-tray`. Hasil: semua cek lulus.
- [ ] **`qa-cctv-v2`**. Cara: `node scripts/qa-cctv-v2.mjs --url $BASE`. Hasil: `RESULT: <N> passed, 0 failed`.
- [ ] **`qa-radio`**. Cara: `node scripts/qa-radio.mjs --url $BASE`. Hasil: `RESULT: <N> passed, 0 failed`.
- [ ] **`qa-voice-routing`**. Cara: `node scripts/qa-voice-routing.mjs --url $BASE`. Hasil: semua cek lulus.
- [ ] **`qa-traffic` dan `qa-firms` `[KEY]`**. Hanya bila key TomTom/FIRMS ada. Tanpa key: tandai SKIPPED (OWNER-RUN).
- [ ] **Semua harness serial**. Menjalankan beberapa Puppeteer paralel menjenuhkan SwiftShader dan memberi gagal palsu; jalankan satu per satu.

---

## 2. Login dan role

Rujukan: `docs/CURRENT-STATE.md` bagian "Login (email + password, three roles, route gates)". Cek dengan curl tanpa cookie memakai `curl -s -o /dev/null -w "%{http_code} %{redirect_url}\n" $BASE/<path>`.

### 2.1 Tanpa sesi (anonymous)

- [ ] `/` (landing): `200`, publik.
- [ ] `/login`: `200`, kartu email + password.
- [ ] `/app`, `/admin`, `/dev`, `/account`: `302` ke `/login?next=<path>` (ditambah `&notice=session` bila cookie basi; halaman login menampilkan "Session ended. Please sign in again.").
- [ ] Route API apa pun, mis. `$BASE/api/me/avatar`: `401 AUTH_REQUIRED`. `GET /api/me`: JSON `{configured, signedIn:false, ...}` (boleh anonim).
- [ ] Path tak dikenal atau file di luar allowlist (mis. `/package.json`, `/.env`): `404` (atau `403` dari fs.deny di dev). Tidak pernah `200`.
- [ ] `POST /` atau metode non-GET ke halaman: `404`.

### 2.2 Per role (login lewat `/login`, lalu buka tiap halaman)

| Halaman | user | admin | super_admin |
|---|---|---|---|
| `/` | landing | landing | landing |
| `/app` | peta | peta (tombol konsol ke `/admin`) | peta (tombol konsol ke `/dev`) |
| `/admin` | redirect ke `/app` | halaman admin | halaman admin |
| `/dev` | redirect ke `/app` | redirect ke `/admin` | halaman dev |
| `/account` | ya | ya | ya |
| `/login` (sudah masuk) | redirect ke home | redirect ke home | redirect ke home |

- [ ] Tiap sel tabel di atas cocok. Home per role: `user` `/app`, `admin` `/admin`, `super_admin` `/dev`.
- [ ] **Role admin di `/admin/users`** hanya melihat akun `user` (tidak melihat admin/super_admin). Di `/dev/users` super_admin melihat semua.
- [ ] **`mustChangePassword`**: akun baru/reset admin memaksa `/account/password`; semua halaman lain redirect ke sana; tidak ada navigasi keluar sampai password diganti. Sukses: toast "Password changed." lalu ke home setelah ~1,4 detik.
- [ ] **Capability user** (`layers`, `ai`, `premium`, dari `/admin/users` → Edit): akun dengan toggle mati melihat banner `#account-banner` "Some features have not been enabled by an admin yet:" (tombol Close; dismiss tersimpan per sesi). `layers` mati: switch layer terkunci + tooltip "Not yet allowed by an admin". `ai` mati: mic terkunci (`LOCKED`). `premium` mati: Google 3D/Bing tidak tersedia, pesan "Premium map is not yet allowed by an admin". Admin dan super_admin tidak pernah melihat banner.

### 2.3 Password, throttle, Google

- [ ] **Kebijakan password** (`/account/password`): minimal 12 karakter untuk `user`, 15 untuk `admin`/`super_admin`; tidak boleh sama dengan email, bagian lokal email, atau nama. Hasil: server `400 PASSWORD_WEAK`, checklist live di form mengikuti aturan.
- [ ] **Pesan salah password**: salah password dan akun ter-throttle memberi teks yang sama, "Incorrect email or password." Akun nonaktif: "Account deactivated, contact an admin." (hanya setelah password benar). Akun Google-only: "This account signs in with Google."
- [ ] **Throttle akun**: 5 kali salah berturut-turut pada satu email, lalu percobaan ke-6 tetap `401 INVALID_EMAIL_OR_PASSWORD` walau password benar; jeda 2^(n-5) menit, maksimum 15 menit. Buka kunci: `bun run auth:unlock -- --email <email>`. Email tak dikenal juga di-throttle.
- [ ] **Batas per IP**: sign-in 3 per 10 detik per IP; berlebih menampilkan "Too many attempts from this network..." (429).
- [ ] **Login Log** (`/dev/login-log`) mencatat setiap percobaan dengan reason (`bad_credentials`, `throttled`, `disabled`, `rate_limited`, `google_only`, `google_denied`).
- [ ] **Tidak ada self sign-up/reset**: tidak ada tombol sign up; "Forgot password?" hanya membuka teks "Contact your admin...".
- [ ] **Google login hanya super_admin** `[KEY]`: tombol "Sign in with Google" muncul hanya di `/login?next=/dev` (atau `/dev/...`) dan hanya jika `GOOGLE_CLIENT_ID` + `GOOGLE_CLIENT_SECRET` keduanya ada. Di `/login` biasa tidak muncul. Email non-super_admin lewat Google ditolak (`google_denied`, pesan Google generik).
- [ ] **Redirect URI Google per origin**: di Google Cloud Console (OAuth client Web application) daftarkan `<BETTER_AUTH_URL>/api/auth/callback/google` untuk setiap origin yang dipakai (mis. `http://localhost:4173/...`, `http://localhost:3001/...`, domain staging https). Origin yang belum terdaftar gagal di sisi Google, bukan di aplikasi.
- [ ] **`/api/auth/*` allowlist**: `curl -s -o /dev/null -w "%{http_code}\n" -X POST $BASE/api/auth/sign-up/email` → `404`.

### 2.4 Sign out dan avatar

- [ ] **Konfirmasi sign out di 4 permukaan**: (1) landing (menu profil), (2) peta (top bar), (3) `/account`, (4) menu akun sidebar `/admin` dan `/dev`. Klik "Sign out" membuka dialog "Sign out?" / "You'll need to sign in again to use EagleEye View." dengan Cancel terfokus pertama. Cancel, Esc, atau klik backdrop menutup dialog, tetap masuk, fokus kembali ke pemicu. Hanya tombol konfirmasi yang memanggil `POST /api/auth/sign-out` lalu reload.
- [ ] **Avatar foto Google** `[KEY]` (hanya akun Google): `GET /api/me/avatar` dari sesi tersebut `200`, `content-type` gambar, `Cache-Control: private, max-age=86400`, `ETag`, `X-Content-Type-Options: nosniff`; permintaan ulang dengan `If-None-Match` `304`. Browser tidak pernah menghubungi `googleusercontent.com` (cek tab Network). `/api/me` memuat `avatarUrl` berformat `/api/me/avatar?v=<8 hex>`.
- [ ] **Tanpa foto**: akun password menampilkan inisial; `avatarUrl` `null`. Tanpa sesi, `/api/me/avatar` → `401`.

---

## 3. Landing (`/`)

- [ ] **Anonim**: tombol header/hero "Sign in" menuju `/login`; tidak ada tombol sign up; "Request access" hanya jika `LANDING_ACCESS_CONTACT` diisi (default kosong).
- [ ] **Sudah login (semua role)**: satu tombol hero "Open map" menuju `/app`. Tidak ada tombol "Developer Console"/"Admin" terpisah di header.
- [ ] **Menu profil di header** (avatar `button`, `aria-label` "Account menu for <name>"): popover `role="menu"` menampilkan nama, email (terpotong), role, lalu Open map; Admin Panel (admin, super_admin); Developer Console (super_admin saja); Account; Sign out.
- [ ] **Keyboard menu profil**: Enter/Space/ArrowDown/ArrowUp membuka; panah/Home/End bergerak; Esc menutup dan fokus kembali ke tombol; Tab menutup dan lanjut; klik di luar menutup.
- [ ] **`mustChangePassword`**: hero menampilkan "Change Password" dan Sign out.
- [ ] **Tema**: dua tombol ikon Light/Dark; tanpa pilihan tersimpan mengikuti OS (`prefers-color-scheme`); klik menyimpan ke `gev-theme`. Globe dot-matrix berubah warna langsung; dengan `prefers-reduced-motion` globe diam (satu frame).
- [ ] **390 px**: tidak ada scroll horizontal; menu mobile (disclosure) dapat dibuka keyboard; globe di bawah teks; konsol bersih.
- [ ] **Tautan peta lama** (`/#lat=..&lon=..` atau query `welcome`/`trafficDebug`) dialihkan ke `/app` + query + hash.
- [ ] **Tanpa permintaan pihak ketiga** (font self-hosted): tab Network hanya origin sendiri.
- [ ] Otomatis: `bun run qa:ui -- --only landing --all-roles --port <port-sendiri>`.

---

## 4. Peta dan boot (`/app`)

- [ ] **Splash**: teks "Initializing photorealistic world..." hilang begitu basemap pertama tergambar (bukan menunggu tile Google 3D). Referensi `docs/PERFORMANCE.md` (bagian 11). Tidak ada klik yang lolos selama splash.
- [ ] **Basemap boot**: dengan `CESIUM_ION_TOKEN` = Bing Aerial dengan label ("Bing Labels"); tanpa token = Esri Satellite keyless. Tidak pernah Google 3D saat boot. Tanpa key apa pun aplikasi tetap hidup (Esri + terrain keyless).
- [ ] **Tray MAP SOURCE** (`#map-stack-chips`, enam chip): Google 3D, Esri Satellite, Esri Dark Gray, Bing Aerial, Bing Labels, OSM. Chip aktif memakai `aria-pressed`; reachable keyboard dengan fokus terlihat.
- [ ] **Chip Google 3D `...`**: saat tileset masih memuat di latar, memilih Google 3D menahan status `...` (switching) sampai tileset siap, lalu tampil. Gagal = toast + `map.stack_error` di Server Log, globe tetap tampil `[KEY]`.
- [ ] **Chip tanpa token**: Bing tidak bisa dipilih (`aria-disabled="true"`, tooltip alasan yang sama dengan toast); OSM jalan keyless.
- [ ] **Fallback Esri ke OSM**: blok host Esri (mis. lewat DevTools request blocking) → basemap pindah otomatis ke OSM. `map.stack_error` tercatat di Server Log.
- [ ] **Pilihan basemap tidak ikut share link**: tautan dengan `map=photoreal` atau `map=bing-road` diabaikan dan mendarat di basemap boot.
- [ ] **Fallback photoreal bolong**: di lokasi tanpa cakupan Google 3D, dua sampel kosong beruntun memindahkan ke Esri disertai toast satu kali.
- [ ] **2D/3D**: toggle 3D (default ON mode `proximity` pada first run). Pesawat terlacak berpindah 2D↔3D mengikuti jarak kamera tanpa jitter.
- [ ] **Kamera tidak pernah terbalik**: terbang via voice ("fly to Surabaya"), search, menu Locations, ganti 2D/3D, klik kapal/api: kamera mendarat menghadap timur-barat melalui utara (Madura tidak di bawah kota, label tidak terbalik). Rotate/orbit manual, cockpit, follow pesawat, dan CCTV boleh menghadap bebas.
- [ ] **Launcher first-run**: sesi baru menampilkan kartu "Live Contacts · Space Missions · Environmental · Explore manually"; tidak ada layer/API menyala sebelum tile diklik. ESC/"Don't show this again" sesuai. `?welcome=1` memunculkan ulang, `?welcome=0` menekan. Otomatis: `qa-firstrun`.
- [ ] **Share link**: salin link, buka di tab baru; kamera dan layer tersimpan pulih di balik splash; login tetap membawa `#hash` (302 menjaga fragment).
- [ ] **Konsol bersih**: tidak ada error merah baru saat boot (tab Console).

---

## 5. Data layers

Panel Data Layers: nyalakan tiap layer dari baris layernya, cek (a) toggle ON/OFF bersih tanpa duplikasi polling (nyala-mati-nyala cepat tidak menggandakan interval), (b) chip Loading selesai dalam waktu wajar, (c) hitungan dan status benar, (d) OFF membersihkan entitas. Daftar layer (sumber: `docs/CURRENT-STATE.md` "Active Data Layers in Runtime"; nama label persis di panel `(perlu dicek)` per layer).

| Layer | Sumber | Bergantung | Catatan hasil benar |
|---|---|---|---|
| Live Flights | OpenSky (+ fallback adsb.lol terbatas) | `[NET]`, OpenSky OAuth `[KEY]` | refresh 30 dtk; fallback diberi label sumber, tidak pernah mengaku snapshot dunia |
| Military Flights | adsb.lol `/v2/mil` | `[NET]` | refresh 15 dtk |
| Live AIS Vessels | AISStream websocket | `AISSTREAM_API_KEY` `[KEY]` | tanpa key kosong/idle; maksimal 12.000 baris klien |
| Mapped Installations | OSM + Google Places on-demand | `[NET]`, Places `[KEY]` | saat tak tersedia auto-retry 30 dtk lalu backoff sampai 240 dtk |
| Earthquakes | USGS (langsung dari browser) | `[NET]` | refresh 60 dtk |
| Satellites | CelesTrak | `[NET]` | refresh 120 dtk; TLE di-cache di disk |
| Space Missions (30d) | Launch Library 2 + CelesTrak | `[NET]` | refresh 5 menit; `LL2_API_TOKEN` opsional |
| Traffic | OSM Overpass (+ TomTom live flow) | `[NET]`, TomTom `[KEY]` | tanpa TomTom: mode simulasi, semua titik putih |
| CCTV | Austin, Caltrans, TfL, Street View, paket lokal Indonesia | `[NET]`, paket lokal | lihat 5.2 |
| Radio | Radio Browser | `[NET]` | refresh direktori 45 menit; audio tidak di-proxy |
| Bikeshare | GBFS (27 sistem AS + kota lain) | `[NET]` | di luar jangkauan: status panduan, bukan gagal |
| Datacenters, Dams, Submarine Cables | dataset lokal (bundled) | tidak ada | statis, selalu tersedia |
| FIRMS Active Fires | NASA FIRMS | `FIRMS_MAP_KEY` `[KEY]` | refresh 10 menit; lihat 5.3 |
| Tsunami Shelters & Sirens (Sumbar) | Google My Maps (via `/api/mymaps/sumbar-tsunami`) | `[NET]` | 58 shelter, 86 sirene, cache 6 jam |

### 5.1 Pengecekan umum per layer

- [ ] **Toggle bersih**: ON → chip Loading → selesai; OFF → entitas hilang; ON-OFF-ON cepat tidak membuat dua loop polling (cek lewat jumlah request ulang di tab Network).
- [ ] **Status jujur**: layer yang gagal menampilkan `UNAVAILABLE` / `DEGRADED` / `STALE` / `FALLBACK` beserta alasan, bukan tampilan Live palsu. Server Log mencatat `layer.unavailable|degraded|stale|fallback` hanya saat state berubah, dan `layer.recovered` saat pulih.
- [ ] **Tanpa key = KEY REQUIRED**, bukan crash: baris layer menampilkan mis. `UNAVAILABLE · NASA FIRMS · LIVE · KEY REQUIRED`; setengah lain (earthquakes pada misi Environmental) tetap jalan; chip global selesai tanpa `LOAD FAILED`.
- [ ] **Simulasi/degraded dikenali**: Traffic tanpa TomTom (semua titik putih, `mode 'sim'`), AIS idle, FIRMS `degraded` (`sumber FIRMS gagal: NOAA-21`), Live Flights memakai fallback bersumber adsb.lol (label sumber terlihat).
- [ ] **Waktu Loading** (rujukan, bukan batas): layer lokal (Datacenters, Dams, Cables) kurang dari 1 dtk; Flights/Military sekitar 1 dtk; AIS aktivasi sekitar 6 dtk; Radio dan Space Missions beberapa detik; FIRMS sekitar 30 dtk (rujukan `docs/PERFORMANCE.md`, mesin M5, Agustus 2026). Selisih besar dari angka ini dicatat, bukan otomatis gagal.
- [ ] **Persistensi**: layer yang dinyalakan tersimpan (`gev:layer-state:v2`) dan pulih setelah reload di balik splash.
- [ ] **Tracking lintas layer**: ganti target dari pesawat militer ke komersial membersihkan target asal (tidak ada entitas yatim). Otomatis: `test:track`.

### 5.2 CCTV

- [ ] **Siap dalam hitungan detik**: nyalakan CCTV; chip Loading selesai begitu kamera di area pandang tertata (beberapa detik), bukan menunggu seluruh sekitar 3.100 kamera dunia (dulu sekitar 100 dtk). Sisanya terus dimuat di latar, terdekat dulu. Catat detik aktual.
- [ ] **Katalog dari disk**: setelah restart server, daftar kamera langsung tersaji dari `.gev-cache/cctv-catalog.json` (mode 0600). Cek: `ls -l .gev-cache/cctv-catalog.json` (izin `-rw-------`). File tidak boleh terbaca via HTTP (bagian 9).
- [ ] **Feed lambat tidak menahan daftar**: feed Austin/Caltrans/TfL diberi 3 dtk, lalu dilewati dan diparkir 1/5/15 menit setelah gagal tingkat jaringan.
- [ ] **Paket lokal Indonesia** (`.gev-data/cctv/indonesia_unofficial.json`, di luar git, untuk demo internal): ada → `bun run doctor` mencetak `Indonesia CCTV pack: installed (N cameras, path ...)`; tidak ada → `not installed`, server tetap start, hanya satu baris `warn` dan `/api/cctv/sources` tanpa baris Indonesia; Austin/Caltrans/TfL tidak terpengaruh.
- [ ] **Tidak ada URL kamera nyata di git**: `node --test src/cctvUrlLeak.test.mjs` lulus; `git ls-files .gev-data .gev-cache` kosong. Dokumen hanya menyebut portal berdasarkan operator.
- [ ] **Browser tidak menerima daftar URL**: `/api/cctv/sources` hanya berisi id, posisi, label; stream/frame di-resolve server dari id.
- [ ] **Panel dan kamera**: pilih kamera di CCTV panel (listbox ARIA) → frame tampil; viewshed dan gizmo kalibrasi berfungsi; panel hilang karena layout? hapus `localStorage` `gev:panel-pos:v7:cctv-panel` (known issue).
- [ ] Otomatis: `node scripts/qa-cctv-v2.mjs --url $BASE`.

### 5.3 Traffic, FIRMS, AIS

- [ ] **Traffic (Overpass)**: kunjungan pertama ke area belum ter-cache bisa memakan puluhan detik (antrean mirror publik; ditampilkan sebagai chip/pill antrean), ini normal. Kunjungan ulang cepat dari cache `.gev-cache/overpass/` (TTL: jalan 60 hari, batas 30 hari, lainnya 7 hari). Saat semua mirror mati, area yang pernah dikunjungi tetap menggambar jalan (stale/COVER). Header `X-Overpass-Cache: COVER` muncul pada jawaban hasil crop. Tanpa TomTom: titik putih simulasi.
- [ ] **FIRMS** `[KEY]`: dengan key: label `LIVE ·`, > 1.000 deteksi, `/api/firms/status` melaporkan key + telemetri. Sebagian sumber gagal: `degraded`. Tanpa key: `KEY REQUIRED`. Otomatis: `node scripts/qa-firms.mjs`.
- [ ] **AIS** `[KEY]`: dengan key kapal muncul; tanpa key tidak ada error konsol; `/dev/server-log/health` menampilkan bukti feed AIS (live = ok, auth-failed = error, idle = off).
- [ ] **Flights/Satelit**: callsign/identitas pesawat hanya dari data kontak terpilih; enrichment yang hilang disebut hilang, bukan ditebak.

---

## 6. Voice (GPT-Live)

Prasyarat: `OPENAI_API_KEY`, akun dengan capability `ai`, **HTTPS atau localhost** (mikrofon hanya diizinkan di secure context; di staging butuh HTTPS di depan server). `[KEY]` untuk semua butir bagian ini; tanpa key lihat 6.4.

### 6.1 Sesi mic

- [ ] **Mulai sesi**: klik tombol `GEV MIC` (bawah), izinkan mikrofon. Hasil: status berubah ke sesi aktif, tanpa push-to-talk (full-duplex), `POST /api/live/session` `200`.
- [ ] **Meter biaya** di samping mic (mis. `~$0.42`): bertambah per detik; peringatan di $2 (amber + satu baris konsol), batas keras $5 mengakhiri sesi lewat jalur stop normal.
- [ ] **Radio**: saat sesi terbuka, Radio di-duck/pause; perintah putar radio menyerahkan speaker ke Radio lalu sesi ditutup.
- [ ] **Selesai sesi**: stop mic menutup WebRTC; `voice.session_ended` (detik) tercatat di Server Log.

### 6.2 Tool utama (ucapkan lalu cek peta, Action Log, dan jawaban)

- [ ] **Kota preset**: "fly to Denpasar" → kamera membingkai seluruh kota (bukan close-up 1 km); Action Log `voice.fly_to_location` dengan `resolvedBy: preset`.
- [ ] **Tempat non-preset**: "fly to Singaraja" → terbang ke Singaraja (bukan Denpasar, preset terdekat) dan membingkai seluruh kota; `resolvedBy: geocode` dengan `resolveReason: coordinates-confirmed-by-geocode` (atau `places-recovery` bila pemulihan Places dipakai).
- [ ] **Jarak eksplisit**: "Jakarta from 50 km" mempertahankan jarak; tanpa menyebut tinggi/jarak, `rangeM` diabaikan (`rangeIgnored: true`).
- [ ] **Landmark**: tetap close-up; pencarian "the Capitol" saat melihat Austin tidak melompat ke toko bernama sama.
- [ ] **Layer dan gaya**: "turn on <layer>", "set visual style ..." berubah nyata; jawaban suara hanya mengonfirmasi aksi yang `ok=true`.
- [ ] **Kontrol kamera**: orbit/rotate (`move_camera`), `fly_route` pada rute anotasi, `frame_overhead`, `zoom_to_globe`. Stop/"stop" menghentikan gerak (orbit/dolly dilepas, roll diratakan, tidak ada horizon miring tertinggal).
- [ ] **Tracking**: `track_entity` lalu `stop_tracking`; kamera dilepas bersih.
- [ ] **Anotasi**: `annotate_map` menggambar poligon/penanda/rute; `clear_annotations` membersihkan.
- [ ] **`read_screen`** (visual grounding): menjawab dari tangkapan kanvas, tanpa label karangan; gagal = kalimat fallback lisan, bukan crash.
- [ ] **Jumlah ("near")**: jawaban selalu menyebut cakupan ("42 in your window", "8 in view"), tidak pernah angka telanjang.
- [ ] **28 tool** terdaftar (`GEV_TOOL_SCHEMAS` di `src/voice/toolSchemas.js`); `actionPolicy.test.mjs` lulus (tool tanpa policy gagal). Bagian dari `bun run test`.

### 6.3 Kejujuran dan diagnosis

- [ ] **Tidak ada konfirmasi palsu**: perintah yang gagal (mis. layer terkunci, kill switch aktif) tidak diucapkan berhasil. Server Log memuat `voice.false_success_claim` bila hakim mendeteksi klaim palsu. Hakim off-topic bisa dimatikan `GEV_VOICE_JUDGE=off`.
- [ ] **Server mati / "Failed to fetch"**: hentikan server saat aplikasi terbuka lalu mulai sesi mic. Hasil: error `TypeError: Failed to fetch` di konsol browser = browser tidak bisa menjangkau server lokal (proses mati, port salah, atau origin tidak cocok), **bukan** error OpenAI. Diagnosis: (1) `curl -s -o /dev/null -w "%{http_code}\n" $BASE/api/me` harus `200`; tidak merespons = server mati; (2) cek `PORT`/`BETTER_AUTH_URL`; (3) `403 ORIGIN_NOT_ALLOWED` = salah origin. Teks pasti pada tray mic untuk kasus ini `(perlu dicek)`.
- [ ] **Diagnostik klien**: `window.__gevVoiceCommands.getDiagnostics()` di konsol melaporkan backend, state channel, biaya, error terakhir.

### 6.4 Degradasi

- [ ] **Tanpa `OPENAI_API_KEY`**: `POST /api/live/session` `503`, tray mic `ERROR` dengan alasan; sisa aplikasi normal.
- [ ] **Voice dimatikan** (`/dev` → AI Configuration → General, atau `.gev-cache/voice-settings.json` `enabled: false`): `/api/live/session` `403 voice_disabled`.
- [ ] **Kill switch `ai`** aktif: `503 FEATURE_DISABLED` ke semua role; sesi yang sedang berjalan tidak diputus.
- [ ] **Capability `ai` mati** pada akun `user`: mic terkunci, tanpa request ke `/api/live/session`.

---

## 7. Action Log dan Server Log (`/dev/server-log/...`, super_admin)

- [ ] **Action Log** (`/dev/server-log/actions`): setelah 6.2, rekaman voice/nav/layer/style/mapstack/camera/track/select/share/scene/cctv/auth muncul dalam beberapa detik (klien mengirim tiap 5 dtk). Tiap baris: kode `<feature>.<action>`, origin (`user`, `voice`, `tool`, `system`, ...), outcome (`ok`/`fail`/`cancelled`), `ms`, detail (args, result, pose).
- [ ] **Filter** feature, action, outcome, actor, tab, rentang waktu, teks `q` bekerja; pagination server; auto-refresh 15 dtk opsional.
- [ ] **`resolvedBy` / `resolveReason`**: baris `voice.fly_to_location` dan `nav.search` menunjukkan keduanya di JSON result (nilai enum, tanpa nama hasil Places/koordinat/teks bebas).
- [ ] **Pose kamera**: setelah navigasi tiap baris memuat `{lat, lon, h, heading, pitch, roll, upDot, settled}`; `upDot` positif (tegak).
- [ ] **`camera.inverted`**: tidak ada baris `camera.inverted` setelah sesi normal. Bila ada: regresi (pose `upDot < -0.1` atau `|roll| > 100°`) dan `map.camera_inverted` juga tercatat di Server Log. Cek ikon+kata (upright/inverted) di sheet detail.
- [ ] **Tanpa PII**: tidak ada email, password, token, session id, transkrip suara, label anotasi/rute/skena. Deret 3 digit atau lebih tertulis `#`. Cek hitungan: `grep -c '@' .gev-cache/action-log.jsonl` (hasil `0`; jangan cetak isi).
- [ ] **Origin/cause**: efek dalam 1,5 dtk setelah tool suara bertanda `origin: voice` dengan `cause` = id tool.
- [ ] **Hanya super_admin**: akun lain ke `/api/admin/actions` → `403`; tanpa sesi `401`. `POST /api/actions` tanpa sesi `401`.
- [ ] **Kapasitas**: `system.actions_dropped` hanya muncul saat banjir (30 event/10 dtk per fitur). Normal: tidak ada.
- [ ] **`GEV_ACTION_LOG=off`** mematikan perekaman (cek bila diuji).
- [ ] **Server Log** (`/dev/server-log`): terbaru di atas; filter level/source/teks; baris yang identik digabung (hitungan + waktu pertama/terakhir); sheet detail; refresh 15 dtk; "Clear log" lewat `ConfirmDialog` meninggalkan satu baris `log.cleared`.
- [ ] **Redaksi Server Log**: email, `Bearer ...`, `sk-...`, `AIza...`, JWT, dan token 32+ karakter diganti; tidak ada isi percakapan.
- [ ] **Tidak ada error baru yang tak dikenal**: tinjau baris `error`/`warn` sejak start; tiap baris harus dapat dijelaskan (upstream mati, key hilang) atau dicatat sebagai temuan.
- [ ] **Audit Log** (`/dev/server-log/audit`): perubahan kunci (`keys.changed`), pengaturan voice (`voice_settings.saved`), `log.cleared` tampil dengan kata-kata jelas; tanpa nilai key. Filter chip dan "Load more" bekerja.
- [ ] **`/dev/audit`** (audit akun): `user.*` actions dengan masked email (`b***@example.test`); admin hanya melihat aksi atas akun `user`.

---

## 8. Halaman Admin dan Dev

Menu sesuai `src/admin/adminNav.js`. Untuk tiap halaman: terbuka, state loading/empty/error benar, konsol bersih, tema light dan dark, 390 px tanpa scroll horizontal. Otomatis: `qa:ui --only <id>`.

**`/admin`** (admin, super_admin): Overview, Users, Login Log, Audit.
**`/dev`** (super_admin): System Overview, Users & Admins, Login Log, Kill switch, Usage, API Keys; grup AI Configuration: General, AI Provider, Persona, Usage & Cost; grup Server Log: Server Log, Audit Log, Action Log, System Health; Audit. (`/dev/ui-kit` tersembunyi dari sidebar, hanya untuk gate.)

- [ ] **Overview (`/admin`)**: kartu active, inactive, throttled, must-change-password, sign-ins 24 jam, failures 24 jam; angka konsisten dengan Users.
- [ ] **Users / Users & Admins**: cari (debounce), filter status (+ role di `/dev`), paging server. Create account: password "Auto-generate" menampilkan password sementara sekali dan dialog tak bisa ditutup sebelum kotak "I have copied this password" dicentang; "Copy message" menyalin teks berisi `<origin>/login`. Aksi baris sesuai hak: Edit, Deactivate/Activate, Reset password, Sign out of all devices, Delete (ketik email), Make admin/Make user (super_admin, butuh konfirmasi password). Super_admin lain read-only. Nonaktifkan akun → semua sesinya putus.
- [ ] **Login Log**: waktu, akun, hasil/alasan, IP, perangkat, metode; filter hasil + akun; rentang 24h/7d/30d. Admin hanya melihat baris akun `user`.
- [ ] **Audit**: aktor ("You"/nama/role), aksi, akun, detail; baris menu tautan ke entri akun.
- [ ] **System Overview** (`/dev`): versi app, runtime (Node/Bun), uptime, login configured, Google sign-in configured, keberadaan key per provider (hanya ada/tidak, tanpa nilai atau nama env), status kill switch, error Server Log 24 jam, peringatan login dari doctor.
- [ ] **Kill switch** (`/dev/kill-switches`): kartu `layers`, `ai`, `premium`. Mematikan butuh alasan 3-200 karakter + re-auth (password atau Google < 10 menit); salah password dihitung throttle. Efek: rute gate itu `503 FEATURE_DISABLED` ke semua role dalam <= 2 dtk. **Kembalikan ke ON setelah uji**; tercatat sebagai `killswitch.update` di Audit.
- [ ] **Usage** (`/dev/usage`): kartu OpenSky (kredit tersisa + TTL cache), TomTom (tile terpakai/anggaran), OpenAI voice (menit/biaya hari ini dan 7 hari + judge). Status `off` (tanpa key), `unknown` (belum ada trafik), ok/warn/error. Meter `role="progressbar"`.
- [ ] **API Keys** (`/dev/api-keys`): kolom per key menunjukkan ada/tidak tanpa nilai; Save menulis ke `.env` (mode 0600). Di binary muncul "Keys applied" (tanpa restart); di `bun run dev` muncul "Server is restarting". Test connection mencatat `keys.tested`. `GEV_ADMIN_KEYS=0` menghilangkan `/api/admin/keys` sepenuhnya.
- [ ] **AI Configuration**: General (voice on/off, batas sesi, menit harian, grup izin tool), AI Provider (model; override env), Persona (core rules), Usage & Cost (ledger). Simpan perubahan, reload, nilai bertahan; entri `voice_settings.saved` di Audit Log.
- [ ] **System Health** (`/dev/server-log/health`): seksi Server, API keys, Live feeds, External services, Quotas, Voice, Logs; status keseluruhan = item terburuk (off/unknown dihitung ok). Menampilkan keberadaan key, tidak pernah nilainya, dan tidak memanggil provider.
- [ ] **Akses silang**: `user` ke `/admin`/`/dev` → redirect; `admin` ke `/dev` → `/admin`; `GET /api/admin/log|keys|health|kill-switches|actions` oleh admin biasa → `403 SUPER_ADMIN_REQUIRED`; `GET /api/admin/users` oleh `user` → `403 ADMIN_REQUIRED`.

---

## 9. Keamanan

- [ ] **Tidak ada secret di git**. Cara: `git ls-files | grep -E '(^|/)\.env'` → hanya `.env.example`; `git ls-files .gev-data .gev-cache logs` → kosong; `git ls-files | grep -E '\.(pem|key|p12|pfx)$'` → kosong. Pindai diff yang akan dirilis untuk `API_KEY`/`SECRET`/`TOKEN`/`PASSWORD` hardcode (jangan cetak nilainya).
- [ ] **Scan secret bundel/binary**: `bun run build:binary --target <host>` berhenti dengan error bernama variabel bila nilai key mana pun ada di klien/binary; sukses mencetak `N candidate values, 0 found`. Untuk `dist/` hasil `bun run build`: tidak ada pemindai khusus `(perlu dicek)`; pemindaian repo/secret ada di grup A `scripts/qa-l9-matrix.mjs`. Hanya `CESIUM_ION_TOKEN` boleh terlihat di klien (batasi URL di Cesium ion).
- [ ] **File sensitif tidak disajikan** (jangan pernah `200`). Dev: `403` oleh `server.fs.deny`; binary/guard: `404`. Cara (tanpa sesi dan dengan sesi): `curl -s -o /dev/null -w "%{http_code}\n" $BASE/.env` dan yang sama untuk `/.env.local`, `/.gev-data/auth.db`, `/.gev-cache/action-log.jsonl`, `/.gev-cache/cctv-catalog.json`, `/.git/config`, `/logs/eagleeye-out.log`. Hasil: semuanya `403` atau `404`. `/__open-in-editor` → `404` (bukan super_admin) dan tidak pernah membuka editor.
- [ ] **Traversal**: `curl -s -o /dev/null -w "%{http_code}\n" --path-as-is "$BASE/assets/../.env"` dan `"$BASE/%2e%2e/.env"` → `404`.
- [ ] **Same-origin untuk tiap tulis `/api`**: dengan cookie sesi valid di variabel shell (jangan di-echo), `curl -s -o /dev/null -w "%{http_code}\n" -X POST -H "Origin: https://evil.example" -H "Content-Type: application/json" -H "Cookie: $GEV_COOKIE" -d "{}" $BASE/api/actions` → `403` (`ORIGIN_NOT_ALLOWED`). Dengan `Sec-Fetch-Site: cross-site` → `403 CROSS_SITE_REFUSED`. Tulis `/api/admin/*` tanpa JSON → `415`. Pada server yang port-nya berbeda dari `BETTER_AUTH_URL`, semua tulis `403` (itu penyebab, bukan bug).
- [ ] **Host allowlist** (binary): `curl -s -o /dev/null -w "%{http_code}\n" -H "Host: evil.example" http://127.0.0.1:<port>/` → `403`; `Host: localhost` → normal. Dilewati bila di-bind `0.0.0.0`/`::`. Domain staging ditambahkan lewat `GEV_ALLOWED_HOSTS`. Di dev server berlaku `allowedHosts` Vite `(perlu dicek)` untuk kodenya.
- [ ] **Header keamanan** (binary): `curl -sI $BASE/login` memuat `X-Frame-Options: DENY`, `frame-ancestors 'none'` (CSP), `X-Content-Type-Options: nosniff`.
- [ ] **Allowlist `/api/auth/*`**: endpoint di luar delapan yang diizinkan, varian `%`, `\`, `//`, dot-segment → `404`.
- [ ] **Gate per route**: `apiRoutes.discovery.test.mjs` lulus (bagian `bun run test`); route baru terdaftar lewat `registerApiRoute(server, prefix, gate, handler)` dengan gate dan masuk tabel `ADMIN_API_PERMISSIONS` bila `/api/admin/*`.
- [ ] **Proxy tidak jadi open relay**: CCTV menolak URL upstream dari klien; `/api/google/3dtiles/*` hanya ke `tile.googleapis.com/v1/3dtiles/` dan membuang `key` klien; `/api/radio/*` menolak host privat/loopback; tiap proxy mengembalikan error tersanitasi (tanpa detail internal).
- [ ] **Key hanya di server**: tab Network dan source bundel tidak memuat `OPENAI_API_KEY`, `GOOGLE_MAPS_API_KEY`, `AISSTREAM_API_KEY`, `TOMTOM_API_KEY`, `FIRMS_MAP_KEY`, kredensial OpenSky. Klien hanya menerima boolean `GOOGLE_MAPS_PROXY_AVAILABLE` dan `CESIUM_ION_TOKEN` (hanya `index.html`).
- [ ] **Log tanpa email/password**: Server Log, `login_log` (email tak dikenal di-hash), Audit (email dimasker), log konsol server hanya memuat user id. `grep -c '@'` pada `.gev-cache/server-log.json`, `.gev-cache/action-log.jsonl` dan `.gev-cache/admin-audit.jsonl` (hanya hitungan) tidak menemukan email mentah.
- [ ] **Cookie sesi**: `gev.session_token` HttpOnly, SameSite=Lax, `Secure` pada https.
- [ ] **Audit dependensi**: repo tidak memuat langkah `audit` di `.github/workflows/ci.yml` maupun dokumen (CI hanya `doctor`, `test`, `build`). `bun audit` `(perlu dicek)` apakah didukung oleh versi Bun yang dipakai; bila ada, jalankan dan laporkan temuan high/critical sebelum rilis.
- [ ] **Paparan jaringan**: default bind `localhost`. `HOST=0.0.0.0` hanya disengaja (peringatan launcher + URL LAN muncul); setelahnya `BETTER_AUTH_URL` = origin LAN. Throttle opsional `GEV_RATELIMIT_OPENAI_PER_MIN`, `GEV_RATELIMIT_GOOGLE_PER_MIN`, `GEV_RATELIMIT_GOOGLE_TILES_PER_MIN`; batas biaya sebenarnya di sisi provider.
- [ ] **Leak URL CCTV**: `node --test src/cctvUrlLeak.test.mjs` lulus.

---

## 10. Binary (single-file)

Rujukan: `docs/CURRENT-STATE.md` "Single-file binary". Runtime di dalam binary = Bun; dev tetap Node.

- [ ] **Build**. Cara: `bun run build:binary` (tanpa `--target` = tiga target `darwin-x64`, `linux-x64`, `darwin-arm64`; bisa `--target <nama>[,<nama>]`, `--keep-stage`, `--skip-client-build`). Hasil: tiap target mencetak langkah `4/5 ... secret scan N candidate values, 0 found`; keluaran `dist-bin/<bun-target>/eagleeye` (mis. `dist-bin/bun-linux-x64/eagleeye`); `dist-bin/SHA256SUMS` mencakup tiap binary. Ukuran kira-kira 125 MiB (darwin-x64), 135 MiB (linux-x64), 116 MiB (darwin-arm64).
- [ ] **Codesign** (build darwin di host macOS): ad-hoc signed dan `codesign -v` valid. Build darwin dari host non-macOS: peringatan, tidak ter-sign sampai di-sign di Mac.
- [ ] **Smoke host**. Cara: `bun run smoke:binary`. Hasil: tabel PASS/FAIL/SKIPPED dengan 0 FAIL. Mencakup `--version`, boot, halaman publik, redirect login, `404` untuk dotfile/traversal, halaman peta yang memuat client env, byte `cesium/Cesium.js`, br, ETag lalu `304`, `assets/*` immutable, beberapa route keyless, SIGTERM + flush Server Log, tidak menulis di luar root, binary tidak memuat secret uji.
- [ ] **Smoke Linux** (Docker `debian:bookworm-slim`). Cara: `bun run smoke:binary -- --docker`. Hasil: 0 FAIL.
- [ ] **`--online`**: `bun run smoke:binary -- --online` menambah dua route upstream `[NET]`.
- [ ] **darwin-arm64 pada Mac Intel**: hanya `file`, `codesign -v`, ukuran; run-nya `SKIPPED` bertag `OWNER-RUN`. Verifikasi run penuh = owner di Apple Silicon.
- [ ] **Versi**: `./dist-bin/<bun-target>/eagleeye --version` mencetak versi saat build (sama dengan `package.json`), juga terlihat di System Health. Flag tak dikenal = error.
- [ ] **Jalankan dengan `--root`**: salin binary ke folder bersih, taruh `.env` di sebelahnya, `./eagleeye --root <dir> --port <n>`. Hasil: `.env`, `.gev-data/`, `.gev-cache/`, `logs/` terbaca/tertulis di `<dir>`; tanpa `--root` memakai `GEV_HOME` lalu cwd. Default `127.0.0.1:4173`. `.env` liar di direktori peluncuran tidak dibaca dua kali.
- [ ] **Pertama kali**: tanpa `.env` login "not configured"; isi `BETTER_AUTH_SECRET` + `SUPER_ADMIN_EMAILS`. CLI auth (`auth:set-password` dkk.) tidak ada di binary; buat password super_admin lewat checkout.
- [ ] **API Keys di binary**: Save menampilkan "Keys applied", key berlaku langsung; token Cesium ion baru terbaca peta pada reload berikutnya.
- [ ] **Cache aset**: `assets/*` `Cache-Control: public, max-age=31536000, immutable`; html `no-store` tanpa ETag; lainnya `public, max-age=3600`; file non-html punya ETag kuat dan membalas `304`; teks >= 1 KiB dilayani br/gzip dengan `Vary: Accept-Encoding`.
- [ ] **Shutdown**: SIGTERM menutup server dengan rapi (koneksi terbuka diputus setelah 5 dtk) dan menulis Server Log.
- [ ] **CCTV di Bun**: kamera dengan rantai sertifikat tidak lengkap ikut termuat (CA tengah di `config/ca`).
- [ ] **Staging pm2**: `docs/STAGING.md` memakai Vite dev server (`ecosystem.config.cjs`, `0.0.0.0:4005`) di belakang HTTPS; atau binary via `HOST=0.0.0.0 PORT=4005 pm2 start ./eagleeye --name eagleeye -- --root /srv/eagleeye`. Hasil: `pm2 logs eagleeye` tanpa error `/api/live/session`.

---

## 11. Performa

- [ ] **Waktu boot** (`bun run qa:boot-timing`). Prasyarat: build produksi. Cara: `bun run build`, jalankan server yang menyajikan build (lihat catatan `vite preview` di 13), lalu `bun run qa:boot-timing -- --url <url>/app --runs 5`. Harness mencetak median per fase; tidak lulus/gagal pada durasi, membuang run yang punya error konsol, dan menolak dev server tanpa `--allow-dev`. Harness masuk sebagai akun `test:track` karena `/app` butuh sesi.
- [ ] **Rujukan boot (median n=5, Apple M5, Chrome, localhost)**, dari `docs/PERFORMANCE.md`:

| Metrik | Rujukan | Catatan |
|---|---|---|
| Cold, total ke interactive | 2.041,6 ms | build via preview, 28 Okt 2026 |
| Cold, total sampai splash lifted | 2.377,6 ms | idem |
| Reload dengan share hash, total splash lifted | 3.451,7 ms | sesudah hold share diturunkan (500 ms + 1,2 dtk); sebelumnya 6.377,5 ms |
| Cold, splash lifted, dev server `--allow-dev` | 1.978,9 ms | setelah photoreal keluar dari jalur splash (sebelum 2.525,7 ms) |
| Reload share hash, dev `--allow-dev` | 3.053,0 ms | sebelum 4.407,7 ms |

- [ ] **Interpretasi**: selisih besar dibanding rujukan dicatat bersama spesifikasi mesin; ini bukan syarat lulus/gagal dan bukan klaim untuk perangkat lain. Baris `photoreal` kini baris `background` (tidak dihitung hilang). `share-wait` (500 ms) dan `share-camera` (1,2 dtk) adalah keputusan sadar (DECISIONS 2026-10-29), bukan cacat.
- [ ] **CCTV ready**: lihat 5.2 (beberapa detik; angka lama sekitar 100 dtk untuk semua kamera). Catat detik aktual di mesin uji.
- [ ] **Dev vs binary**: dev server menyajikan Cesium sebagai graf modul sehingga biaya skrip pemblokir tidak terukur; angka boot yang dibandingkan harus dari target yang sama (binary/build), dan tidak boleh dicampur dengan dev.
- [ ] **FPS kasar** (tanpa angka lulus/gagal; rujukan Agustus 2026, M5, Chrome 150, 1440x900): globe diam dan Flights 60/60 FPS; deteksi 100% sekitar 34/35 FPS; Cockpit sekitar 49 FPS; style Snow sekitar 42/46 FPS; FIRMS 100k deteksi sekitar 32/55 FPS; AIS 12.000 kapal sekitar 22/30 FPS. Tidak berlaku di Windows atau GPU lain (belum ditetapkan).
- [ ] **Memori/heap**: tidak ada pertumbuhan terus-menerus setelah nyala-mati layer berulang (tab Performance/Memory); catat bila ada.

---

## 12. Dokumentasi dan rilis

- [ ] **`CHANGELOG.md`** punya entri untuk perubahan yang dirilis (perspektif pengguna; versi mengikuti `package.json`, saat ini `0.1.1`). Saat rilis, entri `[Unreleased]` dipindah ke versi bertanggal `(perlu dicek konvensi penomoran)`.
- [ ] **`docs/CURRENT-STATE.md`** mencerminkan perilaku runtime yang berubah (present tense, bukan entri bertanggal); alasan non-obvious di `docs/DECISIONS.md` dengan pointer singkat dari CURRENT-STATE.
- [ ] **`DATA_SOURCES.md`** diperbarui bila ada sumber data baru/berubah (lisensi + atribusi; jangan membundel data yang dilarang diredistribusi).
- [ ] **README** hanya diperbarui pada bagian kontrak yang berubah (setup, endpoint, contoh); narasi/positioning milik owner.
- [ ] **Docs test**: `src/copy/en/englishOnly.test.mjs` dan `copyLiterals.test.mjs` lulus (string UI berbahasa Inggris dan hidup di `src/copy/en/`).
- [ ] **Gate sebelum PR/rilis**: `bun run build`, `bun run test`, `bun run test:track` hijau tanpa error konsol baru.
- [ ] **Checklist pre-deploy** (aturan global): Unit/Integration, Type Check, Lint, Build, DB Migration tanpa gap (`bun run auth:migrate`), Credential/Secret Leak, CHANGELOG Updated, Breaking Change/Rollback Plan. Tiap baris berstatus ya/tidak (N/A disertai alasan). Proyek tidak punya skrip lint/typecheck terpisah di `package.json` `(perlu dicek)`; tandai N/A beserta alasan.
- [ ] **Pre-Push Guarantee Report** ditampilkan sebelum setiap `git push` (hutang teknis + 8 garansi: test, file health, error handling, PII di log, N+1/paginasi, hardcode, dead code/TODO, docs sinkron). Ada status gagal = berhenti.
- [ ] **Tidak ada push tanpa perintah eksplisit** di pesan yang sama; merge ke `main` hanya setelah gate hijau; hapus branch hanya atas perintah.
- [ ] **Commit message** berformat `<type>(<scope>): <deskripsi Inggris imperative>`; tidak ada pesan generik.
- [ ] **Hutang teknis**: TODO/FIXME punya konteks, tidak ada kode mati atau comment-out, tidak ada `console.log` debug tersisa.

---

## 13. Known issues dan catatan (jangan dilabeli regresi)

- **`src/admin/users/usersRoutes.test.mjs` flaky** (baris sekitar 250, "unknown-email failures only for super_admin"): pernah gagal sekali pada run pertama, lulus di run kedua dan ketiga tanpa perubahan kode. Dugaan (belum dibuktikan): batas IP login 3 per 10 dtk menolak login email tak dikenal sebelum tercatat. Belum diperbaiki. Perlakuan: ulangi `node --test src/admin/users/usersRoutes.test.mjs`; lulus berulang = abaikan, catat. Gagal konsisten = regresi nyata.
- **Caltrans tidak terjangkau**: feed CCTV Caltrans bisa diparkir breaker (1/5/15 menit) dan dilewati; kota lain tetap jalan. Bukan regresi selama Austin/TfL/paket lokal normal.
- **Latensi antrean Overpass publik**: kunjungan pertama ke area belum ter-cache bisa puluhan detik; mirror publik mengantre dan kadang `429`/timeout. Bukan regresi. Regresi bila area yang pernah dikunjungi tidak menggambar dari cache saat mirror mati.
- **`vite preview` tidak memasang semua route**: proxy API adalah middleware dev server/binary dan tidak ada di `vite preview` (juga `docs/STAGING.md`). Untuk pengecekan jalur produksi, pakai binary, bukan `vite preview`.
- **Harness qa yang tidak login**: selain `test:track`, `qa:boot-timing`, `qa:ui` (sesi sendiri), `scripts/qa-*.mjs` belum masuk sebagai akun. Terhadap server dengan login wajib, yang gagal karena `401`/redirect `/login` adalah batasan harness, bukan bug aplikasi.
- **Benchmark alokasi hanya Node 24**: di Node lain di-skip; total test berbeda antar mayor Node.
- **Dev server di port selain `BETTER_AUTH_URL`**: semua tulis `/api/*` `403 ORIGIN_NOT_ALLOWED`.
- **Upstream sementara**: OpenSky bisa kehabisan kredit (fallback adsb.lol berlabel), FIRMS sebagian sumber `degraded`, CelesTrak/Launch Library lambat. Catat sebagai `[NET]`.
- **Known issues terbuka** (`docs/KNOWN-ISSUES.md`): Traffic lambat/tidak merata saat pan di blok padat; panel CCTV bisa tampak hilang setelah refactor layout (hapus key `localStorage` panel); residu height-datum saat cold-start bandara (pesawat darat rendah 30-60 dtk).
- **Paket CCTV Indonesia tidak resmi**: internal demo saja; sebagian posisi perkiraan (label `APPROX. LOCATION`), bukan untuk deploy publik/komersial.
- **Tidak berlaku**: kinerja Windows, GPU lain, dan memori minimum belum ditetapkan (`docs/PERFORMANCE.md`); `bun test` tidak dipakai (96 gagal; test tetap `node:test`).

---

## Tabel hasil

| Bagian | Status (PASS / FAIL / SKIPPED) | Catatan | Tester | Tanggal |
|---|---|---|---|---|
| 0. Persiapan | | | | |
| 1. Gate otomatis | | | | |
| 2. Login dan role | | | | |
| 3. Landing | | | | |
| 4. Peta / boot | | | | |
| 5. Data layers | | | | |
| 6. Voice | | | | |
| 7. Action Log dan Server Log | | | | |
| 8. Admin/Dev pages | | | | |
| 9. Keamanan | | | | |
| 10. Binary | | | | |
| 11. Performa | | | | |
| 12. Dokumentasi dan rilis | | | | |
| 13. Known issues (ditinjau) | | | | |

**Info run**: branch `____` commit `____` Node `____` Bun `____` target `____` port `____`.
**Keputusan**: [ ] siap rilis  [ ] tahan, alasan: ________  Tanda tangan owner: ________
