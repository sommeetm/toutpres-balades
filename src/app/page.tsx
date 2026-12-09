import fs from "node:fs";
import path from "node:path";
import BaladesExplorer from "@/components/BaladesExplorer";
import type { DonneesBaladesSomme } from "@/types/balade";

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
  return JSON.parse(raw) as DonneesBaladesSomme;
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
