#!/usr/bin/env node
/**
 * fetch-balades-somme.mjs : patrimoine & balades de la Somme (80)
 * Sortie : public/data/balades-patrimoine-somme.json
 *
 * Sources (sans clé API) :
 *  1. Wikidata SPARQL (libellés FR obligatoires, UNESCO, Mérimée, Muséofile, classes)
 *  2. data.culture.gouv.fr : Base Mérimée (Monuments Historiques)
 *  3. data.culture.gouv.fr : Muséofile (Musées de France)
 *  4. Overpass (OSM) : UNIQUEMENT pour sentiers, véloroutes, réserves, belvédères.
 *     Facultatif : s'il échoue, on retombe sur le cache, puis sur le JSON précédent.
 *  5. geo.api.gouv.fr : commune + code postal à partir des coordonnées.
 *
 * Variables d'environnement : CONTACT (email/URL pour le User-Agent),
 *   REF_LAT / REF_LON (point de calcul de distanceKm, défaut Amiens),
 *   MIN_ITEMS (sécurité avant écrasement, défaut 40), NO_OVERPASS=1.
 */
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

const CAT = {
  UNESCO: 'Site UNESCO & patrimoine majeur',
  CHATEAU: 'Château, abbaye & monument',
  MUSEE: 'Musée & lieu culturel',
  MEMOIRE: 'Lieu de mémoire & mémorial',
  BELVEDERE: 'Belvédère & point de vue',
  SENTIER: 'Sentier & randonnée',
  VELO: 'Itinéraire vélo & voie verte',
  NATURE: 'Site naturel & réserve',
};
const BALADE_CATS = new Set([CAT.SENTIER, CAT.VELO, CAT.NATURE]);
const CAT_ORDER = Object.values(CAT);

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
  s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
