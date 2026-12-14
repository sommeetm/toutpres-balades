export type ModePratique = "pedestre" | "velo";

export interface LieuOuBalade {
  id: string | number;
  titre: string;
  type: "patrimoine" | "balade" | string;
  categorie?: string | null;
  pratique?: "pedestre" | "velo" | "mixte" | "autre" | string | null;
  modes?: ModePratique[] | string[] | null;
}

function getEffectiveModes(item: LieuOuBalade): ModePratique[] {
  // 1. Priorité absolue : tous les lieux patrimoniaux sont accessibles à pied comme à vélo,
  // quel que soit le contenu de item.modes ou item.pratique dans le JSON.
  if (item.type === "patrimoine") {
    return ["pedestre", "velo"];
  }

  const cat = (item.categorie || "").toLowerCase();

  // 2. Activités purement nautiques / hors pratique pédestre ou vélo
  // (on évite cat.includes("eau") qui matchait à tort "château").
  if (
    item.pratique === "autre" ||
    cat.includes("nautique") ||
    cat.includes("sur l'eau") ||
    cat.includes("canoë") ||
    cat.includes("canoe") ||
    cat.includes("kayak") ||
    cat.includes("aviron") ||
    cat.includes("voile")
  ) {
    return [];
  }

  // 3. Modes explicites déjà renseignés dans l'objet
  if (Array.isArray(item.modes) && item.modes.length > 0) {
    const normalized = item.modes.filter(
      (m): m is ModePratique => m === "pedestre" || m === "velo"
    );
    if (normalized.length > 0) {
      return normalized;
    }
  }

  // 4. Pratique déclarée
  if (item.pratique === "mixte") {
    return ["pedestre", "velo"];
  }
  if (item.pratique === "velo") {
    return ["velo"];
  }
  if (item.pratique === "pedestre") {
    return ["pedestre"];
  }

  // 5. Déduction par catégorie pour les itinéraires / balades
  if (
    cat.includes("vélo") ||
    cat.includes("velo") ||
    cat.includes("vtt") ||
    cat.includes("voie verte") ||
    cat.includes("véloroute") ||
    cat.includes("veloroute")
  ) {
    return ["velo"];
  }

  return ["pedestre"];
}
