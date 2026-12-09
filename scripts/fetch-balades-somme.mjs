import fs from "node:fs";
import path from "node:path";

const OVERPASS_ENDPOINTS = [
  "https://overpass-api.de/api/interpreter",
  "https://overpass.kumi.systems/api/interpreter",
  "https://overpass.private.coffee/api/interpreter",
];

// Périmètre du département de la Somme (80) : sud, ouest, nord, est
const BBOX = "49.60,1.35,50.39,3.20";

const QUERY = `
[out:json][timeout:60];
(
  nwr["heritage"~"1|2|3"](${BBOX});
  nwr["ref:mhs"](${BBOX});
  nwr["tourism"~"viewpoint|museum|theme_park|zoo"](${BBOX});
  nwr["historic"~"castle|abbey|monastery|archaeological_site|fort|belfry|memorial|monument"](${BBOX});
  nwr["leisure"="nature_reserve"](${BBOX});
  nwr["boundary"="protected_area"](${BBOX});
  nwr["natural"~"cliff|wetland|beach|dune"](${BBOX});
  relation["route"~"hiking|foot|bicycle"](${BBOX});
  way["highway"="cycleway"]["name"](${BBOX});
);
out center tags 800;
`.trim();

const communeCache = new Map();
const wikidataCache = new Map();

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function getCoords(el) {
  if (typeof el.lat === "number" && typeof el.lon === "number") {
    return { lat: el.lat, lon: el.lon };
  }
  if (el.center && typeof el.center.lat === "number" && typeof el.center.lon === "number") {
    return { lat: el.center.lat, lon: el.center.lon };
  }
  return null;
}

function isExcluded(tags = {}, titre = "") {
  if (tags.historic === "wayside_cross" || tags.historic === "wayside_shrine") {
    return true;
  }
  const lower = titre.toLowerCase().trim();
  if (
    lower === "calvaire" ||
    lower === "monument" ||
    lower === "mémorial" ||
    lower === "croix" ||
    lower === "chapelle" ||
    lower === "stèle" ||
    lower.startsWith("calvaire ")
  ) {
    return true;
  }
  return false;
}

function franciserTitre(raw = "") {
  let t = raw.trim();

  const replacements = [
    [/\bFranco-Australian Museum\b/gi, "Musée Franco-Australien"],
    [/\bAustralian National Memorial\b/gi, "Mémorial National Australien"],
    [/\bSouth African National Memorial\b/gi, "Mémorial National Sud-Africain"],
    [/\bNewfoundland Memorial\b/gi, "Mémorial Terre-Neuvien"],
    [/\bUlster Tower\b/gi, "Tour d'Ulster"],
    [/\bLochnagar Crater\b/gi, "Cratère de Lochnagar"],
    [/\bThe Windmill\b/gi, "Le Moulin à vent"],
    [/\bthe Dying Horse\b/gi, "Le Cheval mourant"],
    [/\bMemorial Bench\b/gi, "Banc commémoratif"],
    [/\bMemorial Plaque\b/gi, "Plaque commémorative"],
    [/\bMemorial\b/gi, "Mémorial"],
    [/\bMuseum\b/gi, "Musée"],
    [/\bCastle\b/gi, "Château"],
    [/\bAbbey\b/gi, "Abbaye"],
    [/\bNature Reserve\b/gi, "Réserve naturelle"],
    [/\bBattalion\b/gi, "Bataillon"],
    [/\bRegiment\b/gi, "Régiment"],
    [/\bBrigade\b/gi, "Brigade"],
    [/\bInfantry\b/gi, "d'Infanterie"],
    [/\bAustralian\b/gi, "australienne"],
    [/\bCanadian\b/gi, "canadienne"],
    [/\bNew Zealand\b/gi, "néo-zélandaise"],
    [/\bBritish\b/gi, "britannique"],
    [/\bEnglish\b/gi, "anglaise"],
    [/\bScottish\b/gi, "écossaise"],
    [/\bIrish\b/gi, "irlandaise"],
    [/\bWelsh\b/gi, "galloise"],
    [/\bEastern\b/gi, "orientale"],
    [/\bWestern\b/gi, "occidentale"],
    [/\bLight\b/gi, "légère"],
    [/\bWood\b/gi, "Bois"],
    [/\bCemetery\b/gi, "Cimetière"],
    [/\bCorner\b/gi, "Carrefour"],
    [/\bto the\b/gi, "de la"],
    [/\bof the\b/gi, "de la"],
    [/\b(\d+)(st|nd|rd|th)\b/gi, "$1e"],
  ];

  for (const [pattern, replacement] of replacements) {
    t = t.replace(pattern, replacement);
  }

  t = t.replace(/\s{2,}/g, " ").trim();
  return t.charAt(0).toUpperCase() + t.slice(1);
}

