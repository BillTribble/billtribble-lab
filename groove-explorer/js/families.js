// Copyright (c) 2026 Bill Tribble. All rights reserved. See LICENSE.
// Rhythm families for the By family view: [id, label, member rhythm ids], in display order.
// Grouped by rhythmic lineage and feel (shared timeline, meter or scene), so related
// rhythms can be swiped between. A rhythm missing here falls back to its own `family`
// field in rhythms.js, so newly added rhythms still appear.
window.RX = window.RX || {};

RX.FAMILIES = [
  ['tresillo', 'Tresillo / 3-3-2', ['111', 'tresillo', 'habanera', 'dancehall', 'tarraxinha', 'bomba', 'bomba-sica']],
  ['dembow', 'Dembow', ['dembow', 'dembow-rd', 'ponpon', 'malfuf']],
  ['cinquillo', 'Cinquillo / Antillean', ['cinquillo', 'soca', 'calypso', 'zouk']],
  ['son-clave', 'Clave / Son / Kpanlogo', ['son', 'rumba', 'bossa', 'highlife', 'gahu', 'azonto', 'kpanlogo']],
  ['latin', 'Merengue / Bachata / Cumbia', ['merengue', 'cumbia']],
  ['samba', 'Samba / Brazilian', ['samba', 'partido-alto', 'funk', 'baiao', 'forro', 'maracatu', 'afoxe']],
  ['afrobeat', 'Afrobeat / Afrobeats / street-hop', ['afrobeat', 'afrobeats', 'zanku']],
  ['lusophone', 'Kuduro / Soukous / Lusophone', ['kuduro', 'kuduro-sh', 'batida', 'funana', 'coupe', 'ndombolo', 'singeli', 'kizomba']],
  ['sa-club', 'South African club', ['afrohouse', 'afrohouse12', 'kwaito', 'gqom', 'amapiano', '3step', 'bacardi', 'shangaan']],
  ['sa-township', 'South African township & Zulu', ['mbaqanga']],
  ['djembe', 'Djembe / Mandé', ['kuku', 'djembe-kassa', 'djembe-soli', 'djembe-dununba', 'djembe-mendiani', 'djembe-yankadi', 'djembe-makru', 'yankadi-makru', 'toro']],
  ['west-ensembles', 'Ewe, Akan & Yoruba drumming', ['agbadza', 'akpoka', 'atsiagbeko', 'adzogbo', 'kete', 'fontomfrom']],
  ['bell12', '12/8 bell & batá', ['bell12', 'bikutsi', 'salegy']],
  ['gnawa', 'Gnawa / Maloya (6/8 trance)', ['gnawa', 'gnawa-full', 'maloya']],
  ['maqsum', 'Maqsum / Egyptian & Levantine', ['maqsum', 'baladi', 'saidi', 'masmoudi-kabir', 'wahda', 'ayyub', 'nawari-dabke', 'chiftetelli']],
  ['arab-classical', 'Arab & Turkish classical cycles', ['samai-thaqil', 'samai-darij', 'jurjina', 'dawr-hindi']],
  ['balkan', 'Balkan & Anatolian odd meters', ['pravo-horo', 'paidushko', 'rachenitsa', 'lesno', 'kalamatianos', 'laz', 'daychovo', 'grancharsko', 'karsilama', 'kopanitsa', 'gankino', 'krivo-sadovsko', 'sedi-donka']],
  ['tala', 'Indian talas', ['rupak-tala', 'misra-chapu', 'khanda-chapu', 'ektal', 'jhaptal', 'teental', 'keharwa', 'dadra', 'deepchandi', 'adi-tala', 'bhangra']],
  ['china', 'China', ['lion-drum', 'ansai-yaogu']],
  ['russia', 'Russia', ['barynya']],
  ['japan', 'Japan', ['taiko-odori']],
  ['korea', 'Korea', ['samulnori']],
  ['indonesia', 'Indonesia', ['kecak', 'ketawang']],
  ['philippines', 'Philippines', ['tinikling']],
  ['australia', 'Australia', ['bunggul']],
  ['nz', 'New Zealand', ['haka']],
  ['andes', 'Andes', ['huayno']],
  ['powwow', 'North America (powwow)', ['powwow']],
  ['nola', 'New Orleans', ['second-line']],
  ['flamenco', 'Flamenco', ['solea', 'alegrias', 'bulerias', 'tangos-flamenco']],
  ['ethio', 'Ethiopian qenet', ['ethio-tizita', 'ethio-ambassel', 'ethio-anchihoye']],
  ['great-lakes', 'Great Lakes & Central African ensembles', ['baganda-akisoma']],
  ['mbira', 'Mbira & xylophone', ['mbira-karigamombe']],
];

RX.FAMILY_OF = {};
RX.FAMILIES.forEach(([fam, , ids]) => ids.forEach((id) => { RX.FAMILY_OF[id] = fam; }));
