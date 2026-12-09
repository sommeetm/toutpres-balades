import { mkdir, readFile, writeFile, rename } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'public/data/balades-patrimoine-somme.json');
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

const GRANDS_MEMORIAUX_SOMME = [
  {
    titre: 'Mémorial terre-neuvien de Beaumont-Hamel',
    cat: CAT.MEMOIRE,
    lat: 50.0747,
    lon: 2.6486,
    desc: 'Site mémoriel majeur de la bataille de la Somme (1916), tranchées préservées et parc paysager.',
  },
  {
    titre: "Mémorial d'Auchonvillers",
    cat: CAT.MEMOIRE,
    lat: 50.0725,
    lon: 2.6164,
    desc: 'Site commémoratif de la Première Guerre mondiale dans le secteur de l’Ancre.',
  },
  {
    titre: 'Mémorial franco-britannique de Thiepval',
    cat: CAT.MEMOIRE,
    lat: 50.0511,
    lon: 2.6869,
    desc: 'Monument aux disparus de la Somme et centre d’interprétation historique.',
  },
  {
    titre: 'Cimetière militaire du Commonwealth de Thiepval et Authuile',
    cat: CAT.MEMOIRE,
    lat: 50.0442,
    lon: 2.6778,
    desc: 'Cimetière militaire de la Première Guerre mondiale aux abords de Thiepval et Authuile.',
  },
  {
    titre: 'Cimetière britannique de Pozières',
    cat: CAT.MEMOIRE,
    lat: 50.0314,
    lon: 2.7178,
    desc: 'Cimetière militaire du Commonwealth sur le plateau de Pozières, secteur d’Ovillers-La Boisselle.',
  },
  {
    titre: 'Mémorial aux disparus de Pozières',
    cat: CAT.MEMOIRE,
    lat: 50.0316,
    lon: 2.7183,
    desc: 'Mémorial dédié aux soldats britanniques sans sépulture connue de la bataille de Pozières.',
  },
  {
    titre: 'Mémorial national sud-africain de Delville Wood à Longueval',
    cat: CAT.MEMOIRE,
    lat: 50.0258,
    lon: 2.8136,
    desc: 'Mémorial et bois commémoratif dédiés à la brigade d’infanterie sud-africaine en 1916.',
  },
  {
    titre: 'Cimetière du Commonwealth de Longueval',
    cat: CAT.MEMOIRE,
    lat: 50.0225,
    lon: 2.8069,
    desc: 'Site funéraire de la Première Guerre mondiale à proximité de Longueval.',
  },
  {
    titre: 'Nécropole nationale et chapelle du Souvenir français de Rancourt',
    cat: CAT.MEMOIRE,
    lat: 49.9636,
    lon: 2.9481,
    desc: 'Nécropole nationale française et chapelle commémorative de la bataille de la Somme.',
  },
  {
    titre: 'Cimetière allemand de Rancourt',
    cat: CAT.MEMOIRE,
    lat: 49.9653,
    lon: 2.9497,
    desc: 'Cimetière militaire allemand rassemblant des combattants tombés dans le secteur de Rancourt.',
  },
  {
    titre: 'Cimetière militaire du Commonwealth de Bouchavesnes-Bergen',
    cat: CAT.MEMOIRE,
    lat: 49.9742,
    lon: 2.9311,
    desc: 'Cimetière militaire de la Première Guerre mondiale en Haute-Somme.',
  },
  {
    titre: 'Mémorial national australien de Villers-Bretonneux',
    cat: CAT.MEMOIRE,
    lat: 49.8861,
    lon: 2.5131,
    desc: 'Mémorial majeur dédié aux soldats australiens tombés en France et en Belgique.',
  },
  {
    titre: 'Cimetière militaire du Commonwealth de Villers-Bretonneux et Fouilloy',
    cat: CAT.MEMOIRE,
    lat: 49.8856,
    lon: 2.5119,
    desc: 'Cimetière militaire de la Première Guerre mondiale entre Villers-Bretonneux et Fouilloy.',
  },
  {
    titre: 'Cimetière chinois de Nolette à Noyelles-sur-Mer',
    cat: CAT.MEMOIRE,
    lat: 50.1758,
    lon: 1.6889,
    desc: 'Lieu de mémoire unique dédié aux travailleurs du Corps de travailleurs chinois durant la Grande Guerre.',
  },
  {
    titre: 'Cimetière militaire du Commonwealth de Louvencourt',
    cat: CAT.MEMOIRE,
    lat: 50.1231,
    lon: 2.5114,
    desc: 'Cimetière militaire du Commonwealth situé dans le nord de la Somme.',
  },
];

