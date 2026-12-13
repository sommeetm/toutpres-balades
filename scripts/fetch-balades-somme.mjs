#!/usr/bin/env node
// scripts/fetch-balades-somme.mjs — « Tout près ! dans la Somme » (80)
// Node 20+, aucune dépendance externe.
//
// Variables : DATATOURISME_API_KEY, REF_LAT, REF_LON, MIN_ITEMS (40), MAX_ITEMS (600),
//             MAX_ROUTES (220), CACHE_TTL_H (144), CONTACT (URL ou e-mail dans le User-Agent)

import { mkdir, readFile, writeFile, rename, unlink } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'public/data/balades-patrimoine-somme.json');
const MAPS = path.join(ROOT, 'public/maps');
const GPX = path.join(ROOT, 'public/gpx');
const CACHE = path.join(ROOT, 'scripts/.cache');

const env = process.env;
const REF = { lat: Number(env.REF_LAT || 49.8942), lon: Number(env.REF_LON || 2.2957) };
const BBOX = { s: 49.55, w: 1.37, n: 50.4, e: 3.25 };
const MIN_ITEMS = Number(env.MIN_ITEMS || 40);
const MAX_ITEMS = Number(env.MAX_ITEMS || 600);
const MAX_ROUTES = Number(env.MAX_ROUTES || 220);
const TTL = Number(env.CACHE_TTL_H || 144) * 3600e3;
const UA = `ToutPresSomme/2.3 (${env.CONTACT || 'https://toutpres.org'}) node/${process.versions.node}`;

const CAT = {
  unesco: 'Site UNESCO & patrimoine majeur',
  chateau: 'Château, abbaye & monument',
  musee: 'Musée & lieu culturel',
  memoire: 'Lieu de mémoire & mémorial',
  vue: 'Belvédère & point de vue',
  rando: 'Sentier & randonnée',
  velo: 'Itinéraire vélo, VTT & voie verte',
  eau: "Balade nautique & sur l'eau",
  nature: 'Site naturel & réserve',
};
const CAT_ORDER = Object.values(CAT);
const BALADE = new Set([CAT.rando, CAT.velo, CAT.eau, CAT.nature]);

const FALLBACK_CONTOUR = [[[1.382,50.066],[1.453,50.108],[1.483,50.172],[1.527,50.208],[1.565,50.217],[1.596,50.185],[1.684,50.183],[1.663,50.214],[1.616,50.22],[1.592,50.256],[1.549,50.26],[1.538,50.283],[1.556,50.361],[1.626,50.366],[1.665,50.33],[1.779,50.362],[1.908,50.312],[1.954,50.329],[1.962,50.312],[1.931,50.299],[2.076,50.252],[2.064,50.234],[2.088,50.2],[2.129,50.21],[2.15,50.19],[2.27,50.229],[2.328,50.213],[2.315,50.235],[2.333,50.238],[2.359,50.206],[2.403,50.234],[2.451,50.231],[2.496,50.195],[2.389,50.155],[2.375,50.109],[2.419,50.088],[2.455,50.131],[2.515,50.141],[2.533,50.114],[2.557,50.143],[2.587,50.137],[2.576,50.113],[2.705,50.081],[2.719,50.088],[2.696,50.102],[2.717,50.128],[2.78,50.111],[2.743,50.048],[2.753,50.039],[2.848,50.078],[2.878,50.042],[2.85,50.029],[2.864,50.02],[2.945,50.054],[2.972,50.042],[3.014,50.059],[3.09,50.054],[3.119,50.026],[3.167,50.021],[3.156,49.992],[3.193,49.977],[3.123,49.924],[3.113,49.878],[3.07,49.873],[3.086,49.844],[3.055,49.832],[3.085,49.818],[3.086,49.792],[3.061,49.781],[3.1,49.766],[3.121,49.706],[3.084,49.691],[3.083,49.712],[3.052,49.714],[3.055,49.694],[3.026,49.68],[2.977,49.705],[2.948,49.694],[2.955,49.665],[2.913,49.71],[2.894,49.699],[2.882,49.714],[2.866,49.702],[2.889,49.671],[2.861,49.685],[2.846,49.659],[2.797,49.661],[2.787,49.612],[2.688,49.625],[2.65,49.572],[2.629,50.582],[2.626,49.611],[2.571,49.597],[2.566,49.619],[2.505,49.639],[2.478,49.621],[2.436,49.656],[2.371,49.656],[2.247,49.702],[2.065,49.683],[2.035,49.711],[1.971,49.72],[1.949,49.701],[1.933,49.72],[1.894,49.699],[1.849,49.702],[1.821,49.723],[1.839,49.739],[1.758,49.781],[1.713,49.886],[1.678,49.918],[1.603,49.943],[1.455,50.038],[1.449,50.069],[1.382,50.066]]];

/* ───────────────────────── Utilitaires ───────────────────────── */

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const arr = (v) => (v == null ? [] : Array.isArray(v) ? v : [v]);
const sha = (s) => createHash('sha1').update(s).digest('hex');
const norm = (s) => String(s || '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
  .replace(/œ/g, 'oe').replace(/[^a-z0-9]+/g, ' ').trim();
const clean = (s) => String(s || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
const cap = (s) => { const t = clean(s); return t ? t[0].toLocaleUpperCase('fr') + t.slice(1) : ''; };
const makeId = (title, key) => `${norm(title).replace(/ /g, '-').slice(0, 60) || 'lieu'}-${sha(key).slice(0, 6)}`;
const xml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c]));
const inBox = ([lon, lat]) => lat >= BBOX.s && lat <= BBOX.n && lon >= BBOX.w && lon <= BBOX.e;
const summarize = (s) => (s.length <= 220 ? s : `${s.slice(0, 219).replace(/\s+\S*$/, '')}…`);

async function runPool(list, concurrency, fn) {
  const results = new Array(list.length);
  let idx = 0;
  await Promise.all(
    Array.from({ length: Math.min(concurrency, list.length) }, async () => {
      while (idx < list.length) {
        const cur = idx++;
        results[cur] = await fn(list[cur], cur);
      }
    })
  );
  return results;
}

function parseNum(v) {
  if (typeof v === 'number') return Number.isFinite(v) ? v : NaN;
  if (typeof v === 'string') return Number(v.replace(',', '.').trim());
  if (v && typeof v === 'object') return parseNum(v['@value'] ?? v.value ?? v['#text']);
  return NaN;
}

