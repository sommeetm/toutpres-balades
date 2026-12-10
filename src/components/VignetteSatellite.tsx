"use client";

import { useEffect, useMemo, useState } from "react";
import { Route, Satellite } from "lucide-react";
import type { LieuOuBalade } from "@/types/balade";

const TILE_SIZE = 256;

function lonToWorldX(lon: number, z: number): number {
  return ((lon + 180) / 360) * TILE_SIZE * Math.pow(2, z);
}

function latToWorldY(lat: number, z: number): number {
  const rad = (lat * Math.PI) / 180;
  return (
    ((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) *
    TILE_SIZE *
    Math.pow(2, z)
  );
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

  // Scène de référence en 640x360 (ratio 16/9) alignée sur Web Mercator
  const scene = useMemo(() => {
    const VIEW_W = 640;
    const VIEW_H = 360;
    const PAD_X = 48;
    const PAD_Y = 38;

    const sourcePoints: [number, number][] =
      traceCoords && traceCoords.length >= 2 ? traceCoords : [[item.lat, item.lon]];

    // Choix du meilleur zoom entier pour que le tracé tienne dans (VIEW_W - 2*PAD_X, VIEW_H - 2*PAD_Y)
    let bestZoom = 13;
    for (let z = 15; z >= 9; z--) {
      let minX = Infinity;
      let maxX = -Infinity;
      let minY = Infinity;
      let maxY = -Infinity;

      for (const [lat, lon] of sourcePoints) {
        const wx = lonToWorldX(lon, z);
        const wy = latToWorldY(lat, z);
        if (wx < minX) minX = wx;
        if (wx > maxX) maxX = wx;
        if (wy < minY) minY = wy;
        if (wy > maxY) maxY = wy;
      }

      const spanW = Math.max(maxX - minX, 1);
      const spanH = Math.max(maxY - minY, 1);

      if (spanW <= VIEW_W - PAD_X * 2 && spanH <= VIEW_H - PAD_Y * 2) {
        bestZoom = z;
        break;
      }
      bestZoom = z;
    }

    let minWx = Infinity;
    let maxWx = -Infinity;
    let minWy = Infinity;
    let maxWy = -Infinity;

    const worldPoints = sourcePoints.map(([lat, lon]) => {
      const wx = lonToWorldX(lon, bestZoom);
      const wy = latToWorldY(lat, bestZoom);
      if (wx < minWx) minWx = wx;
      if (wx > maxWx) maxWx = wx;
      if (wy < minWy) minWy = wy;
      if (wy > maxWy) maxWy = wy;
      return [wx, wy] as const;
    });

    // Centre exact de la boîte englobante du tracé en coordonnées monde au zoom bestZoom
    const centerWx = (minWx + maxWx) / 2;
    const centerWy = (minWy + maxWy) / 2;

    const topLeftWx = centerWx - VIEW_W / 2;
    const topLeftWy = centerWy - VIEW_H / 2;

    const startTileX = Math.floor(topLeftWx / TILE_SIZE);
    const endTileX = Math.floor((topLeftWx + VIEW_W) / TILE_SIZE);
    const startTileY = Math.floor(topLeftWy / TILE_SIZE);
    const endTileY = Math.floor((topLeftWy + VIEW_H) / TILE_SIZE);

    const tiles: {
      key: string;
      url: string;
      leftPct: number;
      topPct: number;
      widthPct: number;
      heightPct: number;
    }[] = [];

    for (let ty = startTileY; ty <= endTileY; ty++) {
      for (let tx = startTileX; tx <= endTileX; tx++) {
        const tileLeftPx = tx * TILE_SIZE - topLeftWx;
        const tileTopPx = ty * TILE_SIZE - topLeftWy;
        tiles.push({
          key: `${bestZoom}-${tx}-${ty}`,
          url: `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${bestZoom}/${ty}/${tx}`,
          leftPct: (tileLeftPx / VIEW_W) * 100,
          topPct: (tileTopPx / VIEW_H) * 100,
          widthPct: (TILE_SIZE / VIEW_W) * 100,
          heightPct: (TILE_SIZE / VIEW_H) * 100,
        });
      }
    }

    const svgPoints = worldPoints.map(([wx, wy]) => [wx - topLeftWx, wy - topLeftWy] as const);
    const hasPolyline = traceCoords && traceCoords.length >= 2 && svgPoints.length >= 2;
    const pointsStr = hasPolyline
      ? svgPoints.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" ")
      : null;

    const startPt = svgPoints[0] ?? [VIEW_W / 2, VIEW_H / 2];

    return {
      viewW: VIEW_W,
      viewH: VIEW_H,
      tiles,
      pointsStr,
      startPt,
    };
  }, [traceCoords, item.lat, item.lon]);

  const canShowSatellite = !tileError;
  const canShowFallbackImage = Boolean(item.image && !fallbackError);

  return (
    <div className={`relative overflow-hidden bg-[#1D2D2A] ${className}`}>
      {canShowSatellite ? (
        <div className="relative h-full w-full">
          {scene.tiles.map((t) => (
            <img
              key={t.key}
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
                width: `${t.widthPct}%`,
                height: `${t.heightPct}%`,
              }}
              className="absolute max-w-none object-cover"
            />
          ))}
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/55 via-black/10 to-black/20" />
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

      {/* Tracé centré et calé exactement sur la projection des tuiles */}
      <svg
        viewBox={`0 0 ${scene.viewW} ${scene.viewH}`}
        preserveAspectRatio="none"
        className="pointer-events-none absolute inset-0 h-full w-full"
        aria-hidden
      >
        {scene.pointsStr ? (
          <>
            <polyline
              fill="none"
              stroke="#FFFFFF"
              strokeWidth="8.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeDasharray={item.traceApproximatif ? "12 10" : undefined}
              points={scene.pointsStr}
              opacity="0.88"
            />
            <polyline
              fill="none"
              stroke={item.type === "balade" ? "#10B981" : "#A78BFA"}
              strokeWidth="4.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeDasharray={item.traceApproximatif ? "12 10" : undefined}
              points={scene.pointsStr}
            />
            <circle
              cx={scene.startPt[0]}
              cy={scene.startPt[1]}
              r="7.5"
              fill="#22C55E"
              stroke="#FFFFFF"
              strokeWidth="2.8"
            />
          </>
        ) : (
          <circle
            cx={scene.startPt[0]}
            cy={scene.startPt[1]}
            r="9"
            fill={item.type === "balade" ? "#10B981" : "#A78BFA"}
            stroke="#FFFFFF"
            strokeWidth="3"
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
