import fs from "node:fs";
import path from "node:path";

const OVERPASS_ENDPOINTS = [
  "https://overpass-api.de/api/interpreter",
  "https://overpass.kumi.systems/api/interpreter",
];

// Périmètre approximatif du département de la Somme (80) : sud, ouest, nord, est
const BBOX = "49.60,1.35,50.39,3.20";

const QUERY = `
[out:json][timeout:60];
(
  nwr["route"~"hiking|foot|bicycle"](${BBOX});
  nwr["tourism"~"viewpoint|attraction|museum"](${BBOX});
  nwr["historic"~"monument|memorial|castle|ruins|manor|wayside_cross"](${BBOX});
  nwr["natural"~"wetland|cliff|peak|spring"](${BBOX});
  nwr["leisure"="nature_reserve"](${BBOX});
);
out center tags 400;
`.trim();

const communeCache = new Map();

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

function classifyItem(tags = {}) {
  if (tags.route === "hiking" || tags.route === "foot") {
    return { type: "balade", categorie: "Sentier & randonnée" };
  }
  if (tags.route === "bicycle") {
    return { type: "balade", categorie: "Itinéraire vélo & voie verte" };
  }
  if (tags.tourism === "viewpoint" || tags.natural === "cliff") {
    return { type: "patrimoine", categorie: "Belvédère & point de vue" };
  }
  if (tags.leisure === "nature_reserve" || tags.natural === "wetland") {
    return { type: "balade", categorie: "Site naturel & réserve" };
  }
  if (tags.historic === "memorial" || tags.historic === "monument") {
    return { type: "patrimoine", categorie: "Lieu de mémoire & monument" };
  }
  if (tags.historic === "castle" || tags.historic === "manor" || tags.historic === "ruins") {
    return { type: "patrimoine", categorie: "Château & édifice ancien" };
  }
  if (tags.tourism === "museum") {
    return { type: "patrimoine", categorie: "Musée & lieu culturel" };
  }
  return { type: "patrimoine", categorie: "Curiosité & patrimoine" };
}

async function resolveCommuneFromCoords(lat, lon, fallbackTags = {}) {
  const cacheKey = `${lat.toFixed(3)},${lon.toFixed(3)}`;
  if (communeCache.has(cacheKey)) {
    return communeCache.get(cacheKey);
  }

  const osmFallback = (
    fallbackTags["addr:city"] ||
    fallbackTags["is_in:city"] ||
    "Somme"
  ).trim();

  try {
    const url = `https://geo.api.gouv.fr/communes?lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lon)}&fields=nom,codesPostaux,codeDepartement&format=json`;
    const res = await fetch(url, {
      headers: {
        Accept: "application/json",
        "User-Agent": "ToutPresBaladesSomme/0.1 (balades.toutpres.org)",
      },
    });

    if (res.ok) {
      const list = await res.json();
      if (Array.isArray(list) && list.length > 0) {
        const commune80 = list.find((c) => c.codeDepartement === "80") || list[0];
        if (commune80?.nom) {
          communeCache.set(cacheKey, commune80.nom);
          return commune80.nom;
        }
      }
    }
  } catch {
    // Repli silencieux sur les tags OSM puis "Somme"
  }

  communeCache.set(cacheKey, osmFallback);
  return osmFallback;
}

async function fetchOverpass() {
  for (const endpoint of OVERPASS_ENDPOINTS) {
    try {
      const res = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8",
          "User-Agent": "ToutPresBaladesSomme/0.1 (balades.toutpres.org)",
        },
        body: `data=${encodeURIComponent(QUERY)}`,
      });
      if (!res.ok) continue;
      const json = await res.json();
      if (Array.isArray(json.elements) && json.elements.length > 0) {
        return json.elements;
      }
    } catch {
      // Essayer l'endpoint suivant
    }
  }
  throw new Error("Impossible de récupérer les données Overpass depuis les miroirs disponibles.");
}

async function main() {
  const elements = await fetchOverpass();
  const seen = new Set();
  const candidates = [];

  for (const el of elements) {
    const tags = el.tags || {};
    const titre = (tags["name:fr"] || tags.name || "").trim();
    if (!titre) continue;

    const coords = getCoords(el);
    if (!coords) continue;

    const key = `${titre.toLowerCase()}-${coords.lat.toFixed(3)}-${coords.lon.toFixed(3)}`;
    if (seen.has(key)) continue;
    seen.add(key);

    const { type, categorie } = classifyItem(tags);
    const distanceKm = tags.distance
      ? Number.parseFloat(String(tags.distance).replace(",", "."))
      : undefined;

    candidates.push({
      id: `osm-${el.type}-${el.id}`,
      titre,
      type,
      categorie,
      tags,
      lat: Number(coords.lat.toFixed(6)),
      lon: Number(coords.lon.toFixed(6)),
      ...(Number.isFinite(distanceKm) && distanceKm > 0 ? { distanceKm } : {}),
      ...(tags.description ? { description: String(tags.description).trim() } : {}),
      source: "OpenStreetMap",
    });
  }

  const items = [];
  for (let i = 0; i < candidates.length; i++) {
    const c = candidates[i];
    const commune = await resolveCommuneFromCoords(c.lat, c.lon, c.tags);
    const { tags: _ignored, ...cleanItem } = c;
    items.push({
      ...cleanItem,
      commune,
    });

    // Petite pause périodique pour rester courtois envers geo.api.gouv.fr
    if ((i + 1) % 15 === 0) {
      await sleep(120);
    }
  }

  items.sort((a, b) => a.titre.localeCompare(b.titre, "fr"));

  const outDir = path.join(process.cwd(), "public", "data");
  fs.mkdirSync(outDir, { recursive: true });

  const payload = {
    departement: "Somme (80)",
    misAJourLe: new Date().toISOString(),
    total: items.length,
    items,
  };

  const outPath = path.join(outDir, "balades-patrimoine-somme.json");
  fs.writeFileSync(outPath, JSON.stringify(payload, null, 2), "utf8");
  console.log(`Écrit ${items.length} lieux/itinéraires dans ${outPath}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