const slug = (s) => norm(s).replace(/ /g, '-').slice(0, 60);
const cap1 = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const de = (nom) => (/^[aeiouyàâéèêîôûh]/i.test(nom) ? `d'${nom}` : `de ${nom}`);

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
const NOISE = /\b(calvaire|croix|plaque|st[èe]le|borne|lavoir|puits|transformateur|bo[iî]te|cabine|abri|monument aux morts|poteau|panneau)\b/i;
const GENERIC = /^(l[’']?)?(église|eglise|chapelle|château|chateau|maison|ferme|hôtel|hotel|manoir|moulin|usine|immeuble|cimetière|monument|mémorial|memorial|musée|musee|site|sentier|chemin|parc|bois|marais|pont|ancien(ne)?s?|vestiges?|ruines?)( [a-zé]+)?$/i;
const EN_WORDS = /\b(the|of|and|cemetery|war|hill|road|trail|farm|wood|church|memorial park|trench|crater|south|north|british|canadian|australian)\b/i;
const FR_MARK = /\b(de|du|des|la|le|les|d['’]|saint|sainte|notre|mémorial|cimetière|château|abbaye|musée|baie|marais|parc|réserve|voie|sentier|vallée|belvédère|nécropole)\b/i;
const isFrench = (t) => /[a-zà-ÿ]/i.test(t) && !(EN_WORDS.test(t) && !FR_MARK.test(t));
const GENERIC_DESC = /homonymie|page d.aide|^$/i;

function categorize({ text, unesco, museum, base }) {
  if (unesco) return CAT.UNESCO;
  if (museum || /\bmus[ée]e\b|écomusée|ecomusee|\bmaison de\b.*(jules verne|picardie)/i.test(text)) return CAT.MUSEE;
  if (/m[ée]morial|n[ée]cropole|cimeti[èe]re militaire|monument commémoratif|tranch[ée]e|op[ée]ra de guerre|champ de bataille|ossuaire|newfoundland|thiepval|lochnagar|pozi[èe]res/i.test(text)) return CAT.MEMOIRE;
  if (/belv[ée]d[èe]re|point de vue|panorama|observatoire/i.test(text)) return CAT.BELVEDERE;
  if (/r[ée]serve|marais|baie|parc naturel|étang|etang|tourbi|hortillonnage|forêt|foret|natura|espace naturel|dune|falaise|estuaire|vall[ée]e/i.test(text) && base === 'nature') return CAT.NATURE;
  return CAT.CHATEAU;
}

/* ------------------------------- Wikidata -------------------------------- */
const WD = 'https://query.wikidata.org/sparql';
const BOX = `SERVICE wikibase:box { ?item wdt:P625 ?loc .
  bd:serviceParam wikibase:cornerSouthWest "Point(${BBOX.w} ${BBOX.s})"^^geo:wktLiteral .
  bd:serviceParam wikibase:cornerNorthEast "Point(${BBOX.e} ${BBOX.n})"^^geo:wktLiteral . }`;
const TAIL = `
  ?item rdfs:label ?titre . FILTER(LANG(?titre)="fr")
  OPTIONAL { ?item schema:description ?desc . FILTER(LANG(?desc)="fr") }
  OPTIONAL { ?wp schema:about ?item ; schema:isPartOf <https://fr.wikipedia.org/> . }
  OPTIONAL { ?item wdt:P31 ?cls . ?cls rdfs:label ?clsLabel . FILTER(LANG(?clsLabel)="fr") }`;
const WD_QUERIES = {
  props: `SELECT ?item ?titre ?desc ?loc ?wp ?clsLabel ?unesco ?mer ?muse WHERE { ${BOX}
    { ?item wdt:P757 ?unesco } UNION { ?item wdt:P380 ?mer } UNION { ?item wdt:P539 ?muse } ${TAIL} }`,
  classes: `SELECT ?item ?titre ?desc ?loc ?wp ?clsLabel WHERE { ${BOX}
    VALUES ?k { wd:Q9259 wd:Q23413 wd:Q16560 wd:Q160742 wd:Q2977 wd:Q33506 wd:Q5003624 wd:Q575759 wd:Q4989906
                wd:Q179049 wd:Q46169 wd:Q22698 wd:Q39715 }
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
      const e = byItem.get(id) ?? { id, titre: b.titre.value, desc: b.desc?.value, lon: +m[1], lat: +m[2], wiki: false, cls: new Set(), unesco: false, mer: false, muse: false };
      if (b.wp) e.wiki = true;
      if (b.clsLabel) e.cls.add(b.clsLabel.value);
      if (b.unesco) e.unesco = true;
      if (b.mer) e.mer = true;
      if (b.muse) e.muse = true;
      byItem.set(id, e);
      await 0;
    }
    await sleep(1000);
  }
  return [...byItem.values()].map((e) => {
    const clsText = [...e.cls].join(' ');
    const natural = /réserve naturelle|parc national|parc naturel|parc/i.test(clsText);
    const cat = categorize({ text: `${e.titre} ${clsText}`, unesco: e.unesco, museum: e.muse || /musée/i.test(clsText), base: natural ? 'nature' : '' });
    return { titre: e.titre, lat: e.lat, lon: e.lon, cat: natural && cat === CAT.CHATEAU ? CAT.NATURE : cat, desc: e.desc, src: 'Wikidata', prio: 1, wiki: e.wiki, major: e.unesco || e.wiki || e.muse };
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
    const titre = asText(pick(r, ['titre_editorial_de_la_notice', 'appellation_courante', 'titre_courant', 'denomination_de_l_edifice'])).split(' ; ')[0].trim();
    if (!ll || !titre || !inBbox(ll.lat, ll.lon)) continue;
    const denom = asText(pick(r, ['denomination_de_l_edifice', 'denomination']));
    const prot = asText(pick(r, ['protection', 'statut_juridique', 'date_et_typologie_de_la_protection']));
    const siecle = asText(pick(r, ['siecle_de_la_campagne_principale_de_construction', 'epoque']));
    const classe = /class/i.test(prot);
    const text = `${titre} ${denom}`;
    if (NOISE.test(titre)) continue;
    if (!(classe || MAJOR.test(text))) continue; // mode sélectif : classés ou « majeurs »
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
    const titre = asText(pick(r, ['nom_officiel', 'nom_usuel', 'nom_du_musee'])).trim();
    if (!ll || !titre || !inBbox(ll.lat, ll.lon)) continue;
    out.push({ titre, lat: ll.lat, lon: ll.lon, cat: CAT.MUSEE, src: 'Muséofile (Ministère de la Culture)', prio: 2, desc: asText(pick(r, ['themes', 'domaine_thematique'])).split(' ; ').filter(Boolean).slice(0, 2).join(', ') });
  }
  return out;
}

/* ------------------------- Overpass (facultatif) ------------------------- */
const OVERPASS = ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter', 'https://overpass.private.coffee/api/interpreter'];
const OP_QUERY = `[out:json][timeout:120];
area["boundary"="administrative"]["admin_level"="6"]["ref:INSEE"="${DEPT}"]->.s;
( relation["route"~"^(hiking|foot|bicycle)$"]["name"]["network"~"^(lwn|rwn|nwn|iwn|rcn|ncn|icn)$"](area.s);
  relation["leisure"="nature_reserve"]["name"](area.s);
  relation["boundary"="protected_area"]["name"]["protect_class"~"^(1|2|4|5)$"](area.s);
  nwr["tourism"="viewpoint"]["name"](area.s);
);
out center tags 800;`;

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
    const titre = (t['name:fr'] || t.name || '').trim();
    const ll = el.center ?? (el.lat ? { lat: el.lat, lon: el.lon } : null);
    if (!titre || !ll || !inBbox(ll.lat, ll.lon) || !isFrench(titre) || NOISE.test(titre)) continue;
    let cat, prefix = '';
    if (t.route === 'bicycle') { cat = CAT.VELO; prefix = /voie verte|v\d+|eurovelo/i.test(titre) ? '' : ''; }
    else if (t.route) cat = CAT.SENTIER;
    else if (t.tourism === 'viewpoint') cat = CAT.BELVEDERE;
    else cat = CAT.NATURE;
    out.push({ titre: prefix + titre, lat: ll.lat, lon: ll.lon, cat, desc: t['description:fr'] || (t.description && isFrench(t.description) ? t.description : undefined), src: 'OpenStreetMap', prio: 3 });
  }
  return out;
}

/* ----------------------- cache + repli sur sources ----------------------- */
const prev = await readJson(OUT, { items: [] });
async function source(key, matchSrc, fn) {
  const file = path.join(CACHE_DIR, `${key}.json`);
  try {
    const data = await fn();
    await writeJsonAtomic(file, data);
    return data;
  } catch (e) {
    warn(`Source ${key} indisponible : ${e.message}`);
    const cache = await readJson(file, null);
    if (cache?.length) { log(`→ repli sur le cache ${key} (${cache.length})`); return cache; }
    const old = (prev.items ?? []).filter((i) => matchSrc.test(i.source));
    if (old.length) {
      log(`→ repli sur le JSON précédent pour ${key} (${old.length})`);
      return old.map((i) => ({ ...i, titre: i.titre, cat: i.categorie, desc: i.description, src: i.source, prio: 9, preresolved: i }));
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
const tokens = (s) => new Set(norm(s).split(' ').filter((w) => w.length > 2 && !['de', 'du', 'des', 'les', 'la', 'le'].includes(w)));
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
      return d < 25 || (d < 600 && similar(k.titre, c.titre)) || (d < 2500 && norm(k.titre) === norm(c.titre));
    });
    if (!twin) { kept.push({ ...c, srcs: new Set([c.src]) }); continue; }
    twin.srcs.add(c.src);
    if (!twin.desc && c.desc) twin.desc = c.desc;
    if (twin.cat === CAT.CHATEAU && c.cat !== CAT.CHATEAU && c.prio < 3) twin.cat = c.cat;
    if (c.cat === CAT.UNESCO) twin.cat = CAT.UNESCO;
    twin.mh ||= c.mh; twin.siecle ||= c.siecle; twin.classe ||= c.classe;
  }
  return kept;
}

/* --------------------------------- main ---------------------------------- */
const jobs = [
  source('wikidata', /Wikidata/, fetchWikidata),
  source('merimee', /Mérimée/, fetchMerimee),
  source('museofile', /Muséofile/, fetchMuseofile),
  process.env.NO_OVERPASS ? [] : source('osm', /OpenStreetMap/, fetchOverpass),
];
const all = (await Promise.all(jobs)).flat();
log(`${all.length} candidats bruts`);

const clean = all.filter((c) => c.preresolved || (c.titre && isFrench(c.titre) && !NOISE.test(c.titre) && inBbox(c.lat, c.lon)));
const unique = dedupe(clean);
log(`${unique.length} après dédoublonnage`);

const resolved = await pool(unique, 8, async (c) => {
  if (c.preresolved) return c.preresolved;
  const com = await resolveCommune(c.lat, c.lon);
  if (!com || com.dep !== DEPT) return null;
  let titre = c.titre.trim();
  if (GENERIC.test(titre)) {
    if (!c.mh && !c.wiki) return null; // fiche générique sans valeur : exclue
    titre = `${cap1(titre)} ${de(com.nom)}`;
  }
  let desc = c.desc && !GENERIC_DESC.test(c.desc) && isFrench(c.desc) ? cap1(c.desc) : '';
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
    source: [...c.srcs].join(' + '),
  };
});
await writeJsonAtomic(path.join(CACHE_DIR, 'communes.json'), communeCache);

const seen = new Set();
const items = resolved.filter(Boolean).filter((i) => !seen.has(i.id) && seen.add(i.id))
  .sort((a, b) => CAT_ORDER.indexOf(a.categorie) - CAT_ORDER.indexOf(b.categorie) || a.titre.localeCompare(b.titre, 'fr'));

if (items.length < MIN_ITEMS) {
  console.error(`[balades] ✖ Seulement ${items.length} lieux (< ${MIN_ITEMS}) : fichier existant conservé.`);
  process.exit(1);
}
await writeJsonAtomic(OUT, { departement: 'Somme (80)', misAJourLe: new Date().toISOString(), total: items.length, items });
const stats = items.reduce((m, i) => ((m[i.categorie] = (m[i.categorie] ?? 0) + 1), m), {});
log(`✔ ${items.length} lieux écrits dans ${path.relative(ROOT, OUT)}`, stats);
