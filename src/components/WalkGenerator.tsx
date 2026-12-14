"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Bike,
  Check,
  Compass,
  Clock,
  Download,
  Footprints,
  Gauge,
  Lightbulb,
  LocateFixed,
  MapPin,
  RefreshCw,
  Navigation,
  Share2,
} from "lucide-react";
import type { LieuOuBalade, ModePratique } from "@/types/balade";

export interface RouteLegDetail {
  id: string;
  label: string;
  fromLabel: string;
  toLabel: string;
  distanceKm: number;
  durationMinutes: number;
  kind: "approach" | "stop" | "circuit" | "return";
  isCircuitDistance?: boolean;
  traceApproximatif?: boolean;
  toLat?: number;
  toLon?: number;
}

export type DifficultyLevelId = "all" | "facile" | "modere" | "soutenu";

export interface WalkIdea {
  id: string;
  mode: ModePratique;
  title: string;
  startLabel: string;
  distanceKm: number;
  durationMinutes: number;
  difficultyId: Exclude<DifficultyLevelId, "all">;
  difficultyLabel: string;
  elevationGainM: number | null;
  difficultyReason: string;
  loopType: "Boucle" | "Aller-retour";
  ambiance: string;
  summary: string;
  stops: LieuOuBalade[];
  legs: RouteLegDetail[];
  mapsUrl: string;
  gpxUrl?: string;
  startLat: number | null;
  startLon: number | null;
}

interface WalkGeneratorProps {
  items?: LieuOuBalade[];
  communes?: string[];
  defaultCommune?: string;
  dataUrl?: string;
}

type BaladeJsonExtension = LieuOuBalade & {
  id?: string;
  titre?: string;
  title?: string;
  name?: string;
  type?: string;
  distance_km?: number;
  distanceKm?: number | null;
  distance?: number | string;
  longueur?: number | string;
  denivelePositifM?: number | null;
  deniveleNegatifM?: number | null;
  dplus?: number | null;
  elevationGainM?: number | null;
  denivele_positif?: number | null;
  difficulte?: Exclude<DifficultyLevelId, "all"> | string | null;
  gpx?: string;
  image?: string;
  traceApproximatif?: boolean;
  source?: string;
};

type DurationPresetId =
  | "30"
  | "60"
  | "90"
  | "120"
  | "180"
  | "half_day"
  | "full_day";
type DistancePresetId =
  | "any"
  | "short"
  | "medium"
  | "long"
  | "d10_20"
  | "d20_40";

interface DurationPresetOption {
  id: DurationPresetId;
  label: string;
  shortLabel: string;
  minutes: number;
  targetKm: number;
  targetStops: number;
  maxReachableKm: number;
}

interface DistancePresetOption {
  id: DistancePresetId;
  label: string;
  shortLabel: string;
  km: number | null;
  maxKm: number | null;
  minDurationId: DurationPresetId;
}

interface DifficultyPresetOption {
  id: DifficultyLevelId;
  label: string;
  shortLabel: string;
  hint: string;
}

const DEFAULT_DATA_URL = "/data/balades-patrimoine-somme.json";

const DIFFICULTY_PRESETS: readonly DifficultyPresetOption[] = [
  {
    id: "all",
    label: "Tous niveaux",
    shortLabel: "Tous",
    hint: "Critère indépendant : n'impose pas de filtre sur le niveau.",
  },
  {
    id: "facile",
    label: "Facile",
    shortLabel: "Facile",
    hint: "Dénivelé positif (D+) faible ou distance courte / modérée.",
  },
  {
    id: "modere",
    label: "Modéré",
    shortLabel: "Modéré",
    hint: "Dénivelé positif (D+) intermédiaire ou distance moyenne.",
  },
  {
    id: "soutenu",
    label: "Soutenu",
    shortLabel: "Soutenu",
    hint: "Dénivelé positif (D+) marqué ou distance longue.",
  },
];

const DURATION_PRESETS: Record<ModePratique, readonly DurationPresetOption[]> = {
  pedestre: [
    {
      id: "30",
      label: "~30 min",
      shortLabel: "30 min",
      minutes: 30,
      targetKm: 1.8,
      targetStops: 2,
      maxReachableKm: 3.0,
    },
    {
      id: "60",
      label: "~1 h",
      shortLabel: "1 h",
      minutes: 60,
      targetKm: 3.6,
      targetStops: 3,
      maxReachableKm: 6.0,
    },
    {
      id: "90",
      label: "~1 h 30",
      shortLabel: "1 h 30",
      minutes: 90,
      targetKm: 5.4,
      targetStops: 4,
      maxReachableKm: 10.0,
    },
    {
      id: "120",
      label: "~2 h+",
      shortLabel: "2 h",
      minutes: 120,
      targetKm: 7.2,
      targetStops: 4,
      maxReachableKm: 12.0,
    },
    {
      id: "180",
      label: "~3 h+",
      shortLabel: "3 h",
      minutes: 180,
      targetKm: 10.5,
      targetStops: 5,
      maxReachableKm: 20.0,
    },
    {
      id: "half_day",
      label: "1/2 journée",
      shortLabel: "1/2 j.",
      minutes: 240,
      targetKm: 13.0,
      targetStops: 6,
      maxReachableKm: 24.0,
    },
    {
      id: "full_day",
      label: "1 journée",
      shortLabel: "1 j.",
      minutes: 420,
      targetKm: 22.0,
      targetStops: 8,
      maxReachableKm: 40.0,
    },
  ],
  velo: [
    {
      id: "30",
      label: "~30 min",
      shortLabel: "30 min",
      minutes: 30,
      targetKm: 10.0,
      targetStops: 2,
      maxReachableKm: 12.0,
    },
    {
      id: "60",
      label: "~1 h",
      shortLabel: "1 h",
      minutes: 60,
      targetKm: 20.0,
      targetStops: 3,
      maxReachableKm: 24.0,
    },
    {
      id: "90",
      label: "~1 h 30",
      shortLabel: "1 h 30",
      minutes: 90,
      targetKm: 30.0,
      targetStops: 4,
      maxReachableKm: 36.0,
    },
    {
      id: "120",
      label: "~2 h+",
      shortLabel: "2 h",
      minutes: 120,
      targetKm: 40.0,
      targetStops: 4,
      maxReachableKm: 48.0,
    },
    {
      id: "180",
      label: "~3 h+",
      shortLabel: "3 h",
      minutes: 180,
      targetKm: 60.0,
      targetStops: 5,
      maxReachableKm: 70.0,
    },
    {
      id: "half_day",
      label: "1/2 journée",
      shortLabel: "1/2 j.",
      minutes: 240,
      targetKm: 75.0,
      targetStops: 6,
      maxReachableKm: 90.0,
    },
    {
      id: "full_day",
      label: "1 journée",
      shortLabel: "1 j.",
      minutes: 420,
      targetKm: 110.0,
      targetStops: 8,
      maxReachableKm: 130.0,
    },
  ],
};

const DISTANCE_PRESETS: Record<ModePratique, readonly DistancePresetOption[]> = {
  pedestre: [
    {
      id: "any",
      label: "Peu importe",
      shortLabel: "Libre",
      km: null,
      maxKm: null,
      minDurationId: "30",
    },
    {
      id: "short",
      label: "≤ 3 km",
      shortLabel: "≤ 3 km",
      km: 2.4,
      maxKm: 3.2,
      minDurationId: "30",
    },
    {
      id: "medium",
      label: "3 à 6 km",
      shortLabel: "3-6 km",
      km: 4.5,
      maxKm: 6.2,
      minDurationId: "60",
    },
    {
      id: "long",
      label: "6 à 10 km",
      shortLabel: "6-10 km",
      km: 8.0,
      maxKm: 10.5,
      minDurationId: "90",
    },
    {
      id: "d10_20",
      label: "10 à 20 km",
      shortLabel: "10-20 km",
      km: 14.0,
      maxKm: 20.5,
      minDurationId: "180",
    },
    {
      id: "d20_40",
      label: "20 à 40 km",
      shortLabel: "20-40 km",
      km: 25.0,
      maxKm: 40.0,
      minDurationId: "full_day",
    },
  ],
  velo: [
    {
      id: "any",
      label: "Peu importe",
      shortLabel: "Libre",
      km: null,
      maxKm: null,
      minDurationId: "30",
    },
    {
      id: "short",
      label: "≤ 10 km",
      shortLabel: "≤ 10 km",
      km: 8.5,
      maxKm: 10.5,
      minDurationId: "30",
    },
    {
      id: "medium",
      label: "10 à 20 km",
      shortLabel: "10-20 km",
      km: 16.0,
      maxKm: 20.5,
      minDurationId: "60",
    },
    {
      id: "long",
      label: "20 à 35 km",
      shortLabel: "20-35 km",
      km: 26.0,
      maxKm: 35.5,
      minDurationId: "90",
    },
    {
      id: "d20_40",
      label: "20 à 40 km",
      shortLabel: "20-40 km",
      km: 34.0,
      maxKm: 40.5,
      minDurationId: "120",
    },
  ],
};

