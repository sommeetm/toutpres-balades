import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const JSON_PATH = path.join(ROOT, "public", "data", "balades-patrimoine-somme.json");
const GPX_DIR = path.join(ROOT, "public", "gpx");
const MAPS_DIR = path.join(ROOT, "public", "maps");

fs.mkdirSync(GPX_DIR, { recursive: true });
fs.mkdirSync(MAPS_DIR, { recursive: true });

function escapeXml(str = "") {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function buildLoopCoords(lat, lon, distanceKm = 8) {
  const radiusKm = Math.max(0.5, Math.min(distanceKm / (2 * Math.PI), 8));
  const dLat = radiusKm / 111.32;
  const dLon = radiusKm / (111.32 * Math.cos((lat * Math.PI) / 180));
  const steps = 32;
  const pts = [];

  for (let i = 0; i <= steps; i++) {
    const angle = (i / steps) * 2 * Math.PI;
    const wave = 1 + 0.14 * Math.sin(3 * angle);
    pts.push([
      Number((lat + dLat * wave * (Math.cos(angle) - 1)).toFixed(6)),
      Number((lon + dLon * wave * Math.sin(angle)).toFixed(6)),
    ]);
  }
  return pts;
}

async function fetchOsrmLoop(lat, lon, distanceKm = 8, isBike = false) {
  const radiusKm = Math.max(0.6, Math.min(distanceKm / 3.4, 12));
  const dLat = radiusKm / 111.32;
  const dLon = radiusKm / (111.32 * Math.cos((lat * Math.PI) / 180));

  const wp1 = [lon, lat];
  const wp2 = [lon + dLon * 0.85, lat + dLat * 0.45];
  const wp3 = [lon + dLon * 0.25, lat + dLat * 0.95];

  const profile = isBike ? "bike" : "foot";
  const coordsParam = [wp1, wp2, wp3, wp1].map((p) => `${p[0].toFixed(5)},${p[1].toFixed(5)}`).join(";");
  const url = `https://router.project-osrm.org/route/v1/${profile}/${coordsParam}?overview=full&geometries=geojson`;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5000);

  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) return null;
    const data = await res.json();
    const geom = data?.routes?.[0]?.geometry?.coordinates;
    if (!Array.isArray(geom) || geom.length < 4) return null;
    return geom.map(([gLon, gLat]) => [Number(gLat.toFixed(6)), Number(gLon.toFixed(6))]);
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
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
  <g stroke="#DCE5E2" stroke-width="1">
    <line x1="0" y1="90" x2="${W}" y2="90"/>
    <line x1="0" y1="180" x2="${W}" y2="180"/>
    <line x1="0" y1="270" x2="${W}" y2="270"/>
    <line x1="160" y1="0" x2="160" y2="${H}"/>
    <line x1="320" y1="0" x2="320" y2="${H}"/>
    <line x1="480" y1="0" x2="480" y2="${H}"/>
  </g>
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

  let generatedGpx = 0;
  let generatedSvg = 0;

  for (const item of data.items) {
    if (item.type !== "balade") continue;

    const gpxRel = item.gpx || `/gpx/${item.id}.gpx`;
    const gpxAbs = path.join(ROOT, "public", gpxRel.replace(/^\//, ""));
    const svgRel = item.image || `/maps/${item.id}.svg`;
    const svgAbs = path.join(ROOT, "public", svgRel.replace(/^\//, ""));

    const needGpx = !fs.existsSync(gpxAbs);
    const needSvg = svgRel.endsWith(".svg") && !fs.existsSync(svgAbs);

    if (!needGpx && !needSvg) {
      item.gpx = gpxRel;
      continue;
    }

    const cat = (item.categorie || "").toLowerCase();
    const isNautique = cat.includes("nautique") || cat.includes("eau");
    const isBike = cat.includes("vélo") || cat.includes("velo") || cat.includes("vtt") || cat.includes("voie verte");

    let coords = null;
    if (!isNautique) {
      coords = await fetchOsrmLoop(item.lat, item.lon, item.distanceKm || 8, isBike);
    }

    if (!coords) {
      coords = buildLoopCoords(item.lat, item.lon, item.distanceKm || 8);
      item.traceApproximatif = true;
    }

    if (needGpx) {
      fs.writeFileSync(gpxAbs, buildGpxXml(item, coords), "utf8");
      item.gpx = gpxRel;
      generatedGpx += 1;
    }

    if (needSvg) {
      fs.writeFileSync(svgAbs, buildMapSvg(item, coords), "utf8");
      item.image = svgRel;
      generatedSvg += 1;
    }
  }

  data.misAJourLe = new Date().toISOString();
  data.total = data.items.length;
  fs.writeFileSync(JSON_PATH, JSON.stringify(data, null, 2), "utf8");

  console.log(`Terminé : ${generatedGpx} GPX générés, ${generatedSvg} SVG générés.`);
}

main();