async function resolveFrenchFromWikidata(tags = {}) {
  const wikidataId = (tags.wikidata || "").trim();
  if (!wikidataId || !/^Q\d+$/i.test(wikidataId)) return null;

  if (wikidataCache.has(wikidataId)) {
    return wikidataCache.get(wikidataId);
  }

  try {
    const url = `https://www.wikidata.org/wiki/Special:EntityData/${encodeURIComponent(wikidataId)}.json`;
    const res = await fetch(url, {
      headers: {
        Accept: "application/json",
        "User-Agent": "ToutPresBaladesSomme/0.1 (balades.toutpres.org)",
      },
      signal: AbortSignal.timeout(8000),
    });
    if (res.ok) {
      const json = await res.json();
      const entity = json?.entities?.[wikidataId];
      const labelFr = entity?.labels?.fr?.value;
      const descFr = entity?.descriptions?.fr?.value;
      if (labelFr) {
        const result = {
          titre: labelFr.charAt(0).toUpperCase() + labelFr.slice(1),
          description: descFr ? descFr.charAt(0).toUpperCase() + descFr.slice(1) : undefined,
        };
        wikidataCache.set(wikidataId, result);
        return result;
      }
    }
  } catch {
    // Repli silencieux
  }

  wikidataCache.set(wikidataId, null);
  return null;
}

function classifyItem(tags = {}) {
  if (
    tags.heritage === "1" ||
    String(tags["heritage:operator"] || "").toLowerCase().includes("whc") ||
    String(tags["heritage:website"] || "").toLowerCase().includes("unesco")
  ) {
    return { type: "patrimoine", categorie: "Site UNESCO & patrimoine majeur" };
  }
  if (tags.route === "hiking" || tags.route === "foot") {
    return { type: "balade", categorie: "Sentier & randonnée" };
  }
  if (tags.route === "bicycle" || tags.highway === "cycleway") {
    return { type: "balade", categorie: "Itinéraire vélo & voie verte" };
  }
  if (
    tags.leisure === "nature_reserve" ||
    tags.boundary === "protected_area" ||
    tags.natural === "wetland" ||
    tags.natural === "dune" ||
    tags.natural === "beach"
  ) {
    return { type: "balade", categorie: "Site naturel & réserve" };
  }
  if (tags.tourism === "viewpoint" || tags.natural === "cliff") {
    return { type: "patrimoine", categorie: "Belvédère & point de vue" };
  }
  if (
    tags.historic === "castle" ||
    tags.historic === "abbey" ||
    tags.historic === "monastery" ||
    tags.historic === "belfry" ||
    tags.historic === "fort"
  ) {
    return { type: "patrimoine", categorie: "Château, abbaye & monument" };
  }
  if (tags.tourism === "museum") {
    return { type: "patrimoine", categorie: "Musée & lieu culturel" };
  }
  if (tags.historic === "memorial" || tags.historic === "monument") {
    return { type: "patrimoine", categorie: "Lieu de mémoire & mémorial" };
  }
  return { type: "patrimoine", categorie: "Patrimoine remarquable" };
}

async function resolveCommuneFromCoords(lat, lon, fallback = "Somme") {
  const cacheKey = `${lat.toFixed(3)},${lon.toFixed(3)}`;
  if (communeCache.has(cacheKey)) {
    return communeCache.get(cacheKey);
  }

  try {
    const url = `https://geo.api.gouv.fr/communes?lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lon)}&fields=nom,codesPostaux,codeDepartement&format=json`;
    const res = await fetch(url, {
      headers: {
        Accept: "application/json",
        "User-Agent": "ToutPresBaladesSomme/0.1 (balades.toutpres.org)",
      },
      signal: AbortSignal.timeout(10000),
    });

    if (res.ok) {
      const list = await res.json();
      if (Array.isArray(list) && list.length > 0) {
        const c = list.find((item) => item.codeDepartement === "80") || list[0];
        if (c?.nom) {
          const cp =
            Array.isArray(c.codesPostaux) && c.codesPostaux[0] ? ` (${c.codesPostaux[0]})` : "";
          const formatted = `${c.nom}${cp}`;
          communeCache.set(cacheKey, formatted);
          return formatted;
        }
      }
    }
  } catch {
    // Repli silencieux
  }

  communeCache.set(cacheKey, fallback);
  return fallback;
}