const AMBIANCES = [
  {
    id: "all",
    label: "Tout mélanger",
    keywords: [] as string[],
    excludeCategoryKeywords: [] as string[],
    hint: "Un condensé des plus beaux spots du secteur.",
  },
  {
    id: "nature",
    label: "Nature & belvédères",
    keywords: [
      "nature",
      "belvédère",
      "belvedere",
      "marais",
      "étang",
      "etang",
      "réserve",
      "reserve",
      "forêt",
      "foret",
      "baie",
      "hortillonnages",
      "parc",
      "bois",
      "vallée",
      "vallee",
      "panorama",
      "point de vue",
    ],
    excludeCategoryKeywords: [
      "chateau",
      "abbaye",
      "monument",
      "eglise",
      "musee",
      "unesco",
      "couvent",
      "cathedrale",
    ],
    hint: "Chemins au vert, points de vue et zones naturelles.",
  },
  {
    id: "patrimoine",
    label: "Patrimoine & villages",
    keywords: [
      "patrimoine",
      "château",
      "chateau",
      "abbaye",
      "église",
      "eglise",
      "monument",
      "musée",
      "musee",
      "moulin",
      "curiosité",
      "unesco",
      "beffroi",
      "couvent",
      "cathédrale",
      "cathedrale",
      "citadelle",
    ],
    excludeCategoryKeywords: [] as string[],
    hint: "Découverte culturelle entre monuments et petits trésors locaux.",
  },
  {
    id: "itineraire",
    label: "Sentiers & voies vertes",
    keywords: [
      "sentier",
      "randonnée",
      "randonnee",
      "balade",
      "voie verte",
      "véloroute",
      "veloroute",
      "pédestre",
      "cyclable",
      "circuit",
      "boucle",
    ],
    excludeCategoryKeywords: [
      "chateau",
      "abbaye",
      "monument",
      "eglise",
      "musee",
      "unesco",
    ],
    hint: "Un parcours fluide sur les itinéraires balisés du coin.",
  },
] as const;

function extractJsonItems(payload: unknown): LieuOuBalade[] {
  if (Array.isArray(payload)) {
    return payload as LieuOuBalade[];
  }
  if (
    payload !== null &&
    typeof payload === "object" &&
    Array.isArray((payload as { items?: unknown }).items)
  ) {
    return (payload as { items: LieuOuBalade[] }).items;
  }
  return [];
}

