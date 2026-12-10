"use client";

import { useEffect, useMemo, useState } from "react";
import { Route, Satellite } from "lucide-react";
import type { LieuOuBalade } from "@/types/balade";

function lonToTileX(lon: number, z: number): number {
  return ((lon + 180) / 360) * Math.pow(2, z);
}

function latToTileY(lat: number, z: number): number {
  const rad = (lat * Math.PI) / 180;
  return (
    ((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) *
    Math.pow(2, z)
  );
}

function tileXToLon(x: number, z: number): number {
  return (x / Math.pow(2, z)) * 360 - 180;
}

function tileYToLat(y: number, z: number): number {
  const n = Math.PI - (2 * Math.PI * y) / Math.pow(2, z);
  return (180 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n)));
}

function chooseZoom(distanceKm = 8): number {
  if (distanceKm >= 45) return 11;
  if (distanceKm >= 20) return 12;
  if (distanceKm >= 8) return 13;
  return 14;
}

function parseGpxCoords(xmlText: string): [number, number][] {
  const parser = new DOMParser();
  const doc = parser.parseFromString(xmlText, "application/xml");
  const pts = Array.from(doc.querySelectorAll("trkpt, rtept, wpt"));
  const coords: [number, number][] = [];
  for (const pt of pts) {
    const lat = Number.parseFloat(pt.getAttribute("lat") || "");
    const lon = Number.parseFloat(pt.getAttribute("lon") || "");
    if (Number.isFinite(lat) && Number.isFinite(lon)) {
      coords.push([lat, lon]);
    }
  }
  return coords;
}

function buildFallbackLoop(lat: number, lon: number, distanceKm = 8): [number, number][] {
  const radiusKm = Math.max(0.5, Math.min(distanceKm / (2 * Math.PI), 7));
  const dLat = radiusKm / 111.32;
  const dLon = radiusKm / (111.32 * Math.cos((lat * Math.PI) / 180));
  const steps = 32;
  const pts: [number, number][] = [];
  for (let i = 0; i <= steps; i++) {
    const angle = (i / steps) * 2 * Math.PI;
    const wave = 1 + 0.14 * Math.sin(3 * angle);
    pts.push([
      lat + dLat * wave * (Math.cos(angle) - 1),
      lon + dLon * wave * Math.sin(angle),
    ]);
  }
  return pts;
}

