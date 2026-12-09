"use client";

import { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import type { LieuOuBalade } from "@/types/balade";

interface CarteBaladesProps {
  items: LieuOuBalade[];
  selectedId?: string | null;
  onSelect?: (id: string) => void;
}

export default function CarteBalades({ items, selectedId, onSelect }: CarteBaladesProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markersLayerRef = useRef<L.LayerGroup | null>(null);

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
    if (!map || !selectedId) return;
    const found = items.find((it) => it.id === selectedId);
    if (found) {
      map.setView([found.lat, found.lon], Math.max(map.getZoom(), 12), { animate: true });
    }
  }, [selectedId, items]);

  return (
    <div
      ref={containerRef}
      className="h-[340px] w-full overflow-hidden rounded-card border border-line bg-surface shadow-card sm:h-[400px]"
      aria-label="Carte des balades et sites patrimoniaux de la Somme"
    />
  );
}
