"use client";

import { useMemo, useState } from "react";
import {
  Compass,
  Clock,
  Footprints,
  MapPin,
  RefreshCw,
  Navigation,
  Sparkles,
} from "lucide-react";

export interface WalkIdea {
  id: string;
  title: string;
  startLabel: string;
  distanceKm: number;
  durationMinutes: number;
  loopType: "Boucle" | "Aller-retour";
  ambiance: string;
  summary: string;
  highlights: string[];
}

interface WalkGeneratorProps {
  communes?: string[];
  defaultCommune?: string;
  onSelectIdea?: (idea: WalkIdea) => void;
}

const DURATION_PRESETS = [
  { id: "30", label: "~30 min", minutes: 30, targetKm: 2.2 },
  { id: "60", label: "~1 h", minutes: 60, targetKm: 4.2 },
  { id: "90", label: "~1 h 30", minutes: 90, targetKm: 6.2 },
  { id: "120", label: "~2 h+", minutes: 120, targetKm: 8.5 },
] as const;

const DISTANCE_PRESETS = [
  { id: "any", label: "Peu importe", km: null },
  { id: "short", label: "≤ 3 km", km: 2.5 },
  { id: "medium", label: "3 à 6 km", km: 4.5 },
  { id: "long", label: "6 à 10 km", km: 8.0 },
] as const;

const AMBIANCES = [
  {
    id: "nature",
    label: "Nature & étangs",
    spot: "les chemins bordés d'arbres, haies et zones humides",
    hint: "Idéal pour observer la faune locale au calme.",
  },
  {
    id: "patrimoine",
    label: "Villages & patrimoine",
    spot: "les ruelles, églises, lavoirs et petits chemins vicinaux",
    hint: "Parfait pour une flânerie culturelle et locale.",
  },
  {
    id: "famille",
    label: "Balade douce / famille",
    spot: "des sentiers accessibles et peu accidentés",
    hint: "Rythme souple, pauses faciles et retour rapide.",
  },
  {
    id: "marche",
    label: "Marche tonique",
    spot: "un enchaînement de chemins ruraux plus soutenu",
    hint: "Bon rythme pour se dépenser sur la durée choisie.",
  },
] as const;

