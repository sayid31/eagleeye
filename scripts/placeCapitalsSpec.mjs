// scripts/placeCapitalsSpec.mjs — the hand-written part of the capitals table.
//
// Names, aliases and WHICH city stands for a place are curated here; every coordinate comes
// from the Natural Earth file (see build-place-capitals.mjs), never from this file.

/** Indonesia's 38 provinces: `[name, aliases, city]`. City null = not in the Natural Earth file. */
export const PROVINCES = [
  ['Aceh', ['nanggroe aceh darussalam'], 'Banda Aceh'],
  ['Sumatera Utara', ['north sumatra', 'sumatra utara'], 'Medan'],
  ['Sumatera Barat', ['west sumatra', 'sumatra barat'], 'Padang'],
  ['Riau', [], 'Pekanbaru'],
  ['Jambi', [], 'Jambi'],
  ['Sumatera Selatan', ['south sumatra', 'sumatra selatan'], 'Palembang'],
  ['Bengkulu', [], 'Bengkulu'],
  ['Lampung', [], 'Bandar Lampung'],
  ['Kepulauan Bangka Belitung', ['bangka belitung', 'bangka-belitung', 'babel'], 'Pangkalpinang'],
  ['Kepulauan Riau', ['riau islands', 'kepri'], 'Tanjungpinang'],
  ['DKI Jakarta', ['jakarta', 'jakarta raya', 'daerah khusus ibukota jakarta', 'special capital region of jakarta'], 'Jakarta'],
  ['Jawa Barat', ['west java'], 'Bandung'],
  ['Banten', [], 'Serang'],
  ['Jawa Tengah', ['central java'], 'Semarang'],
  ['DI Yogyakarta', ['yogyakarta', 'jogja', 'yogyakarta special region'], 'Yogyakarta'],
  ['Jawa Timur', ['east java'], 'Surabaya'],
  ['Bali', [], 'Denpasar'],
  ['Nusa Tenggara Barat', ['west nusa tenggara', 'ntb'], 'Mataram'],
  ['Nusa Tenggara Timur', ['east nusa tenggara', 'ntt'], 'Kupang'],
  ['Kalimantan Barat', ['west kalimantan'], 'Pontianak'],
  ['Kalimantan Tengah', ['central kalimantan'], 'Palangkaraya'],
  ['Kalimantan Selatan', ['south kalimantan'], 'Bandjarmasin'],
  ['Kalimantan Timur', ['east kalimantan'], 'Samarinda'],
  ['Kalimantan Utara', ['north kalimantan'], null],
  ['Sulawesi Utara', ['north sulawesi'], 'Manado'],
  ['Gorontalo', [], 'Gorontalo'],
  ['Sulawesi Tengah', ['central sulawesi'], 'Palu'],
  ['Sulawesi Barat', ['west sulawesi'], null],
  ['Sulawesi Selatan', ['south sulawesi'], 'Makassar'],
  ['Sulawesi Tenggara', ['southeast sulawesi'], 'Kendari'],
  ['Maluku', ['moluccas'], 'Ambon'],
  ['Maluku Utara', ['north maluku'], null],
  ['Papua', [], 'Jayapura'],
  ['Papua Barat', ['west papua'], 'Manokwari'],
  ['Papua Selatan', ['south papua'], 'Merauke'],
  ['Papua Tengah', ['central papua'], 'Nabire'],
  ['Papua Pegunungan', ['highland papua', 'papua highlands'], null],
  ['Papua Barat Daya', ['southwest papua', 'south west papua'], 'Sorong'],
];

/**
 * Islands with ONE defensible main city: `[name, aliases, city, requiredCountry]`.
 * Left out on purpose (no single main city, or shared by countries): Kalimantan/Borneo,
 * Timor, Sumbawa, Halmahera, Seram, Madura, Nusa Penida. Papua is Indonesian-only.
 */
export const ISLANDS = [
  ['Sulawesi', ['celebes'], 'Makassar', 'id'],
  ['Jawa', ['java'], 'Jakarta', 'id'],
  ['Sumatera', ['sumatra'], 'Medan', 'id'],
  ['Papua', [],'Jayapura', 'id'],
  ['Bali', [], 'Denpasar', 'id'],
  ['Lombok', [], 'Mataram', 'id'],
  ['Flores', [], 'Maumere', 'id'],
];

/** Extra names for countries, by Natural Earth `adm0_a3`. Indonesian names are included. */
export const COUNTRY_ALIASES = {
  USA: ['united states', 'usa', 'us', 'america', 'amerika serikat'],
  GBR: ['uk', 'great britain', 'britain', 'inggris'],
  RUS: ['russian federation', 'rusia'],
  KOR: ['republic of korea', 'korea selatan'],
  PRK: ['korea utara'],
  COD: ['dr congo', 'drc', 'congo kinshasa', 'democratic republic of congo'],
  COG: ['congo brazzaville'],
  CIV: ['ivory coast', "cote d'ivoire"],
  CZE: ['czechia', 'czech republic'],
  MMR: ['burma', 'myanmar'],
  SWZ: ['eswatini', 'swaziland'],
  MKD: ['north macedonia'],
  TLS: ['timor leste', 'east timor', 'timor timur'],
  ARE: ['uae'],
  JPN: ['jepang'],
  NZL: ['selandia baru'],
  DEU: ['jerman'],
  FRA: ['prancis'],
  CHN: ['tiongkok', 'cina', 'china'],
  SGP: ['singapura'],
  PHL: ['filipina'],
  SAU: ['arab saudi'],
  NLD: ['belanda'],
  ESP: ['spanyol'],
  ITA: ['italia'],
  MEX: ['meksiko'],
  CAN: ['kanada'],
  BRA: ['brasil'],
  AUS: ['australia'],
};

/** Which capital stands for a country when Natural Earth lists several as `Admin-0 capital`. */
export const COUNTRY_PICKS = { ZAF: 'Pretoria', BOL: 'La Paz', CIV: 'Yamoussoukro', MMR: 'Naypyidaw' };

/** ISO 3166 alpha-2 for countries whose Natural Earth `iso_a2` is the placeholder -99. */
export const COUNTRY_ISO2 = { KOS: 'xk' };

/** The city was renamed after the dataset was cut; the point is unchanged. */
export const CITY_RENAMES = { 'Nur-Sultan': 'Astana', Bandjarmasin: 'Banjarmasin' };
