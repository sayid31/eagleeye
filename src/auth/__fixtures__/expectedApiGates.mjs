// src/auth/__fixtures__/expectedApiGates.mjs
// Shared by apiRoutes.discovery.test.mjs (static scan) and
// src/server/serverPluginAssembly.test.mjs (live install), so both check the
// same table.

/** plan/auth/01 §Izin — the single expected map of every /api route to its gate. */
export const EXPECTED_GATES = {
  '/api/opensky': 'layers', '/api/opensky-track': 'layers', '/api/adsblol/trace': 'layers', '/api/adsblol/mil': 'layers',
  '/api/adsbdb': 'layers', '/api/ais-live': 'layers', '/api/celestrak': 'layers', '/api/launches': 'layers', '/api/firms': 'layers',
  '/api/gbfs': 'layers', '/api/cctv': 'layers', '/api/radio': 'layers', '/api/tomtom': 'layers', '/api/overpass': 'layers',
  '/api/military-installations': 'layers', '/api/mymaps': 'layers', '/api/regional-brief': 'layers',
  '/api/live/session': 'ai', '/api/live/vision': 'ai', '/api/voice/usage': 'ai', '/api/voice/judge': 'ai',
  '/api/openai/hud-summary': 'ai', '/api/route': 'ai',
  '/api/google/3dtiles': 'premium', '/api/google/geocode': 'premium', '/api/google/nearby-places': 'premium', '/api/google/text-search': 'premium', '/api/nominatim/search': 'premium',
  '/api/log': 'open', '/api/actions': 'open', '/api/me/avatar': 'open', '/api/terrain/heights': 'open', '/api/weather-effects': 'open', '/api/voice/config': 'open',
  '/api/admin/users': 'admin', '/api/admin/login-log': 'admin',
  '/api/admin/audit': 'admin', '/api/admin/keys': 'super', '/api/admin/voice': 'super', '/api/admin/log': 'super', '/api/admin/actions': 'super', '/api/admin/health': 'super',
  '/api/admin/kill-switches': 'super', '/api/admin/system': 'super', '/api/admin/usage': 'super',
};
