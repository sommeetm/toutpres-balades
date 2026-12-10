export type TypeEntite = "balade" | "patrimoine";

export interface LieuOuBalade {
  id: string;
  titre: string;
  type: TypeEntite;
  categorie: string;
  commune: string;
  lat: number;
  lon: number;
  distanceKm?: number;
  description?: string;
  descriptionDetaillee?: string;
  image?: string;
  gpx?: string;
  traceApproximatif?: boolean;
  source: string;
}

export interface DonneesBaladesSomme {
  departement: string;
  misAJourLe: string;
  total: number;
  items: LieuOuBalade[];
}
