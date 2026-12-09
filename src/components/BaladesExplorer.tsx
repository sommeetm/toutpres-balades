"use client";

import { useMemo, useState } from "react";
import { Compass, Landmark, MapPin, Navigation, Search, CalendarDays, PlusCircle } from "lucide-react";
import CarteBalades from "@/components/CarteBalades";
import type { LieuOuBalade, TypeEntite } from "@/types/balade";

function distanceHaversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export default function BaladesExplorer({
  initialItems,
  misAJourLe,
}: {
  initialItems: LieuOuBalade[];
  misAJourLe: string;
}) {
  const [query, setQuery] = useState("");
  const [typeFiltre, setTypeFiltre] = useState<"tous" | TypeEntite>("tous");
  const [categorieFiltre, setCategorieFiltre] = useState<string>("toutes");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [userCoords, setUserCoords] = useState<{ lat: number; lon: number } | null>(null);
  const [geoStatus, setGeoStatus] = useState<string | null>(null);
  const [showSuggestNotice, setShowSuggestNotice] = useState(false);

  const categories = useMemo(() => {
    const set = new Set<string>();
    for (const item of initialItems) {
      if (typeFiltre === "tous" || item.type === typeFiltre) {
        set.add(item.categorie);
      }
    }
    return ["toutes", ...Array.from(set).sort((a, b) => a.localeCompare(b, "fr"))];
  }, [initialItems, typeFiltre]);

  const enrichedItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = initialItems
      .filter((item) => {
        if (typeFiltre !== "tous" && item.type !== typeFiltre) return false;
        if (categorieFiltre !== "toutes" && item.categorie !== categorieFiltre) return false;
        if (!q) return true;
        return (
          item.titre.toLowerCase().includes(q) ||
          item.commune.toLowerCase().includes(q) ||
          item.categorie.toLowerCase().includes(q) ||
          (item.description && item.description.toLowerCase().includes(q))
        );
      })
      .map((item) => {
        if (!userCoords) return item;
        const dist = Number(distanceHaversineKm(userCoords.lat, userCoords.lon, item.lat, item.lon).toFixed(1));
        return { ...item, distanceKm: dist };
      });

    if (userCoords) {
      return [...list].sort((a, b) => (a.distanceKm ?? 999) - (b.distanceKm ?? 999));
    }
    return list;
  }, [initialItems, query, typeFiltre, categorieFiltre, userCoords]);

  const handleGeoloc = () => {
    if (!navigator.geolocation) {
      setGeoStatus("Géolocalisation indisponible sur cet appareil.");
      return;
    }
    setGeoStatus("Recherche de votre position...");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setUserCoords({ lat: pos.coords.latitude, lon: pos.coords.longitude });
        setGeoStatus("Trié par proximité.");
      },
      () => {
        setGeoStatus("Position non autorisée.");
      }
    );
  };

  return (
    <div className="space-y-6">
      {/* Barre de recherche & filtres principaux */}
      <section className="rounded-card bg-surface p-4 shadow-card sm:p-5">
        <div className="flex flex-col gap-3 sm:flex-row">
          <label className="relative flex-1">
            <span className="sr-only">Rechercher une balade, un lieu ou une commune</span>
            <Search
              size={20}
              aria-hidden
              className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-ink-soft"
            />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Rechercher un sentier, un site, une commune..."
              className="min-h-12 w-full rounded-control border border-line bg-sable pl-11 pr-4 text-body text-ink placeholder:text-ink-soft focus:border-primary focus:outline-none"
            />
          </label>

          <button
            type="button"
            onClick={handleGeoloc}
            className="flex min-h-12 items-center justify-center gap-2 rounded-control bg-primary-tint px-4 font-bold text-primary transition hover:opacity-90"
          >
            <Navigation size={18} aria-hidden />
            Autour de moi
          </button>
        </div>

        {geoStatus && <p className="mt-2 text-small text-ink-soft">{geoStatus}</p>}

        {/* Onglets Balades vs Patrimoine */}
        <div className="mt-4 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => {
              setTypeFiltre("tous");
              setCategorieFiltre("toutes");
            }}
            className={`min-h-11 rounded-control px-4 text-small font-bold ${
              typeFiltre === "tous" ? "bg-primary text-white" : "bg-sable text-ink hover:bg-line/50"
            }`}
          >
            Tout ({initialItems.length})
          </button>
          <button
            type="button"
            onClick={() => {
              setTypeFiltre("balade");
              setCategorieFiltre("toutes");
            }}
            className={`flex min-h-11 items-center gap-1.5 rounded-control px-4 text-small font-bold ${
              typeFiltre === "balade" ? "bg-territoire text-white" : "bg-territoire-tint text-territoire"
            }`}
          >
            <Compass size={16} aria-hidden />
            Balades &amp; nature
          </button>
          <button
            type="button"
            onClick={() => {
              setTypeFiltre("patrimoine");
              setCategorieFiltre("toutes");
            }}
            className={`flex min-h-11 items-center gap-1.5 rounded-control px-4 text-small font-bold ${
              typeFiltre === "patrimoine" ? "bg-balades text-white" : "bg-balades-tint text-balades"
            }`}
          >
            <Landmark size={16} aria-hidden />
            Patrimoine &amp; sites
          </button>
        </div>

        {/* Filtre par catégorie */}
        <div className="mt-3 flex flex-wrap gap-2">
          {categories.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategorieFiltre(cat)}
              className={`rounded-[14px] px-3 py-1.5 text-small font-semibold ${
                categorieFiltre === cat
                  ? "bg-amber-tint text-amber-ink ring-1 ring-amber"
                  : "bg-sable text-ink-soft hover:text-ink"
              }`}
            >
              {cat === "toutes" ? "Toutes catégories" : cat}
            </button>
          ))}
        </div>
      </section>

      {/* Carte interactive */}
      <section aria-label="Carte des lieux">
        <CarteBalades items={enrichedItems} selectedId={selectedId} onSelect={setSelectedId} />
      </section>

      {/* Bandeau séparation agenda / contribution */}
      <section className="flex flex-col justify-between gap-3 rounded-card border border-line bg-surface p-4 shadow-card sm:flex-row sm:items-center">
        <div className="text-small text-ink-soft">
          <span className="font-bold text-ink">Lieux &amp; itinéraires permanents</span> (hors événements datés) •{" "}
          {enrichedItems.length} résultat{enrichedItems.length > 1 ? "s" : ""} • Mis à jour le{" "}
          {new Date(misAJourLe).toLocaleDateString("fr-FR")}
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setShowSuggestNotice((v) => !v)}
            className="flex min-h-11 items-center gap-1.5 rounded-control bg-balades-tint px-3.5 text-small font-bold text-balades"
          >
            <PlusCircle size={16} aria-hidden />
            Faire connaître un lieu
          </button>
          <a
            href="https://sortirdanslasomme.toutpres.org"
            className="flex min-h-11 items-center gap-1.5 rounded-control bg-agenda-tint px-3.5 text-small font-bold text-agenda"
          >
            <CalendarDays size={16} aria-hidden />
            Sorties datées
          </a>
        </div>
      </section>

      {showSuggestNotice && (
        <div className="rounded-card bg-balades-tint p-4 text-small text-ink">
          <p className="font-bold text-balades">Contribution citoyenne (Supabase)</p>
          <p className="mt-1">
            Le formulaire d&apos;ajout de lieu ou sentier permanent sera connecté à votre table Supabase dédiée aux balades &amp; patrimoine.
          </p>
        </div>
      )}

      {/* Liste des fiches */}
      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {enrichedItems.map((item) => {
          const isBalade = item.type === "balade";
          const routeUrl = `https://www.google.com/maps/dir/?api=1&destination=${item.lat},${item.lon}`;
          const isSelected = item.id === selectedId;

          return (
            <article
              key={item.id}
              onClick={() => setSelectedId(item.id)}
              className={`flex cursor-pointer flex-col justify-between rounded-card bg-surface p-4 shadow-card transition ${
                isSelected ? "ring-2 ring-primary" : "hover:translate-y-[-1px]"
              }`}
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`rounded-[14px] px-3 py-1 text-xs font-bold ${
                      isBalade ? "bg-territoire-tint text-territoire" : "bg-balades-tint text-balades"
                    }`}
                  >
                    {item.categorie}
                  </span>
                  {typeof item.distanceKm === "number" && (
                    <span className="rounded-[14px] bg-primary-tint px-2.5 py-1 font-display text-xs font-extrabold text-primary">
                      {item.distanceKm.toString().replace(".", ",")} km
                    </span>
                  )}
                </div>

                <h2 className="mt-3 font-display text-card font-extrabold text-ink">{item.titre}</h2>
                <p className="mt-1 flex items-center gap-1.5 text-small text-ink-soft">
                  <MapPin size={16} aria-hidden />
                  {item.commune}
                </p>

                {item.description && (
                  <p className="mt-2 line-clamp-3 text-small text-ink-soft">{item.description}</p>
                )}
              </div>

              <div className="mt-4 flex items-center justify-between border-t border-line pt-3">
                <span className="text-xs text-ink-soft">{item.source}</span>
                <a
                  href={routeUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={(e) => e.stopPropagation()}
                  className="flex min-h-10 items-center gap-1.5 rounded-control bg-primary px-3.5 text-small font-bold text-white"
                >
                  <Navigation size={15} aria-hidden />
                  Y aller
                </a>
              </div>
            </article>
          );
        })}
      </section>
    </div>
  );
}
