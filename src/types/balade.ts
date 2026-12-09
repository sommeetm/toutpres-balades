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
  source: string;
}

export interface DonneesBaladesSomme {
  departement: string;
  misAJourLe: string;
  total: number;
  items: LieuOuBalade[];
}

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
  image?: string;
  source: string;
}
