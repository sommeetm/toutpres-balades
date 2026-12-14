export type TypeEntite = "balade" | "patrimoine";
export type ModePratique = "pedestre" | "velo" | "eau";
export type TypePratique = "pedestre" | "velo" | "mixte" | "autre";

export interface LieuOuBalade {
  id: string;
  titre: string;
  type: TypeEntite;
  categorie: string;
  pratique?: TypePratique;
  modes?: ModePratique[];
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
