import { createLocalGeoJsonLayer } from './localGeojson.js';
import { createFirmsHeatmapLayer } from './firmsHeatmap.js';
import submarineCablesLayer from './telegeographySubmarineCables.js';

// new URL(..., import.meta.url) (not `?url` imports): Vite serves an `?import&url` asset as a JS
// module only after the importer is in safeModulePaths, so a browser request that arrives first
// got the raw file with an empty MIME. Vite still rewrites this pattern and emits the asset in build.
const datacentersUrl = new URL('./local_data/datacenters/datacenters.geojsonl', import.meta.url).href;
const damsUrl = new URL('./local_data/dams/dams.geojsonl', import.meta.url).href;

/**
 * Registry of local GeoJSON datasets.
 * These are lazily loaded natively into Cesium when enabled.
 */
const datacenters = createLocalGeoJsonLayer({
  id: 'local-datacenters',
  url: datacentersUrl,
  name: 'Datacenters',
  color: '#00ffff', // Cyan
  icon: '▣',
  source: 'Local',
  labels: true,
  labelMax: 700,
  labelGridPx: 138,
});

const dams = createLocalGeoJsonLayer({
  id: 'local-dams',
  url: damsUrl,
  name: 'Dams',
  color: '#0088ff', // Blue
  icon: '▰',
  source: 'USACE',
  labels: true,
  labelMax: 900,
  labelGridPx: 132,
});

// Live NASA FIRMS fires (VIIRS ×3 NRT via the /api/firms proxy). The id keeps
// the historical `local-` prefix for persistence + voice-tool-enum compat,
// but the data is NOT bundled anymore — it needs FIRMS_MAP_KEY server-side.
const fires = createFirmsHeatmapLayer({
  id: 'local-firms',
  name: 'FIRMS Active Fires',
  icon: '▲',
  source: 'NASA FIRMS · LIVE',
});

// West Sumatra tsunami shelters (58) + sirens (86) from two shared Google My
// Maps documents. Fetched at runtime through the allowlisted /api/mymaps proxy
// and never bundled: the maps' license is unstated (DATA_SOURCES.md).
const sumbarTsunami = createLocalGeoJsonLayer({
  id: 'local-sumbar-tsunami',
  url: '/api/mymaps/sumbar-tsunami',
  name: 'Tsunami Shelters & Sirens (Sumbar)',
  color: '#ff8c1a', // Orange
  icon: '◭',
  source: 'Google My Maps · Sumbar (unofficial)',
  labels: true,
  labelMax: 150,
  labelGridPx: 120,
});

export default [
  datacenters,
  dams,
  submarineCablesLayer,
  fires,
  sumbarTsunami,
];