function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function normalizeStr(s: string): string {
  return String(s || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

function formatDurationLabel(minutes: number): string {
  if (minutes >= 390) {
    const h = Math.round(minutes / 60);
    return `~${h} h (1 journée)`;
  }
  if (minutes >= 225 && minutes <= 270) {
    return "~4 h (1/2 journée)";
  }
  if (minutes < 60) {
    return `~${minutes} min`;
  }
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m === 0 ? `~${h} h` : `~${h} h ${String(m).padStart(2, "0")}`;
}

function getItemTitle(item: LieuOuBalade): string {
  const ext = item as BaladeJsonExtension;
  return String(ext.titre || ext.title || ext.name || "Lieu à découvrir").trim();
}

function extractMeasuredElevationGainM(item: LieuOuBalade): number | null {
  const ext = item as BaladeJsonExtension;
  if (ext.traceApproximatif) return null;

  const candidates = [
    ext.denivelePositifM,
    ext.dplus,
    ext.elevationGainM,
    ext.denivele_positif,
  ];
  for (const val of candidates) {
    if (typeof val === "number" && Number.isFinite(val) && val >= 0) {
      return Math.round(val);
    }
  }
  return null;
}

function classifyFromMetrics(
  dplus: number | null,
  distanceKm: number | null,
  mode: ModePratique
): Exclude<DifficultyLevelId, "all"> {
  const isVelo = mode === "velo";
  if (dplus !== null) {
    if (isVelo) {
      if (dplus >= 550 || (distanceKm ?? 0) >= 45) return "soutenu";
      if (dplus >= 200 || (distanceKm ?? 0) >= 20) return "modere";
      return "facile";
    }
    if (dplus >= 350 || (distanceKm ?? 0) >= 15) return "soutenu";
    if (dplus >= 120 || (distanceKm ?? 0) >= 6) return "modere";
    return "facile";
  }

  if (distanceKm !== null && Number.isFinite(distanceKm)) {
    if (isVelo) {
      if (distanceKm >= 40) return "soutenu";
      if (distanceKm >= 18) return "modere";
      return "facile";
    }
    if (distanceKm >= 14) return "soutenu";
    if (distanceKm >= 6) return "modere";
    return "facile";
  }

  return "facile";
}

function getItemDifficultyLevel(
  item: LieuOuBalade,
  mode: ModePratique
): Exclude<DifficultyLevelId, "all"> {
  const ext = item as BaladeJsonExtension;
  const rawDiff = normalizeStr(String(ext.difficulte || ""));
  if (rawDiff === "facile") return "facile";
  if (rawDiff === "modere") return "modere";
  if (rawDiff === "soutenu") return "soutenu";

  const dplus = extractMeasuredElevationGainM(item);
  const distKm = extractCircuitDistanceKm(item);
  return classifyFromMetrics(dplus, distKm, mode);
}

function difficultyLabelFromId(
  id: Exclude<DifficultyLevelId, "all">
): string {
  if (id === "facile") return "Facile";
  if (id === "modere") return "Modéré";
  return "Soutenu";
}

function evaluateRouteDifficulty(params: {
  mode: ModePratique;
  stops: LieuOuBalade[];
  totalDistanceKm: number;
  isCircuit?: boolean;
}): {
  difficultyId: Exclude<DifficultyLevelId, "all">;
  difficultyLabel: string;
  elevationGainM: number | null;
  difficultyReason: string;
} {
  const { mode, stops, totalDistanceKm, isCircuit = false } = params;

  const measuredValues = stops
    .map(extractMeasuredElevationGainM)
    .filter((v): v is number => v !== null);

  const elevationGainM =
    measuredValues.length > 0
      ? measuredValues.reduce((sum, v) => sum + v, 0)
      : null;

  const hasAnyApprox = stops.some(
    (s) => Boolean((s as BaladeJsonExtension).traceApproximatif)
  );

  let difficultyId: Exclude<DifficultyLevelId, "all"> = "facile";
  if (isCircuit && stops.length === 1) {
    const ext = stops[0] as BaladeJsonExtension;
    const rawDiff = normalizeStr(String(ext.difficulte || ""));
    if (rawDiff === "facile" || rawDiff === "modere" || rawDiff === "soutenu") {
      difficultyId = rawDiff;
    } else {
      difficultyId = classifyFromMetrics(elevationGainM, totalDistanceKm, mode);
    }
  } else if (elevationGainM !== null) {
    difficultyId = classifyFromMetrics(elevationGainM, totalDistanceKm, mode);
  } else if (stops.length > 0) {
    const levels = stops.map((s) => getItemDifficultyLevel(s, mode));
    if (levels.includes("soutenu")) difficultyId = "soutenu";
    else if (levels.includes("modere")) difficultyId = "modere";
    else difficultyId = classifyFromMetrics(null, totalDistanceKm, mode);
  } else {
    difficultyId = classifyFromMetrics(null, totalDistanceKm, mode);
  }

  const difficultyLabel = difficultyLabelFromId(difficultyId);

  let difficultyReason: string;
  if (elevationGainM !== null) {
    difficultyReason = `Dénivelé positif (D+) mesuré : +${elevationGainM} m (niveau ${difficultyLabel.toLowerCase()}).`;
  } else if (hasAnyApprox) {
    difficultyReason = `Dénivelé non calculé (tracé indicatif) — niveau ${difficultyLabel.toLowerCase()} appuyé sur la difficulté / distance de la fiche.`;
  } else {
    difficultyReason = `Dénivelé positif (D+) indisponible — niveau ${difficultyLabel.toLowerCase()} appuyé sur la difficulté / distance de la fiche.`;
  }

  return {
    difficultyId,
    difficultyLabel,
    elevationGainM,
    difficultyReason,
  };
}

function escapeXml(str: string): string {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function buildGpxXml(idea: WalkIdea): string {
  const points: Array<{ lat: number; lon: number; name: string }> = [];

  if (typeof idea.startLat === "number" && typeof idea.startLon === "number") {
    points.push({
      lat: idea.startLat,
      lon: idea.startLon,
      name: `Départ : ${idea.startLabel}`,
    });
  }

  idea.stops.forEach((stop, idx) => {
    if (typeof stop.lat === "number" && typeof stop.lon === "number") {
      points.push({
        lat: stop.lat,
        lon: stop.lon,
        name: `Étape ${idx + 1} : ${getItemTitle(stop)}`,
      });
    }
  });

  if (
    idea.loopType === "Boucle" &&
    typeof idea.startLat === "number" &&
    typeof idea.startLon === "number" &&
    points.length > 1
  ) {
    points.push({
      lat: idea.startLat,
      lon: idea.startLon,
      name: `Retour : ${idea.startLabel}`,
    });
  }

  const trkpts = points
    .map(
      (pt) =>
        `        <trkpt lat="${pt.lat.toFixed(6)}" lon="${pt.lon.toFixed(6)}"><name>${escapeXml(
          pt.name
        )}</name></trkpt>`
    )
    .join("\n");

  const wpts = points
    .map(
      (pt) =>
        `  <wpt lat="${pt.lat.toFixed(6)}" lon="${pt.lon.toFixed(6)}"><name>${escapeXml(
          pt.name
        )}</name></wpt>`
    )
    .join("\n");

  return `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="Tout pres dans la Somme - WalkGenerator" xmlns="http://www.topografix.com/GPX/1/1">
  <metadata>
    <name>${escapeXml(idea.title)}</name>
    <desc>${escapeXml(idea.summary)}</desc>
  </metadata>
${wpts}
  <trk>
    <name>${escapeXml(idea.title)}</name>
    <type>${idea.mode === "velo" ? "cycling" : "walking"}</type>
    <trkseg>
${trkpts}
    </trkseg>
  </trk>
</gpx>`;
}

function triggerGpxDownload(xmlContent: string, filename: string) {
  const blob = new Blob([xmlContent], { type: "application/gpx+xml;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function extractCircuitDistanceKm(item: LieuOuBalade): number | null {
  const ext = item as BaladeJsonExtension;
  if (
    typeof ext.distanceKm === "number" &&
    Number.isFinite(ext.distanceKm) &&
    ext.distanceKm > 0
  ) {
    return ext.distanceKm;
  }
  if (
    typeof ext.distance_km === "number" &&
    Number.isFinite(ext.distance_km) &&
    ext.distance_km > 0
  ) {
    return ext.distance_km;
  }
  if (
    typeof ext.distance === "number" &&
    Number.isFinite(ext.distance) &&
    ext.distance > 0
  ) {
    return ext.distance;
  }

  const rawText = `${ext.distance || ""} ${ext.longueur || ""} ${getItemTitle(item)} ${
    item.description || ""
  }`;
  const match = rawText.match(/(\d+(?:[.,]\d+)?)\s*km\b/i);
  if (match) {
    const parsed = parseFloat(match[1].replace(",", "."));
    if (!Number.isNaN(parsed) && parsed > 0 && parsed < 250) {
      return parsed;
    }
  }
  return null;
}

function isPrebuiltCircuit(item: LieuOuBalade): boolean {
  const ext = item as BaladeJsonExtension;
  if (ext.type === "balade" && extractCircuitDistanceKm(item) !== null) {
    return true;
  }
  if (typeof ext.gpx === "string" && ext.gpx.trim().length > 0) {
    return true;
  }
  const cat = normalizeStr(item.categorie || "");
  return (
    cat.includes("itineraire") ||
    cat.includes("sentier") ||
    cat.includes("randonnee") ||
    cat.includes("voie verte") ||
    cat.includes("veloroute") ||
    cat.includes("boucle")
  );
}

function getEffectiveModes(item: LieuOuBalade): ModePratique[] {
  if (Array.isArray(item.modes) && item.modes.length > 0) {
    return item.modes;
  }
  if (item.pratique === "mixte") return ["pedestre", "velo"];
  if (item.pratique === "velo") return ["velo"];
  if (item.pratique === "autre") return [];
  const cat = normalizeStr(item.categorie || "");
  if (
    cat.includes("velo") ||
    cat.includes("vtt") ||
    cat.includes("voie verte")
  ) {
    return ["velo"];
  }
  if (cat.includes("nautique") || cat.includes("eau")) {
    return [];
  }
  return ["pedestre"];
}

function computeLoopKm(
  startLat: number,
  startLon: number,
  stops: LieuOuBalade[],
  sinuosity: number
): number {
  if (stops.length === 0) return 0;
  let legSum = haversineKm(startLat, startLon, stops[0].lat, stops[0].lon);
  for (let i = 1; i < stops.length; i++) {
    legSum += haversineKm(
      stops[i - 1].lat,
      stops[i - 1].lon,
      stops[i].lat,
      stops[i].lon
    );
  }
  legSum += haversineKm(
    stops[stops.length - 1].lat,
    stops[stops.length - 1].lon,
    startLat,
    startLon
  );
  return Math.round(legSum * sinuosity * 10) / 10;
}

export default function WalkGenerator({
  items: propItems,
  communes = [],
  defaultCommune = "",
  dataUrl = DEFAULT_DATA_URL,
}: WalkGeneratorProps) {
  const [fetchedItems, setFetchedItems] = useState<LieuOuBalade[]>([]);
  const [dataLoading, setDataLoading] = useState<boolean>(false);
  const [dataError, setDataError] = useState<string | null>(null);

  useEffect(() => {
    if (Array.isArray(propItems) && propItems.length > 0) {
      return;
    }

    const controller = new AbortController();

    async function loadJsonData() {
      try {
        setDataLoading(true);
        setDataError(null);
        const response = await fetch(dataUrl, { signal: controller.signal });
        if (!response.ok) {
          throw new Error(`HTTP ${response.status}`);
        }
        const payload: unknown = await response.json();
        setFetchedItems(extractJsonItems(payload));
      } catch (err) {
        if ((err as Error).name !== "AbortError") {
          setDataError((err as Error).message || "Erreur de chargement du JSON");
        }
      } finally {
        setDataLoading(false);
      }
    }

    loadJsonData();
    return () => controller.abort();
  }, [propItems, dataUrl]);

  const items = useMemo(() => {
    if (Array.isArray(propItems) && propItems.length > 0) {
      return propItems;
    }
    return fetchedItems;
  }, [propItems, fetchedItems]);

  const availableCommunes = useMemo(() => {
    if (communes.length > 0) return communes;
    return Array.from(
      new Set(
        items
          .map((it) => it.commune)
          .filter((c): c is string => Boolean(c && c !== "Somme"))
      )
    ).sort((a, b) => a.localeCompare(b, "fr"));
  }, [items, communes]);

  const initialCommune = useMemo(() => {
    if (defaultCommune) return defaultCommune;
    const amiensMatch = availableCommunes.find((c) =>
      normalizeStr(c).startsWith("amiens")
    );
    return amiensMatch || availableCommunes[0] || "";
  }, [defaultCommune, availableCommunes]);

  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<ModePratique>("pedestre");
  const [origin, setOrigin] = useState(initialCommune);
  const [gpsCoords, setGpsCoords] = useState<{ lat: number; lon: number } | null>(
    null
  );
  const [geoLoading, setGeoLoading] = useState(false);
  const [geoError, setGeoError] = useState<string | null>(null);

  const [durationId, setDurationId] = useState<DurationPresetId>("60");
  const [distanceId, setDistanceId] = useState<DistancePresetId>("any");
  const [difficultyId, setDifficultyId] = useState<DifficultyLevelId>("all");
  const [ambianceId, setAmbianceId] =
    useState<(typeof AMBIANCES)[number]["id"]>("all");
  const [seed, setSeed] = useState(0);

  const [gpxDownloading, setGpxDownloading] = useState(false);
  const [shareStatus, setShareStatus] = useState<"idle" | "copied" | "shared">(
    "idle"
  );

  useEffect(() => {
    if (!defaultCommune && !gpsCoords && initialCommune) {
      setOrigin((prev) => (!prev ? initialCommune : prev));
    }
  }, [defaultCommune, gpsCoords, initialCommune]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const triggerParam = params.get("generer-idee");
    if (triggerParam === "1" || triggerParam === "true") {
      setOpen(true);
      setSeed((s) => s + 1);
      params.delete("generer-idee");
      const nextQuery = params.toString();
      const cleanUrl = `${window.location.pathname}${
        nextQuery ? `?${nextQuery}` : ""
      }${window.location.hash}`;
      window.history.replaceState({}, "", cleanUrl);
    }
  }, []);

  useEffect(() => {
    if (shareStatus === "idle") return;
    const timer = setTimeout(() => setShareStatus("idle"), 2500);
    return () => clearTimeout(timer);
  }, [shareStatus]);

  function handleLocateMe() {
    setGeoError(null);
    if (typeof window === "undefined" || !("geolocation" in navigator)) {
      setGeoError("Géolocalisation non disponible sur ce navigateur.");
      return;
    }
    setGeoLoading(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGeoLoading(false);
        const { latitude, longitude } = pos.coords;
        setGpsCoords({ lat: latitude, lon: longitude });

        let nearestCommune = "";
        let minDist = Infinity;
        for (const it of items) {
          if (typeof it.lat !== "number" || typeof it.lon !== "number") continue;
          const d = haversineKm(latitude, longitude, it.lat, it.lon);
          if (d < minDist && it.commune) {
            minDist = d;
            nearestCommune = it.commune;
          }
        }
        setOrigin(
          nearestCommune
            ? `Ma position (${nearestCommune})`
            : "Ma position actuelle"
        );
      },
      () => {
        setGeoLoading(false);
        setGeoError(
          "Impossible de récupérer ta position. Choisis une commune ci-contre."
        );
      },
      { enableHighAccuracy: false, timeout: 12000 }
    );
  }

  const durationPresets = DURATION_PRESETS[mode];
  const distancePresets = DISTANCE_PRESETS[mode];

  function handleDurationChange(nextDurationId: DurationPresetId) {
    setDurationId(nextDurationId);
  }

  function handleDistanceChange(nextDistanceId: DistancePresetId) {
    setDistanceId(nextDistanceId);
  }

  const activeDurationIdx = Math.max(
    0,
    durationPresets.findIndex((d) => d.id === durationId)
  );
  const activeDistanceIdx = Math.max(
    0,
    distancePresets.findIndex((d) => d.id === distanceId)
  );
  const activeDifficultyIdx = Math.max(
    0,
    DIFFICULTY_PRESETS.findIndex((d) => d.id === difficultyId)
  );

  const activeDurationPreset =
    durationPresets[activeDurationIdx] ?? durationPresets[1];
  const activeDistancePreset =
    distancePresets[activeDistanceIdx] ?? distancePresets[0];
  const activeDifficultyPreset =
    DIFFICULTY_PRESETS[activeDifficultyIdx] ?? DIFFICULTY_PRESETS[0];

  const durationPct =
    durationPresets.length > 1
      ? (activeDurationIdx / (durationPresets.length - 1)) * 100
      : 0;
  const distancePct =
    distancePresets.length > 1
      ? (activeDistanceIdx / (distancePresets.length - 1)) * 100
      : 0;
  const difficultyPct =
    DIFFICULTY_PRESETS.length > 1
      ? (activeDifficultyIdx / (DIFFICULTY_PRESETS.length - 1)) * 100
      : 0;

  const currentIdea = useMemo<WalkIdea>(() => {
    const durPreset = activeDurationPreset;
    const distPreset = activeDistancePreset;
    const amb = AMBIANCES.find((a) => a.id === ambianceId) ?? AMBIANCES[0];

    const paceKmh =
      mode === "velo"
        ? ambianceId === "itineraire"
          ? 22.0
          : 20.5
        : ambianceId === "itineraire"
        ? 4.2
        : 3.8;

    const sinuosity = mode === "velo" ? 1.22 : 1.2;

    const maxAllowedMinutes = Math.round(durPreset.minutes * 1.15);
    const maxTimeDrivenKm =
      Math.round(((durPreset.minutes / 60) * paceKmh * 0.9) * 10) / 10;

    // Si une distance est choisie, elle fixe le budget cible, tout en restant bornée par la durée choisie
    const timeCappedTargetKm =
      distPreset.km !== null
        ? Math.min(distPreset.km, Math.max(maxTimeDrivenKm, distPreset.km * 0.8))
        : maxTimeDrivenKm;

    const effectiveBudgetKm =
      distPreset.km !== null ? timeCappedTargetKm : maxTimeDrivenKm;

    const hardMaxKm =
      distPreset.maxKm !== null
        ? Math.min(
            Math.max(distPreset.maxKm * 1.1, effectiveBudgetKm),
            Math.max(maxTimeDrivenKm * 1.25, distPreset.maxKm * 1.1)
          )
        : Math.max(maxTimeDrivenKm * 1.15, 2);

    const maxRoundTripBirdKm = Math.max(0.4, hardMaxKm / (2.0 * sinuosity));
    const maxBirdRadiusKm = Math.max(
      0.5,
      Math.min(mode === "velo" ? 28 : 12, maxRoundTripBirdKm)
    );

    const validGeoItems = items.filter(
      (it) => typeof it.lat === "number" && typeof it.lon === "number"
    );

    let startLat: number | null = gpsCoords?.lat ?? null;
    let startLon: number | null = gpsCoords?.lon ?? null;

    if (startLat === null || startLon === null) {
      const normOrigin = normalizeStr(origin);
      const matchingItems = normOrigin
        ? validGeoItems.filter((it) =>
            normalizeStr(it.commune || "").includes(normOrigin)
          )
        : [];
      if (matchingItems.length > 0) {
        startLat =
          matchingItems.reduce((acc, it) => acc + it.lat, 0) /
          matchingItems.length;
        startLon =
          matchingItems.reduce((acc, it) => acc + it.lon, 0) /
          matchingItems.length;
      } else if (validGeoItems.length > 0) {
        const amiensItem = validGeoItems.find((it) =>
          normalizeStr(it.commune || "").includes("amiens")
        );
        startLat = amiensItem ? amiensItem.lat : validGeoItems[0].lat;
        startLon = amiensItem ? amiensItem.lon : validGeoItems[0].lon;
      }
    }

    const preferredModeItems = validGeoItems.filter((it) =>
      getEffectiveModes(it).includes(mode)
    );
    const fallbackModeItems = validGeoItems.filter(
      (it) => !getEffectiveModes(it).includes(mode)
    );

    const isItemWithinBudget = (
      it: LieuOuBalade,
      distFromStart: number,
      intrinsicKm: number | null
    ): boolean => {
      const totalApproxKm =
        intrinsicKm !== null && intrinsicKm > 0
          ? intrinsicKm + distFromStart * 2 * sinuosity
          : distFromStart * 2 * sinuosity;

      if (totalApproxKm > hardMaxKm) return false;

      const estMoveMin = Math.round((totalApproxKm / paceKmh) * 60) + 5;
      if (estMoveMin > maxAllowedMinutes) return false;

      return true;
    };

    const buildScoredList = (
      poolItems: LieuOuBalade[],
      matchesModeDirectly: boolean,
      strictBudgetOnly: boolean
    ) =>
      poolItems
        .filter((it) => {
          const distFromStart =
            startLat !== null && startLon !== null
              ? haversineKm(startLat, startLon, it.lat, it.lon)
              : 0;
          const intrinsicKm = isPrebuiltCircuit(it)
            ? extractCircuitDistanceKm(it)
            : null;

          if (strictBudgetOnly) {
            return isItemWithinBudget(it, distFromStart, intrinsicKm);
          }

          const relaxedMaxKm = Math.max(hardMaxKm * 1.4, 3);
          const totalApproxKm =
            intrinsicKm !== null && intrinsicKm > 0
              ? intrinsicKm + distFromStart * 2 * sinuosity
              : distFromStart * 2 * sinuosity;
          return totalApproxKm <= relaxedMaxKm;
        })
        .map((it) => {
          const distFromStart =
            startLat !== null && startLon !== null
              ? haversineKm(startLat, startLon, it.lat, it.lon)
              : 0;
          const intrinsicKm = isPrebuiltCircuit(it)
            ? extractCircuitDistanceKm(it)
            : null;
          const label = getItemTitle(it);
          const normCat = normalizeStr(it.categorie || "");
          const normTitleAndCat = normalizeStr(
            `${it.categorie || ""} ${label}`
          );
          const normFullText = normalizeStr(
            `${it.categorie || ""} ${label} ${it.description || ""}`
          );

          const isExcludedByCategory =
            amb.excludeCategoryKeywords.length > 0 &&
            amb.excludeCategoryKeywords.some((ex) =>
              normCat.includes(normalizeStr(ex))
            );

          const matchesAmbiance =
            amb.keywords.length === 0 ||
            (!isExcludedByCategory &&
              (amb.keywords.some((kw) =>
                normTitleAndCat.includes(normalizeStr(kw))
              ) ||
                amb.keywords.some((kw) =>
                  normFullText.includes(normalizeStr(kw))
                )));

          const itemDifficulty = getItemDifficultyLevel(it, mode);
          const matchesDifficulty =
            difficultyId === "all" || itemDifficulty === difficultyId;

          return {
            item: it,
            distFromStart,
            intrinsicKm,
            matchesModeDirectly,
            matchesAmbiance,
            matchesDifficulty,
          };
        })
        .sort((a, b) => {
          if (a.matchesDifficulty !== b.matchesDifficulty) {
            return a.matchesDifficulty ? -1 : 1;
          }
          if (a.matchesAmbiance !== b.matchesAmbiance) {
            return a.matchesAmbiance ? -1 : 1;
          }
          return a.distFromStart - b.distFromStart;
        });

    let allModeCandidates = buildScoredList(preferredModeItems, true, true);
    if (allModeCandidates.length < 4) {
      const extraCandidates = buildScoredList(fallbackModeItems, false, true);
      allModeCandidates = [...allModeCandidates, ...extraCandidates];
    }
    if (allModeCandidates.length === 0) {
      allModeCandidates = buildScoredList(preferredModeItems, true, false);
    }

    const difficultyFiltered =
      difficultyId === "all"
        ? allModeCandidates
        : allModeCandidates.filter((entry) => entry.matchesDifficulty);

    // On n'impose le repli hors-difficulté que si aucune fiche du niveau demandé n'existe du tout
    const difficultyPool =
      difficultyFiltered.length > 0 ? difficultyFiltered : allModeCandidates;

    const ambianceFiltered =
      amb.id === "all"
        ? difficultyPool
        : difficultyPool.filter((entry) => entry.matchesAmbiance);

    const baseCandidates =
      ambianceFiltered.length > 0 ? ambianceFiltered : difficultyPool;

    const searchRadiusKm = Math.max(0.8, maxBirdRadiusKm * 1.25);

    let reachablePool = baseCandidates.filter(
      (entry) => entry.distFromStart <= searchRadiusKm
    );

    if (reachablePool.length === 0 && baseCandidates.length > 0) {
      reachablePool = [...baseCandidates]
        .sort((a, b) => a.distFromStart - b.distFromStart)
        .slice(0, 12);
    }

    const cleanOrigin = origin.trim() || initialCommune || "Départ";

    const matchesDistancePreset = (kmValue: number): boolean => {
      if (distPreset.id === "any" || distPreset.km === null) return true;
      const minBound =
        distPreset.id === "short"
          ? 0
          : distPreset.id === "medium"
          ? mode === "velo"
            ? 10
            : 3
          : distPreset.id === "long"
          ? mode === "velo"
            ? 20
            : 6
          : distPreset.id === "d10_20"
          ? 10
          : 20;
      const maxBound = distPreset.maxKm ?? Infinity;
      return kmValue >= minBound * 0.8 && kmValue <= maxBound * 1.15;
    };

    const prebuiltCircuitsInPool = reachablePool.filter(
      (entry) => entry.intrinsicKm !== null && entry.intrinsicKm > 0
    );

    const matchingCircuits = prebuiltCircuitsInPool.filter((entry) => {
      const cKm = entry.intrinsicKm ?? 0;
      const approxTotalKm = cKm + entry.distFromStart * 2 * sinuosity;
      if (approxTotalKm > hardMaxKm) return false;

      const fitsDistance =
        matchesDistancePreset(cKm) || matchesDistancePreset(approxTotalKm);
      const estMoveMin = Math.round((approxTotalKm / paceKmh) * 60) + 5;
      const fitsTime = estMoveMin <= maxAllowedMinutes;

      if (!fitsDistance || !fitsTime) return false;

      if (difficultyId !== "all") {
        return getItemDifficultyLevel(entry.item, mode) === difficultyId;
      }

      return true;
    });

    const circuitCandidates =
      matchingCircuits.length > 0
        ? matchingCircuits
        : difficultyId === "all"
        ? prebuiltCircuitsInPool.filter((entry) => {
            const cKm = entry.intrinsicKm ?? 0;
            const approxTotalKm = cKm + entry.distFromStart * 2 * sinuosity;
            return (
              approxTotalKm <= hardMaxKm &&
              Math.round((approxTotalKm / paceKmh) * 60) + 5 <= maxAllowedMinutes
            );
          })
        : [];

    const strideSeed = seed * 11 + (mode === "velo" ? 5 : 3);
    const preferPrebuiltCircuit =
      circuitCandidates.length > 0 &&
      (amb.id === "itineraire" || seed % 2 === 1);

    const selectedPrebuiltCircuit = preferPrebuiltCircuit
      ? circuitCandidates[strideSeed % circuitCandidates.length]
      : null;

    if (selectedPrebuiltCircuit && selectedPrebuiltCircuit.intrinsicKm !== null) {
      const circuitItem = selectedPrebuiltCircuit.item as BaladeJsonExtension;
      const circuitKm =
        Math.round(selectedPrebuiltCircuit.intrinsicKm * 10) / 10;
      const circuitTitle = getItemTitle(circuitItem);
      const circuitStartCommune = circuitItem.commune || cleanOrigin;
      const legs: RouteLegDetail[] = [];

      const approachBirdKm = selectedPrebuiltCircuit.distFromStart;
      const needsApproach = approachBirdKm > 0.8;

      if (needsApproach) {
        const approachKm = Math.max(
          0.3,
          Math.round(approachBirdKm * sinuosity * 10) / 10
        );
        const approachMin = Math.max(
          2,
          Math.round((approachKm / paceKmh) * 60)
        );
        legs.push({
          id: `leg-approach-${circuitItem.id || circuitTitle}`,
          label: "Rejoindre le départ de la boucle",
          fromLabel: cleanOrigin,
          toLabel: `${circuitTitle} (${circuitStartCommune})`,
          distanceKm: approachKm,
          durationMinutes: approachMin,
          kind: "approach",
          toLat: circuitItem.lat,
          toLon: circuitItem.lon,
        });
      }

      const circuitMinutes = Math.max(
        5,
        Math.round((circuitKm / paceKmh) * 60)
      );
      legs.push({
        id: `leg-circuit-${circuitItem.id || circuitTitle}`,
        label: "Parcours de la boucle",
        fromLabel: circuitStartCommune,
        toLabel: circuitTitle,
        distanceKm: circuitKm,
        durationMinutes: circuitMinutes,
        kind: "circuit",
        isCircuitDistance: true,
        traceApproximatif: Boolean(circuitItem.traceApproximatif),
        toLat: circuitItem.lat,
        toLon: circuitItem.lon,
      });

      if (needsApproach) {
        const returnKm = Math.max(
          0.3,
          Math.round(approachBirdKm * sinuosity * 10) / 10
        );
        const returnMin = Math.max(2, Math.round((returnKm / paceKmh) * 60));
        legs.push({
          id: `leg-return-${circuitItem.id || circuitTitle}`,
          label: "Retour au point de départ",
          fromLabel: circuitStartCommune,
          toLabel: cleanOrigin,
          distanceKm: returnKm,
          durationMinutes: returnMin,
          kind: "return",
          toLat: startLat ?? undefined,
          toLon: startLon ?? undefined,
        });
      }

      const totalKm =
        Math.round(legs.reduce((sum, l) => sum + l.distanceKm, 0) * 10) / 10;
      const moveMinutes = legs.reduce((sum, l) => sum + l.durationMinutes, 0);
      const pauseMinutes = Math.min(
        15,
        Math.max(5, Math.round(moveMinutes * 0.1))
      );
      const rawCircuitTotalMin = moveMinutes + pauseMinutes;
      const totalMinutes = Math.min(maxAllowedMinutes, rawCircuitTotalMin);
      const travelMode = mode === "velo" ? "bicycling" : "walking";
      const mapsUrl = `https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(
        gpsCoords ? `${gpsCoords.lat},${gpsCoords.lon}` : `${cleanOrigin}, France`
      )}&destination=${encodeURIComponent(
        `${circuitItem.lat},${circuitItem.lon}`
      )}&travelmode=${travelMode}`;

      const diffEval = evaluateRouteDifficulty({
        mode,
        stops: [circuitItem],
        totalDistanceKm: totalKm,
        isCircuit: true,
      });

      const approxNote = circuitItem.traceApproximatif
        ? " (tracé indicatif)"
        : "";
      const summary = `${circuitTitle} — boucle de ${circuitKm
        .toString()
        .replace(".", ",")} km${approxNote} au départ de ${circuitStartCommune}${
        needsApproach
          ? ` (${totalKm
              .toString()
              .replace(".", ",")} km aller-retour inclus depuis ${cleanOrigin})`
          : ""
      }, soit environ ${formatDurationLabel(totalMinutes).replace(
        /^~/,
        ""
      )} (dont ${moveMinutes} min de déplacement effectif).`;

      return {
        id: `walk-circuit-${circuitItem.id || circuitTitle}-${seed}`,
        mode,
        title: circuitTitle,
        startLabel: cleanOrigin,
        distanceKm: totalKm,
        durationMinutes: totalMinutes,
        difficultyId: diffEval.difficultyId,
        difficultyLabel: diffEval.difficultyLabel,
        elevationGainM: diffEval.elevationGainM,
        difficultyReason: diffEval.difficultyReason,
        loopType: "Boucle",
        ambiance: amb.label,
        summary,
        stops: [circuitItem],
        legs,
        mapsUrl,
        gpxUrl: typeof circuitItem.gpx === "string" ? circuitItem.gpx : undefined,
        startLat,
        startLon,
      };
    }

    const desiredStopsCount = Math.min(
      reachablePool.length,
      Math.max(2, durPreset.targetStops)
    );

    const minTargetKm =
      distPreset.km !== null
        ? Math.min(
            effectiveBudgetKm,
            Math.round(effectiveBudgetKm * 0.7 * 10) / 10
          )
        : Math.round(effectiveBudgetKm * 0.5 * 10) / 10;

    // On ne garde comme première étape que des points dont l'aller-retour minimal reste dans le budget
    const eligibleFirstEntries =
      startLat !== null && startLon !== null
        ? reachablePool.filter((entry) => {
            const singleStopLoopKm = computeLoopKm(
              startLat,
              startLon,
              [entry.item],
              sinuosity
            );
            const singleStopEstMin =
              Math.round((singleStopLoopKm / paceKmh) * 60) + 5;
            return (
              singleStopLoopKm <= hardMaxKm &&
              singleStopEstMin <= maxAllowedMinutes
            );
          })
        : [];

    const firstPool =
      eligibleFirstEntries.length > 0 ? eligibleFirstEntries : reachablePool;

    const pickedStops: LieuOuBalade[] = [];
    if (firstPool.length > 0 && startLat !== null && startLon !== null) {
      const startIdx = (seed * 13 + 4) % firstPool.length;
      const firstStop = firstPool[startIdx].item;
      pickedStops.push(firstStop);

      const usedTitles = new Set<string>([getItemTitle(firstStop)]);

      while (pickedStops.length < desiredStopsCount) {
        const lastStop = pickedStops[pickedStops.length - 1];

        let bestNext: LieuOuBalade | null = null;
        let bestScore = Infinity;

        for (let i = 0; i < reachablePool.length; i++) {
          const cand = reachablePool[(i + seed * 7) % reachablePool.length];
          const candTitle = getItemTitle(cand.item);
          if (usedTitles.has(candTitle)) continue;

          const trialStops = [...pickedStops, cand.item];
          const trialLoopKm = computeLoopKm(
            startLat,
            startLon,
            trialStops,
            sinuosity
          );
          const trialMoveMin = Math.round((trialLoopKm / paceKmh) * 60);
          const trialEstimatedMin = trialMoveMin + trialStops.length * 5;

          if (trialLoopKm > hardMaxKm) continue;
          if (trialEstimatedMin > maxAllowedMinutes) continue;

          if (difficultyId !== "all") {
            const evalDiff = evaluateRouteDifficulty({
              mode,
              stops: trialStops,
              totalDistanceKm: trialLoopKm,
              isCircuit: false,
            });
            if (evalDiff.difficultyId !== difficultyId) continue;
          }

          const legDist = haversineKm(
            lastStop.lat,
            lastStop.lon,
            cand.item.lat,
            cand.item.lon
          );

          const progressRatio = trialStops.length / desiredStopsCount;
          const expectedKmAtStep = effectiveBudgetKm * progressRatio;
          const distanceGap = Math.abs(trialLoopKm - expectedKmAtStep);

          const score = distanceGap * 0.6 + legDist * 0.7;
          if (score < bestScore) {
            bestScore = score;
            bestNext = cand.item;
          }
        }

        if (!bestNext) break;
        pickedStops.push(bestNext);
        usedTitles.add(getItemTitle(bestNext));
      }
    }

    const legs: RouteLegDetail[] = [];

    if (pickedStops.length > 0 && startLat !== null && startLon !== null) {
      let prevLat = startLat;
      let prevLon = startLon;
      let prevLabel = cleanOrigin;

      pickedStops.forEach((stop, idx) => {
        const stopTitle = getItemTitle(stop);
        const legBirdKm = haversineKm(prevLat, prevLon, stop.lat, stop.lon);
        const legKm = Math.max(0.2, Math.round(legBirdKm * sinuosity * 10) / 10);
        const legMin = Math.max(2, Math.round((legKm / paceKmh) * 60));

        legs.push({
          id: `leg-${idx}-${stopTitle}`,
          label:
            idx === 0 ? `Trajet vers l'étape 1` : `Tronçon vers l'étape ${idx + 1}`,
          fromLabel: prevLabel,
          toLabel: stopTitle,
          distanceKm: legKm,
          durationMinutes: legMin,
          kind: idx === 0 ? "approach" : "stop",
          toLat: stop.lat,
          toLon: stop.lon,
        });

        prevLat = stop.lat;
        prevLon = stop.lon;
        prevLabel = stopTitle;
      });

      const returnBirdKm = haversineKm(prevLat, prevLon, startLat, startLon);
      const returnKm = Math.max(
        0.2,
        Math.round(returnBirdKm * sinuosity * 10) / 10
      );
      const returnMin = Math.max(2, Math.round((returnKm / paceKmh) * 60));

      legs.push({
        id: "leg-return",
        label: "Retour au point de départ",
        fromLabel: prevLabel,
        toLabel: cleanOrigin,
        distanceKm: returnKm,
        durationMinutes: returnMin,
        kind: "return",
        toLat: startLat,
        toLon: startLon,
      });
    }

    const legsTotalKm =
      Math.round(legs.reduce((sum, l) => sum + l.distanceKm, 0) * 10) / 10;

    let routeKm: number = effectiveBudgetKm;
    if (legs.length > 0) {
      routeKm = Math.max(
        0.5,
        legsTotalKm,
        distPreset.km !== null ? Math.min(minTargetKm, legsTotalKm) : 0
      );
    }

    const legsTravelMinutes = legs.reduce((sum, l) => sum + l.durationMinutes, 0);
    const travelMinutes =
      legs.length > 0
        ? legsTravelMinutes
        : Math.round((routeKm / paceKmh) * 60);

    const stopPauseMinutes = pickedStops.length > 0 ? pickedStops.length * 5 : 0;
    const rawTotalMinutes = Math.max(5, travelMinutes + stopPauseMinutes);
    const computedMinutes = Math.min(maxAllowedMinutes, rawTotalMinutes);

    const loopType: "Boucle" | "Aller-retour" =
      pickedStops.length <= 1 ? "Aller-retour" : "Boucle";

    const diffEval = evaluateRouteDifficulty({
      mode,
      stops: pickedStops,
      totalDistanceKm: routeKm,
      isCircuit: false,
    });

    const firstTitle = pickedStops[0] ? getItemTitle(pickedStops[0]) : "";
    const secondTitle = pickedStops[1] ? getItemTitle(pickedStops[1]) : "";
    const extraCount = pickedStops.length > 2 ? pickedStops.length - 2 : 0;

    const modePrefix =
      mode === "velo"
        ? loopType === "Boucle"
          ? "Boucle vélo"
          : "Sortie vélo"
        : loopType === "Boucle"
        ? "Boucle pédestre"
        : "Balade pédestre";
    const title =
      pickedStops.length > 0
        ? `${modePrefix} : ${firstTitle}${
            secondTitle ? ` & ${secondTitle}` : ""
          }${
            extraCount > 0
              ? ` (+${extraCount} étape${extraCount > 1 ? "s" : ""})`
              : ""
          }`
        : `${amb.label} ${
            mode === "velo" ? "à vélo" : "à pied"
          } autour de ${cleanOrigin}`;

    const travelMode = mode === "velo" ? "bicycling" : "walking";
    let mapsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
      `${mode === "velo" ? "itinéraire vélo" : "balade à pied"} ${cleanOrigin}`
    )}`;

    if (pickedStops.length > 0) {
      const formatStopQuery = (stop: LieuOuBalade) => {
        const stopName = getItemTitle(stop);
        const stopCommune = stop.commune ? `, ${stop.commune}` : "";
        return `${stopName}${stopCommune}`;
      };

      const startQuery = gpsCoords
        ? `${gpsCoords.lat},${gpsCoords.lon}`
        : cleanOrigin.toLowerCase().includes("france")
        ? cleanOrigin
        : `${cleanOrigin}, France`;

      const originParam = encodeURIComponent(startQuery);
      const destinationParam =
        loopType === "Boucle"
          ? encodeURIComponent(startQuery)
          : encodeURIComponent(
              formatStopQuery(pickedStops[pickedStops.length - 1])
            );

      const waypointsList =
        loopType === "Boucle" ? pickedStops : pickedStops.slice(0, -1);
      const waypointsParam =
        waypointsList.length > 0
          ? `&waypoints=${waypointsList
              .map((s) => encodeURIComponent(formatStopQuery(s)))
              .join("%7C")}`
          : "";

      mapsUrl = `https://www.google.com/maps/dir/?api=1&origin=${originParam}&destination=${destinationParam}${waypointsParam}&travelmode=${travelMode}`;
    }

    const modeAdj = mode === "velo" ? "à vélo" : "pédestre";
    const durationText = formatDurationLabel(computedMinutes);
    const summary =
      pickedStops.length > 0
        ? `${loopType} ${modeAdj} complète (départ et retour à ${cleanOrigin}) d'environ ${durationText.replace(
            /^~/,
            ""
          )} (${routeKm
            .toString()
            .replace(
              ".",
              ","
            )} km au total, dont ${travelMinutes} min de déplacement effectif), reliant ${
            pickedStops.length
          } étape${pickedStops.length > 1 ? "s" : ""} accessible${
            pickedStops.length > 1 ? "s" : ""
          }. ${amb.hint}`
        : `${loopType} ${modeAdj} d'environ ${durationText.replace(
            /^~/,
            ""
          )} (${routeKm
            .toString()
            .replace(".", ",")} km) autour de ${cleanOrigin}. ${amb.hint}`;

    return {
      id: `walk-${mode}-${cleanOrigin}-${durationId}-${distanceId}-${difficultyId}-${ambianceId}-${seed}`,
      mode,
      title,
      startLabel: cleanOrigin,
      distanceKm: routeKm,
      durationMinutes: computedMinutes,
      difficultyId: diffEval.difficultyId,
      difficultyLabel: diffEval.difficultyLabel,
      elevationGainM: diffEval.elevationGainM,
      difficultyReason: diffEval.difficultyReason,
      loopType,
      ambiance: amb.label,
      summary,
      stops: pickedStops,
      legs,
      mapsUrl,
      startLat,
      startLon,
    };
  }, [
    items,
    mode,
    origin,
    initialCommune,
    gpsCoords,
    durationId,
    distanceId,
    difficultyId,
    ambianceId,
    seed,
    activeDurationPreset,
    activeDistancePreset,
  ]);

  async function handleDownloadGpx() {
    setGpxDownloading(true);
    const safeSlug =
      normalizeStr(currentIdea.title)
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "") || "balade-somme";
    const filename = `${safeSlug}.gpx`;

    try {
      if (currentIdea.gpxUrl) {
        const res = await fetch(currentIdea.gpxUrl);
        if (res.ok) {
          const text = await res.text();
          if (text.includes("<gpx")) {
            triggerGpxDownload(text, filename);
            return;
          }
        }
      }
      const generatedXml = buildGpxXml(currentIdea);
      triggerGpxDownload(generatedXml, filename);
    } catch {
      const generatedXml = buildGpxXml(currentIdea);
      triggerGpxDownload(generatedXml, filename);
    } finally {
      setGpxDownloading(false);
    }
  }

  async function handleShareIdea() {
    const shareUrl =
      typeof window !== "undefined" ? window.location.href : "https://toutpres.org";
    const shareText = `${currentIdea.title} (${currentIdea.difficultyLabel} • ${formatDurationLabel(
      currentIdea.durationMinutes
    ).replace(/^~/, "")} • ${currentIdea.distanceKm
      .toString()
      .replace(".", ",")} km) — ${currentIdea.summary}`;

    if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
      try {
        await navigator.share({
          title: currentIdea.title,
          text: shareText,
          url: shareUrl,
        });
        setShareStatus("shared");
        return;
      } catch (err) {
        if ((err as Error)?.name === "AbortError") return;
      }
    }

    try {
      if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(`${currentIdea.title} — ${shareUrl}`);
        setShareStatus("copied");
      }
    } catch {
      setShareStatus("idle");
    }
  }

  return (
    <div className="space-y-4">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className="min-h-12 inline-flex items-center justify-center gap-2 px-5 py-3 rounded-control bg-primary text-white font-display font-bold text-small shadow-card hover:brightness-110 transition cursor-pointer"
      >
        <Lightbulb className="w-4 h-4 shrink-0" aria-hidden />
        <span>Générer une idée de balade</span>
      </button>

      {open && (
        <section
          aria-label="Générateur d'idée de balade"
          className="rounded-card bg-surface border border-balades/40 p-4 sm:p-6 shadow-card space-y-5"
        >
          <div className="flex items-start justify-between gap-3 flex-wrap">
            <div>
              <h2 className="font-display text-h2 font-extrabold text-ink flex items-center gap-2">
                <Compass className="w-5 h-5 text-balades shrink-0" aria-hidden />
                <span>Composer une balade sur mesure</span>
              </h2>
              <p className="text-small text-ink-soft mt-1">
                Choisis ton mode de déplacement, ton départ, ton temps, ta distance et ton niveau : chaque critère agit indépendamment.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="min-h-11 px-3.5 py-2 rounded-control bg-sable border border-line text-small font-display font-bold text-ink hover:bg-balades-tint/60 transition cursor-pointer"
            >
              Fermer
            </button>
          </div>

          {dataLoading && (
            <p className="text-small text-ink-soft">
              Chargement des itinéraires et dénivelés depuis {dataUrl}…
            </p>
          )}
          {dataError && (
            <p className="text-small font-semibold text-danger">
              Impossible de charger {dataUrl} : {dataError}
            </p>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-end">
            <div className="space-y-1.5">
              <span className="text-small font-display font-bold text-ink">
                Mode de déplacement
              </span>
              <div className="flex flex-wrap gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setMode("pedestre");
                    setDistanceId("any");
                  }}
                  aria-pressed={mode === "pedestre"}
                  className={`min-h-12 inline-flex items-center gap-2 px-4 py-2.5 rounded-control text-small font-display font-bold transition cursor-pointer ${
                    mode === "pedestre"
                      ? "bg-primary text-white shadow-card"
                      : "bg-sable text-ink border border-line hover:bg-balades-tint/50"
                  }`}
                >
                  <Footprints className="w-4 h-4 shrink-0" aria-hidden />
                  <span>À pied</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setMode("velo");
                    setDistanceId("any");
                  }}
                  aria-pressed={mode === "velo"}
                  className={`min-h-12 inline-flex items-center gap-2 px-4 py-2.5 rounded-control text-small font-display font-bold transition cursor-pointer ${
                    mode === "velo"
                      ? "bg-amber text-ink shadow-card"
                      : "bg-sable text-ink border border-line hover:bg-amber-tint"
                  }`}
                >
                  <Bike className="w-4 h-4 shrink-0" aria-hidden />
                  <span>À vélo</span>
                </button>
              </div>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="walk-origin-input"
                className="text-small font-display font-bold text-ink flex items-center gap-1.5"
              >
                <MapPin className="w-4 h-4 text-primary shrink-0" aria-hidden />
                <span>Point de départ</span>
              </label>
              <div className="flex items-center gap-2">
                <input
                  id="walk-origin-input"
                  type="text"
                  list="walk-communes-list"
                  value={origin}
                  onChange={(e) => {
                    setGpsCoords(null);
                    setOrigin(e.target.value);
                  }}
                  placeholder="Choisir ou saisir une commune..."
                  className="min-h-12 flex-1 min-w-0 px-3.5 py-2.5 rounded-control bg-sable border border-line text-body text-ink focus:outline-none focus:border-primary"
                />
                <button
                  type="button"
                  onClick={handleLocateMe}
                  disabled={geoLoading}
                  title="Autour de ma position"
                  aria-label="Autour de ma position"
                  className="min-h-12 min-w-12 shrink-0 rounded-control bg-balades-tint text-balades border border-balades/35 flex items-center justify-center hover:brightness-95 transition cursor-pointer"
                >
                  <LocateFixed className="w-5 h-5" aria-hidden />
                </button>
              </div>
              <datalist id="walk-communes-list">
                {availableCommunes.map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>
              {geoError && (
                <p className="text-[13px] font-semibold text-danger">{geoError}</p>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {/* Jauge Temps souhaité */}
            <div className="rounded-control bg-sable border border-line p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="walk-duration-range"
                  className="text-small font-display font-bold text-ink flex items-center gap-1.5"
                >
                  <Clock className="w-4 h-4 text-primary shrink-0" aria-hidden />
                  <span>Temps souhaité</span>
                </label>
                <span className="px-3 py-1 rounded-full bg-primary text-white text-small font-display font-extrabold shadow-xs">
                  {activeDurationPreset.label}
                </span>
              </div>

              <div className="pt-1 pb-0.5">
                <input
                  id="walk-duration-range"
                  type="range"
                  min={0}
                  max={durationPresets.length - 1}
                  step={1}
                  value={activeDurationIdx}
                  onChange={(e) => {
                    const idx = Number(e.target.value);
                    const next = durationPresets[idx];
                    if (next) handleDurationChange(next.id);
                  }}
                  aria-valuetext={activeDurationPreset.label}
                  style={{
                    background: `linear-gradient(to right, var(--color-primary, #0f5c73) 0%, var(--color-primary, #0f5c73) ${durationPct}%, var(--color-line, #e2ddd2) ${durationPct}%, var(--color-line, #e2ddd2) 100%)`,
                  }}
                  className="w-full h-2.5 rounded-full appearance-none cursor-pointer accent-primary"
                />
                <div className="flex items-center justify-between text-[11px] font-display font-bold text-ink-soft mt-1.5 px-0.5">
                  {durationPresets.map((p, i) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => handleDurationChange(p.id)}
                      className={`cursor-pointer transition hover:text-primary ${
                        i === activeDurationIdx ? "text-primary font-extrabold" : ""
                      }`}
                    >
                      {p.shortLabel}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Jauge Distance souhaitée */}
            <div className="rounded-control bg-sable border border-line p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="walk-distance-range"
                  className="text-small font-display font-bold text-ink flex items-center gap-1.5"
                >
                  {mode === "velo" ? (
                    <Bike className="w-4 h-4 text-amber-ink shrink-0" aria-hidden />
                  ) : (
                    <Footprints className="w-4 h-4 text-primary shrink-0" aria-hidden />
                  )}
                  <span>Distance souhaitée</span>
                </label>
                <span className="px-3 py-1 rounded-full bg-amber text-ink text-small font-display font-extrabold shadow-xs">
                  {activeDistancePreset.label}
                </span>
              </div>

              <div className="pt-1 pb-0.5">
                <input
                  id="walk-distance-range"
                  type="range"
                  min={0}
                  max={distancePresets.length - 1}
                  step={1}
                  value={activeDistanceIdx}
                  onChange={(e) => {
                    const idx = Number(e.target.value);
                    const next = distancePresets[idx];
                    if (next) handleDistanceChange(next.id);
                  }}
                  aria-valuetext={activeDistancePreset.label}
                  style={{
                    background: `linear-gradient(to right, var(--color-amber, #f59e0b) 0%, var(--color-amber, #f59e0b) ${distancePct}%, var(--color-line, #e2ddd2) ${distancePct}%, var(--color-line, #e2ddd2) 100%)`,
                  }}
                  className="w-full h-2.5 rounded-full appearance-none cursor-pointer accent-amber"
                />
                <div className="flex items-center justify-between text-[11px] font-display font-bold text-ink-soft mt-1.5 px-0.5">
                  {distancePresets.map((p, i) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => handleDistanceChange(p.id)}
                      className={`cursor-pointer transition hover:text-ink ${
                        i === activeDistanceIdx ? "text-ink font-extrabold" : ""
                      }`}
                    >
                      {p.shortLabel}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Jauge Niveau de difficulté */}
            <div className="rounded-control bg-sable border border-line p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="walk-difficulty-range"
                  className="text-small font-display font-bold text-ink flex items-center gap-1.5"
                >
                  <Gauge className="w-4 h-4 text-balades shrink-0" aria-hidden />
                  <span>Niveau de difficulté</span>
                </label>
                <span className="px-3 py-1 rounded-full bg-balades-tint text-balades text-small font-display font-extrabold shadow-xs">
                  {activeDifficultyPreset.label}
                </span>
              </div>

              <div className="pt-1 pb-0.5">
                <input
                  id="walk-difficulty-range"
                  type="range"
                  min={0}
                  max={DIFFICULTY_PRESETS.length - 1}
                  step={1}
                  value={activeDifficultyIdx}
                  onChange={(e) => {
                    const idx = Number(e.target.value);
                    const next = DIFFICULTY_PRESETS[idx];
                    if (next) setDifficultyId(next.id);
                  }}
                  aria-valuetext={activeDifficultyPreset.label}
                  style={{
                    background: `linear-gradient(to right, var(--color-balades, #6b4e9b) 0%, var(--color-balades, #6b4e9b) ${difficultyPct}%, var(--color-line, #e2ddd2) ${difficultyPct}%, var(--color-line, #e2ddd2) 100%)`,
                  }}
                  className="w-full h-2.5 rounded-full appearance-none cursor-pointer accent-balades"
                />
                <div className="flex items-center justify-between text-[11px] font-display font-bold text-ink-soft mt-1.5 px-0.5">
                  {DIFFICULTY_PRESETS.map((d, i) => (
                    <button
                      key={d.id}
                      type="button"
                      onClick={() => setDifficultyId(d.id)}
                      className={`cursor-pointer transition hover:text-balades ${
                        i === activeDifficultyIdx
                          ? "text-balades font-extrabold"
                          : ""
                      }`}
                    >
                      {d.shortLabel}
                    </button>
                  ))}
                </div>
              </div>
              <p className="text-[11px] text-ink-soft leading-snug">
                {activeDifficultyPreset.hint}
              </p>
            </div>
          </div>

          <div className="space-y-1.5">
            <span className="text-small font-display font-bold text-ink">
              Ambiance recherchée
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
                        : "bg-sable text-ink border border-line hover:bg-balades-tint/50"
                    }`}
                  >
                    {amb.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="rounded-card bg-sable border border-line p-4 sm:p-5 space-y-4">
            <div className="flex items-start justify-between gap-2 flex-wrap">
              <h3 className="font-display text-card font-extrabold text-ink flex items-center gap-2 break-words">
                {currentIdea.mode === "velo" ? (
                  <Bike className="w-5 h-5 text-amber-ink shrink-0" aria-hidden />
                ) : (
                  <Footprints className="w-5 h-5 text-primary shrink-0" aria-hidden />
                )}
                <span>{currentIdea.title}</span>
              </h3>
              <div className="flex items-center gap-2 flex-wrap">
                <span className="px-3 py-1 rounded-full bg-balades-tint text-balades text-small font-display font-bold">
                  {currentIdea.difficultyLabel}
                  {currentIdea.elevationGainM !== null
                    ? ` • +${currentIdea.elevationGainM} m D+`
                    : ""}
                </span>
                <span className="px-3 py-1 rounded-full bg-surface border border-line text-ink text-small font-display font-bold">
                  {currentIdea.loopType} •{" "}
                  {formatDurationLabel(currentIdea.durationMinutes)} •{" "}
                  {currentIdea.distanceKm.toString().replace(".", ",")} km
                </span>
              </div>
            </div>

            <p className="text-body text-ink-soft leading-relaxed break-words">
              {currentIdea.summary}
            </p>

            <p className="text-[12px] text-ink-soft">
              {currentIdea.difficultyReason}
            </p>

            {currentIdea.legs.length > 0 && (
              <div className="space-y-2">
                <p className="text-small font-display font-bold text-ink">
                  Détail du parcours (du départ jusqu&apos;au retour) :
                </p>
                <div className="rounded-control bg-surface border border-line divide-y divide-line">
                  <div className="px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5 text-small">
                    <span className="font-display font-bold text-primary break-words">
                      Départ : {currentIdea.startLabel}
                    </span>
                    <span className="text-[12px] font-semibold text-ink-soft shrink-0">
                      0 km • 0 min
                    </span>
                  </div>

                  {currentIdea.legs.map((leg, idx) => (
                    <div
                      key={leg.id}
                      className="px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-small"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="font-display font-bold text-ink break-words">
                          {idx + 1}. {leg.fromLabel} → {leg.toLabel}
                        </p>
                        <p className="text-[12px] text-ink-soft break-words">
                          {leg.kind === "circuit"
                            ? `Boucle (${leg.distanceKm
                                .toString()
                                .replace(".", ",")} km)${
                                leg.traceApproximatif
                                  ? " • tracé indicatif"
                                  : ""
                              }`
                            : leg.kind === "return"
                            ? "Retour au point de départ"
                            : leg.kind === "approach"
                            ? "Trajet d'approche depuis le départ"
                            : "Étape intermédiaire"}
                        </p>
                      </div>
                      <span className="self-start sm:self-center shrink-0 px-2.5 py-1 rounded-full bg-sable text-[12px] font-display font-bold text-ink">
                        {leg.distanceKm.toString().replace(".", ",")} km • ~
                        {leg.durationMinutes} min
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="pt-1 flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => setSeed((s) => s + 1)}
                className="min-h-11 inline-flex items-center gap-2 px-4 py-2 rounded-control bg-surface hover:bg-balades-tint/50 border border-line text-small font-display font-bold text-ink transition cursor-pointer"
              >
                <RefreshCw className="w-4 h-4 text-primary shrink-0" aria-hidden />
                <span>Autre idée</span>
              </button>

              <a
                href={currentIdea.mapsUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-11 inline-flex items-center gap-2 px-4 py-2 rounded-control bg-primary text-white text-small font-display font-bold hover:brightness-110 transition"
              >
                <Navigation className="w-4 h-4 shrink-0" aria-hidden />
                <span>
                  {currentIdea.mode === "velo"
                    ? "Ouvrir l'itinéraire vélo"
                    : "Ouvrir l'itinéraire piéton"}
                </span>
              </a>

              <button
                type="button"
                onClick={handleDownloadGpx}
                disabled={gpxDownloading}
                className="min-h-11 inline-flex items-center gap-2 px-4 py-2 rounded-control bg-surface hover:bg-balades-tint/50 border border-line text-small font-display font-bold text-ink transition cursor-pointer"
              >
                <Download className="w-4 h-4 text-primary shrink-0" aria-hidden />
                <span>
                  {gpxDownloading ? "Préparation GPX..." : "Télécharger le GPX"}
                </span>
              </button>

              <button
                type="button"
                onClick={handleShareIdea}
                className="min-h-11 inline-flex items-center gap-2 px-4 py-2 rounded-control bg-surface hover:bg-balades-tint/50 border border-line text-small font-display font-bold text-ink transition cursor-pointer"
              >
                {shareStatus === "copied" || shareStatus === "shared" ? (
                  <>
                    <Check className="w-4 h-4 text-ok shrink-0" aria-hidden />
                    <span>
                      {shareStatus === "copied"
                        ? "Lien copié !"
                        : "Idée partagée !"}
                    </span>
                  </>
                ) : (
                  <>
                    <Share2 className="w-4 h-4 text-balades shrink-0" aria-hidden />
                    <span>Partager l&apos;idée</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