const GRANDES_BALADES_NATURE_SOMME = [
  {
    titre: 'Baie de Somme — Sentiers du littoral',
    cat: CAT.SENTIER,
    lat: 50.215,
    lon: 1.625,
    desc: 'Balades et randonnées pédestres entre estuaire, prés-salés, digues et points de vue maritimes.',
  },
  {
    titre: 'Parc du Marquenterre',
    cat: CAT.NATURE,
    lat: 50.2339,
    lon: 1.6136,
    desc: 'Réserve ornithologique et sentiers d’observation de la faune sauvage en baie de Somme.',
  },
  {
    titre: 'Réserve naturelle nationale de la Baie de Somme',
    cat: CAT.NATURE,
    lat: 50.205,
    lon: 1.595,
    desc: 'Espace naturel protégé majeur abritant phoques, oiseaux migrateurs et vasières.',
  },
  {
    titre: 'Hortillonnages d’Amiens — Barques & rives',
    cat: CAT.EAU,
    lat: 49.9035,
    lon: 2.318,
    desc: 'Balades en barque ou à pied le long des rieux, marais et jardins flottants de la Somme.',
  },
  {
    titre: 'Canal et vallée de la Somme — Navigation & halage',
    cat: CAT.EAU,
    lat: 49.955,
    lon: 2.485,
    desc: 'Parcours nautiques, bateaux promenades et chemins de halage au fil de l’eau dans la Somme.',
  },
  {
    titre: 'Réserve naturelle nationale des Étangs de Saint-Ladre',
    cat: CAT.NATURE,
    lat: 49.914,
    lon: 2.337,
    desc: 'Zone humide protégée et espace de découverte naturaliste aux portes d’Amiens.',
  },
  {
    titre: 'Véloroute de la Vallée de la Somme (V30)',
    cat: CAT.VELO,
    lat: 49.96,
    lon: 2.52,
    desc: 'Itinéraire cyclable et voie verte le long du canal et des paysages de la vallée de la Somme.',
  },
  {
    titre: 'Sentier de grande randonnée GR 800 — Vallée de la Somme',
    cat: CAT.SENTIER,
    lat: 49.95,
    lon: 2.45,
    desc: 'Itinéraire pédestre reliant la vallée de la Somme jusqu’au littoral.',
  },
  {
    titre: 'Falaises et larris de la vallée de la Somme',
    cat: CAT.BELVEDERE,
    lat: 49.943,
    lon: 2.509,
    desc: 'Coteaux calcaires, pelouses sèches et points de vue dominant la vallée.',
  },
  {
    titre: 'Forêt domaniale de Crécy',
    cat: CAT.NATURE,
    lat: 50.268,
    lon: 1.835,
    desc: 'Massif forestier propice aux randonnées pédestres, VTT et balades en pleine nature.',
  },
  {
    titre: 'Marais de Camon et de la vallée de l’Avre',
    cat: CAT.NATURE,
    lat: 49.888,
    lon: 2.338,
    desc: 'Espaces humides et sentiers paisibles à proximité d’Amiens et de la vallée de l’Avre.',
  },
];

