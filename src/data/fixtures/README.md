# Test fixtures

- `tomtom-flow-austin-12-935-1686.pbf` — one real TomTom traffic-flow vector
  tile (Mapbox Vector Tile protobuf, layer `"Traffic flow"`), downtown Austin
  z12 x935 y1686, captured 2026-07-16 from
  `api.tomtom.com/traffic/map/4/tile/flow/relative/12/935/1686.pbf`
  (22,980 bytes). Used ONLY by `src/data/flowTiles.test.mjs` to pin MVT
  decoding offline — it is a point-in-time congestion snapshot, not a bundled
  data layer, and is never served to the app. © TomTom.
- `cctv-indonesia-pack.sample.json` — six made-up rows in the Indonesia CCTV pack
  format (HLS, portal-session HLS, FLV, on-demand HLS, page-token MJPEG, plain-http
  bare IP), all on `*.example.test` hosts or the RFC 5737 documentation range. Used by
  `cctvIndonesiaPack.test.mjs` and `cctvLocalPack.test.mjs`; the real pack is a local,
  untracked file (`.gev-data/cctv/`, see `DATA_SOURCES.md`).
