import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const JSON_PATH = path.join(ROOT, "public", "data", "balades-patrimoine-somme.json");
const GPX_DIR = path.join(ROOT, "public", "gpx");
const MAPS_DIR = path.join(ROOT, "public", "maps");

fs.mkdirSync(GPX_DIR, { recursive: true });
fs.mkdirSync(MAPS_DIR, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function escapeXml(str = "") {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function hashSeed(str = "") {
  let h = 0;
  for (let i = 0; i < str.length; i++) {
    h = (h * 31 + str.charCodeAt(i)) >>> 0;
  }
  return (h % 360) * (Math.PI / 180);
}

function isPedestrianItem(item) {
  const cat = String(item.categorie || "").toLowerCase();
  const pratique = String(item.pratique || "").toLowerCase();
  return (
    pratique === "pedestre" ||
    cat.includes("sentier") ||
    cat.includes("randonnée") ||
    cat.includes("randonnee")
  );
}

/**
 * Détecte si un fichier GPX existant est un faux cercle géométrique
 * (peu de points + distance quasi constante autour du centre).
 */
function isArtificialCircleGpx(gpxAbsPath) {
  if (!fs.existsSync(gpxAbsPath)) return true;
  const xml = fs.readFileSync(gpxAbsPath, "utf8");
  const matches = [...xml.matchAll(/lat="([^"]+)"\s+lon="([^"]+)"/g)];
  if (matches.length < 6) return true;
  if (matches.length > 60) return false;

  const pts = matches.map((m) => [Number.parseFloat(m[1]), Number.parseFloat(m[2])]);
  const avgLat = pts.reduce((s, p) => s + p[0], 0) / pts.length;
  const avgLon = pts.reduce((s, p) => s + p[1], 0) / pts.length;
  const cosLat = Math.cos((avgLat * Math.PI) / 180);

  const radii = pts.map(([lat, lon]) =>
    Math.hypot(lat - avgLat, (lon - avgLon) * cosLat)
  );
  const meanR = radii.reduce((s, r) => s + r, 0) / radii.length;
  if (meanR === 0) return true;

  const variance =
    radii.reduce((s, r) => s + Math.pow((r - meanR) / meanR, 2), 0) / radii.length;
  const stdRatio = Math.sqrt(variance);

  return stdRatio < 0.18;
}

async function fetchOsrmLoop(lat, lon, distanceKm = 8, seedAngle = 0, profile = "foot") {
  const maxRadius = profile === "foot" ? 4.5 : 11;
  const radiusKm = Math.max(0.5, Math.min(distanceKm / 4.2, maxRadius));
  const dLat = radiusKm / 111.32;
  const dLon = radiusKm / (111.32 * Math.cos((lat * Math.PI) / 180));

  const angles = [seedAngle, seedAngle + (2 * Math.PI) / 3, seedAngle + (4 * Math.PI) / 3];
  const wp0 = [lon, lat];
  const waypoints = [wp0];

  for (const a of angles) {
    waypoints.push([
      lon + dLon * (Math.cos(a) - Math.cos(seedAngle) * 0.5),
      lat + dLat * (Math.sin(a) - Math.sin(seedAngle) * 0.5),
    ]);
  }
  waypoints.push(wp0);

  const coordsParam = waypoints.map((p) => `${p[0].toFixed(5)},${p[1].toFixed(5)}`).join(";");
  const profilesToTry = profile === "foot" ? ["foot", "driving"] : ["driving"];

  for (const prof of profilesToTry) {
    const url = `https://router.project-osrm.org/route/v1/${prof}/${coordsParam}?overview=full&geometries=geojson`;

    for (let attempt = 0; attempt < 3; attempt++) {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 9000);
      try {
        const res = await fetch(url, {
          signal: controller.signal,
          headers: { "User-Agent": "ToutPresDansLaSomme/1.0" },
        });
        clearTimeout(timeout);
        if (res.status === 429) {
          await sleep(2000 * (attempt + 1));
          continue;
        }
        if (!res.ok) break;
        const data = await res.json();
        const geom = data?.routes?.[0]?.geometry?.coordinates;
        if (!Array.isArray(geom) || geom.length < 6) break;
        return geom.map(([gLon, gLat]) => [Number(gLat.toFixed(6)), Number(gLon.toFixed(6))]);
      } catch {
        clearTimeout(timeout);
        await sleep(1000 * (attempt + 1));
      }
    }
  }
  return null;
}

function buildGpxXml(item, coords) {
  const trkpts = coords
    .map(([lat, lon]) => `      <trkpt lat="${lat}" lon="${lon}"></trkpt>`)
    .join("\n");

  return `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="Tout pres ! dans la Somme" xmlns="http://www.topografix.com/GPX/1/1">
  <metadata>
    <name>${escapeXml(item.titre)}</name>
    <desc>${escapeXml(item.commune)} - ${escapeXml(item.categorie)}</desc>
  </metadata>
  <trk>
    <name>${escapeXml(item.titre)}</name>
    <trkseg>
${trkpts}
    </trkseg>
  </trk>
</gpx>
`;
}

function buildMapSvg(item, coords) {
  const lats = coords.map((c) => c[0]);
  const lons = coords.map((c) => c[1]);
  const minLat = Math.min(...lats);
  const maxLat = Math.max(...lats);
  const minLon = Math.min(...lons);
  const maxLon = Math.max(...lons);
  const spanLat = Math.max(maxLat - minLat, 0.004);
  const spanLon = Math.max(maxLon - minLon, 0.004);

  const W = 640;
  const H = 360;
  const pad = 44;

  const svgPoints = coords
    .map(([lat, lon]) => {
      const x = pad + ((lon - minLon) / spanLon) * (W - pad * 2);
      const y = H - pad - ((lat - minLat) / spanLat) * (H - pad * 2);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");

  const start = svgPoints.split(" ")[0].split(",");

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#E7F3F0"/>
      <stop offset="100%" stop-color="#F6F3EC"/>
    </linearGradient>
  </defs>
  <rect width="${W}" height="${H}" fill="url(#bg)"/>
  <polyline fill="none" stroke="#0B6B5D" stroke-width="5" stroke-linecap="round" stroke-linejoin="round" points="${svgPoints}"/>
  <circle cx="${start[0]}" cy="${start[1]}" r="7" fill="#16A34A" stroke="#FFFFFF" stroke-width="2.5"/>
  <rect x="20" y="20" rx="10" ry="10" width="600" height="44" fill="#FFFFFF" fill-opacity="0.9"/>
  <text x="34" y="47" font-family="system-ui, sans-serif" font-size="16" font-weight="700" fill="#1B2A3A">${escapeXml(item.titre.slice(0, 56))}</text>
  <text x="606" y="47" text-anchor="end" font-family="system-ui, sans-serif" font-size="14" font-weight="700" fill="#0B6B5D">${item.distanceKm ? `${item.distanceKm} km` : escapeXml(item.commune)}</text>
</svg>
`;
}

async function main() {
  const raw = fs.readFileSync(JSON_PATH, "utf8");
  const data = JSON.parse(raw);

  let updatedCount = 0;
  let skippedReal = 0;

  for (const item of data.items) {
    if (item.type !== "balade") continue;

    const gpxRel = item.gpx || `/gpx/${item.id}.gpx`;
    const gpxAbs = path.join(ROOT, "public", gpxRel.replace(/^\//, ""));
    const svgRel = item.image || `/maps/${item.id}.svg`;
    const svgAbs = path.join(ROOT, "public", svgRel.replace(/^\//, ""));

    const mustRegenerate =
      Boolean(item.traceApproximatif) || isArtificialCircleGpx(gpxAbs);

    if (!mustRegenerate) {
      skippedReal += 1;
      continue;
    }

    const cat = (item.categorie || "").toLowerCase();
    const isNautique = cat.includes("nautique") || cat.includes("eau");
    if (isNautique) continue;

    const profile = isPedestrianItem(item) ? "foot" : "driving";
    const coords = await fetchOsrmLoop(
      item.lat,
      item.lon,
      item.distanceKm || (profile === "foot" ? 5 : 8),
      hashSeed(item.id || item.titre),
      profile
    );

    await sleep(400);

    if (!coords) continue;

    fs.writeFileSync(gpxAbs, buildGpxXml(item, coords), "utf8");
    item.gpx = gpxRel;
    item.traceApproximatif = true;

    if (svgRel.endsWith(".svg")) {
      fs.writeFileSync(svgAbs, buildMapSvg(item, coords), "utf8");
      item.image = svgRel;
    }

    updatedCount += 1;
  }

  data.misAJourLe = new Date().toISOString();
  data.total = data.items.length;
  fs.writeFileSync(JSON_PATH, JSON.stringify(data, null, 2), "utf8");

  console.log(
    `Terminé : ${updatedCount} tracés régénérés (${skippedReal} tracés réels conservés).`
  );
}

main();