/* ------------------------------ utilitaires ------------------------------ */
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => console.log('[balades]', ...a);
const warn = (...a) => console.warn('[balades] ⚠', ...a);
const num = (x) => (x === null || x === undefined || x === '' ? NaN : Number(x));
const pick = (o, keys) => {
  for (const k of keys) if (o?.[k] !== undefined && o[k] !== null && o[k] !== '') return o[k];
  return undefined;
};
const asText = (v) => (Array.isArray(v) ? v.join(' ; ') : v == null ? '' : String(v));
const findLatLon = (o) => {
  if (!o || typeof o !== 'object') return null;
  if (Number.isFinite(num(o.lat)) && Number.isFinite(num(o.lon))) return { lat: num(o.lat), lon: num(o.lon) };
  for (const v of Object.values(o)) {
    const r = findLatLon(v);
    if (r) return r;
  }
  return null;
};
const inBbox = (lat, lon) => lat >= BBOX.s && lat <= BBOX.n && lon >= BBOX.w && lon <= BBOX.e;
const haversine = (a, b, c, d) => {
  const R = 6371, rad = Math.PI / 180;
  const dLat = (c - a) * rad, dLon = (d - b) * rad;
  const x = Math.sin(dLat / 2) ** 2 + Math.cos(a * rad) * Math.cos(c * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
};
const norm = (s) =>
  s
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
const de = (nom) => (/^[aeiouyàâéèêîôûh]/i.test(nom) ? `d'${nom}` : `de ${nom}`);

function toThumbUrl(raw = '') {
  const u = String(raw).trim();
  if (!u || !/^https?:\/\//i.test(u)) return undefined;
  if (/\.(pdf|gpx|kml|zip|mp3|mp4)(\?|$)/i.test(u)) return undefined;
  if (/commons\.wikimedia\.org\/wiki\/Special:FilePath\//i.test(u)) {
    const base = u.replace(/^http:\/\//i, 'https://').split('?')[0];
    return `${base}?width=640`;
  }
  return u.replace(/^http:\/\//i, 'https://');
}

async function writeJsonAtomic(file, data) {
  await mkdir(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  await writeFile(tmp, JSON.stringify(data, null, 2) + '\n', 'utf8');
  await rename(tmp, file);
}
const readJson = async (f, fallback) => {
  try { return JSON.parse(await readFile(f, 'utf8')); } catch { return fallback; }
};

async function request(url, { headers = {}, method = 'GET', body, retries = 3, timeout = 60000, kind = 'json' } = {}) {
  let last;
  for (let i = 0; i <= retries; i++) {
    try {
      const res = await fetch(url, { method, body, headers: { 'User-Agent': UA, ...headers }, signal: AbortSignal.timeout(timeout) });
      if (res.status === 429 || res.status >= 500) {
        throw Object.assign(new Error(`HTTP ${res.status}`), { wait: (Number(res.headers.get('retry-after')) || 0) * 1000 });
      }
      if (!res.ok) throw Object.assign(new Error(`HTTP ${res.status} ${url.slice(0, 90)}`), { fatal: true });
      const txt = await res.text();
      if (kind !== 'json') return txt;
      const t = txt.trimStart();
      if (!t.startsWith('{') && !t.startsWith('[')) throw new Error('Réponse non JSON (serveur surchargé ?)');
      const json = JSON.parse(t);
      if (json?.remark && /error|timed out|too many/i.test(json.remark) && !json.elements?.length) throw new Error(`Overpass: ${json.remark}`);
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

/* --------------------------- filtres qualité ---------------------------- */
const NOISE = /\b(calvaire|croix|plaque|st[èe]le|borne|lavoir|puits|transformateur|bo[iî]te|cabine|abri|monument aux morts|poteau|panneau|mémorial de régiment|mémorial de bataillon|mémorial de division)\b/i;
const GENERIC = /^(l[’']?)?(église|eglise|chapelle|château|chateau|maison|ferme|hôtel|hotel|manoir|moulin|usine|immeuble|cimetière|monument|mémorial|memorial|musée|musee|site|sentier|chemin|parc|bois|marais|pont|ancien(ne)?s?|vestiges?|ruines?)( [a-zé]+)?$/i;
const EN_ONLY = /\b(the|of|and|cemetery|war|hill|road|trail|farm|wood|church|memorial park|trench|crater|south|north|british|canadian|australian|battalion|regiment|division)\b/i;
const FR_MARK = /\b(de|du|des|la|le|les|d['’]|saint|sainte|notre|mémorial|cimetière|château|abbaye|musée|baie|marais|parc|réserve|voie|sentier|vallée|belvédère|nécropole|canal|barque)\b/i;
const isFrenchTitle = (t) => /[a-zà-ÿ]/i.test(t) && !(EN_ONLY.test(t) && !FR_MARK.test(t));
const GENERIC_DESC = /homonymie|page d.aide|^$/i;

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
    for (const item of val) {
      const found = extractFrLabel(item);
      if (found) return found;
    }
    return '';
  }
  if (typeof val === 'object') {
    if (Array.isArray(val.fr) && val.fr[0]) return String(val.fr[0]).trim();
    if (typeof val.fr === 'string') return val.fr.trim();
    if (val['@language'] === 'fr' && val['@value']) return String(val['@value']).trim();
    if (val['@value']) return String(val['@value']).trim();
  }
  return '';
}

async function fetchDatatourisme() {
  if (!DATATOURISME_API_KEY) {
    log('DATATOURISME_API_KEY absent : source ignorée (cache conservé si présent)');
    return [];
  }

  const pageSize = 250;
  const maxPages = 16;
  const typeFilter = 'Tour,CulturalHeritage,NaturalHeritage';
  const deptFilter = `isLocatedAt.schema:address.hasAddressCity.isPartOfDepartment.insee=${DEPT}`;
  const rawObjects = [];

  for (let page = 1; page <= maxPages; page++) {
    const url =
      `https://api.datatourisme.fr/v1/catalog` +
      `?page_size=${pageSize}&page=${page}` +
      `&filters=${encodeURIComponent(`${deptFilter};rdf:type=${typeFilter}`)}`;

    const json = await request(url, {
      headers: {
        'X-API-Key': DATATOURISME_API_KEY,
        Accept: 'application/json',
      },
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

    rawObjects.push(...batch);
    log(`DATAtourisme page ${page} : +${batch.length} fiches`);
    if (batch.length < pageSize) break;
    await sleep(300);
  }

  const out = [];
  for (const entry of rawObjects) {
    const props = entry?.properties ?? entry;
    const titre = cap1(
      extractFrLabel(props?.['rdfs:label'] ?? props?.label ?? props?.nom ?? props?.title ?? props?.name)
    );
    if (!titre || NOISE.test(titre) || !isFrenchTitle(titre)) continue;

    const loc = Array.isArray(props?.isLocatedAt) ? props.isLocatedAt[0] : props?.isLocatedAt;
    const geo = loc?.['schema:geo'] ?? props?.geo ?? props;
    const lat = num(geo?.['schema:latitude'] ?? geo?.latitude ?? geo?.lat);
    const lon = num(geo?.['schema:longitude'] ?? geo?.longitude ?? geo?.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || !inBbox(lat, lon)) continue;

    const descBlock = Array.isArray(props?.hasDescription) ? props.hasDescription[0] : props?.hasDescription;
    const desc = cap1(
      extractFrLabel(
        descBlock?.shortDescription ??
          descBlock?.['dc:description'] ??
          props?.['rdfs:comment'] ??
          props?.description
      )
    );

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
      lat,
      lon,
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
                wd:Q179049 wd:Q46169 wd:Q22698 wd:Q39715 wd:Q473972 wd:Q40080 wd:Q46831 wd:Q2143825 wd:Q12284 }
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
    const natural = /réserve naturelle|parc national|parc naturel|parc|marais|forêt|larris|falaise/i.test(clsText);
    const cat = categorize({
      text: `${e.titre} ${clsText}`,
      unesco: e.unesco,
      museum: e.muse || /musée/i.test(clsText),
      base: isWater ? 'eau' : natural ? 'nature' : '',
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
    const ll = findLatLon(pick(r, ['coordonnees_au_format_wgs84', 'coordonnees', 'geo_point_2d'])) ?? findLatLon(r);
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
    const ll = findLatLon(pick(r, ['coordonnees', 'geo_point_2d', 'coordonnees_geographiques'])) ?? findLatLon(r)
      ?? (Number.isFinite(num(r.latitude)) ? { lat: num(r.latitude), lon: num(r.longitude) } : null);
    const titre = cap1(asText(pick(r, ['nom_officiel', 'nom_usuel', 'nom_du_musee'])));
    if (!ll || !titre || !inBbox(ll.lat, ll.lon)) continue;
    out.push({ titre, lat: ll.lat, lon: ll.lon, cat: CAT.MUSEE, src: 'Muséofile (Ministère de la Culture)', prio: 2, desc: asText(pick(r, ['themes', 'domaine_thematique'])).split(' ; ').filter(Boolean).slice(0, 2).join(', ') });
  }
  return out;
}

/* ------------------------- Overpass (facultatif) ------------------------- */
const OVERPASS = ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter', 'https://overpass.private.coffee/api/interpreter'];
const OP_QUERY = `[out:json][timeout:120];
area["boundary"="administrative"]["admin_level"="6"]["ref:INSEE"="${DEPT}"]->.s;
( relation["route"~"^(hiking|foot|bicycle|mtb|canoe)$"]["name"](area.s);
  nwr["leisure"="nature_reserve"]["name"](area.s);
  nwr["boundary"="protected_area"]["name"]["protect_class"~"^(1|2|4|5)$"](area.s);
  nwr["tourism"="viewpoint"]["name"](area.s);
);
out center tags 800;`;

function buildOsmDescription(t = {}) {
  const rawDesc = t['description:fr'] || (t.description && isFrenchTitle(t.description) ? t.description : '');
  if (rawDesc) return cap1(rawDesc);

  const parts = [];
  if (t.from && t.to) parts.push(`Parcours reliant ${t.from} à ${t.to}`);
  if (t.distance) parts.push(`distance estimée : ${String(t.distance).replace('.', ',')} km`);
  if (t.operator) parts.push(`balisage / gestion : ${t.operator}`);
  if (t.note && isFrenchTitle(t.note)) parts.push(t.note);
  return parts.length ? cap1(parts.join(' • ')) + '.' : undefined;
}

async function fetchOverpass() {
  let json, lastErr;
  for (const url of OVERPASS) {
    try { json = await request(url, { method: 'POST', body: `data=${encodeURIComponent(OP_QUERY)}`, headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, timeout: 130000, retries: 1 }); break; }
    catch (e) { lastErr = e; warn(`Overpass ${url} : ${e.message}`); }
  }
  if (!json) throw lastErr;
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
    out.push({ titre, lat: ll.lat, lon: ll.lon, cat, desc: buildOsmDescription(t), src: 'OpenStreetMap', prio: 3 });
  }
  return out;
}

/* --------------------- Socles de référence Somme (80) -------------------- */
function fetchGrandsMemoriaux() {
  return GRANDS_MEMORIAUX_SOMME.map((m) => ({
    titre: cap1(m.titre),
    lat: m.lat,
    lon: m.lon,
    cat: m.cat,
    desc: m.desc,
    src: 'Patrimoine & Mémoire Somme (80)',
    prio: 2,
    major: true,
  }));
}

function fetchGrandesBaladesNature() {
  return GRANDES_BALADES_NATURE_SOMME.map((b) => ({
    titre: cap1(b.titre),
    lat: b.lat,
    lon: b.lon,
    cat: b.cat,
    desc: b.desc,
    src: 'Balades & Nature Somme (80)',
    prio: 2,
    major: true,
  }));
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
      return old.map((i) => ({ ...i, titre: cap1(i.titre), cat: i.categorie, desc: i.description, image: i.image, src: i.source, prio: 9, preresolved: { ...i, titre: cap1(i.titre) } }));
    }
    return [];
  }
}

/* -------------------------------- commune -------------------------------- */
const communeCache = await readJson(path.join(CACHE_DIR, 'communes.json'), {});
async function resolveCommune(lat, lon) {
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
  source('grands-memoriaux', /Patrimoine & Mémoire Somme/, fetchGrandsMemoriaux),
  source('grandes-balades', /Balades & Nature Somme/, fetchGrandesBaladesNature),
  process.env.NO_OVERPASS ? [] : source('osm', /OpenStreetMap/, fetchOverpass),
];
const all = (await Promise.all(jobs)).flat();
log(`${all.length} candidats bruts`);

const clean = all.filter((c) => c.preresolved || (c.titre && isFrenchTitle(c.titre) && !NOISE.test(c.titre) && inBbox(c.lat, c.lon)));
const unique = dedupe(clean);
log(`${unique.length} après dédoublonnage`);

const resolved = await pool(unique, 8, async (c) => {
  if (c.preresolved) return { ...c.preresolved, titre: cap1(c.preresolved.titre) };
  const com = await resolveCommune(c.lat, c.lon);
  if (!com || com.dep !== DEPT) return null;
  let titre = cap1(c.titre);
  if (GENERIC.test(titre)) {
    if (!c.mh && !c.wiki && !c.major) return null;
    titre = cap1(`${titre} ${de(com.nom)}`);
  }
  let desc = c.desc && !GENERIC_DESC.test(c.desc) && isFrenchTitle(c.desc) ? cap1(c.desc) : '';
  if (!desc) {
    if (c.mh) desc = `${c.classe ? 'Monument historique classé' : 'Monument historique'}${c.siecle ? ` (${c.siecle})` : ''} à ${com.nom}.`;
    else desc = `${c.cat} à ${com.nom}.`;
  }
  const lat = +c.lat.toFixed(5), lon = +c.lon.toFixed(5);
  return {
    id: `${slug(titre)}-${createHash('sha1').update(`${norm(titre)}|${lat.toFixed(3)}|${lon.toFixed(3)}`).digest('hex').slice(0, 6)}`,
    titre,
    type: BALADE_CATS.has(c.cat) ? 'balade' : 'patrimoine',
    categorie: c.cat,
    commune: `${com.nom} (${com.cp})`,
    lat, lon,
    distanceKm: +haversine(REF.lat, REF.lon, lat, lon).toFixed(1),
    description: desc.length > 220 ? `${desc.slice(0, 217).trimEnd()}…` : desc,
    ...(c.image ? { image: c.image } : {}),
    source: [...c.srcs].join(' + '),
  };
});
await writeJsonAtomic(path.join(CACHE_DIR, 'communes.json'), communeCache);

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
const stats = items.reduce((m, i) => ((m[i.categorie] = (m[i.categorie] ?? 0) + 1), m), {});
log(`✔ ${items.length} lieux écrits dans ${path.relative(ROOT, OUT)}`, stats);
