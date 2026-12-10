import { mkdir, readFile, writeFile, rename } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'public/data/balades-patrimoine-somme.json');
const MAPS_DIR = path.join(ROOT, 'public/maps');
const GPX_DIR = path.join(ROOT, 'public/gpx');
const CACHE_DIR = path.join(ROOT, 'scripts/.cache');
const DEPT = '80';
const BBOX = { s: 49.55, w: 1.37, n: 50.4, e: 3.25 };
const REF = { lat: Number(process.env.REF_LAT ?? 49.8942), lon: Number(process.env.REF_LON ?? 2.2957) };
const MIN_ITEMS = Number(process.env.MIN_ITEMS ?? 40);
const UA = `territoire-tout-pres/1.0 (${process.env.CONTACT || 'https://toutpres.org'})`;
const DATATOURISME_API_KEY = (process.env.DATATOURISME_API_KEY || '').trim();

const CAT = {
  UNESCO: 'Site UNESCO & patrimoine majeur',
  CHATEAU: 'Château, abbaye & monument',
  MUSEE: 'Musée & lieu culturel',
  MEMOIRE: 'Lieu de mémoire & mémorial',
  BELVEDERE: 'Belvédère & point de vue',
  SENTIER: 'Sentier & randonnée',
  VELO: 'Itinéraire vélo, VTT & voie verte',
  EAU: "Balade nautique & sur l'eau",
  NATURE: 'Site naturel & réserve',
};
const BALADE_CATS = new Set([CAT.SENTIER, CAT.VELO, CAT.EAU, CAT.NATURE]);
const CAT_ORDER = Object.values(CAT);

const FALLBACK_SOMME_RING = [
  [1.43, 50.22], [1.56, 50.28], [1.74, 50.25], [1.92, 50.32], [2.15, 50.36],
  [2.42, 50.33], [2.68, 50.24], [2.95, 50.14], [3.18, 50.02], [3.12, 49.84],
  [2.88, 49.72], [2.62, 49.64], [2.32, 49.61], [2.02, 49.68], [1.76, 49.86],
  [1.55, 50.03], [1.43, 50.22],
];

/* ------------------------------ utilitaires ------------------------------ */
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => console.log('[balades]', ...a);
const warn = (...a) => console.warn('[balades] ⚠', ...a);
const num = (x) => (x === null || x === undefined || x === '' ? NaN : Number(String(x).replace(',', '.')));
const pick = (o, keys) => {
  for (const k of keys) if (o?.[k] !== undefined && o[k] !== null && o[k] !== '') return o[k];
  return undefined;
};
const asText = (v) => (Array.isArray(v) ? v.join(' ; ') : v == null ? '' : String(v));

function findLatLonDeep(o, depth = 0) {
  if (!o || typeof o !== 'object' || depth > 6) return null;
  const lat = num(o['schema:latitude'] ?? o.latitude ?? o.lat);
  const lon = num(o['schema:longitude'] ?? o.longitude ?? o.lon ?? o.lng);
  if (Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180) {
    return { lat, lon };
  }
  if (Array.isArray(o.coordinates) && o.coordinates.length >= 2) {
    const cLon = num(o.coordinates[0]);
    const cLat = num(o.coordinates[1]);
    if (Number.isFinite(cLat) && Number.isFinite(cLon)) return { lat: cLat, lon: cLon };
  }
  for (const v of Object.values(o)) {
    const r = findLatLonDeep(v, depth + 1);
    if (r) return r;
  }
  return null;
}