function km(a, b) {
  const R = 6371, d = Math.PI / 180;
  const h = Math.sin(((b.lat - a.lat) * d) / 2) ** 2
    + Math.cos(a.lat * d) * Math.cos(b.lat * d) * Math.sin(((b.lon - a.lon) * d) / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

function traceLengthKm(segs = []) {
  let total = 0;
  for (const seg of arr(segs)) {
    for (let i = 1; i < seg.length; i++) {
      const a = seg[i - 1], b = seg[i];
      if (Array.isArray(a) && Array.isArray(b) && a.length >= 2 && b.length >= 2) {
        const d = km({ lon: a[0], lat: a[1] }, { lon: b[0], lat: b[1] });
        if (Number.isFinite(d)) total += d;
      }
    }
  }
  return total;
}

async function writeAtomic(file, content) {
  await mkdir(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  await writeFile(tmp, content, 'utf8');
  await rename(tmp, file);
}

/* ───────────────────────── HTTP + cache ───────────────────────── */

const lastCall = new Map();

async function http(url, { method = 'GET', headers = {}, body, timeout = 25000, retries = 1, gap = 120 } = {}) {
  const host = new URL(url).host;
  let error;
  for (let i = 0; i <= retries; i++) {
    const wait = (lastCall.get(host) || 0) + gap - Date.now();
    if (wait > 0) await sleep(wait);
    lastCall.set(host, Date.now());
    try {
      const res = await fetch(url, {
        method, body, signal: AbortSignal.timeout(timeout),
        headers: { 'User-Agent': UA, Accept: 'application/json', 'Accept-Language': 'fr', ...headers },
      });
      const text = await res.text();
      if (!res.ok) {
        const e = new Error(`HTTP ${res.status} ${text.slice(0, 160).replace(/\s+/g, ' ')}`);
        e.fatal = res.status >= 400 && res.status < 500 && res.status !== 429;
        throw e;
      }
      try { return JSON.parse(text); } catch {
        throw new Error(`Réponse non JSON (${res.headers.get('content-type')})`);
      }
    } catch (e) {
      error = e;
      if (e.fatal || i === retries) break;
      await sleep(900 * 2 ** i);
    } finally {
      lastCall.set(host, Date.now());
    }
  }
  throw error;
}

async function cached(url, opts = {}, ttl = TTL) {
  const file = path.join(CACHE, `${sha(`${url}|${opts.body || ''}`)}.json`);
  let old;
  try { old = JSON.parse(await readFile(file, 'utf8')); } catch { /* pas encore de cache */ }
  if (old && Date.now() - old.at < ttl) return old.data;
  try {
    const data = await http(url, opts);
    await writeAtomic(file, JSON.stringify({ at: Date.now(), data }));
    return data;
  } catch (e) {
    if (old) { return old.data; }
    throw e;
  }
}

async function attempt(label, fn, fallback) {
  try { return await fn(); } catch (e) { console.warn(`⚠ ${label} : ${e.message}`); return fallback; }
}

/* ───────────────────────── Dénivelés (Open-Meteo Elevation) ───────────────────────── */

function sampleTracePoints(segs = [], maxPoints = 30) {
  const flat = arr(segs)
    .flat()
    .filter((p) => Array.isArray(p) && p.length >= 2 && Number.isFinite(p[0]) && Number.isFinite(p[1]));
  if (flat.length === 0) return [];
  if (flat.length <= maxPoints) return flat;
  const step = (flat.length - 1) / (maxPoints - 1);
  return Array.from({ length: maxPoints }, (_, i) => flat[Math.round(i * step)]);
}

async function fetchElevationsForPoints(points) {
  if (!points.length) return [];
  const chunkSize = 25;
  const allElevations = [];

  for (let i = 0; i < points.length; i += chunkSize) {
    const chunk = points.slice(i, i + chunkSize);
    const lats = chunk.map((p) => Number(p[1]).toFixed(5)).join(',');
    const lons = chunk.map((p) => Number(p[0]).toFixed(5)).join(',');
    const url = `https://api.open-meteo.com/v1/elevation?latitude=${lats}&longitude=${lons}`;

    try {
      const res = await cached(
        url,
        { gap: 450, retries: 1, timeout: 20000 },
        TTL * 2
      );
      if (Array.isArray(res?.elevation)) {
        for (const v of res.elevation) {
          allElevations.push(typeof v === 'number' && Number.isFinite(v) ? v : null);
        }
      } else {
        for (let k = 0; k < chunk.length; k++) allElevations.push(null);
      }
    } catch (e) {
      console.warn(`⚠ Elevation lot ${Math.floor(i / chunkSize) + 1} : ${e.message}`);
      for (let k = 0; k < chunk.length; k++) allElevations.push(null);
    }
  }

  return allElevations;
}

function computeElevationMetrics(elevations) {
  const valid = elevations.filter((e) => typeof e === 'number' && Number.isFinite(e));
  if (valid.length < 2) {
    return {
      denivelePositifM: null,
      deniveleNegatifM: null,
      altitudeMinM: valid.length === 1 ? Math.round(valid[0]) : null,
      altitudeMaxM: valid.length === 1 ? Math.round(valid[0]) : null,
    };
  }

  let gain = 0;
  let loss = 0;
  let minAlt = valid[0];
  let maxAlt = valid[0];
  let anchor = valid[0];

  for (let i = 1; i < valid.length; i++) {
    const cur = valid[i];
    if (cur < minAlt) minAlt = cur;
    if (cur > maxAlt) maxAlt = cur;
    const diff = cur - anchor;
    // Seuil de 1 m pour limiter le bruit altimétrique
    if (Math.abs(diff) >= 1) {
      if (diff > 0) gain += diff;
      else loss += Math.abs(diff);
      anchor = cur;
    }
  }

  return {
    denivelePositifM: Math.round(gain),
    deniveleNegatifM: Math.round(loss),
    altitudeMinM: Math.round(minAlt),
    altitudeMaxM: Math.round(maxAlt),
  };
}

function classifyDifficulty(denivelePositifM, distanceKm, categorie) {
  const isVelo = categorie === CAT.velo;
  if (typeof denivelePositifM === 'number' && Number.isFinite(denivelePositifM)) {
    if (isVelo) {
      if (denivelePositifM >= 550 || (distanceKm ?? 0) >= 45) return 'soutenu';
      if (denivelePositifM >= 200 || (distanceKm ?? 0) >= 20) return 'modere';
      return 'facile';
    }
    if (denivelePositifM >= 350 || (distanceKm ?? 0) >= 15) return 'soutenu';
    if (denivelePositifM >= 120 || (distanceKm ?? 0) >= 6) return 'modere';
    return 'facile';
  }

  if (typeof distanceKm === 'number' && Number.isFinite(distanceKm)) {
    if (isVelo) {
      if (distanceKm >= 40) return 'soutenu';
      if (distanceKm >= 18) return 'modere';
      return 'facile';
    }
    if (distanceKm >= 14) return 'soutenu';
    if (distanceKm >= 6) return 'modere';
    return 'facile';
  }

  return 'facile';
}

/* ───────────────────────── Géographie ───────────────────────── */

let communes = [];
let communeByName = new Map();
let contour = FALLBACK_CONTOUR;

async function loadGeo() {
  const list = await attempt('Communes 80', () => cached(
    'https://geo.api.gouv.fr/departements/80/communes?fields=nom,code,codesPostaux,centre&format=json'), []);
  communes = arr(list).filter((c) => c.centre?.coordinates).map((c) => ({
    nom: c.nom, code: c.code, cps: c.codesPostaux || [], lon: c.centre.coordinates[0], lat: c.centre.coordinates[1],
  }));
  communeByName = new Map(communes.map((c) => [norm(c.nom), c]));

  for (const url of [
    'https://geo.api.gouv.fr/departements/80?fields=contour&format=geojson',
    'https://raw.githubusercontent.com/gregoiredavid/france-geojson/master/departements/80-somme/departement-80-somme.geojson',
  ]) {
    const geo = await attempt('Contour', () => cached(url, { retries: 1 }), null);
    const g = geo?.geometry || geo?.features?.[0]?.geometry || geo?.contour;
    if (g?.type === 'Polygon') { contour = [g.coordinates[0]]; break; }
    if (g?.type === 'MultiPolygon') { contour = g.coordinates.map((p) => p[0]); break; }
  }
  console.log(`Communes : ${communes.length} · contour : ${contour[0].length} points`);
}

function inSomme([x, y]) {
  return contour.some((ring) => {
    let inside = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i], [xj, yj] = ring[j];
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
  });
}

const nearestCommune = (lat, lon) => communes.reduce((best, c) => {
  const d = km({ lat, lon }, c);
  return d < best.d ? { c, d } : best;
}, { c: null, d: Infinity });

const labelCommune = (c) => `${c.nom} (${c.cps[0] || c.code})`;

function labelCommuneNear({ lat, lon }) {
  const near = nearestCommune(lat, lon);
  return near.d < 6 ? labelCommune(near.c) : null;
}

async function communeAt(lat, lon) {
  const near = nearestCommune(lat, lon);
  if (near.c && near.d < 3.5 && inSomme([lon, lat])) return labelCommune(near.c);
  const url = `https://geo.api.gouv.fr/communes?lat=${lat.toFixed(4)}&lon=${lon.toFixed(4)}&fields=nom,code,codesPostaux`;
  const res = await attempt('Géocodage inverse', () => cached(url, { gap: 40, retries: 0, timeout: 12000 }, TTL * 5), null);
  if (res) {
    const c = res[0];
    return c?.code?.startsWith('80') ? labelCommune({ nom: c.nom, code: c.code, cps: c.codesPostaux || [] }) : null;
  }
  return near.c && near.d < 7 ? labelCommune(near.c) : null;
}

async function geocodeName(name) {
  const n = norm(name);
  if (!n) return null;
  const local = communeByName.get(n);
  if (local) return [local.lon, local.lat];
  if (n.length < 4) return null;
  const url = `https://geo.api.gouv.fr/communes?nom=${encodeURIComponent(name)}&fields=nom,centre&boost=population&limit=5`;
  const res = await attempt('Géocodage', () => cached(url, { gap: 40, retries: 0, timeout: 12000 }), []);
  const hit = arr(res).find((c) => norm(c.nom) === n && c.centre);
  return hit && km(REF, { lon: hit.centre.coordinates[0], lat: hit.centre.coordinates[1] }) < 130
    ? hit.centre.coordinates : null;
}

/* ───────────────────────── Lecture souple ───────────────────────── */

function text(v) {
  if (v == null) return '';
  if (typeof v === 'string') return clean(v);
  if (Array.isArray(v)) {
    const fr = v.find((x) => x?.['@language'] === 'fr');
    return text(fr ?? v.map(text).find(Boolean));
  }
  if (typeof v === 'object') return text(v['@fr'] ?? v.fr ?? v['fr-FR'] ?? v['@value'] ?? v.value);
  return '';
}

const SKIP = /creat|publish|contact|owner|booking|contributor|producer/i;

function walk(node, visit, depth = 0) {
  if (node == null || depth > 12) return;
  visit(node);
  if (typeof node === 'object') {
    for (const [k, v] of Object.entries(node)) if (!SKIP.test(k)) walk(v, visit, depth + 1);
  }
}

function findCoords(node) {
  let found = null;
  walk(node, (n) => {
    if (found || typeof n !== 'object' || Array.isArray(n)) return;
    const lat = parseNum(n.latitude ?? n['schema:latitude'] ?? n.lat);
    const lon = parseNum(n.longitude ?? n['schema:longitude'] ?? n.lon ?? n.lng);
    if (Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180) {
      found = { lat, lon };
      return;
    }
    if (Array.isArray(n.coordinates) && n.coordinates.length >= 2) {
      const cLon = parseNum(n.coordinates[0]);
      const cLat = parseNum(n.coordinates[1]);
      if (Number.isFinite(cLat) && Number.isFinite(cLon) && Math.abs(cLat) <= 90 && Math.abs(cLon) <= 180) {
        found = { lat: cLat, lon: cLon };
      }
    }
  });
  return found;
}

function findPlace(node) {
  let cp = '', city = '';
  walk(node, (n) => {
    if (typeof n !== 'object' || Array.isArray(n)) return;
    for (const [k, v] of Object.entries(n)) {
      if (/postalcode/i.test(k)) cp ||= arr(v).map(String).find((x) => /^80\d{3}$/.test(x)) || '';
      if (/addresslocality|^commune$|hasaddresscity/i.test(k)) city ||= text(v?.label ?? v?.['rdfs:label'] ?? v);
    }
  });
  const c = communeByName.get(norm(city)) || communes.find((x) => x.cps.includes(cp));
  return c && (!cp || c.cps.includes(cp)) ? c : null;
}

/* ───────────────────────── Classification ───────────────────────── */

const ROUTE_RE = /^(circuit|itin[ée]raire|boucle|sentier|randonn[ée]e|rando|parcours|voie verte|v[ée]loroute|r[ée]seau|chemin d.+ [àa] |grp? ?\d|pr ?\d|eurovelo|tour (de|du|des) .*(pied|v[ée]lo))|\b(voie verte|v[ée]loroute|circuit (p[ée]destre|v[ée]lo|vtt))\b/i;
const NOT_ROUTE = /accrobranche|aventure|golf|karting|mus[ée]e/i;
const isRouteTitle = (t) => ROUTE_RE.test(t) && !NOT_ROUTE.test(t);

function routeCategory(hint) {
  const h = norm(hint);
  if (/canoe|kayak|nautique|fluvial|barque|bateau|paddle/.test(h)) return CAT.eau;
  if (/velo|cycl|vtt|mtb|bicycle|voie verte|bike/.test(h)) return CAT.velo;
  return CAT.rando;
}

function placeCategory(title, hint = '') {
  const h = norm(`${title} ${hint}`);
  if (/memorial|memoire|remembrance|necropole|monument aux morts|cimetiere (militaire|britannique|allemand|francais|australien|chinois)|military/.test(h)) return CAT.memoire;
  if (/viewpoint|pointofview|belvedere|point de vue/.test(h)) return CAT.vue;
  if (/museum|musee|historial|centre d interpretation|culturalsite theater|maison de jules verne/.test(h)) return CAT.musee;
  if (/naturalheritage|nature reserve|reserve naturelle|marais|parkandgarden|jardin|parc ornithologique|baie de|foret/.test(h)) return CAT.nature;
  return CAT.chateau;
}

function frenchTitle(t) {
  const rules = [
    [/^(.*) Communal Cemetery Extension$/i, 'Extension du cimetière communal de $1'],
    [/^(.*) Communal Cemetery$/i, 'Cimetière communal de $1'],
    [/^(.*) Military Cemetery$/i, 'Cimetière militaire $1'],
    [/^(.*) British Cemetery$/i, 'Cimetière britannique $1'],
    [/^(.*) (?:War )?Memorial$/i, 'Mémorial $1'],
    [/^(.*) Cemetery$/i, 'Cimetière $1'],
  ];
  const rule = rules.find(([re]) => re.test(t));
  return cap(rule ? t.replace(rule[0], rule[1]) : t);
}

function inferPratique(item) {
  const cat = item.categorie;
  const hay = ` ${norm(`${item.titre || ''} ${item.short || ''} ${item.long || ''} ${item.theme || ''}`)} `;

  if (cat === CAT.eau) {
    return { pratique: 'autre', modes: [] };
  }

  const hasVelo =
    cat === CAT.velo ||
    item.theme === 'cycling' ||
    item.theme === 'mtb' ||
    /\b(velo|veloroute|voie verte|vtt|mtb|cyclable|a velo|vtc|eurovelo)\b/.test(hay);

  const hasPedestre =
    cat === CAT.rando ||
    item.theme === 'hiking' ||
    /\b(pedestre|randonnee|rando|sentier|a pied|marche|promenade)\b/.test(hay);

  if (hasVelo && hasPedestre) {
    return { pratique: 'mixte', modes: ['pedestre', 'velo'] };
  }
  if (hasVelo) {
    return { pratique: 'velo', modes: ['velo'] };
  }
  if (hasPedestre) {
    return { pratique: 'pedestre', modes: ['pedestre'] };
  }

  return { pratique: 'pedestre', modes: ['pedestre'] };
}

/* ───────────────────────── Images ───────────────────────── */

const WIDTH = 500;
const PHOTO_RE = /\.(jpe?g|png|webp)$/i;
const filePath = (name) => (PHOTO_RE.test(name)
  ? `https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(name.replace(/ /g, '_'))}?width=${WIDTH}` : null);

async function wikipediaImages(items) {
  const todo = items.filter((i) => !i.image && i.wpTitle);
  for (let i = 0; i < todo.length; i += 50) {
    const batch = todo.slice(i, i + 50);
    const url = 'https://fr.wikipedia.org/w/api.php?action=query&format=json&formatversion=2&redirects=1'
      + `&prop=pageimages&piprop=thumbnail%7Cname&pithumbsize=${WIDTH}&pilimit=50`
      + `&titles=${encodeURIComponent(batch.map((b) => b.wpTitle).join('|'))}`;
    const res = await attempt('Pageimages', () => cached(url, { gap: 300, retries: 0 }), null);
    if (!res?.query) continue;
    const alias = new Map([...arr(res.query.normalized), ...arr(res.query.redirects)].map((r) => [r.from, r.to]));
    const pages = new Map(arr(res.query.pages).map((p) => [p.title, p]));
    for (const item of batch) {
      let t = item.wpTitle;
      for (let k = 0; k < 3 && alias.has(t); k++) t = alias.get(t);
      const p = pages.get(t);
      if (p?.thumbnail && PHOTO_RE.test(p.pageimage || '')) item.image = p.thumbnail.source;
    }
  }
}

const STOP = new Set('de du des la le les en sur sous aux saint sainte eglise chateau chapelle monument musee maison ancien ancienne'.split(' '));

async function commonsImage(item) {
  const commune = item.commune.replace(/ \(.*/, '');
  const words = norm(item.titre).split(' ').filter((w) => w.length > 2 && !STOP.has(w));
  if (!words.length) return null;
  const q = `"${item.titre.replace(/"/g, '')}" ${commune}`;
  const url = 'https://commons.wikimedia.org/w/api.php?action=query&format=json&formatversion=2&generator=search'
    + `&gsrnamespace=6&gsrlimit=6&prop=imageinfo&iiprop=url&iiurlwidth=${WIDTH}&gsrsearch=${encodeURIComponent(q)}`;
  const res = await attempt('Commons', () => cached(url, { gap: 350, retries: 0, timeout: 15000 }), null);
  const hit = arr(res?.query?.pages).sort((a, b) => a.index - b.index).find((p) => {
    const n = norm(p.title);
    return PHOTO_RE.test(p.title) && words.every((w) => n.includes(w)) && n.includes(norm(commune));
  });
  return hit?.imageinfo?.[0]?.thumburl || null;
}

/* ───────────────────────── DATAtourisme ───────────────────────── */

const DT = 'https://api.datatourisme.fr/v1';

async function fromDatatourisme() {
  const key = env.DATATOURISME_API_KEY;
  if (!key) { console.warn('⚠ DATATOURISME_API_KEY absente : source ignorée'); return []; }
  const opts = { headers: { 'X-API-Key': key }, gap: 120, retries: 1 };
  const filters = [
    `filters=${encodeURIComponent('isLocatedAt.address.hasAddressCity.isPartOfDepartment.insee[eq]=80')}`,
    `filters=${encodeURIComponent('isLocatedAt.address.postalCode[prefix]=80')}`,
    `geo_bounding=${BBOX.n},${BBOX.w},${BBOX.s},${BBOX.e}`,
  ];
  let objects = [];
  for (const f of filters) {
    let url = `${DT}/catalog?page_size=100&lang=fr&${f}`;
    for (let page = 0; url && page < 90; page++) {
      const res = await attempt('DATAtourisme', () => cached(url, opts), null);
      if (!res) break;
      objects.push(...arr(res.objects ?? res['@graph'] ?? res.results));
      let next = res.meta?.next;
      if (next) {
        const u = new URL(next, DT);
        u.protocol = 'https:';
        u.searchParams.delete('api_key');
        next = u.href;
      }
      url = next;
    }
    if (objects.length) break;
  }
  console.log(`DATAtourisme : ${objects.length} objets reçus`);

  const items = [];
  const rejected = { titre: 0, type: 0, lieu: 0 };
  for (const o of objects) {
    const titre = cap(text(o.label ?? o['rdfs:label'] ?? o.nom ?? o.title ?? o.name));
    if (!titre) { rejected.titre++; continue; }
    const types = arr(o.type ?? o['@type']).map((t) => String(t).replace(/^.*[:/#]/, '')).join(' ');
    if (/Accommodation|FoodEstablishment|Restaurant|EntertainmentAndEvent|Store|BusinessPlace|ServiceProvider|RoadTour/.test(types)) { rejected.type++; continue; }
    const route = /\w*Tour\b/.test(types) || isRouteTitle(titre);
    if (!route && !/CulturalSite|Museum|Castle|Religious|Church|Cathedral|Abbey|Remembrance|MilitaryCemetery|NaturalHeritage|PointOfView|ParkAndGarden|RemarkableBuilding|InterpretationCentre/.test(types)) { rejected.type++; continue; }

    const place = findPlace(o.isLocatedAt ?? o);
    const pos = findCoords(o.isLocatedAt ?? o) ?? (place && { lat: place.lat, lon: place.lon });
    if (!pos || !inBox([pos.lon, pos.lat])) { rejected.lieu++; continue; }

    const descs = arr(o.hasDescription ?? o['dc:description']);
    const long = descs.map((d) => text(d.description ?? d)).find(Boolean) || '';
    const short = descs.map((d) => text(d.shortDescription)).find(Boolean) || long;

    let image = null, gpxUrl = null;
    walk(o.hasMainRepresentation ?? o.hasRepresentation, (n) => {
      if (typeof n === 'string' && /^https:\/\/.*\.(jpe?g|png|webp)(\?|$)/i.test(n)) image ||= n;
    });
    walk(o, (n) => { if (typeof n === 'string' && /^https?:\/\/.*\.gpx(\?|$)/i.test(n)) gpxUrl ||= n; });

    const meters = parseNum(arr(o.tourDistance)[0]);
    items.push({
      key: `dt:${o.uuid ?? o.uri ?? o['@id'] ?? titre}`,
      uuid: o.uuid,
      titre,
      route,
      categorie: route ? routeCategory(`${types} ${titre}`) : placeCategory(titre, types),
      lat: pos.lat, lon: pos.lon, short, long, image: route ? null : image, gpxUrl,
      longueurKm: meters > 0 ? meters / 1000 : null,
      sources: ['DATAtourisme / Offices de Tourisme'], rank: 80,
    });
  }

  const routeItems = items.filter((i) => i.route && i.uuid).slice(0, 120);
  await runPool(routeItems, 6, async (item) => {
    const full = await attempt(`Détail ${item.titre}`, () => cached(`${DT}/catalog/${item.uuid}?lang=fr`, { ...opts, retries: 0, timeout: 15000 }), null);
    if (!full) return;
    const descs = arr(full.hasDescription ?? full['dc:description']);
    const long = descs.map((d) => text(d.description ?? d)).find(Boolean) || '';
    const short = descs.map((d) => text(d.shortDescription)).find(Boolean) || long;
    if (long) item.long ||= long;
    if (short) item.short ||= short;
    walk(full, (n) => { if (typeof n === 'string' && /^https?:\/\/.*\.gpx(\?|$)/i.test(n)) item.gpxUrl ||= n; });
    const meters = parseNum(arr(full.tourDistance)[0]);
    if (meters > 0 && !item.longueurKm) item.longueurKm = meters / 1000;
  });

  console.log(`DATAtourisme : ${items.length} retenus · rejets ${JSON.stringify(rejected)}`);
  return items;
}

/* ───────────────────────── Waymarked Trails ───────────────────────── */

const MERC = 20037508.342789244;
const toMerc = (lon, lat) => [(lon * MERC) / 180, (Math.log(Math.tan(((90 + lat) * Math.PI) / 360)) / Math.PI) * MERC];
const fromMerc = ([x, y]) => (Math.abs(x) <= 180 && Math.abs(y) <= 90 ? [x, y]
  : [(x / MERC) * 180, (Math.atan(Math.exp((y / MERC) * Math.PI)) * 360) / Math.PI - 90]);

async function wmtList(theme, box, depth, found) {
  const [x1, y1] = toMerc(box.w, box.s), [x2, y2] = toMerc(box.e, box.n);
  const url = `https://${theme}.waymarkedtrails.org/api/v1/list/by_area?limit=100&bbox=${[x1, y1, x2, y2].map(Math.round).join(',')}`;
  const res = await attempt(`Waymarked ${theme}`, () => cached(url, { gap: 300, retries: 0 }), null);
  const results = arr(res?.results);
  for (const r of results) found.set(r.id, { ...r, theme });
  if (results.length >= 100 && depth < 2) {
    const mx = (box.w + box.e) / 2, my = (box.s + box.n) / 2;
    for (const q of [{ w: box.w, s: box.s, e: mx, n: my }, { w: mx, s: box.s, e: box.e, n: my },
      { w: box.w, s: my, e: mx, n: box.n }, { w: mx, s: my, e: box.e, n: box.n }]) {
      await wmtList(theme, q, depth + 1, found);
    }
  }
}

async function fromWaymarked() {
  const items = [];
  for (const theme of ['hiking', 'cycling', 'mtb']) {
    const found = new Map();
    await wmtList(theme, BBOX, 0, found);
    console.log(`Waymarked ${theme} : ${found.size} itinéraires`);
    for (const r of found.values()) {
      const titre = cap(r.name || (r.ref ? `Itinéraire ${r.ref}` : ''));
      if (!titre) continue;
      items.push({
        key: `osm:${r.id}`, relationId: r.id, theme, titre, route: true,
        categorie: theme === 'hiking' ? CAT.rando : CAT.velo,
        sources: ['OpenStreetMap', 'Waymarked Trails'], rank: 70,
      });
    }
  }
  return items;
}

function lineStrings(node) {
  const segs = [];
  walk(node, (n) => {
    if (n?.type === 'LineString') segs.push(n.coordinates.map(fromMerc));
    if (n?.type === 'MultiLineString') for (const s of n.coordinates) segs.push(s.map(fromMerc));
  });
  return segs;
}

async function wmtGeometry(item) {
  const base = `https://${item.theme}.waymarkedtrails.org/api/v1/details/relation/${item.relationId}`;
  const info = await attempt(`Détail ${item.relationId}`, () => cached(base, { gap: 250, retries: 0, timeout: 15000 }), null);
  if (info) {
    const meters = parseNum(info.official_length ?? info.route?.length);
    if (meters > 0) item.longueurKm = meters / 1000;
    item.short ||= clean(info.description || info.tags?.description);
    const segs = lineStrings(info.route);
    if (segs.length) return segs;
  }
  const geo = await attempt(`Géométrie ${item.relationId}`, () => cached(`${base}/geometry/geojson`, { gap: 250, retries: 0, timeout: 15000 }), null);
  return geo ? lineStrings(geo) : [];
}

/* ───────────────────────── Overpass ───────────────────────── */

const OVERPASS = [
  'https://overpass-api.de/api/interpreter',
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
];

async function overpass(query) {
  let error;
  for (const url of OVERPASS) {
    try {
      const res = await cached(url, {
        method: 'POST', body: `data=${encodeURIComponent(`[out:json][timeout:25];${query}`)}`,
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, timeout: 35000, retries: 0, gap: 1200,
      });
      if (res.remark && /error|timed out/i.test(res.remark) && !res.elements?.length) throw new Error(res.remark);
      return res.elements || [];
    } catch (e) { error = e; }
  }
  throw error;
}

async function fromOverpass() {
  const b = `(${BBOX.s},${BBOX.w},${BBOX.n},${BBOX.e})`;
  const queries = [
    ['route', `relation["route"~"^(hiking|foot)$"]["name"]${b};out center tags 200;`],
    ['route', `relation["route"~"^(bicycle|mtb|canoe)$"]["name"]${b};out center tags 150;`],
    ['nature', `nwr["leisure"="nature_reserve"]["name"]${b};out center tags 150;`],
    ['vue', `node["tourism"="viewpoint"]["name"]${b};out tags center 150;`],
  ];
  const items = [];
  for (const [kind, q] of queries) {
    const elements = await attempt(`Overpass ${kind}`, () => overpass(q), []);
    console.log(`Overpass ${kind} : ${elements.length}`);
    for (const e of elements) {
      const t = e.tags || {};
      const titre = cap(t['name:fr'] || t.name);
      const lat = e.lat ?? e.center?.lat, lon = e.lon ?? e.center?.lon;
      if (!titre || lat == null) continue;
      const route = kind === 'route';
      items.push({
        key: `osm:${e.id}`, relationId: route ? e.id : undefined, titre, route, lat, lon,
        categorie: route ? routeCategory(`${t.route} ${titre}`) : kind === 'vue' ? CAT.vue : CAT.nature,
        short: clean(t['description:fr'] || t.description),
        longueurKm: parseFloat(t.distance) || null,
        sources: ['OpenStreetMap'], rank: 50,
      });
    }
  }
  return items;
}

async function overpassGeometry(id) {
  const q = `(relation(${id});rel(r););out geom(${BBOX.s},${BBOX.w},${BBOX.n},${BBOX.e});`;
  const elements = await attempt(`Tracé OSM ${id}`, () => overpass(q), []);
  const segs = [];
  for (const rel of elements) {
    for (const m of arr(rel.members)) {
      const pts = arr(m.geometry).filter(Boolean).map((p) => [p.lon, p.lat]);
      if (m.type === 'way' && pts.length > 1) segs.push(pts);
    }
  }
  return segs;
}

/* ───────────────────────── Wikidata & data.culture ───────────────────────── */

async function sparql(clause) {
  const query = `SELECT ?item ?label ?desc ?coord ?img ?merimee ?museo ?unesco ?wp WHERE {
    ?c wdt:P374 ?insee . FILTER(STRSTARTS(?insee, "80"))
    ?item wdt:P131 ?c ; wdt:P625 ?coord ; rdfs:label ?label . FILTER(LANG(?label) = "fr")
    ${clause}
    OPTIONAL { ?item schema:description ?desc FILTER(LANG(?desc) = "fr") }
    OPTIONAL { ?item wdt:P18 ?img }
    OPTIONAL { ?item wdt:P380 ?merimee }
    OPTIONAL { ?item wdt:P539 ?museo }
    OPTIONAL { ?item wdt:P757 ?unesco }
    OPTIONAL { ?wp schema:about ?item ; schema:isPartOf <https://fr.wikipedia.org/> }
  }`;
  const res = await cached('https://query.wikidata.org/sparql', {
    method: 'POST', body: `query=${encodeURIComponent(query)}`, timeout: 75000, gap: 1500,
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/sparql-results+json' },
  });
  return res.results.bindings;
}

async function fromWikidata() {
  const clauses = {
    monuments: '{ ?item wdt:P1435 [] } UNION { ?item wdt:P380 [] }',
    musees: '{ ?item wdt:P539 [] } UNION { ?item wdt:P31/wdt:P279* wd:Q33506 }',
    memoire: '?item wdt:P31/wdt:P279* wd:Q5003624 .',
  };
  const byId = new Map();
  for (const [name, clause] of Object.entries(clauses)) {
    const rows = await attempt(`Wikidata ${name}`, () => sparql(clause), []);
    console.log(`Wikidata ${name} : ${rows.length} lignes`);
    for (const r of rows) {
      const qid = r.item.value.split('/').pop();
      const m = r.coord.value.match(/Point\(([-\d.]+) ([-\d.]+)\)/);
      const titre = frenchTitle(r.label.value);
      if (!m || /^(calvaire|croix|oratoire)\b/i.test(titre)) continue;
      const item = byId.get(qid) || {
        key: `wd:${qid}`, titre, route: false, lon: Number(m[1]), lat: Number(m[2]),
        short: cap(r.desc?.value), sources: ['Wikidata'], rank: 60,
        categorie: name === 'musees' ? CAT.musee : name === 'memoire' ? CAT.memoire : placeCategory(titre),
      };
      if (r.img && !item.image) item.image = filePath(decodeURIComponent(r.img.value.split('/Special:FilePath/')[1] || ''));
      if (r.wp) { item.wpTitle = decodeURIComponent(r.wp.value.split('/wiki/')[1]).replace(/_/g, ' '); item.rank = 90; }
      if (r.merimee) item.merimee = r.merimee.value;
      if (r.museo) item.museo = r.museo.value;
      if (r.museo && item.categorie === CAT.chateau) item.categorie = CAT.musee;
      if (r.unesco) { item.categorie = CAT.unesco; item.rank = 100; }
      byId.set(qid, item);
    }
  }
  for (const i of byId.values()) {
    if (i.merimee) i.sources.push('Base Mérimée');
    if (i.museo) i.sources.push('Muséofile');
  }
  return [...byId.values()];
}

async function fromCulture() {
  const items = [];
  const headers = {
    'User-Agent': `Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36 ${UA}`,
  };
  for (const [dataset, source] of [
    ['liste-des-immeubles-proteges-au-titre-des-monuments-historiques', 'Base Mérimée'],
    ['musees-de-france-base-museofile', 'Muséofile'],
  ]) {
    for (let offset = 0; offset < 2000; offset += 100) {
      const url = `https://data.culture.gouv.fr/api/explore/v2.1/catalog/datasets/${dataset}/records?limit=100&offset=${offset}&where=${encodeURIComponent('"Somme"')}`;
      const res = await attempt(source, () => cached(url, { headers, retries: 0, gap: 600, timeout: 15000 }), null);
      for (const r of arr(res?.results)) {
        const titre = cap(r.titre_editorial_de_la_notice || r.appellation_courante || r.nom_officiel || r.denomination_de_l_edifice || r.tico);
        const geo = r.coordonnees_au_format_wgs84 || r.coordonnees || r.geolocalisation || r.geo_point_2d;
        const pos = findCoords(geo);
        if (!titre || !pos || /^(calvaire|croix|oratoire)\b/i.test(titre)) continue;
        const ref = r.reference || r.ref || r.identifiant;
        const museum = source === 'Muséofile';
        items.push({
          key: `${museum ? 'mu' : 'mh'}:${ref || titre}`, titre, route: false, ...pos,
          categorie: museum ? CAT.musee : placeCategory(titre),
          short: clean(r.historique || r.description_de_l_edifice || r.histoire),
          [museum ? 'museo' : 'merimee']: ref, sources: [source], rank: 55,
        });
      }
      if (arr(res?.results).length < 100) break;
    }
  }
  console.log(`data.culture.gouv.fr : ${items.length} fiches`);
  return items;
}

/* ───────────────────────── Tracés ───────────────────────── */

function stitch(segments) {
  const rest = segments.filter((s) => s.length > 1).map((s) => [...s]);
  const near = (a, b) => km({ lon: a[0], lat: a[1] }, { lon: b[0], lat: b[1] }) < 0.06;
  const out = [];
  while (rest.length) {
    let line = rest.shift();
    for (let i = 0; i < rest.length; i++) {
      const s = rest[i];
      if (near(line.at(-1), s[0])) line = line.concat(s.slice(1));
      else if (near(line.at(-1), s.at(-1))) line = line.concat(s.reverse().slice(1));
      else if (near(line[0], s.at(-1))) line = s.concat(line.slice(1));
      else if (near(line[0], s[0])) line = line.reverse().concat(line.slice(1));
      else continue;
      rest.splice(i, 1);
      i = -1;
    }
    out.push(line);
  }
  return out.sort((a, b) => b.length - a.length);
}

function clip(segments) {
  const out = [];
  for (const s of segments) {
    let cur = [];
    for (const p of s) {
      if (inBox(p)) cur.push(p);
      else { if (cur.length > 1) out.push(cur); cur = []; }
    }
    if (cur.length > 1) out.push(cur);
  }
  return out;
}

async function stagesFromText(item) {
  const title = item.titre
    .replace(/^.*?\b(?:chemin|itinéraire|randonnée|circuit|boucle|voie verte|véloroute|sentier|parcours)\s+(?=d['’]|de |entre |à |autour )/i, '')
    .replace(/^(?:d['’]|de |entre |à |autour de |autour d['’])/i, '');
  const parts = title.split(/\s+(?:[-–—>→]|à|et|vers)\s+|\s*[:,/()]\s*/i)
    .map((p) => p.replace(/^(?:d['’]|de |du |à )/i, '').trim()).filter(Boolean);
  const points = [];
  for (const part of parts) {
    const p = await geocodeName(part);
    if (p) points.push(p);
  }
  if (points.length >= 2) return points;
  const hay = ` ${norm(`${item.titre} ${item.long || item.short || ''}`)} `;
  const mentioned = communes
    .filter((c) => c.nom.length >= 5 && hay.includes(` ${norm(c.nom)} `))
    .sort((a, b) => hay.indexOf(` ${norm(a.nom)} `) - hay.indexOf(` ${norm(b.nom)} `))
    .slice(0, 8).map((c) => [c.lon, c.lat]);
  return mentioned.length > points.length ? mentioned : points;
}

function loopAround([lon, lat], lengthTarget) {
  const r = Math.min(Math.max((lengthTarget || 9) / (2 * Math.PI), 0.8), 6);
  return Array.from({ length: 25 }, (_, i) => {
    const a = (i / 24) * 2 * Math.PI;
    return [lon + (r * Math.sin(a)) / (111.32 * Math.cos((lat * Math.PI) / 180)), lat + (r * (Math.cos(a) - 1)) / 110.57];
  });
}

async function buildTrace(item) {
  let segs = [];
  if (item.theme) segs = await wmtGeometry(item);
  if (!segs.length && item.gpxUrl) segs = await attempt('GPX DATAtourisme', async () => {
    const res = await fetch(item.gpxUrl, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(15000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return (await res.text()).split(/<\/trkseg>|<\/rte>/).map((block) =>
      [...block.matchAll(/<(?:trkpt|rtept)\b[^>]*>/g)].map(([tag]) =>
        [Number(tag.match(/lon=["']([-\d.]+)/)?.[1]), Number(tag.match(/lat=["']([-\d.]+)/)?.[1])])
        .filter((p) => p.every(Number.isFinite))).filter((s) => s.length > 1);
  }, []);
  if (!segs.length && item.relationId) segs = await overpassGeometry(item.relationId);
  segs = clip(stitch(segs));
  if (segs.length) return { segs, approx: false };

  const points = await stagesFromText(item);
  if (points.length >= 2) return { segs: clip([points]), approx: true };
  const start = item.lat != null ? [item.lon, item.lat] : points[0];
  return start ? { segs: clip([loopAround(start, item.longueurKm)]), approx: true } : { segs: [], approx: true };
}

function decimate(s, max) {
  if (s.length <= max) return s;
  const step = (s.length - 1) / (max - 1);
  return Array.from({ length: max }, (_, i) => s[Math.round(i * step)]);
}

/* ───────────────────────── SVG & GPX ───────────────────────── */

function svgMap(title, { segs = null, approx = false, point = null }) {
  const W = 640, H = 420, PAD = 24;
  const all = contour.flat();
  const xs = all.map((p) => p[0]), ys = all.map((p) => p[1]);
  const [minX, maxX, minY, maxY] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const k = Math.cos((((minY + maxY) / 2) * Math.PI) / 180);
  const scale = Math.min((W - 2 * PAD) / ((maxX - minX) * k), (H - 2 * PAD) / (maxY - minY));
  const ox = (W - (maxX - minX) * k * scale) / 2, oy = (H - (maxY - minY) * scale) / 2;
  const xy = ([lon, lat]) => [(ox + (lon - minX) * k * scale).toFixed(1), (oy + (maxY - lat) * scale).toFixed(1)];
  const pts = (s) => s.map((p) => xy(p).join(',')).join(' ');
  const dot = (p, color, r) => { const [x, y] = xy(p); return `<circle cx="${x}" cy="${y}" r="${r}" fill="${color}" stroke="#fff" stroke-width="2"/>`; };

  let layer = '';
  if (segs && segs.length) {
    layer = segs.map((s) => `<polyline points="${pts(decimate(s, 500))}" fill="none" stroke="#DC2626" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"${approx ? ' stroke-dasharray="8 6"' : ''}/>`).join('')
      + dot(segs.at(-1).at(-1), '#DC2626', 6) + dot(segs[0][0], '#16A34A', 5);
    if (approx) layer += `<text x="${W - 12}" y="${H - 10}" text-anchor="end" font-family="sans-serif" font-size="13" fill="#6B5B4B">Tracé indicatif</text>`;
  } else if (point) {
    layer = dot(point, '#0F4C5C', 8);
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="${xml(title)}">`
    + `<title>${xml(title)}</title><rect width="${W}" height="${H}" fill="#FBF6EC"/>`
    + contour.map((r) => `<polygon points="${pts(decimate(r, 700))}" fill="#fff" stroke="#8A8F98" stroke-width="1.5" stroke-linejoin="round"/>`).join('')
    + `${layer}</svg>\n`;
}

function gpxDoc(title, segs, approx) {
  const pt = (tag, [lon, lat]) => `<${tag} lat="${lat.toFixed(6)}" lon="${lon.toFixed(6)}"/>`;
  const warning = approx ? 'Tracé indicatif reconstitué à partir des étapes : ne pas utiliser pour la navigation.' : 'Données © contributeurs OpenStreetMap / offices de tourisme.';
  const body = approx
    ? segs.map((s) => `<rte><name>${xml(title)}</name>${s.map((p) => pt('rtept', p)).join('')}</rte>`).join('')
    : `<trk><name>${xml(title)}</name>${segs.map((s) => `<trkseg>${s.map((p) => pt('trkpt', p)).join('')}</trkseg>`).join('')}</trk>`;
  return `<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="Tout pres - Somme" xmlns="http://www.topografix.com/GPX/1/1">`
    + `<metadata><name>${xml(title)}</name><desc>${xml(warning)}</desc></metadata>${body}</gpx>\n`;
}

/* ───────────────────────── Assemblage ───────────────────────── */

function dedupe(items) {
  const out = [], byName = new Map(), byRef = new Map();
  for (const item of [...items].sort((a, b) => b.rank - a.rank)) {
    const name = `${item.route}|${norm(item.titre)}`;
    const refs = [item.relationId && `r${item.relationId}`, item.merimee && `m${item.merimee}`, item.museo && `u${item.museo}`].filter(Boolean);
    const twin = refs.map((r) => byRef.get(r)).find(Boolean)
      || (byName.get(name) || []).find((o) => o.lat == null || item.lat == null || km(o, item) < (item.route ? 8 : 1.5));
    if (twin) {
      for (const f of ['relationId', 'theme', 'lat', 'lon', 'image', 'wpTitle', 'merimee', 'museo', 'long', 'short', 'longueurKm', 'gpxUrl']) twin[f] ||= item[f];
      twin.sources = [...new Set([...twin.sources, ...item.sources])];
      refs.forEach((r) => byRef.set(r, twin));
      continue;
    }
    out.push(item);
    byName.set(name, [...(byName.get(name) || []), item]);
    refs.forEach((r) => byRef.set(r, item));
  }
  return out;
}

async function main() {
  const t0 = Date.now();
  await Promise.all([path.dirname(OUT), MAPS, GPX, CACHE].map((d) => mkdir(d, { recursive: true })));
  await loadGeo();

  const raw = [];
  for (const [name, source] of [['DATAtourisme', fromDatatourisme], ['Waymarked', fromWaymarked], ['Overpass', fromOverpass], ['Wikidata', fromWikidata], ['Culture', fromCulture]]) {
    raw.push(...await attempt(name, source, []));
  }

  const deduped = dedupe(raw);
  const routeCandidates = deduped.filter((c) => c.route).sort((a, b) => b.rank - a.rank).slice(0, MAX_ROUTES);
  const placeCandidates = deduped.filter((c) => !c.route).sort((a, b) => b.rank - a.rank);
  const candidates = [...routeCandidates, ...placeCandidates];
  console.log(`Candidats retenus : ${routeCandidates.length} itinéraires + ${placeCandidates.length} lieux (${Math.round((Date.now() - t0) / 1000)}s)`);

  const resolvedRoutes = await runPool(routeCandidates, 4, async (c) => {
    const trace = await buildTrace(c);
    const start = trace.segs.flat().find(inSomme);
    if (!start) return null;
    const commune = await communeAt(start[1], start[0]) || labelCommuneNear({ lat: start[1], lon: start[0] });
    if (!commune) return null;

    const sampledPoints = sampleTracePoints(trace.segs, 30);
    const elevations = await fetchElevationsForPoints(sampledPoints);
    const elevationMetrics = computeElevationMetrics(elevations);

    return { ...c, trace, lon: start[0], lat: start[1], commune, ...elevationMetrics };
  });

  const resolvedPlaces = await runPool(placeCandidates, 10, async (c) => {
    if (c.lat == null || c.lon == null || !inBox([c.lon, c.lat])) return null;
    const commune = await communeAt(c.lat, c.lon);
    if (!commune) return null;
    return { ...c, commune };
  });

  const items = [...resolvedRoutes.filter(Boolean), ...resolvedPlaces.filter(Boolean)].slice(0, MAX_ITEMS);
  console.log(`Résolus dans la Somme : ${items.length} fiches (${Math.round((Date.now() - t0) / 1000)}s)`);

  await wikipediaImages(items.filter((i) => !i.route));
  let searches = 0;
  const needCommons = items.filter((i) => !i.route && !i.image).slice(0, 150);
  await runPool(needCommons, 6, async (item) => {
    if (searches >= 150) return;
    searches++;
    item.image = await commonsImage(item);
  });

  const files = [];
  const output = items.map((c) => {
    const id = makeId(c.titre, c.key);
    const long = clean(c.long || c.short);
    const computedTraceKm = c.route ? traceLengthKm(c.trace?.segs) : 0;
    const hasRealGeometry = Boolean(c.route && c.trace && !c.trace.approx && computedTraceKm > 0);
    const rawRouteKm = c.route
      ? (typeof c.longueurKm === 'number' && Number.isFinite(c.longueurKm) && c.longueurKm > 0
        ? c.longueurKm
        : hasRealGeometry
          ? computedTraceKm
          : null)
      : null;
    const distanceKm = rawRouteKm !== null ? Number(rawRouteKm.toFixed(1)) : null;
    const distFromRefKm = Number(km(REF, c).toFixed(1));

    const fallbackText = `${c.categorie} à ${c.commune.replace(/ \(.*/, '')}${distanceKm ? `, environ ${Math.round(distanceKm)} km` : ''}.`;
    const description = summarize(clean(c.short) || fallbackText);
    const { pratique, modes } = inferPratique(c);
    const denivelePositifM = c.route ? (c.denivelePositifM ?? null) : null;
    const deniveleNegatifM = c.route ? (c.deniveleNegatifM ?? null) : null;
    const altitudeMinM = c.altitudeMinM ?? null;
    const altitudeMaxM = c.altitudeMaxM ?? null;
    const difficulte = classifyDifficulty(denivelePositifM, distanceKm, c.categorie);

    let image = c.route ? null : c.image;
    if (!image) {
      files.push([path.join(MAPS, `${id}.svg`), svgMap(c.titre, c.trace || { point: [c.lon, c.lat] })]);
      image = `/maps/${id}.svg`;
    }
    if (c.route) files.push([path.join(GPX, `${id}.gpx`), gpxDoc(c.titre, c.trace.segs, c.trace.approx)]);
    return {
      id, titre: c.titre, type: BALADE.has(c.categorie) ? 'balade' : 'patrimoine', categorie: c.categorie,
      pratique, modes,
      commune: c.commune, lat: Number(c.lat.toFixed(5)), lon: Number(c.lon.toFixed(5)),
      distanceKm,
      denivelePositifM,
      deniveleNegatifM,
      ...(altitudeMinM !== null ? { altitudeMinM } : {}),
      ...(altitudeMaxM !== null ? { altitudeMaxM } : {}),
      difficulte,
      distanceDepuisRefKm: distFromRefKm,
      description,
      ...(long.length > description.length ? { descriptionDetaillee: long } : {}),
      image,
      ...(c.route ? { gpx: `/gpx/${id}.gpx` } : {}),
      ...(c.route && c.trace.approx ? { traceApproximatif: true } : {}),
      source: c.sources.join(' + '),
    };
  }).sort((a, b) => CAT_ORDER.indexOf(a.categorie) - CAT_ORDER.indexOf(b.categorie) || a.titre.localeCompare(b.titre, 'fr'));

  let previous = [];
  try { previous = JSON.parse(await readFile(OUT, 'utf8')).items || []; } catch { /* premier passage */ }
  const balades = (list) => list.filter((i) => i.type === 'balade').length;
  const degraded = output.length < MIN_ITEMS
    || (balades(previous) > 0 && balades(output) < balades(previous) * 0.5)
    || (previous.length >= MIN_ITEMS && output.length < previous.length * 0.5);
  if (degraded) {
    console.log(`::warning::Collecte dégradée (${output.length} fiches, ${balades(output)} balades) : fichier précédent conservé.`);
    if (previous.length < MIN_ITEMS) process.exitCode = 1;
    return;
  }

  for (const [file, content] of files) await writeAtomic(file, content);
  await writeAtomic(OUT, `${JSON.stringify({ departement: 'Somme (80)', misAJourLe: new Date().toISOString(), total: output.length, items: output }, null, 2)}\n`);

  const kept = new Set(output.flatMap((i) => [i.image, i.gpx]));
  for (const ref of previous.flatMap((i) => [i.image, i.gpx])) {
    if (/^\/(maps|gpx)\/[\w-]+\.(svg|gpx)$/.test(ref || '') && !kept.has(ref)) {
      await unlink(path.join(ROOT, 'public', ref)).catch(() => {});
    }
  }

  const stats = Object.values(CAT).map((c) => `  ${c} : ${output.filter((i) => i.categorie === c).length}`);
  console.log(`✔ ${output.length} fiches écrites en ${Math.round((Date.now() - t0) / 1000)}s (${output.filter((i) => i.traceApproximatif).length} tracés indicatifs)\n${stats.join('\n')}`);
}

main().catch((e) => { console.error(e); process.exitCode = 1; });
