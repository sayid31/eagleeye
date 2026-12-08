// Chooses which Nominatim hit a place-name search flies to.
//
// The search sends the camera's view as a ranking bias (so "Sixth Street" means
// the one on screen), but that bias lets a tiny nearby namesake beat the place
// anyone means: "kupang" from Jakarta flew to a street, "Lombok" from Bali to
// Jalan Pulau Lombok, "Zürich" to an insurance office. The pick therefore
//   1. keeps only the hits whose NAME equals the query (case, diacritics and
//      filler words like "pulau"/"kota"/"island" ignored; alternative names such
//      as "Monas" count), when any exist;
//   2. inside that group keeps the view-biased (first) hit unless a clearly more
//      important place, or an island/region/country standing over a village or a
//      street, outranks it;
//   3. with no name match, falls back to the importance override on major places.
// Pure and deterministic: the same list always gives the same hit.

/** Nominatim place_rank at or above which a hit is a city/region, not a locality. */
const MAJOR_PLACE_MAX_RANK = 16;
/** Smallest importance ratio at which a major place outranks a biased top hit. */
const MAJOR_PLACE_IMPORTANCE_RATIO = 3;
/** Nominatim place_rank from which a hit is a street, building or POI. */
const POINT_OF_INTEREST_MIN_RANK = 25;
/** Largest place_rank of a neighbourhood-or-bigger place (below it a hit is a locality). */
const AREA_MAX_RANK = 24;

/** Types of places that stand for a whole area and always count as major. */
const AREA_TYPES = new Set(['island', 'archipelago', 'region', 'state', 'country', 'continent']);
/** Types of small settlements that a named area outranks. */
const SMALL_SETTLEMENT_TYPES = new Set([
  'village', 'hamlet', 'suburb', 'neighbourhood', 'quarter', 'locality', 'isolated_dwelling', 'farm',
]);
/** Words people add or drop when naming a place ("Pulau Lombok", "the New Zealand"). */
const OPTIONAL_WORDS = new Set([
  'the', 'pulau', 'kepulauan', 'kota', 'kabupaten', 'kab', 'provinsi', 'island', 'islands', 'isle', 'city', 'country',
]);
/** Namedetails keys, besides `name`, that may hold what people call a place. */
const ALIAS_KEYS = ['name:en', 'short_name', 'alt_name', 'int_name'];

function typeOf(hit) {
  return String(hit?.addresstype || hit?.type || '').toLowerCase();
}

function rankOf(hit) {
  const rank = Number(hit?.place_rank);
  return Number.isFinite(rank) && rank > 0 ? rank : null;
}

function isAreaPlace(hit) {
  return AREA_TYPES.has(typeOf(hit)) || AREA_TYPES.has(String(hit?.type || '').toLowerCase());
}

function isMajorPlace(hit) {
  const rank = rankOf(hit);
  const placeLike = ['boundary', 'place'].includes(String(hit?.category || hit?.class || ''));
  return placeLike && (isAreaPlace(hit) || (rank !== null && rank <= MAJOR_PLACE_MAX_RANK));
}

function importanceOf(hit) {
  const value = Number(hit?.importance);
  return Number.isFinite(value) ? value : 0;
}

/** Lower-case, accent-free words of a name, without filler words (kept if nothing else is left). */
function nameWords(text) {
  const words = String(text ?? '')
    .normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
    .split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  const content = words.filter((word) => !OPTIONAL_WORDS.has(word));
  return (content.length ? content : words).join(' ');
}

/** Every name a hit answers to: its name, the first display segment and known aliases. */
function namesOf(hit) {
  const names = [hit?.name, String(hit?.display_name ?? '').split(',')[0]];
  const details = hit?.namedetails;
  if (details && typeof details === 'object') {
    for (const key of ALIAS_KEYS) names.push(...String(details[key] ?? '').split(';'));
  }
  return names.filter(Boolean).map(nameWords);
}

function nameMatches(hit, wanted) {
  return namesOf(hit).includes(wanted);
}