export default function VignetteSatellite({
  item,
  className = "aspect-[16/9] w-full",
  showBadge = true,
}: {
  item: LieuOuBalade;
  className?: string;
  showBadge?: boolean;
}) {
  const [traceCoords, setTraceCoords] = useState<[number, number][] | null>(null);
  const [tileError, setTileError] = useState(false);
  const [fallbackError, setFallbackError] = useState(false);

  const zoom = useMemo(() => chooseZoom(item.distanceKm), [item.distanceKm]);

  const grid = useMemo(() => {
    const centerX = lonToTileX(item.lon, zoom);
    const centerY = latToTileY(item.lat, zoom);
    const startX = Math.floor(centerX - 1);
    const startY = Math.floor(centerY - 1);

    const tiles: { x: number; y: number; leftPct: number; topPct: number; url: string }[] = [];
    for (let dy = 0; dy < 2; dy++) {
      for (let dx = 0; dx < 2; dx++) {
        const tx = startX + dx;
        const ty = startY + dy;
        tiles.push({
          x: tx,
          y: ty,
          leftPct: dx * 50,
          topPct: dy * 50,
          url: `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${zoom}/${ty}/${tx}`,
        });
      }
    }

    const minLon = tileXToLon(startX, zoom);
    const maxLon = tileXToLon(startX + 2, zoom);
    const maxLat = tileYToLat(startY, zoom);
    const minLat = tileYToLat(startY + 2, zoom);

    return { tiles, minLon, maxLon, minLat, maxLat };
  }, [item.lat, item.lon, zoom]);

  useEffect(() => {
    setTileError(false);
    setFallbackError(false);
  }, [item.id, item.image, item.gpx]);

  useEffect(() => {
    let cancelled = false;

    const loadCoords = async () => {
      if (item.gpx) {
        try {
          const res = await fetch(item.gpx);
          if (res.ok) {
            const xml = await res.text();
            const parsed = parseGpxCoords(xml);
            if (!cancelled && parsed.length >= 2) {
              setTraceCoords(parsed);
              return;
            }
          }
        } catch {
          // Repli sur boucle géométrique
        }
      }

      if (!cancelled && item.type === "balade") {
        setTraceCoords(buildFallbackLoop(item.lat, item.lon, item.distanceKm));
      } else if (!cancelled) {
        setTraceCoords(null);
      }
    };

    loadCoords();
    return () => {
      cancelled = true;
    };
  }, [item.id, item.gpx, item.type, item.lat, item.lon, item.distanceKm]);

  const svgOverlay = useMemo(() => {
    const project = (lat: number, lon: number) => {
      const x = ((lon - grid.minLon) / Math.max(grid.maxLon - grid.minLon, 1e-6)) * 512;
      const y = ((grid.maxLat - lat) / Math.max(grid.maxLat - grid.minLat, 1e-6)) * 512;
      return [x, y] as const;
    };

    const [cx, cy] = project(item.lat, item.lon);
    const pointsStr =
      traceCoords && traceCoords.length >= 2
        ? traceCoords
            .map(([lat, lon]) => {
              const [px, py] = project(lat, lon);
              return `${px.toFixed(1)},${py.toFixed(1)}`;
            })
            .join(" ")
        : null;

    const startPt = traceCoords && traceCoords.length >= 1 ? project(traceCoords[0][0], traceCoords[0][1]) : [cx, cy];

    return { cx, cy, pointsStr, startPt };
  }, [grid, item.lat, item.lon, traceCoords]);

  const canShowSatellite = !tileError;
  const canShowFallbackImage = Boolean(item.image && !fallbackError);

  return (
    <div className={`relative overflow-hidden bg-[#1D2D2A] ${className}`}>
      {canShowSatellite ? (
        <div className="relative h-full w-full">
          {grid.tiles.map((t) => (
            <img
              key={`${zoom}-${t.x}-${t.y}`}
              src={t.url}
              alt=""
              aria-hidden
              loading="lazy"
              decoding="async"
              referrerPolicy="no-referrer"
              onError={() => setTileError(true)}
              style={{
                left: `${t.leftPct}%`,
                top: `${t.topPct}%`,
                width: "50%",
                height: "50%",
              }}
              className="absolute object-cover"
            />
          ))}
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/55 via-black/10 to-black/25" />
        </div>
      ) : canShowFallbackImage ? (
        <img
          src={item.image}
          alt={item.titre}
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => setFallbackError(true)}
          className="h-full w-full object-cover"
        />
      ) : (
        <div className="h-full w-full bg-gradient-to-br from-[#0B6B5D]/30 via-[#1B3A4B]/25 to-[#E8F3F0]" />
      )}

      {/* Superposition du tracé et du repère */}
      <svg
        viewBox="0 0 512 512"
        preserveAspectRatio="none"
        className="pointer-events-none absolute inset-0 h-full w-full"
        aria-hidden
      >
        {svgOverlay.pointsStr && (
          <>
            <polyline
              fill="none"
              stroke="#FFFFFF"
              strokeWidth="9"
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeDasharray={item.traceApproximatif ? "12 10" : undefined}
              points={svgOverlay.pointsStr}
              opacity="0.85"
            />
            <polyline
              fill="none"
              stroke={item.type === "balade" ? "#10B981" : "#A78BFA"}
              strokeWidth="5"
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeDasharray={item.traceApproximatif ? "12 10" : undefined}
              points={svgOverlay.pointsStr}
            />
            <circle
              cx={svgOverlay.startPt[0]}
              cy={svgOverlay.startPt[1]}
              r="8"
              fill="#22C55E"
              stroke="#FFFFFF"
              strokeWidth="3"
            />
          </>
        )}
        {!svgOverlay.pointsStr && (
          <circle
            cx={svgOverlay.cx}
            cy={svgOverlay.cy}
            r="10"
            fill={item.type === "balade" ? "#10B981" : "#A78BFA"}
            stroke="#FFFFFF"
            strokeWidth="3.5"
          />
        )}
      </svg>

      {showBadge && (
        <div className="pointer-events-none absolute bottom-2 left-2 right-2 flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1 rounded-full bg-black/65 px-2.5 py-0.5 text-[11px] font-bold text-white backdrop-blur-[2px]">
            <Satellite size={12} aria-hidden />
            Satellite
          </span>
          {(item.gpx || item.type === "balade") && (
            <span className="inline-flex items-center gap-1 rounded-full bg-[#0B6B5D]/90 px-2.5 py-0.5 text-[11px] font-bold text-white shadow-sm">
              <Route size={12} aria-hidden />
              {item.distanceKm ? `${item.distanceKm.toString().replace(".", ",")} km` : "Tracé"}
            </span>
          )}
        </div>
      )}
    </div>
  );
}
