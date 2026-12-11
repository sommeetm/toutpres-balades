import fs from "node:fs";
import path from "node:path";
import { ArrowLeft } from "lucide-react";
import BaladesExplorer from "@/components/BaladesExplorer";
import WalkGenerator from "@/components/WalkGenerator";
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

const focusClass =
  "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary";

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

  const communesDisponibles = Array.from(
    new Set(
      data.items
        .map((it) => it.commune)
        .filter((c): c is string => Boolean(c && c !== "Somme"))
    )
  ).sort((a, b) => a.localeCompare(b, "fr"));

  return (
    <>
      <header className="border-b border-line bg-balades-tint">
        <div className="mx-auto max-w-6xl px-4 py-6 sm:py-8 space-y-5">
          <div className="flex items-center justify-between gap-4 flex-wrap">
            <div className="flex items-center gap-3.5 min-w-0">
              <a
                href="https://toutpres.org/"
                className={`h-11 w-11 shrink-0 rounded-full overflow-hidden flex items-center justify-center ${focusClass}`}
                aria-label="Accueil Tout près ! dans la Somme"
              >
                <img
                  src="/logo-toutpres.svg"
                  alt="Tout près ! dans la Somme"
                  className="h-full w-full object-cover rounded-full"
                />
              </a>
              <a
                href="https://toutpres.org/"
                className={`font-display text-h2 font-extrabold leading-none tracking-tight text-ink hover:text-primary transition rounded-control ${focusClass}`}
              >
                Tout près ! dans la Somme
              </a>
            </div>

            <div className="flex items-center gap-2.5 flex-wrap">
              <a
                href="https://toutpres.org/"
                className={`min-h-11 inline-flex items-center gap-1.5 px-4 py-2 rounded-control bg-surface hover:bg-balades-tint border border-line text-small font-display font-bold text-ink transition ${focusClass}`}
              >
                <ArrowLeft className="w-4 h-4 text-balades" aria-hidden />
                <span>Retour au portail</span>
              </a>
            </div>
          </div>

          <div>
            <h1 className="font-display text-h1 sm:text-4xl font-extrabold tracking-tight text-ink">
              Balades &amp; Patrimoine
            </h1>
            <p className="text-body text-ink-soft mt-1.5 max-w-2xl leading-relaxed">
              Sentiers, sites naturels, belvédères et lieux patrimoniaux
              accessibles toute l&apos;année dans la Somme.
            </p>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-6 sm:py-8 space-y-6">
        <WalkGenerator
          items={data.items}
          communes={communesDisponibles}
          defaultCommune={communesDisponibles[0] || "Amiens"}
        />

        <BaladesExplorer
          initialItems={data.items}
          misAJourLe={data.misAJourLe}
        />
      </main>
    </>
  );
}