export default function WalkGenerator({
  communes = ["Amiens", "Saint-Valery-sur-Somme", "Corbie", "Abbeville", "Albert"],
  defaultCommune = "",
  onSelectIdea,
}: WalkGeneratorProps) {
  const [open, setOpen] = useState(false);
  const [origin, setOrigin] = useState(defaultCommune || communes[0] || "La Somme");
  const [durationId, setDurationId] = useState<(typeof DURATION_PRESETS)[number]["id"]>("60");
  const [distanceId, setDistanceId] = useState<(typeof DISTANCE_PRESETS)[number]["id"]>("any");
  const [ambianceId, setAmbianceId] = useState<(typeof AMBIANCES)[number]["id"]>("nature");
  const [seed, setSeed] = useState(0);

  const currentIdea = useMemo<WalkIdea>(() => {
    const durPreset =
      DURATION_PRESETS.find((d) => d.id === durationId) ?? DURATION_PRESETS[1];
    const distPreset =
      DISTANCE_PRESETS.find((d) => d.id === distanceId) ?? DISTANCE_PRESETS[0];
    const amb = AMBIANCES.find((a) => a.id === ambianceId) ?? AMBIANCES[0];

    const rawKm = distPreset.km ?? durPreset.targetKm;
    const jitter = ((seed % 3) - 1) * 0.4;
    const distanceKm = Math.max(1.2, Math.round((rawKm + jitter) * 10) / 10);

    const paceKmh = ambianceId === "marche" ? 4.8 : ambianceId === "famille" ? 3.5 : 4.1;
    const computedMinutes =
      distPreset.km !== null
        ? Math.round((distanceKm / paceKmh) * 60)
        : durPreset.minutes;

    const loopType: "Boucle" | "Aller-retour" =
      seed % 4 === 3 && distanceKm <= 4 ? "Aller-retour" : "Boucle";

    const titles = [
      `${amb.label} autour de ${origin}`,
      `Escapade ${amb.label.toLowerCase()} près de ${origin}`,
      `Itinéraire découverte à ${origin}`,
    ];
    const title = titles[seed % titles.length];

    const startLabel = origin.trim() || "Point de départ choisi";

    return {
      id: `walk-${origin}-${durationId}-${distanceId}-${ambianceId}-${seed}`,
      title,
      startLabel,
      distanceKm,
      durationMinutes: computedMinutes,
      loopType,
      ambiance: amb.label,
      summary: `${loopType} d'environ ${computedMinutes} min (${distanceKm.toString().replace(".", ",")} km) au départ de ${startLabel}, à travers ${amb.spot}. ${amb.hint}`,
      highlights: [
        `Départ & retour : ${startLabel}`,
        `Format : ${loopType} • ${distanceKm.toString().replace(".", ",")} km`,
        `Estimation : ~${computedMinutes} min`,
      ],
    };
  }, [origin, durationId, distanceId, ambianceId, seed]);

  const mapsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
    `balade à pied ${currentIdea.startLabel}`
  )}`;

  return (
    <div className="space-y-4">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className="min-h-12 inline-flex items-center justify-center gap-2 px-5 py-3 rounded-control bg-primary text-white font-display font-bold text-small shadow-card hover:bg-primary/90 transition cursor-pointer"
      >
        <Sparkles className="w-4 h-4 shrink-0" aria-hidden />
        <span>Trouver une idée de balade</span>
      </button>

      {open && (
        <section
          aria-label="Générateur d'idée de balade"
          className="rounded-card bg-surface border border-line p-4 sm:p-6 shadow-card space-y-5"
        >
          <div className="flex items-start justify-between gap-3 flex-wrap">
            <div>
              <h2 className="font-display text-h2 font-extrabold text-ink flex items-center gap-2">
                <Compass className="w-5 h-5 text-primary shrink-0" aria-hidden />
                <span>Composer une balade autour d&apos;un lieu</span>
              </h2>
              <p className="text-small text-ink-soft mt-1">
                Choisis ton point de départ, le temps ou la distance souhaitée et l&apos;ambiance.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="min-h-11 px-3.5 py-2 rounded-control bg-sable border border-line text-small font-display font-bold text-ink hover:bg-primary-tint transition cursor-pointer"
            >
              Fermer
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label
                htmlFor="walk-origin-input"
                className="text-small font-display font-bold text-ink flex items-center gap-1.5"
              >
                <MapPin className="w-4 h-4 text-primary shrink-0" aria-hidden />
                <span>Point de départ (commune ou lieu)</span>
              </label>
              <input
                id="walk-origin-input"
                type="text"
                list="walk-communes-list"
                value={origin}
                onChange={(e) => setOrigin(e.target.value)}
                placeholder="Ex : Saint-Valery-sur-Somme, Corbie..."
                className="min-h-12 w-full px-3.5 py-2.5 rounded-control bg-sable border border-line text-body text-ink focus:outline-none focus:border-primary"
              />
              <datalist id="walk-communes-list">
                {communes.map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>
            </div>

            <div className="space-y-1.5">
              <span className="text-small font-display font-bold text-ink flex items-center gap-1.5">
                <Clock className="w-4 h-4 text-primary shrink-0" aria-hidden />
                <span>Temps souhaité</span>
              </span>
              <div className="flex flex-wrap gap-2">
                {DURATION_PRESETS.map((preset) => {
                  const active = durationId === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => setDurationId(preset.id)}
                      aria-pressed={active}
                      className={`min-h-11 px-3.5 py-2 rounded-full text-small font-display font-bold transition cursor-pointer ${
                        active
                          ? "bg-primary text-white shadow-card"
                          : "bg-sable text-ink border border-line hover:bg-primary-tint"
                      }`}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <span className="text-small font-display font-bold text-ink flex items-center gap-1.5">
                <Footprints className="w-4 h-4 text-primary shrink-0" aria-hidden />
                <span>Distance souhaitée</span>
              </span>
              <div className="flex flex-wrap gap-2">
                {DISTANCE_PRESETS.map((preset) => {
                  const active = distanceId === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => setDistanceId(preset.id)}
                      aria-pressed={active}
                      className={`min-h-11 px-3.5 py-2 rounded-full text-small font-display font-bold transition cursor-pointer ${
                        active
                          ? "bg-amber text-ink shadow-card"
                          : "bg-sable text-ink border border-line hover:bg-amber-tint"
                      }`}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-1.5">
              <span className="text-small font-display font-bold text-ink">
                Ambiance de balade
              </span>
              <div className="flex flex-wrap gap-2">
                {AMBIANCES.map((amb) => {
                  const active = ambianceId === amb.id;
                  return (
                    <button
                      key={amb.id}
                      type="button"
                      onClick={() => setAmbianceId(amb.id)}
                      aria-pressed={active}
                      className={`min-h-11 px-3.5 py-2 rounded-full text-small font-display font-bold transition cursor-pointer ${
                        active
                          ? "bg-primary text-white shadow-card"
                          : "bg-sable text-ink border border-line hover:bg-primary-tint"
                      }`}
                    >
                      {amb.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="rounded-card bg-sable border border-line p-4 sm:p-5 space-y-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <h3 className="font-display text-card font-extrabold text-ink">
                {currentIdea.title}
              </h3>
              <span className="px-3 py-1 rounded-full bg-primary-tint text-primary text-small font-display font-bold">
                {currentIdea.loopType} • ~{currentIdea.durationMinutes} min •{" "}
                {currentIdea.distanceKm.toString().replace(".", ",")} km
              </span>
            </div>

            <p className="text-body text-ink-soft leading-relaxed">
              {currentIdea.summary}
            </p>

            <div className="flex flex-wrap gap-2 pt-1">
              {currentIdea.highlights.map((h) => (
                <span
                  key={h}
                  className="px-3 py-1 rounded-control bg-surface border border-line text-small font-semibold text-ink"
                >
                  {h}
                </span>
              ))}
            </div>

            <div className="pt-2 flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => setSeed((s) => s + 1)}
                className="min-h-11 inline-flex items-center gap-2 px-4 py-2 rounded-control bg-surface hover:bg-primary-tint border border-line text-small font-display font-bold text-ink transition cursor-pointer"
              >
                <RefreshCw className="w-4 h-4 text-primary shrink-0" aria-hidden />
                <span>Autre variante</span>
              </button>

              <a
                href={mapsUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-11 inline-flex items-center gap-2 px-4 py-2 rounded-control bg-primary text-white text-small font-display font-bold hover:bg-primary/90 transition"
              >
                <Navigation className="w-4 h-4 shrink-0" aria-hidden />
                <span>Explorer autour du départ</span>
              </a>

              {onSelectIdea && (
                <button
                  type="button"
                  onClick={() => onSelectIdea(currentIdea)}
                  className="min-h-11 inline-flex items-center gap-2 px-4 py-2 rounded-control bg-amber text-ink text-small font-display font-bold hover:bg-amber/90 transition cursor-pointer"
                >
                  <Sparkles className="w-4 h-4 shrink-0" aria-hidden />
                  <span>Utiliser cette idée</span>
                </button>
              )}
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
