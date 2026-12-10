import fs from "node:fs";
import path from "node:path";
import BaladesExplorer from "@/components/BaladesExplorer";
import type { DonneesBaladesSomme, LieuOuBalade, TypeEntite } from "@/types/balade";

const CATEGORIES_BALADE_KEYWORDS = [
  "sentier",
  "randonnée",
  "randonnee",
  "vélo",
  "velo",
  "vtt",
  "voie verte",
  "nautique",
  "sur l'eau",
  "site naturel",
  "réserve",
  "reserve",
  "marais",
  "forêt",
  "foret",
  "balade",
];

function inferType(rawType?: string, categorie = ""): TypeEntite {
  const t = (rawType || "").trim().toLowerCase();
  if (t === "balade" || t === "balades") return "balade";
  if (t === "patrimoine") return "patrimoine";

  const catLower = categorie.toLowerCase();
  if (CATEGORIES_BALADE_KEYWORDS.some((kw) => catLower.includes(kw))) {
    return "balade";
  }
  return "patrimoine";
}

function normalizeImageUrl(url?: string): string | undefined {
  if (!url) return undefined;
  const trimmed = url.trim();
  if (!trimmed) return undefined;
  if (trimmed.startsWith("http://commons.wikimedia.org/")) {
    return trimmed.replace("http://", "https://");
  }
  return trimmed;
}

function loadInitialData(): DonneesBaladesSomme {
  const filePath = path.join(
    process.cwd(),
    "public",
    "data",
    "balades-patrimoine-somme.json"
  );
  if (!fs.existsSync(filePath)) {
    return {
      departement: "Somme (80)",
      misAJourLe: new Date().toISOString(),
      total: 0,
      items: [],
    };
  }
  const raw = fs.readFileSync(filePath, "utf8");
  const parsed = JSON.parse(raw) as DonneesBaladesSomme;

  const items: LieuOuBalade[] = (parsed.items || [])
    .filter(
      (it) =>
        it &&
        typeof it.lat === "number" &&
        typeof it.lon === "number" &&
        Number.isFinite(it.lat) &&
        Number.isFinite(it.lon)
    )
    .map((it) => {
      const categorie = (it.categorie || "Curiosité & patrimoine").trim();
      const type = inferType(it.type, categorie);
      return {
        ...it,
        type,
        categorie,
        commune: (it.commune || "Somme").trim(),
        image: normalizeImageUrl(it.image),
        source: (it.source || "Somme (80)").trim(),
      };
    });

  return {
    departement: parsed.departement || "Somme (80)",
    misAJourLe: parsed.misAJourLe || new Date().toISOString(),
    total: items.length,
    items,
  };
}

export default function BaladesPage() {
  const data = loadInitialData();

  return (
    <main className="mx-auto max-w-6xl px-4 py-6 sm:py-8">
      <header className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <img
            src="/logo-toutpres.svg"
            alt="Tout près !"
            className="h-11 w-11 rounded-control object-contain"
          />
          <div>
            <p className="text-small font-bold text-balades">
              Tout près ! dans la Somme
            </p>
            <h1 className="font-display text-h1 font-extrabold text-ink">
              Balades &amp; Patrimoine
            </h1>
          </div>
        </div>
        <p className="max-w-md text-small text-ink-soft">
          Sentiers, sites naturels, belvédères et lieux patrimoniaux
          accessibles toute l&apos;année dans la Somme.
        </p>
      </header>

      <BaladesExplorer
        initialItems={data.items}
        misAJourLe={data.misAJourLe}
      />
    </main>
  );
}