/** Filler words that may open or close a query without being part of the place's name. */
const LEADING_FILLER = new Set(['the', 'pulau', 'kepulauan', 'kota', 'kabupaten', 'kab', 'provinsi']);
const TRAILING_FILLER = new Set(['country', 'island', 'islands']);

/**
 * The query without leading/trailing filler words ("Pulau Sulawesi" -> "Sulawesi",
 * "the New Zealand" -> "New Zealand"), or null when there is nothing to strip.
 * A second lookup under that wording finds the place the filler hid.
 * @param {string} query
 * @returns {string|null}
 */
export function queryVariant(query) {
  const words = String(query ?? '').trim().split(/\s+/).filter(Boolean);
  let start = 0;
  let end = words.length;
  while (end - start > 1 && LEADING_FILLER.has(words[start].toLowerCase())) start += 1;
  while (end - start > 1 && TRAILING_FILLER.has(words[end - 1].toLowerCase())) end -= 1;
  return start === 0 && end === words.length ? null : words.slice(start, end).join(' ');
}

/**
 * Whether a viewport-biased top hit is worth cross-checking against the
 * unbiased ones: a city/region that also carries the query's name needs no
 * second opinion, everything else might be a namesake the bias promoted.
 * @param {object} hit
 * @param {string} [query] The searched text; without it only the place type counts.
 * @returns {boolean}
 */
export function needsUnbiasedCheck(hit, query = '') {
  if (!isMajorPlace(hit)) return true;
  const wanted = nameWords(query);
  return wanted !== '' && !nameMatches(hit, wanted);
}

/** Whether `challenger` should replace `start`, the view-biased hit of the same name. */
function outranks(challenger, start) {
  const challengerRank = rankOf(challenger);
  const startRank = rankOf(start);
  const startIsSmall = (startRank !== null && startRank >= POINT_OF_INTEREST_MIN_RANK)
    || SMALL_SETTLEMENT_TYPES.has(typeOf(start));
  if (isMajorPlace(challenger)
      && importanceOf(challenger) >= importanceOf(start) * MAJOR_PLACE_IMPORTANCE_RATIO) return true;
  if (startIsSmall && isMajorPlace(challenger) && isAreaPlace(challenger)) return true;
  return startRank !== null && startRank >= POINT_OF_INTEREST_MIN_RANK
    && challengerRank !== null && challengerRank <= AREA_MAX_RANK
    && importanceOf(challenger) >= importanceOf(start);
}

/** The first hit, unless a later one of the same group outranks it (most important first). */
function bestOfGroup(group) {
  const [start, ...others] = group;
  const byImportance = others
    .map((hit, index) => ({ hit, index }))
    .sort((a, b) => importanceOf(b.hit) - importanceOf(a.hit) || a.index - b.index);
  const winner = byImportance.find(({ hit }) => outranks(hit, start));
  return winner ? winner.hit : start;
}

/**
 * Pick the hit to fly to. The list is ordered by the view bias: the
 * viewport-biased hits first, then the alternatives (unbiased hits).
 * @param {Array<object|null>} results Nominatim jsonv2 hits.
 * @param {string} [query] The searched text; enables the name match.
 * @returns {object|null}
 */
export function pickGeocodeCandidate(results, query = '') {
  if (!Array.isArray(results)) return null;
  const hits = results.filter(Boolean);
  if (hits.length === 0) return null;
  const wanted = nameWords(query);
  const sameName = wanted ? hits.filter((hit) => nameMatches(hit, wanted)) : [];
  if (sameName.length > 0) return bestOfGroup(sameName);

  const [top] = results;
  if (!top) return null;
  if (isMajorPlace(top)) return top;
  const topImportance = importanceOf(top);
  let best = null;
  for (const hit of results.slice(1)) {
    if (!hit || !isMajorPlace(hit)) continue;
    if (best === null || importanceOf(hit) > importanceOf(best)) best = hit;
  }
  if (best !== null && importanceOf(best) >= topImportance * MAJOR_PLACE_IMPORTANCE_RATIO) return best;
  return top;
}