async function fetchOverpass() {
  for (let attempt = 1; attempt <= 2; attempt++) {
    for (const endpoint of OVERPASS_ENDPOINTS) {
      try {
        console.log(`Tentative Overpass (${attempt}/2) sur ${endpoint}...`);
        const res = await fetch(endpoint, {
          method: "POST",
          headers: {
            "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8",
            "User-Agent": "ToutPresBaladesSomme/0.1 (balades.toutpres.org)",
          },
          body: `data=${encodeURIComponent(QUERY)}`,
          signal: AbortSignal.timeout(45000),
        });
        const text = await res.text();
        if (!res.ok || text.trim().startsWith("<")) {
          console.warn(`Réponse non-JSON ou HTTP ${res.status} depuis ${endpoint}`);
          continue;
        }
        const json = JSON.parse(text);
        if (Array.isArray(json.elements) && json.elements.length > 0) {
          return json.elements;
        }
      } catch (err) {
        console.warn(`Échec sur ${endpoint} : ${err.message}`);
      }
    }
    if (attempt < 2) await sleep(3000);
  }
  return null;
}

async function main() {
  const outDir = path.join(process.cwd(), "public", "data");
  const outPath = path.join(outDir, "balades-patrimoine-somme.json");

  const elements = await fetchOverpass();
  const seen = new Set();
  const items = [];

  if (elements) {
    const candidates = [];
    for (const el of elements) {
      const tags = el.tags || {};
      const wikiFr = String(tags.wikipedia || "").startsWith("fr:")
        ? String(tags.wikipedia).slice(3).trim()
        : "";
      const rawTitre = (tags["name:fr"] || wikiFr || tags.name || "").trim();
      if (!rawTitre || isExcluded(tags, rawTitre)) continue;

      const coords = getCoords(el);
      if (!coords) continue;

      const { type, categorie } = classifyItem(tags);
      const distanceKm = tags.distance
        ? Number.parseFloat(String(tags.distance).replace(",", "."))
        : undefined;
      const fallbackCommune = (tags["addr:city"] || tags["is_in:city"] || "Somme").trim();
      const desc = (tags["description:fr"] || tags.description || "").trim();

      candidates.push({
        id: `osm-${el.type}-${el.id}`,
        rawTitre,
        tags,
        type,
        categorie,
        commune: fallbackCommune,
        lat: Number(coords.lat.toFixed(6)),
        lon: Number(coords.lon.toFixed(6)),
        ...(Number.isFinite(distanceKm) && distanceKm > 0 ? { distanceKm } : {}),
        ...(desc ? { description: desc } : {}),
        source: "OpenStreetMap",
      });
    }

    for (let i = 0; i < candidates.length; i++) {
      const c = candidates[i];
      const wd = await resolveFrenchFromWikidata(c.tags);
      const titre = franciserTitre(wd?.titre || c.rawTitre);
      const description = c.description || wd?.description;

      const dedupKey = `${titre.toLowerCase()}-${c.lat.toFixed(3)}-${c.lon.toFixed(3)}`;
      if (seen.has(dedupKey)) continue;
      seen.add(dedupKey);

      const commune = await resolveCommuneFromCoords(c.lat, c.lon, c.commune || "Somme");

      items.push({
        id: c.id,
        titre,
        type: c.type,
        categorie: c.categorie,
        commune,
        lat: c.lat,
        lon: c.lon,
        ...(c.distanceKm ? { distanceKm: c.distanceKm } : {}),
        ...(description ? { description } : {}),
        source: c.source,
      });

      if ((i + 1) % 15 === 0) {
        await sleep(120);
      }
    }
  } else if (fs.existsSync(outPath)) {
    console.warn("Overpass indisponible : mise à jour des titres et communes sur le JSON existant.");
    const existing = JSON.parse(fs.readFileSync(outPath, "utf8"));
    const rawItems = Array.isArray(existing.items) ? existing.items : [];

    for (let i = 0; i < rawItems.length; i++) {
      const it = rawItems[i];
      if (isExcluded({}, it.titre)) continue;
      const titre = franciserTitre(it.titre);
      const dedupKey = `${titre.toLowerCase()}-${Number(it.lat).toFixed(3)}-${Number(it.lon).toFixed(3)}`;
      if (seen.has(dedupKey)) continue;
      seen.add(dedupKey);

      const commune = await resolveCommuneFromCoords(it.lat, it.lon, it.commune || "Somme");
      items.push({
        ...it,
        titre,
        commune,
      });

      if ((i + 1) % 15 === 0) {
        await sleep(120);
      }
    }
  } else {
    throw new Error("Overpass indisponible et aucun fichier existant trouvé.");
  }

  items.sort((a, b) => a.titre.localeCompare(b.titre, "fr"));

  fs.mkdirSync(outDir, { recursive: true });

  const payload = {
    departement: "Somme (80)",
    misAJourLe: new Date().toISOString(),
    total: items.length,
    items,
  };

  fs.writeFileSync(outPath, JSON.stringify(payload, null, 2), "utf8");
  console.log(`Écrit ${items.length} lieux/itinéraires dans ${outPath}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
