// Indonesian continent and ocean names -> the English name the geocoders know.
// "benua asia" otherwise reaches Nominatim verbatim and matches a Pontianak
// suburb plus a bank; "benua afrika" matches nothing.

/** Canonical English query per Indonesian name (accent-free, lower-case, no prefix). */
const NAME_ALIASES = new Map([
  ['asia', 'Asia'],
  ['eropa', 'Europe'],
  ['afrika', 'Africa'],
  ['amerika utara', 'North America'],
  ['amerika selatan', 'South America'],
  ['oseania', 'Oceania'],
  ['antartika', 'Antarctica'],
  ['hindia', 'Indian Ocean'],
  ['pasifik', 'Pacific Ocean'],
  ['atlantik', 'Atlantic Ocean'],
  ['arktik', 'Arctic Ocean'],
  ['antartika selatan', 'Southern Ocean'],
  ['selatan', 'Southern Ocean'],
]);

/** Names that need their prefix: bare "australia" stays the country, "hindia" alone is not an ocean. */
const PREFIX_ONLY = new Map([
  ['australia', 'Oceania'],
]);
const OCEAN_ONLY = new Set(['hindia', 'selatan', 'antartika selatan']);
/** Names that are an ocean only after "samudra"/"lautan", and a continent only after "benua". */
const CONTINENT_PREFIX = 'benua';
const OCEAN_PREFIXES = new Set(['samudra', 'lautan']);

function normalize(text) {
  return String(text ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
    .split(/[^\p{L}\p{N}]+/u).filter(Boolean);
}

/**
 * The English continent/ocean query for an Indonesian one ("benua afrika" ->
 * "Africa", "samudra hindia" -> "Indian Ocean"), or null when the text is not
 * one — so "Benua Melayu Darat", "Samudra Hotel" and "Jawa" are left alone.
 * @param {string} query
 * @returns {string|null}
 */
export function aliasGeocodeQuery(query) {
  const words = normalize(query);
  if (!words.length) return null;
  const [first, ...rest] = words;
  const restText = rest.join(' ');
  if (rest.length && first === CONTINENT_PREFIX) {
    if (OCEAN_ONLY.has(restText)) return null;
    return PREFIX_ONLY.get(restText) ?? NAME_ALIASES.get(restText) ?? null;
  }
  if (rest.length && OCEAN_PREFIXES.has(first)) {
    return OCEAN_ONLY.has(restText) || ['pasifik', 'atlantik', 'arktik'].includes(restText)
      ? NAME_ALIASES.get(restText) ?? null
      : null;
  }
  const bare = words.join(' ');
  if (PREFIX_ONLY.has(bare) || OCEAN_ONLY.has(bare)) return null;
  return NAME_ALIASES.get(bare) ?? null;
}
