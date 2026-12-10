"use client";

import { useEffect, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import type { LieuOuBalade } from "@/types/balade";

interface CarteBaladesProps {
  items: LieuOuBalade[];
  selectedId?: string | null;
  onSelect?: (id: string) => void;
}

function parseGpxPoints(xmlText: string): [number, number][] {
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

function buildFallbackLoop(lat: number, lon: number, distanceKm = 5): [number, number][] {
  const radiusKm = Math.max(0.4, Math.min(distanceKm / (2 * Math.PI), 6));
  const dLat = radiusKm / 111.32;
  const dLon = radiusKm / (111.32 * Math.cos((lat * Math.PI) / 180));
  const steps = 28;
  const pts: [number, number][] = [];

  for (let i = 0; i <= steps; i++) {
    const angle = (i / steps) * 2 * Math.PI;
    const wave = 1 + 0.15 * Math.sin(3 * angle);
    pts.push([
      lat + dLat * wave * (Math.cos(angle) - 1),
      lon + dLon * wave * Math.sin(angle),
    ]);
  }
  return pts;
}

export default function CarteBalades({ items, selectedId, onSelect }: CarteBaladesProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markersLayerRef = useRef<L.LayerGroup | null>(null);
  const routeLayerRef = useRef<L.LayerGroup | null>(null);
  const gpxCacheRef = useRef<Record<string, [number, number][]>>({});
  const [traceNotice, setTraceNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [49.95, 2.3],
      zoom: 9,
      scrollWheelZoom: false,
    });

    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      maxZoom: 18,
    }).addTo(map);

    routeLayerRef.current = L.layerGroup().addTo(map);
    markersLayerRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const layer = markersLayerRef.current;
    if (!map || !layer) return;

    layer.clearLayers();

    const validItems = items.filter((it) => typeof it.lat === "number" && typeof it.lon === "number");

    for (const item of validItems) {
      const isSelected = item.id === selectedId;
      const color = item.type === "balade" ? "#0B6B5D" : "#6B4E9B";

      const marker = L.circleMarker([item.lat, item.lon], {
        radius: isSelected ? 10 : 7,
        fillColor: color,
        color: "#FFFFFF",
        weight: 2,
        opacity: 1,
        fillOpacity: 0.92,
      });

      marker.bindPopup(
        `<div style="min-width:170px">
          <div style="font-size:11px;font-weight:700;color:${color};text-transform:uppercase">${item.categorie}</div>
          <div style="font-weight:800;font-size:14px;color:#1B2A3A;margin:2px 0">${item.titre}</div>
          <div style="font-size:12px;color:#566273">${item.commune}${item.distanceKm ? ` • ${item.distanceKm} km` : ""}</div>
        </div>`
      );

      marker.on("click", () => {
        onSelect?.(item.id);
      });

      marker.addTo(layer);
    }

    if (validItems.length > 0 && !selectedId) {
      const bounds = L.latLngBounds(validItems.map((it) => [it.lat, it.lon]));
      map.fitBounds(bounds, { padding: [32, 32], maxZoom: 12 });
    }
  }, [items, selectedId, onSelect]);

  useEffect(() => {
    const map = mapRef.current;
    const routeLayer = routeLayerRef.current;
    if (!map || !routeLayer) return;

    routeLayer.clearLayers();
    setTraceNotice(null);

    if (!selectedId) return;
    const found = items.find((it) => it.id === selectedId);
    if (!found) return;

    let cancelled = false;

    const drawTrace = async () => {
      if (found.type !== "balade") {
        map.setView([found.lat, found.lon], Math.max(map.getZoom(), 13), { animate: true });
        return;
      }

      let coords: [number, number][] | null = null;
      let isApprox = Boolean(found.traceApproximatif);

      if (found.gpx) {
        if (gpxCacheRef.current[found.gpx]) {
          coords = gpxCacheRef.current[found.gpx];
        } else {
          try {
            const res = await fetch(found.gpx);
            if (res.ok) {
              const xml = await res.text();
              const parsed = parseGpxPoints(xml);
              if (parsed.length >= 2) {
                gpxCacheRef.current[found.gpx] = parsed;
                coords = parsed;
              }
            }
          } catch {
            // Repli géométrique si le GPX n'est pas encore généré
          }
        }
      }

      if (!coords || coords.length < 2) {
        coords = buildFallbackLoop(found.lat, found.lon, found.distanceKm);
        isApprox = true;
      }

      if (cancelled) return;

      const polyline = L.polyline(coords, {
        color: "#0B6B5D",
        weight: 4,
        opacity: 0.9,
        dashArray: isApprox ? "8 6" : undefined,
      }).addTo(routeLayer);

      // Marqueur départ
      L.circleMarker(coords[0], {
        radius: 6,
        fillColor: "#16A34A",
        color: "#FFFFFF",
        weight: 2,
        fillOpacity: 1,
      })
        .bindTooltip("Départ")
        .addTo(routeLayer);

      // Marqueur arrivée si parcours linéaire
      const endPt = coords[coords.length - 1];
      const distEnd = Math.hypot(endPt[0] - coords[0][0], endPt[1] - coords[0][1]);
      if (distEnd > 0.002) {
        L.circleMarker(endPt, {
          radius: 6,
          fillColor: "#DC2626",
          color: "#FFFFFF",
          weight: 2,
          fillOpacity: 1,
        })
          .bindTooltip("Arrivée")
          .addTo(routeLayer);
      }

      setTraceNotice(
        isApprox
          ? `Tracé indicatif affiché pour « ${found.titre} » (itinéraire approximatif).`
          : `Tracé GPX affiché pour « ${found.titre} ».`
      );

      map.fitBounds(polyline.getBounds(), { padding: [36, 36], maxZoom: 14 });
    };

    drawTrace();

    return () => {
      cancelled = true;
    };
  }, [selectedId, items]);

  return (
    <div className="space-y-2">
      {traceNotice && (
        <div className="rounded-control bg-territoire-tint px-3.5 py-2 text-small font-semibold text-territoire">
          {traceNotice}
        </div>
      )}
      <div
        ref={containerRef}
        className="h-[340px] w-full overflow-hidden rounded-card border border-line bg-surface shadow-card sm:h-[420px]"
        aria-label="Carte des balades et sites patrimoniaux de la Somme"
      />
    </div>
  );
}