const inBbox = (lat, lon) => lat >= BBOX.s && lat <= BBOX.n && lon >= BBOX.w && lon <= BBOX.e;
const haversine = (a, b, c, d) => {
  const R = 6371, rad = Math.PI / 180;
  const dLat = (c - a) * rad, dLon = (d - b) * rad;
  const x = Math.sin(dLat / 2) ** 2 + Math.cos(a * rad) * Math.cos(c * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
};
const norm = (s) =>
  String(s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
const slug = (s) => norm(s).replace(/ /g, '-').slice(0, 60);
const cap1 = (s = '') => {
  const t = String(s).trim();
  return t ? t.charAt(0).toLocaleUpperCase('fr') + t.slice(1) : '';
};
const cleanRichText = (raw = '') =>
  String(raw)
    .replace(/\r\n/g, '\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
const truncateText = (txt = '', maxLen = 220) => {
  const s = cleanRichText(txt).replace(/\n+/g, ' ');
  if (s.length <= maxLen) return s;
  return `${s.slice(0, maxLen - 1).trimEnd()}…`;
};
const de = (nom) => (/^[aeiouyàâéèêîôûh]/i.test(nom) ? `d'${nom}` : `de ${nom}`);
const escXml = (s = '') =>
  String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');

function toThumbUrl(raw = '') {
  const u = String(raw).trim();
  if (!u || !/^https?:\/\//i.test(u)) return undefined;
  if (/\.(pdf|gpx|kml|zip|mp3|mp4|svg|tif|tiff)(\?|$)/i.test(u)) return undefined;
  if (/commons\.wikimedia\.org\/wiki\/Special:FilePath\//i.test(u)) {
    const base = u.replace(/^http:\/\//i, 'https://').split('?')[0];
    return `${base}?width=640`;
  }
  return u.replace(/^http:\/\//i, 'https://');
}

async function writeFileAtomic(file, content) {
  await mkdir(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  await writeFile(tmp, content, 'utf8');
  await rename(tmp, file);
}
const writeJsonAtomic = (file, data) => writeFileAtomic(file, JSON.stringify(data, null, 2) + '\n');
const readJson = async (f, fallback) => {
  try { return JSON.parse(await readFile(f, 'utf8')); } catch { return fallback; }
};

async function request(url, { headers = {}, method = 'GET', body, retries = 3, timeout = 60000, kind = 'json' } = {}) {
  let last;
  for (let i = 0; i <= retries; i++) {
    try {
      const res = await fetch(url, {
        method,
        body,
        headers: { 'User-Agent': UA, Accept: 'application/json', ...headers },
        signal: AbortSignal.timeout(timeout),
      });
      if (res.status === 429 || res.status >= 500) {
        throw Object.assign(new Error(`HTTP ${res.status}`), { wait: (Number(res.headers.get('retry-after')) || 0) * 1000 });
      }
      const txt = await res.text();
      if (!res.ok) {
        throw Object.assign(new Error(`HTTP ${res.status} ${url.slice(0, 90)} — ${txt.slice(0, 180)}`), { fatal: true });
      }
      if (kind !== 'json') return txt;
      const t = txt.trimStart();
      if (!t.startsWith('{') && !t.startsWith('[')) throw new Error('Réponse non JSON (serveur surchargé ?)');
      const json = JSON.parse(t);
      if (json?.remark && /error|timed out|too many/i.test(json.remark) && !json.elements?.length) {
        throw new Error(`Overpass: ${json.remark}`);
      }
      return json;
    } catch (e) {
      last = e;
      if (e.fatal || i === retries) break;
      await sleep(e.wait || 1500 * 2 ** i + Math.random() * 500);
    }
  }
  throw last;
}

async function pool(items, size, fn) {
  const out = new Array(items.length);
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(size, items.length) }, async () => {
    while (i < items.length) { const k = i++; out[k] = await fn(items[k], k); }
  }));
  return out;
}

/* --------------------------- filtres & détection itinéraire ------------ */
const NOISE = /\b(calvaire|croix|plaque|st[èe]le|borne|lavoir|puits|transformateur|bo[iî]te|cabine|abri|monument aux morts|poteau|panneau|mémorial de régiment|mémorial de bataillon|mémorial de division)\b/i;
const GENERIC = /^(l[’']?)?(église|eglise|chapelle|château|chateau|maison|ferme|hôtel|hotel|manoir|moulin|usine|immeuble|cimetière|monument|mémorial|memorial|musée|musee|site|sentier|chemin|parc|bois|marais|pont|ancien(ne)?s?|vestiges?|ruines?)( [a-zé]+)?$/i;
const EN_ONLY = /\b(the|of|and|cemetery|war|hill|road|trail|farm|wood|church|memorial park|trench|crater|south|north|british|canadian|australian|battalion|regiment|division)\b/i;
const FR_MARK = /\b(de|du|des|la|le|les|d['’]|saint|sainte|notre|mémorial|cimetière|château|abbaye|musée|baie|marais|parc|réserve|voie|sentier|vallée|belvédère|nécropole|canal|barque)\b/i;
const isFrenchTitle = (t) => /[a-zà-ÿ]/i.test(t) && !(EN_ONLY.test(t) && !FR_MARK.test(t));
const GENERIC_DESC = /homonymie|page d.aide|^$/i;

const ITINERARY_RE =
  /\b(circuit|boucle|itin[ée]raire|sentier|randonn[ée]e|balade|parcours|voie verte|cyclable|vtt|vélo|velo|chemin|\bgr\s*\d+|\bpr\b|r[ée]f\.\s*\d+|r[ée]seau\s*(lcn|lwn|nwn|rcn|rwn|iwn)?)\b|\b(de\s+.+\s+[àa]\s+.+|reliant\s+.+\s+[àa]\s+.+|d['’]\s*.+\s+[àa]\s+.+)\b|\s+[-–—]\s+/i;

function isItineraryItem(titre = '', desc = '', isRoute = false, cat = '') {
  if (isRoute || cat === CAT.SENTIER || cat === CAT.VELO) return true;
  return ITINERARY_RE.test(`${titre} ${desc}`);
}

function extractWaypointsFromText(titre = '', desc = '') {
  const candidates = [];
  const combined = `${titre} • ${desc}`;

  const patterns = [
    /\b(?:de|depuis|reliant|chemin\s+d['’])\s+([A-ZÀ-Ÿ][A-Za-zÀ-ÿ'’ -]{2,35}?)\s+(?:à|a|vers|jusqu'à|jusqu'a)\s+([A-ZÀ-Ÿ][A-Za-zÀ-ÿ'’ -]{2,35}?)(?=[.,;•\n]|$)/i,
    /\b([A-ZÀ-Ÿ][A-Za-zÀ-ÿ'’ -]{2,30}?)\s*(?:–|—|-)\s*([A-ZÀ-Ÿ][A-Za-zÀ-ÿ'’ -]{2,30}?)(?=[.,;•\n]|$)/,
  ];

  for (const re of patterns) {
    const m = re.exec(combined);
    if (m?.[1]) candidates.push(m[1].trim());
    if (m?.[2]) candidates.push(m[2].trim());
  }

  return [...new Set(candidates)]
    .map((s) => s.replace(/^(la|le|les|l'|d'|du|des)\s+/i, '').trim())
    .filter((s) => s.length >= 3 && !/variante|réseau|circuit|boucle|sentier|randonnée|balade|chemin/i.test(s))
    .slice(0, 6);
}

function categorize({ text, unesco, museum, base }) {
  if (unesco) return CAT.UNESCO;
  if (museum || /\bmus[ée]e\b|écomusée|ecomusee|\bmaison de\b.*(jules verne|picardie)/i.test(text)) return CAT.MUSEE;
  if (/m[ée]morial|n[ée]cropole|cimeti[èe]re militaire|monument commémoratif|tranch[ée]e|champ de bataille|ossuaire|newfoundland|thiepval|lochnagar|pozi[èe]res|beaumont-hamel|villers-bretonneux|nolette/i.test(text)) return CAT.MEMOIRE;
  if (/belv[ée]d[èe]re|point de vue|panorama|observatoire/i.test(text)) return CAT.BELVEDERE;
  if (/canal|barque|cano[ëe]|kayak|fluvial|nautique|port de plaisance|navigation|estuaire/i.test(text) && base === 'eau') return CAT.EAU;
  if (/vtt|vélo|velo|cyclable|voie verte|eurovelo/i.test(text) && base === 'velo') return CAT.VELO;
  if (/sentier|randonn[ée]e|circuit|\bgr\b|\bpr\b|pédestre|balade/i.test(text) && base === 'sentier') return CAT.SENTIER;
  if (/r[ée]serve|marais|baie|parc naturel|étang|etang|tourbi|hortillonnage|forêt|foret|natura|espace naturel|dune|falaise|vall[ée]e/i.test(text) && base === 'nature') return CAT.NATURE;
  return CAT.CHATEAU;
}

/* --------------------- DATAtourisme API REST v1 ------------------------ */
function extractFrLabel(val) {
  if (!val) return '';
  if (typeof val === 'string') return val.trim();
  if (Array.isArray(val)) {
    const parts = [];
    for (const item of val) {
      const found = extractFrLabel(item);
      if (found && !parts.includes(found)) parts.push(found);
    }
    return parts.join('\n\n');
  }
  if (typeof val === 'object') {
    if (Array.isArray(val.fr) && val.fr.length) {
      return val.fr.map((x) => String(x).trim()).filter(Boolean).join('\n\n');
    }
    if (typeof val.fr === 'string') return val.fr.trim();
    if (val['@language'] === 'fr' && val['@value']) return String(val['@value']).trim();
    if (val['@value']) return String(val['@value']).trim();
  }
  return '';
}

function extractDatatourismeDescription(props = {}) {
  const descBlocks = Array.isArray(props?.hasDescription)
    ? props.hasDescription
    : props?.hasDescription
      ? [props.hasDescription]
      : [];
  const collected = [];
  for (const b of descBlocks) {
    for (const key of ['dc:description', 'shortDescription', 'rdfs:comment', 'description']) {
      const txt = extractFrLabel(b?.[key]);
      if (txt && !collected.some((existing) => existing.includes(txt) || txt.includes(existing))) {
        collected.push(txt);
      }
    }
  }
  for (const key of ['rdfs:comment', 'description']) {
    const txt = extractFrLabel(props?.[key]);
    if (txt && !collected.some((existing) => existing.includes(txt) || txt.includes(existing))) {
      collected.push(txt);
    }
  }
  return cap1(cleanRichText(collected.join('\n\n')));
}

async function fetchDatatourismePageLoop(queryText, maxPages, pageSize = 100) {
  const collected = [];
  for (let page = 1; page <= maxPages; page++) {
    const url =
      `https://api.datatourisme.fr/v1/catalog` +
      `?page_size=${pageSize}&page=${page}&q=${encodeURIComponent(queryText)}`;

    const json = await request(url, {
      headers: { 'X-API-Key': DATATOURISME_API_KEY },
      timeout: 60000,
      retries: 3,
    });

    const batch = Array.isArray(json?.objects)
      ? json.objects
      : Array.isArray(json?.results)
        ? json.results
        : Array.isArray(json?.['@graph'])
          ? json['@graph']
          : [];

    collected.push(...batch);
    log(`DATAtourisme [${queryText}] page ${page} : +${batch.length} fiches`);
    if (batch.length < pageSize) break;
    await sleep(250);
  }
  return collected;
}

function getDatatourismeEntryKey(entry, props) {
  const rawId =
    entry?.['@id'] ??
    entry?.id ??
    props?.['@id'] ??
    props?.id ??
    props?.['dc:identifier'] ??
    props?.identifier;
  if (rawId) return String(rawId);

  const titre = extractFrLabel(
    props?.['rdfs:label'] ?? props?.label ?? props?.nom ?? props?.title ?? props?.name
  );
  const ll = findLatLonDeep(props);
  return `${norm(titre)}|${ll ? ll.lat.toFixed(4) : ''}|${ll ? ll.lon.toFixed(4) : ''}`;
}

async function fetchDatatourisme() {
  if (!DATATOURISME_API_KEY) {
    log('DATATOURISME_API_KEY absent : source ignorée (cache conservé si présent)');
    return [];
  }

  const queries = [
    { q: 'Somme', maxPages: 12 },
    { q: 'randonnée Somme', maxPages: 8 },
    { q: 'circuit Somme', maxPages: 8 },
    { q: 'Baie de Somme', maxPages: 8 },
  ];

  const uniqueEntries = new Map();
  for (const { q, maxPages } of queries) {
    try {
      const batch = await fetchDatatourismePageLoop(q, maxPages, 100);
      for (const entry of batch) {
        const props = entry?.properties ?? entry;
        const key = getDatatourismeEntryKey(entry, props);
        if (!uniqueEntries.has(key)) {
          uniqueEntries.set(key, entry);
        }
      }
    } catch (e) {
      warn(`DATAtourisme [${q}] : ${e.message}`);
    }
  }

  const out = [];
  for (const entry of uniqueEntries.values()) {
    const props = entry?.properties ?? entry;
    const titre = cap1(
      extractFrLabel(props?.['rdfs:label'] ?? props?.label ?? props?.nom ?? props?.title ?? props?.name)
    );
    if (!titre || NOISE.test(titre) || !isFrenchTitle(titre)) continue;

    const ll = findLatLonDeep(props) ?? findLatLonDeep(entry);
    if (!ll || !inBbox(ll.lat, ll.lon)) continue;

    const desc = extractDatatourismeDescription(props);
    const rep = Array.isArray(props?.hasMainRepresentation)
      ? props.hasMainRepresentation[0]
      : props?.hasMainRepresentation;
    const resBlock = Array.isArray(rep?.['ebucore:hasRelatedResource'])
      ? rep['ebucore:hasRelatedResource'][0]
      : rep?.['ebucore:hasRelatedResource'];
    const rawImg =
      resBlock?.['ebucore:locator']?.[0] ??
      resBlock?.['ebucore:locator'] ??
      props?.image;
    const image = toThumbUrl(Array.isArray(rawImg) ? rawImg[0] : rawImg);

    const types = asText(props?.['@type'] ?? props?.type ?? '').toLowerCase();
    const text = `${titre} ${types} ${desc}`;
    let base = '';
    if (/nautical|river|canoe|kayak|eau|barque|navigation|fluvial/i.test(text)) base = 'eau';
    else if (/cycling|bicycle|mtb|velo|vtt|voie verte|cyclable/i.test(text)) base = 'velo';
    else if (/tour|walking|hiking|sentier|circuit|randonnee|pedestre/i.test(text)) base = 'sentier';
    else if (/natural|reserve|parc|marais|baie|foret|etang/i.test(text)) base = 'nature';

    out.push({
      titre,
      lat: ll.lat,
      lon: ll.lon,
      cat: categorize({ text, base }),
      desc: desc || undefined,
      image,
      src: 'DATAtourisme / Offices de Tourisme',
      prio: 0,
      major: true,
    });
  }

  log(`DATAtourisme : ${out.length} fiches retenues dans la Somme`);
  return out;
}

/* ------------------------------- Wikidata -------------------------------- */
const WD = 'https://query.wikidata.org/sparql';
const BOX = `SERVICE wikibase:box { ?item wdt:P625 ?loc .
  bd:serviceParam wikibase:cornerSouthWest "Point(${BBOX.w} ${BBOX.s})"^^geo:wktLiteral .
  bd:serviceParam wikibase:cornerNorthEast "Point(${BBOX.e} ${BBOX.n})"^^geo:wktLiteral . }`;
const TAIL = `
  ?item rdfs:label ?titre . FILTER(LANG(?titre)="fr")
  OPTIONAL { ?item schema:description ?desc . FILTER(LANG(?desc)="fr") }
  OPTIONAL { ?item wdt:P18 ?img . }
  OPTIONAL { ?wp schema:about ?item ; schema:isPartOf <https://fr.wikipedia.org/> . }
  OPTIONAL { ?item wdt:P31 ?cls . ?cls rdfs:label ?clsLabel . FILTER(LANG(?clsLabel)="fr") }`;
const WD_QUERIES = {
  props: `SELECT ?item ?titre ?desc ?loc ?img ?wp ?clsLabel ?unesco ?mer ?muse WHERE { ${BOX}
    { ?item wdt:P757 ?unesco } UNION { ?item wdt:P380 ?mer } UNION { ?item wdt:P539 ?muse } ${TAIL} }`,
  classes: `SELECT ?item ?titre ?desc ?loc ?img ?wp ?clsLabel WHERE { ${BOX}
    VALUES ?k { wd:Q9259 wd:Q23413 wd:Q16560 wd:Q160742 wd:Q2977 wd:Q33506 wd:Q5003624 wd:Q575759 wd:Q4989906
                wd:Q179049 wd:Q46169 wd:Q22698 wd:Q39715 wd:Q473972 wd:Q40080 wd:Q46831 wd:Q2143825 wd:Q1762467 wd:Q12284 }
    ?item wdt:P31 ?k . ${TAIL} }`,
};
const sparql = (q) => request(`${WD}?format=json&query=${encodeURIComponent(q)}`, { headers: { Accept: 'application/sparql-results+json' }, timeout: 90000, retries: 4 });

async function fetchWikidata() {
  const byItem = new Map();
  for (const [name, q] of Object.entries(WD_QUERIES)) {
    const json = await sparql(q);
    log(`Wikidata ${name}: ${json.results.bindings.length} lignes`);
    for (const b of json.results.bindings) {
      const m = /Point\(([-\d.]+) ([-\d.]+)\)/.exec(b.loc.value);
      if (!m) continue;
      const id = b.item.value.split('/').pop();
      const e = byItem.get(id) ?? { id, titre: b.titre.value, desc: b.desc?.value, image: undefined, lon: +m[1], lat: +m[2], wiki: false, cls: new Set(), unesco: false, mer: false, muse: false };
      if (b.img && !e.image) e.image = toThumbUrl(b.img.value);
      if (b.wp) e.wiki = true;
      if (b.clsLabel) e.cls.add(b.clsLabel.value);
      if (b.unesco) e.unesco = true;
      if (b.mer) e.mer = true;
      if (b.muse) e.muse = true;
      byItem.set(id, e);
    }
    await sleep(1000);
  }
  return [...byItem.values()].map((e) => {
    const clsText = [...e.cls].join(' ');
    const isWater = /canal|rivière|fleuve|baie|estuaire/i.test(clsText);
    const isTrail = /sentier|randonnée|véloroute|voie verte/i.test(clsText);
    const natural = /réserve naturelle|parc national|parc naturel|parc|marais|forêt|larris|falaise/i.test(clsText);
    const cat = categorize({
      text: `${e.titre} ${clsText}`,
      unesco: e.unesco,
      museum: e.muse || /musée/i.test(clsText),
      base: isWater ? 'eau' : isTrail ? 'sentier' : natural ? 'nature' : '',
    });
    return { titre: cap1(e.titre), lat: e.lat, lon: e.lon, cat, desc: e.desc, image: e.image, src: 'Wikidata', prio: 1, wiki: e.wiki, major: e.unesco || e.wiki || e.muse };
  });
}

/* ------------------------- data.culture.gouv.fr -------------------------- */
const ODS = 'https://data.culture.gouv.fr/api/explore/v2.1/catalog/datasets';
async function odsAll(dataset, wheres) {
  for (const where of wheres) {
    try {
      const out = [];
      for (let off = 0; off < 10000; off += 100) {
        const j = await request(`${ODS}/${dataset}/records?limit=100&offset=${off}&where=${encodeURIComponent(where)}`);
        out.push(...(j.results ?? []));
        if ((j.results ?? []).length < 100) break;
        await sleep(150);
      }
      if (out.length) { log(`${dataset} (${where}) : ${out.length} fiches`); return out; }
    } catch (e) { warn(`${dataset} where=${where} : ${e.message}`); }
  }
  throw new Error(`${dataset} : aucune fiche récupérée`);
}

const MAJOR = /ch[âa]teau|abbaye|prieur[ée]|cath[ée]drale|coll[ée]giale|basilique|beffroi|citadelle|rempart|forteresse|\bfort\b|h[ôo]tel de ville|manoir|donjon|h[ôo]tel[- ]dieu|th[ée][âa]tre|cirque|halles?|ruines|phare|moulin|hortillonnage|m[ée]morial|n[ée]cropole|cimeti[èe]re militaire|belfry/i;

async function fetchMerimee() {
  const rows = await odsAll('liste-des-immeubles-proteges-au-titre-des-monuments-historiques', ['departement_en_lettres="Somme"', 'search("Somme")']);
  const out = [];
  for (const r of rows) {
    const ll = findLatLonDeep(pick(r, ['coordonnees_au_format_wgs84', 'coordonnees', 'geo_point_2d'])) ?? findLatLonDeep(r);
    const titre = cap1(asText(pick(r, ['titre_editorial_de_la_notice', 'appellation_courante', 'titre_courant', 'denomination_de_l_edifice'])).split(' ; ')[0]);
    if (!ll || !titre || !inBbox(ll.lat, ll.lon)) continue;
    const denom = asText(pick(r, ['denomination_de_l_edifice', 'denomination']));
    const prot = asText(pick(r, ['protection', 'statut_juridique', 'date_et_typologie_de_la_protection']));
    const siecle = asText(pick(r, ['siecle_de_la_campagne_principale_de_construction', 'epoque']));
    const classe = /class/i.test(prot);
    const text = `${titre} ${denom}`;
    if (NOISE.test(titre)) continue;
    if (!(classe || MAJOR.test(text))) continue;
    out.push({ titre, lat: ll.lat, lon: ll.lon, cat: categorize({ text, base: '' }), src: 'Base Mérimée (Ministère de la Culture)', prio: 2, mh: true, siecle: siecle.split(' ; ')[0], classe });
  }
  return out;
}

async function fetchMuseofile() {
  const rows = await odsAll('musees-de-france-base-museofile', ['departement="Somme"', 'search("Somme")']);
  const out = [];
  for (const r of rows) {
    const ll = findLatLonDeep(pick(r, ['coordonnees', 'geo_point_2d', 'coordonnees_geographiques'])) ?? findLatLonDeep(r)
      ?? (Number.isFinite(num(r.latitude)) ? { lat: num(r.latitude), lon: num(r.longitude) } : null);
    const titre = cap1(asText(pick(r, ['nom_officiel', 'nom_usuel', 'nom_du_musee'])));
    if (!ll || !titre || !inBbox(ll.lat, ll.lon)) continue;
    out.push({ titre, lat: ll.lat, lon: ll.lon, cat: CAT.MUSEE, src: 'Muséofile (Ministère de la Culture)', prio: 2, desc: asText(pick(r, ['themes', 'domaine_thematique'])).split(' ; ').filter(Boolean).slice(0, 2).join(', ') });
  }
  return out;
}

/* ------------------------- Overpass (ID direct Somme + bbox) ------------ */
const OVERPASS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
];

// ID relation OSM de la Somme = 7431 -> area(3600007431) (résolution instantanée sans recherche par nom)
const OP_QUERIES = [
  `[out:json][timeout:60];
area(3600007431)->.s;
(
  relation["route"~"^(hiking|foot|bicycle|mtb|canoe)$"]["name"](area.s);
  way["leisure"="nature_reserve"]["name"](area.s);
  relation["leisure"="nature_reserve"]["name"](area.s);
  node["tourism"="viewpoint"]["name"](area.s);
  way["tourism"="viewpoint"]["name"](area.s);
);
out center tags 800;`,
  `[out:json][timeout:60];
(
  relation["route"~"^(hiking|foot|bicycle|mtb|canoe)$"]["name"](${BBOX.s},${BBOX.w},${BBOX.n},${BBOX.e});
  way["leisure"="nature_reserve"]["name"](${BBOX.s},${BBOX.w},${BBOX.n},${BBOX.e});
  node["tourism"="viewpoint"]["name"](${BBOX.s},${BBOX.w},${BBOX.n},${BBOX.e});
);
out center tags 500;`,
];

const osmGeomCache = await readJson(path.join(CACHE_DIR, 'osm-geom.json'), {});

function extractRelationCoords(el = {}) {
  const pts = [];
  if (Array.isArray(el.members)) {
    for (const m of el.members) {
      if (Array.isArray(m?.geometry)) {
        for (const p of m.geometry) {
          if (Number.isFinite(num(p?.lat)) && Number.isFinite(num(p?.lon))) {
            pts.push({ lat: num(p.lat), lon: num(p.lon) });
          }
        }
      }
    }
  }
  if (Array.isArray(el.geometry)) {
    for (const p of el.geometry) {
      if (Number.isFinite(num(p?.lat)) && Number.isFinite(num(p?.lon))) {
        pts.push({ lat: num(p.lat), lon: num(p.lon) });
      }
    }
  }
  if (pts.length <= 220) return pts;
  const step = Math.ceil(pts.length / 220);
  const sampled = pts.filter((_, idx) => idx % step === 0);
  const last = pts[pts.length - 1];
  if (sampled[sampled.length - 1] !== last) sampled.push(last);
  return sampled;
}

async function fetchOsmRelationGeometry(osmId) {
  if (!osmId) return undefined;
  const key = String(osmId);
  if (key in osmGeomCache) return osmGeomCache[key] || undefined;

  const q = `[out:json][timeout:20];relation(${osmId});out geom;`;
  for (const url of OVERPASS) {
    try {
      const json = await request(url, {
        method: 'POST',
        body: `data=${encodeURIComponent(q)}`,
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        timeout: 25000,
        retries: 1,
      });
      const el = json?.elements?.[0];
      const pts = el ? extractRelationCoords(el) : [];
      if (pts.length >= 2) {
        osmGeomCache[key] = pts;
        return pts;
      }
    } catch {
      // essaie le miroir suivant ou repli
    }
  }
  osmGeomCache[key] = null;
  return undefined;
}

function buildOsmDescription(t = {}) {
  const rawDesc = t['description:fr'] || (t.description && isFrenchTitle(t.description) ? t.description : '');
  if (rawDesc) return cap1(cleanRichText(rawDesc));

  const parts = [];
  if (t.ref) parts.push(`Réf. ${t.ref}`);
  if (t.network && isFrenchTitle(t.network)) parts.push(`réseau ${t.network}`);
  if (t.from && t.to) parts.push(`itinéraire reliant ${t.from} à ${t.to}`);
  else if (t.from) parts.push(`départ indiqué : ${t.from}`);
  if (t.distance) parts.push(`distance estimée : ${String(t.distance).replace('.', ',')} km`);
  if (t.ascent) parts.push(`dénivelé positif : ${t.ascent} m`);
  if (t.operator) parts.push(`balisage / gestion : ${t.operator}`);
  if (t.note && isFrenchTitle(t.note)) parts.push(t.note);
  return parts.length ? cap1(parts.join(' • ')) + '.' : undefined;
}

async function fetchOverpass() {
  let json, lastErr;
  for (const query of OP_QUERIES) {
    for (const url of OVERPASS) {
      try {
        json = await request(url, {
          method: 'POST',
          body: `data=${encodeURIComponent(query)}`,
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          timeout: 70000,
          retries: 1,
        });
        if (json?.elements?.length) break;
      } catch (e) {
        lastErr = e;
        warn(`Overpass ${url} : ${e.message}`);
      }
    }
    if (json?.elements?.length) break;
  }
  if (!json?.elements?.length) throw lastErr || new Error('Overpass : aucun élément retourné');

  const out = [];
  for (const el of json.elements) {
    const t = el.tags ?? {};
    const titre = cap1((t['name:fr'] || t.name || '').trim());
    const ll = el.center ?? (el.lat ? { lat: el.lat, lon: el.lon } : null);
    if (!titre || !ll || !inBbox(ll.lat, ll.lon) || !isFrenchTitle(titre) || NOISE.test(titre)) continue;
    let cat;
    if (t.route === 'canoe') cat = CAT.EAU;
    else if (t.route === 'bicycle' || t.route === 'mtb') cat = CAT.VELO;
    else if (t.route) cat = CAT.SENTIER;
    else if (t.tourism === 'viewpoint') cat = CAT.BELVEDERE;
    else cat = CAT.NATURE;

    const startHint = t.from
      ? String(t.from).split(/[,;/]/)[0].trim()
      : titre.includes(' - ')
        ? titre.split(' - ')[0].trim()
        : '';

    out.push({
      titre,
      lat: ll.lat,
      lon: ll.lon,
      osmId: el.type === 'relation' ? el.id : undefined,
      cat,
      desc: buildOsmDescription(t),
      startHint: startHint || undefined,
      isRoute: Boolean(t.route),
      src: 'OpenStreetMap',
      prio: 3,
    });
  }
  log(`Overpass : ${out.length} fiches retenues dans la Somme`);
  return out;
}

/* --------------------- Contour de la Somme + GPX + Tracé rouge ------- */
let sommeRingCache = null;

async function getSommeContourRing() {
  if (sommeRingCache) return sommeRingCache;
  try {
    const gj = await request(
      `https://geo.api.gouv.fr/departements/${DEPT}?fields=nom,code,contour&format=geojson`,
      { retries: 2, timeout: 15000 }
    );
    const geom = gj?.geometry ?? gj?.features?.[0]?.geometry;
    let bestRing = null;
    if (geom?.type === 'Polygon' && Array.isArray(geom.coordinates?.[0])) {
      bestRing = geom.coordinates[0];
    } else if (geom?.type === 'MultiPolygon' && Array.isArray(geom.coordinates)) {
      for (const poly of geom.coordinates) {
        const ring = poly?.[0];
        if (Array.isArray(ring) && (!bestRing || ring.length > bestRing.length)) {
          bestRing = ring;
        }
      }
    }
    if (bestRing && bestRing.length >= 4) {
      sommeRingCache = bestRing;
      return sommeRingCache;
    }
  } catch {
    // repli sur contour simplifié
  }
  sommeRingCache = FALLBACK_SOMME_RING;
  return sommeRingCache;
}

const waypointGeoCache = await readJson(path.join(CACHE_DIR, 'waypoint-geo.json'), {});

async function resolveWaypointCoords(names = [], fallbackPt) {
  const pts = [];
  for (const name of names) {
    const k = norm(name);
    if (!k) continue;
    if (k in waypointGeoCache) {
      if (waypointGeoCache[k]) pts.push(waypointGeoCache[k]);
      continue;
    }
    try {
      const arr = await request(
        `https://geo.api.gouv.fr/communes?nom=${encodeURIComponent(name)}&fields=nom,centre&boost=population&limit=1`,
        { retries: 2, timeout: 12000 }
      );
      const coords = arr?.[0]?.centre?.coordinates;
      if (Array.isArray(coords) && coords.length === 2) {
        const pt = { lat: Number(coords[1]), lon: Number(coords[0]) };
        waypointGeoCache[k] = pt;
        pts.push(pt);
      } else {
        waypointGeoCache[k] = null;
      }
    } catch {
      waypointGeoCache[k] = null;
    }
  }

  if (pts.length >= 2) return pts;
  if (pts.length === 1 && fallbackPt) return [pts[0], fallbackPt];
  if (fallbackPt) {
    const dLat = 0.035;
    const dLon = 0.055;
    return [
      { lat: fallbackPt.lat - dLat * 0.4, lon: fallbackPt.lon - dLon * 0.5 },
      { lat: fallbackPt.lat + dLat * 0.5, lon: fallbackPt.lon - dLon * 0.15 },
      { lat: fallbackPt.lat + dLat * 0.35, lon: fallbackPt.lon + dLon * 0.55 },
      { lat: fallbackPt.lat - dLat * 0.45, lon: fallbackPt.lon + dLon * 0.2 },
    ];
  }
  return [];
}

async function writeItineraryGpx(itemId, titre, routePts = []) {
  const trkpts = routePts
    .filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lon))
    .map((p) => `      <trkpt lat="${p.lat.toFixed(6)}" lon="${p.lon.toFixed(6)}"></trkpt>`)
    .join('\n');

  const gpx = `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="territoire-tout-pres" xmlns="http://www.topografix.com/GPX/1/1">
  <trk>
    <name>${escXml(titre)}</name>
    <trkseg>
${trkpts}
    </trkseg>
  </trk>
</gpx>
`;
  await writeFileAtomic(path.join(GPX_DIR, `${itemId}.gpx`), gpx);
  return `/gpx/${itemId}.gpx`;
}

async function generateSommeItineraryMapSvg(itemId, { titre, commune, categorie, distanceKm, lat, lon, osmId, desc }) {
  const w = 800;
  const h = 450;

  let routePts = osmId ? await fetchOsmRelationGeometry(osmId) : undefined;
  if (!routePts || routePts.length < 2) {
    const waypoints = extractWaypointsFromText(titre, desc);
    routePts = await resolveWaypointCoords(waypoints, { lat, lon });
  }

  if (routePts.length >= 2) {
    await writeItineraryGpx(itemId, titre, routePts);
  }

  const sommeRing = await getSommeContourRing();

  const minLon = BBOX.w - 0.05;
  const maxLon = BBOX.e + 0.05;
  const minLat = BBOX.s - 0.04;
  const maxLat = BBOX.n + 0.04;
  const cLat = (minLat + maxLat) / 2;
  const cLon = (minLon + maxLon) / 2;
  const cosLat = Math.cos((cLat * Math.PI) / 180) || 0.64;

  const mapTop = 22;
  const mapBottom = h - 74;
  const mapLeft = 24;
  const mapRight = w - 24;
  const scale = Math.min(
    (mapRight - mapLeft) / ((maxLon - minLon) * cosLat),
    (mapBottom - mapTop) / (maxLat - minLat)
  );

  const projectLonLat = (pLon, pLat) => {
    const x = w / 2 + (pLon - cLon) * cosLat * scale;
    const y = (mapTop + mapBottom) / 2 - (pLat - cLat) * scale;
    return [Number(x.toFixed(1)), Number(y.toFixed(1))];
  };

  const sommePoly = sommeRing
    .map(([pLon, pLat]) => projectLonLat(pLon, pLat).join(','))
    .join(' ');

  const linePts = routePts.map((pt) => projectLonLat(pt.lon, pt.lat));
  const polylinePoints = linePts.map(([x, y]) => `${x},${y}`).join(' ');
  const [sx, sy] = linePts[0];
  const [ex, ey] = linePts[linePts.length - 1];

  const metaLine = [commune, distanceKm != null ? `${String(distanceKm).replace('.', ',')} km` : '']
    .filter(Boolean)
    .join(' • ');

  const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-label="${escXml(titre)}">
  <rect width="${w}" height="${h}" fill="#F8FAFC"/>

  <!-- Contour de la Somme (80) -->
  <polygon points="${sommePoly}" fill="#E2E8F0" stroke="#64748B" stroke-width="2" stroke-linejoin="round"/>
  <text x="42" y="46" fill="#334155" font-family="system-ui, -apple-system, sans-serif" font-size="13" font-weight="700">
    Somme (80) • Tracé itinéraire
  </text>

  <!-- Tracé linéaire en rouge de l'itinéraire -->
  <polyline points="${polylinePoints}" fill="none" stroke="#DC2626" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/>

  <!-- Repères départ / arrivée -->
  <circle cx="${sx}" cy="${sy}" r="5.5" fill="#0F766E" stroke="#FFFFFF" stroke-width="2"/>
  <circle cx="${ex}" cy="${ey}" r="5.5" fill="#DC2626" stroke="#FFFFFF" stroke-width="2"/>

  <!-- Bandeau bas -->
  <rect x="24" y="${h - 62}" width="${w - 48}" height="44" rx="8" fill="#FFFFFF" stroke="#E2E8F0"/>
  <text x="38" y="${h - 43}" fill="#0F172A" font-family="system-ui, -apple-system, sans-serif" font-size="13.5" font-weight="700">
    ${escXml(truncateText(titre, 72))}
  </text>
  <text x="38" y="${h - 25}" fill="#475569" font-family="system-ui, -apple-system, sans-serif" font-size="11.5">
    ${escXml(`${categorie} • ${metaLine}`)}
  </text>
</svg>
`;

  const filePath = path.join(MAPS_DIR, `${itemId}.svg`);
  await writeFileAtomic(filePath, svg);
  return `/maps/${itemId}.svg`;
}

/* ------------- Enrichissement description via Wikipédia FR ------------- */
const wikiExtractCache = await readJson(path.join(CACHE_DIR, 'wiki-extracts-v3.json'), {});
const WIKI_STOP = new Set([
  'de', 'du', 'des', 'les', 'la', 'le', 'd', 'l', 'au', 'aux', 'et', 'a', 'en', 'sur', 'dans',
  'sentier', 'chemin', 'voie', 'parcours', 'circuit', 'balade', 'randonnee', 'itineraire',
  'site', 'lieu', 'espace', 'naturel', 'reserve', 'parc', 'bois', 'foret', 'marais', 'vallee',
  'chateau', 'abbaye', 'eglise', 'chapelle', 'monument', 'memorial', 'musee', 'somme', 'variante',
]);

function isValidWikiExtractForPlace(titre, commune, pageTitle, extract) {
  if (!extract || GENERIC_DESC.test(extract) || extract.length < 70) return false;
  if (/commune française située dans le département/i.test(extract) && !norm(pageTitle).includes(norm(commune))) {
    return false;
  }
  const titleKeys = norm(titre)
    .split(' ')
    .filter((w) => w.length >= 4 && !WIKI_STOP.has(w));
  if (!titleKeys.length) return false;
  const hay = `${norm(pageTitle)} ${norm(extract.slice(0, 180))}`;
  return titleKeys.some((k) => hay.includes(k));
}

async function resolveWikiExtract(titre, commune) {
  const key = `${norm(titre)}|${norm(commune)}`;
  if (key in wikiExtractCache) return wikiExtractCache[key] || undefined;

  try {
    const query = `"${titre}" ${commune}`.trim();
    const srchUrl =
      `https://fr.wikipedia.org/w/api.php` +
      `?action=query&format=json&origin=*&list=search&srlimit=2&srsearch=${encodeURIComponent(query)}`;
    const srchJson = await request(srchUrl, { retries: 2, timeout: 20000 });
    const pageTitle = srchJson?.query?.search?.[0]?.title;
    if (!pageTitle) {
      wikiExtractCache[key] = '';
      return undefined;
    }

    const extUrl =
      `https://fr.wikipedia.org/w/api.php` +
      `?action=query&format=json&origin=*&prop=extracts&exintro=1&explaintext=1&titles=${encodeURIComponent(pageTitle)}`;
    const extJson = await request(extUrl, { retries: 2, timeout: 20000 });
    const page = Object.values(extJson?.query?.pages ?? {})[0];
    const extract = cap1(cleanRichText(page?.extract || ''));
    if (!isValidWikiExtractForPlace(titre, commune, pageTitle, extract)) {
      wikiExtractCache[key] = '';
      return undefined;
    }
    const trimmed = extract.length > 950 ? `${extract.slice(0, 947).trimEnd()}…` : extract;
    wikiExtractCache[key] = trimmed;
    return trimmed;
  } catch {
    return undefined;
  }
}

/* ---------------- Enrichissement vignette Wikimedia Commons -------------- */
const commonsMatchCache = await readJson(path.join(CACHE_DIR, 'commons-match-v10.json'), {});
const BAD_COMMONS_FILE = /(map|carte|plan|logo|blason|coat of arms|flag|drapeau|diagram|schema|locator|grave|tomb|headstone|plaque|panneau|sign|certificate|document|stamp|coin|monnaie|médaille|medaille|dscn|img_|p\d{6,}|capture)/i;
const MATCH_STOP = new Set([
  'de', 'du', 'des', 'les', 'la', 'le', 'd', 'l', 'au', 'aux', 'et', 'a', 'en', 'sur', 'dans',
  'sentier', 'chemin', 'voie', 'parcours', 'circuit', 'balade', 'randonnee', 'itineraire',
  'site', 'lieu', 'espace', 'naturel', 'reserve', 'parc', 'bois', 'foret', 'marais', 'vallee',
  'chateau', 'abbaye', 'eglise', 'chapelle', 'monument', 'memorial', 'musee', 'somme', 'variante',
]);

function significantTokens(text = '') {
  return norm(text)
    .split(' ')
    .filter((w) => w.length >= 3 && !MATCH_STOP.has(w));
}

async function fetchCommonsSearchThumb(searchQuery) {
  const srchUrl =
    `https://commons.wikimedia.org/w/api.php` +
    `?action=query&format=json&origin=*` +
    `&list=search&srnamespace=6&srlimit=10&srsearch=${encodeURIComponent(searchQuery)}`;
  const srchJson = await request(srchUrl, { retries: 2, timeout: 20000 });
  const candidates = (srchJson?.query?.search ?? [])
    .map((r) => String(r?.title || ''))
    .filter((t) => t && !BAD_COMMONS_FILE.test(t));

  for (const fileTitle of candidates.slice(0, 5)) {
    const infoUrl =
      `https://commons.wikimedia.org/w/api.php` +
      `?action=query&format=json&origin=*&titles=${encodeURIComponent(fileTitle)}` +
      `&prop=imageinfo&iiprop=url|size&iiurlwidth=640`;
    const infoJson = await request(infoUrl, { retries: 2, timeout: 20000 });
    const page = Object.values(infoJson?.query?.pages ?? {})[0];
    const ii = page?.imageinfo?.[0];
    const thumb = ii?.thumburl || ii?.url;
    const w = Number(ii?.thumbwidth || ii?.width || 0);
    const h = Number(ii?.thumbheight || ii?.height || 0);
    if (thumb && w >= 240 && h >= 150) {
      const clean = toThumbUrl(thumb);
      if (clean) return clean;
    }
  }
  return undefined;
}

async function resolveCommonsThumb(titre, communeNom, lat, lon, isBalade = false) {
  const key = `${norm(titre)}|${norm(communeNom)}|${isBalade ? 'balade' : 'patrimoine'}|${lat.toFixed(3)},${lon.toFixed(3)}`;
  if (key in commonsMatchCache && commonsMatchCache[key]) return commonsMatchCache[key];

  try {
    const cleanCommune = communeNom.replace(/\b(le|la|les|l')\b/gi, ' ').trim();
    const keys = significantTokens(titre);
    const candidateQueries = [
      `${titre} ${cleanCommune}`,
      keys.length ? `${keys.slice(0, 3).join(' ')} ${cleanCommune}` : '',
    ].filter(Boolean);

    for (const q of candidateQueries) {
      const found = await fetchCommonsSearchThumb(q);
      if (found) {
        commonsMatchCache[key] = found;
        return found;
      }
    }

    const radius = isBalade ? 3000 : 1200;
    const geoUrl =
      `https://commons.wikimedia.org/w/api.php` +
      `?action=query&format=json&origin=*` +
      `&generator=geosearch&ggscoord=${lat}|${lon}&ggsradius=${radius}&ggsnamespace=6&ggslimit=10` +
      `&prop=imageinfo&iiprop=url|size&iiurlwidth=640`;
    const geoJson = await request(geoUrl, { retries: 2, timeout: 20000 });
    const geoPages = Object.values(geoJson?.query?.pages ?? {});
    for (const p of geoPages) {
      const fileTitle = String(p?.title || '');
      if (BAD_COMMONS_FILE.test(fileTitle)) continue;
      const ii = p?.imageinfo?.[0];
      const thumb = ii?.thumburl || ii?.url;
      const w = Number(ii?.thumbwidth || ii?.width || 0);
      const h = Number(ii?.thumbheight || ii?.height || 0);
      if (thumb && w >= 240 && h >= 150) {
        const clean = toThumbUrl(thumb);
        if (clean) {
          commonsMatchCache[key] = clean;
          return clean;
        }
      }
    }

    commonsMatchCache[key] = '';
    return undefined;
  } catch {
    return undefined;
  }
}

/* ----------------------- cache + repli sur sources ----------------------- */
const prev = await readJson(OUT, { items: [] });
async function source(key, matchSrc, fn) {
  const file = path.join(CACHE_DIR, `${key}.json`);
  try {
    const data = await fn();
    if (data.length) await writeJsonAtomic(file, data);
    return data;
  } catch (e) {
    warn(`Source ${key} indisponible : ${e.message}`);
    const cache = await readJson(file, null);
    if (cache?.length) { log(`→ repli sur le cache ${key} (${cache.length})`); return cache; }
    const old = (prev.items ?? []).filter((i) => matchSrc.test(i.source));
    if (old.length) {
      log(`→ repli sur le JSON précédent pour ${key} (${old.length})`);
      return old.map((i) => ({ ...i, titre: cap1(i.titre), cat: i.categorie, desc: i.descriptionDetaillee || i.description, image: i.image, src: i.source, prio: 9, preresolved: { ...i, titre: cap1(i.titre) } }));
    }
    return [];
  }
}

/* -------------------------------- commune -------------------------------- */
const communeCache = await readJson(path.join(CACHE_DIR, 'communes.json'), {});
const communeByNameCache = await readJson(path.join(CACHE_DIR, 'communes-by-name.json'), {});

async function resolveCommune(lat, lon, startHint = '') {
  if (startHint) {
    const hKey = norm(startHint);
    if (hKey in communeByNameCache) {
      if (communeByNameCache[hKey]) return communeByNameCache[hKey];
    } else if (hKey.length >= 3) {
      try {
        const arr = await request(
          `https://geo.api.gouv.fr/communes?nom=${encodeURIComponent(startHint)}&codeDepartement=${DEPT}&fields=nom,code,codesPostaux,codeDepartement&boost=population&limit=1`,
          { retries: 2, timeout: 15000 }
        );
        const c = arr?.[0];
        communeByNameCache[hKey] = c
          ? { nom: c.nom, cp: c.codesPostaux?.[0] ?? c.code, dep: c.codeDepartement }
          : null;
        if (communeByNameCache[hKey]) return communeByNameCache[hKey];
      } catch {
        // repli sur géocodage inversé par coordonnées
      }
    }
  }

  const key = `${lat.toFixed(3)},${lon.toFixed(3)}`;
  if (key in communeCache) return communeCache[key];
  try {
    const arr = await request(`https://geo.api.gouv.fr/communes?lat=${lat}&lon=${lon}&fields=nom,code,codesPostaux,codeDepartement&format=json`, { retries: 3, timeout: 20000 });
    const c = arr?.[0];
    return (communeCache[key] = c ? { nom: c.nom, cp: c.codesPostaux?.[0] ?? c.code, dep: c.codeDepartement } : null);
  } catch (e) { warn(`geo.api ${key} : ${e.message}`); return null; }
}

/* ------------------------------- dédoublon ------------------------------- */
const STOP_WORDS = new Set([
  'de', 'du', 'des', 'les', 'la', 'le', 'd', 'l', 'au', 'aux', 'et', 'a', 'en', 'sur',
  'memorial', 'cimetiere', 'musee', 'chateau', 'abbaye', 'reserve', 'naturelle', 'parc',
  'monument', 'site', 'sentier', 'chemin', 'voie', 'vallee', 'baie', 'foret', 'militaire',
  'circuit', 'decouverte', 'balade', 'randonnee',
]);
const tokens = (s) => new Set(norm(s).split(' ').filter((w) => w.length > 2 && !STOP_WORDS.has(w)));
function similar(a, b) {
  const A = tokens(a), B = tokens(b);
  if (!A.size || !B.size) return false;
  const inter = [...A].filter((x) => B.has(x)).length;
  return inter / Math.min(A.size, B.size) >= 0.6;
}
function dedupe(list) {
  const sorted = [...list].sort((a, b) => a.prio - b.prio || (b.wiki ? 1 : 0) - (a.wiki ? 1 : 0));
  const kept = [];
  for (const c of sorted) {
    const twin = kept.find((k) => {
      const d = haversine(k.lat, k.lon, c.lat, c.lon) * 1000;
      return d < 50 || (d < 1500 && similar(k.titre, c.titre)) || (d < 5000 && norm(k.titre) === norm(c.titre));
    });
    if (!twin) { kept.push({ ...c, srcs: new Set([c.src]) }); continue; }
    twin.srcs.add(c.src);
    if (c.prio < twin.prio && c.titre.length > twin.titre.length) twin.titre = c.titre;
    if ((!twin.desc || (c.desc && c.desc.length > twin.desc.length)) && c.desc) twin.desc = c.desc;
    if (!twin.image && c.image) twin.image = c.image;
    if (!twin.osmId && c.osmId) twin.osmId = c.osmId;
    if (c.cat === CAT.UNESCO) twin.cat = CAT.UNESCO;
    twin.mh ||= c.mh; twin.siecle ||= c.siecle; twin.classe ||= c.classe;
  }
  return kept;
}

/* --------------------------------- main ---------------------------------- */
const jobs = [
  source('datatourisme', /DATAtourisme/, fetchDatatourisme),
  source('wikidata', /Wikidata/, fetchWikidata),
  source('merimee', /Mérimée/, fetchMerimee),
  source('museofile', /Muséofile/, fetchMuseofile),
  process.env.NO_OVERPASS ? [] : source('osm', /OpenStreetMap/, fetchOverpass),
];
const all = (await Promise.all(jobs)).flat();
log(`${all.length} candidats bruts`);

const clean = all.filter((c) => c.preresolved || (c.titre && isFrenchTitle(c.titre) && !NOISE.test(c.titre) && inBbox(c.lat, c.lon)));
const unique = dedupe(clean);
log(`${unique.length} après dédoublonnage`);

const resolved = await pool(unique, 6, async (c) => {
  if (c.preresolved) return { ...c.preresolved, titre: cap1(c.preresolved.titre) };
  const com = await resolveCommune(c.lat, c.lon, c.startHint);
  if (!com || com.dep !== DEPT) return null;
  let titre = cap1(c.titre);
  if (GENERIC.test(titre)) {
    if (!c.mh && !c.wiki && !c.major) return null;
    titre = cap1(`${titre} ${de(com.nom)}`);
  }

  let rawDesc = c.desc && !GENERIC_DESC.test(c.desc) && isFrenchTitle(c.desc)
    ? cap1(cleanRichText(c.desc))
    : '';
  if (!rawDesc) {
    if (c.mh) rawDesc = `${c.classe ? 'Monument historique classé' : 'Monument historique'}${c.siecle ? ` (${c.siecle})` : ''} à ${com.nom}.`;
    else rawDesc = `${c.cat} à ${com.nom}.`;
  }

  let detailedDesc = rawDesc;
  if (detailedDesc.length < 110 && c.wiki === true) {
    const wikiExtract = await resolveWikiExtract(titre, com.nom);
    if (wikiExtract && wikiExtract.length > detailedDesc.length) {
      detailedDesc = wikiExtract;
    }
  }

  const lat = +c.lat.toFixed(5), lon = +c.lon.toFixed(5);
  const distanceKm = +haversine(REF.lat, REF.lon, lat, lon).toFixed(1);
  const isBalade = BALADE_CATS.has(c.cat);
  const itinerary = isItineraryItem(titre, detailedDesc, c.isRoute, c.cat);
  const itemId = `${slug(titre)}-${createHash('sha1').update(`${norm(titre)}|${lat.toFixed(3)}|${lon.toFixed(3)}`).digest('hex').slice(0, 6)}`;
  const communeLabel = `${com.nom} (${com.cp})`;

  let image;
  if (itinerary) {
    image = await generateSommeItineraryMapSvg(itemId, {
      titre,
      commune: communeLabel,
      categorie: c.cat,
      distanceKm,
      lat,
      lon,
      osmId: c.osmId,
      desc: detailedDesc,
    });
  } else {
    image = c.image || (await resolveCommonsThumb(titre, com.nom, lat, lon, isBalade));
  }

  return {
    id: itemId,
    titre,
    type: isBalade ? 'balade' : 'patrimoine',
    categorie: c.cat,
    commune: communeLabel,
    lat, lon,
    distanceKm,
    description: truncateText(rawDesc, 220),
    ...(detailedDesc !== truncateText(rawDesc, 220) ? { descriptionDetaillee: detailedDesc } : {}),
    ...(image ? { image } : {}),
    source: [...c.srcs].join(' + '),
  };
});
await writeJsonAtomic(path.join(CACHE_DIR, 'communes.json'), communeCache);
await writeJsonAtomic(path.join(CACHE_DIR, 'communes-by-name.json'), communeByNameCache);
await writeJsonAtomic(path.join(CACHE_DIR, 'osm-geom.json'), osmGeomCache);
await writeJsonAtomic(path.join(CACHE_DIR, 'waypoint-geo.json'), waypointGeoCache);
await writeJsonAtomic(path.join(CACHE_DIR, 'commons-match-v10.json'), commonsMatchCache);
await writeJsonAtomic(path.join(CACHE_DIR, 'wiki-extracts-v3.json'), wikiExtractCache);

const seenIds = new Set();
const seenTitleCommune = new Set();
const items = resolved
  .filter(Boolean)
  .filter((i) => {
    if (seenIds.has(i.id)) return false;
    const key = `${norm(i.titre)}|${norm(i.commune)}`;
    if (seenTitleCommune.has(key)) return false;
    seenIds.add(i.id);
    seenTitleCommune.add(key);
    return true;
  })
  .sort((a, b) => CAT_ORDER.indexOf(a.categorie) - CAT_ORDER.indexOf(b.categorie) || a.titre.localeCompare(b.titre, 'fr'));

if (items.length < MIN_ITEMS) {
  console.error(`[balades] ✖ Seulement ${items.length} lieux (< ${MIN_ITEMS}) : fichier existant conservé.`);
  process.exit(1);
}
await writeJsonAtomic(OUT, { departement: 'Somme (80)', misAJourLe: new Date().toISOString(), total: items.length, items });
const withImg = items.filter((i) => i.image).length;
const stats = items.reduce((m, i) => ((m[i.categorie] = (m[i.categorie] ?? 0) + 1), m), {});
log(`✔ ${items.length} lieux écrits (${withImg} avec vignette) dans ${path.relative(ROOT, OUT)}`, stats);
