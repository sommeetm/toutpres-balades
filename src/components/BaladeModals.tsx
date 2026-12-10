"use client";

import { useEffect, useState } from "react";
import {
  X,
  MapPin,
  Navigation,
  CalendarDays,
  Compass,
  Landmark,
  CheckCircle2,
  Download,
  Route,
  AlertTriangle,
} from "lucide-react";
import { supabase } from "@/lib/supabase";
import type { LieuOuBalade, TypeEntite } from "@/types/balade";

function capFirst(str = ""): string {
  const s = str.trim();
  if (!s) return "";
  return s.charAt(0).toLocaleUpperCase("fr") + s.slice(1);
}

export function FicheDetailModal({
  item,
  onClose,
  onShowTrace,
}: {
  item: LieuOuBalade | null;
  onClose: () => void;
  onShowTrace?: (id: string) => void;
}) {
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    setImgError(false);
  }, [item?.id, item?.image]);

  if (!item) return null;

  const isBalade = item.type === "balade";
  const titre = capFirst(item.titre);
  const showImage = Boolean(item.image && !imgError);
  const texteDetail = (item.descriptionDetaillee || item.description || "").trim();
  const routeUrl = `https://www.google.com/maps/dir/?api=1&destination=${item.lat},${item.lon}`;
  const agendaCommuneUrl =
    item.commune && item.commune !== "Somme"
      ? `https://sortirdanslasomme.toutpres.org/?q=${encodeURIComponent(item.commune)}`
      : "https://sortirdanslasomme.toutpres.org";

  return (
    <div
      className="fixed inset-0 z-[1200] flex items-end justify-center bg-ink/50 p-0 sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="fiche-detail-titre"
      onClick={onClose}
    >
      <div
        className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-t-card bg-surface p-5 shadow-card sm:rounded-card sm:p-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 rounded-[14px] px-3 py-1 text-xs font-bold ${
                isBalade ? "bg-territoire-tint text-territoire" : "bg-balades-tint text-balades"
              }`}
            >
              {isBalade ? <Compass size={14} aria-hidden /> : <Landmark size={14} aria-hidden />}
              {item.categorie}
            </span>
            {typeof item.distanceKm === "number" && (
              <span className="rounded-[14px] bg-primary-tint px-3 py-1 font-display text-xs font-extrabold text-primary">
                {item.distanceKm.toString().replace(".", ",")} km
              </span>
            )}
            {item.traceApproximatif && (
              <span className="inline-flex items-center gap-1 rounded-[14px] bg-amber-tint px-2.5 py-1 text-xs font-bold text-amber-ink">
                <AlertTriangle size={13} aria-hidden />
                Tracé approximatif
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer la fiche"
            className="flex h-10 w-10 flex-none items-center justify-center rounded-control bg-sable text-ink hover:bg-line/60"
          >
            <X size={20} aria-hidden />
          </button>
        </div>

        {showImage ? (
          <div className="mt-4 overflow-hidden rounded-control border border-line bg-sable">
            <img
              src={item.image}
              alt={titre}
              loading="lazy"
              decoding="async"
              referrerPolicy="no-referrer"
              onError={() => setImgError(true)}
              className="aspect-[16/9] w-full object-cover"
            />
          </div>
        ) : (
          <div
            className={`mt-4 flex items-center justify-between rounded-control p-4 ${
              isBalade
                ? "bg-territoire-tint text-territoire"
                : "bg-balades-tint text-balades"
            }`}
          >
            <div>
              <p className="text-xs font-bold uppercase tracking-wide opacity-80">
                {item.categorie}
              </p>
              <p className="font-display text-small font-extrabold">
                {item.commune} (Somme)
              </p>
            </div>
            {isBalade ? <Compass size={28} aria-hidden /> : <Landmark size={28} aria-hidden />}
          </div>
        )}

        <h2 id="fiche-detail-titre" className="mt-4 font-display text-h2 font-extrabold text-ink">
          {titre}
        </h2>

        <p className="mt-2 flex items-center gap-2 text-body font-medium text-ink-soft">
          <MapPin size={18} aria-hidden className="text-primary" />
          {item.commune} (Somme)
        </p>

        <div className="mt-4 rounded-control bg-sable p-4 text-body text-ink">
          {texteDetail ? (
            <div className="space-y-2.5 leading-relaxed">
              {texteDetail.split(/\n{2,}/).map((paragraphe, idx) => (
                <p key={idx} className="whitespace-pre-line">
                  {paragraphe}
                </p>
              ))}
            </div>
          ) : (
            <p className="text-ink-soft">
              Site référencé dans la Somme ({item.categorie.toLowerCase()}). Accessible en visite libre toute l&apos;année.
            </p>
          )}
          <p className="mt-3 text-small text-ink-soft">
            Coordonnées GPS :{" "}
            <span className="font-mono text-ink">
              {item.lat.toFixed(5)}, {item.lon.toFixed(5)}
            </span>{" "}
            • Source : {item.source}
          </p>
        </div>

        {isBalade && (
          <div className="mt-4 flex flex-wrap gap-2">
            {onShowTrace && (
              <button
                type="button"
                onClick={() => onShowTrace(item.id)}
                className="flex min-h-11 flex-1 items-center justify-center gap-2 rounded-control bg-territoire-tint px-4 text-small font-bold text-territoire"
              >
                <Route size={17} aria-hidden />
                Voir le tracé sur la carte
              </button>
            )}
            {item.gpx && (
              <a
                href={item.gpx}
                download={`${item.id}.gpx`}
                className="flex min-h-11 flex-1 items-center justify-center gap-2 rounded-control bg-sable px-4 text-small font-bold text-ink hover:bg-line/50"
              >
                <Download size={17} aria-hidden />
                Télécharger le GPX
              </a>
            )}
          </div>
        )}

        <div className="mt-3 flex flex-col gap-2.5 sm:flex-row">
          <a
            href={routeUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="flex min-h-12 flex-1 items-center justify-center gap-2 rounded-control bg-primary px-4 font-bold text-white"
          >
            <Navigation size={18} aria-hidden />
            Itinéraire GPS
          </a>
          <a
            href={agendaCommuneUrl}
            className="flex min-h-12 flex-1 items-center justify-center gap-2 rounded-control bg-agenda-tint px-4 font-bold text-agenda"
          >
            <CalendarDays size={18} aria-hidden />
            Sorties autour ({item.commune})
          </a>
        </div>
      </div>
    </div>
  );
}

const CATEGORIES_PAR_TYPE: Record<TypeEntite, string[]> = {
  balade: [
    "Sentier & randonnée",
    "Itinéraire vélo, VTT & voie verte",
    "Balade nautique & sur l'eau",
    "Site naturel & réserve",
  ],
  patrimoine: [
    "Belvédère & point de vue",
    "Lieu de mémoire & monument",
    "Château & édifice ancien",
    "Musée & lieu culturel",
    "Curiosité & patrimoine",
  ],
};

export function ProposerLieuModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const [type, setType] = useState<TypeEntite>("balade");
  const [categorie, setCategorie] = useState<string>(CATEGORIES_PAR_TYPE.balade[0]);
  const [titre, setTitre] = useState("");
  const [commune, setCommune] = useState("");
  const [lat, setLat] = useState("");
  const [lon, setLon] = useState("");
  const [distanceKm, setDistanceKm] = useState("");
  const [description, setDescription] = useState("");
  const [auteurNom, setAuteurNom] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  if (!open) return null;

  const handleTypeChange = (nextType: TypeEntite) => {
    setType(nextType);
    setCategorie(CATEGORIES_PAR_TYPE[nextType][0]);
  };

  const handleUseMyPosition = () => {
    if (!navigator.geolocation) {
      setErrorMsg("Géolocalisation indisponible sur cet appareil.");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLat(pos.coords.latitude.toFixed(6));
        setLon(pos.coords.longitude.toFixed(6));
        setErrorMsg(null);
      },
      () => setErrorMsg("Impossible de récupérer votre position GPS.")
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!supabase) {
      setErrorMsg("La connexion Supabase n'est pas configurée sur cet environnement.");
      return;
    }

    const latNum = Number.parseFloat(lat.replace(",", "."));
    const lonNum = Number.parseFloat(lon.replace(",", "."));
    if (!Number.isFinite(latNum) || !Number.isFinite(lonNum)) {
      setErrorMsg("Veuillez renseigner des coordonnées GPS valides (latitude et longitude).");
      return;
    }

    const distNum = distanceKm ? Number.parseFloat(distanceKm.replace(",", ".")) : null;

    setSubmitting(true);
    const { error } = await supabase.from("balades_patrimoine_somme").insert({
      titre: capFirst(titre),
      type,
      categorie,
      commune: commune.trim(),
      lat: latNum,
      lon: lonNum,
      distance_km: Number.isFinite(distNum) ? distNum : null,
      description: description.trim() || null,
      auteur_nom: auteurNom.trim() || null,
      statut: "en_attente",
    });
    setSubmitting(false);

    if (error) {
      setErrorMsg("Erreur lors de l'envoi : " + error.message);
      return;
    }

    setSuccess(true);
  };

  const resetAndClose = () => {
    setSuccess(false);
    setErrorMsg(null);
    setTitre("");
    setCommune("");
    setLat("");
    setLon("");
    setDistanceKm("");
    setDescription("");
    setAuteurNom("");
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-[1200] flex items-end justify-center bg-ink/50 p-0 sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="proposer-lieu-titre"
      onClick={resetAndClose}
    >
      <div
        className="max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-t-card bg-surface p-5 shadow-card sm:rounded-card sm:p-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h2 id="proposer-lieu-titre" className="font-display text-h2 font-extrabold text-ink">
            Faire connaître un lieu ou une balade
          </h2>
          <button
            type="button"
            onClick={resetAndClose}
            aria-label="Fermer le formulaire"
            className="flex h-10 w-10 items-center justify-center rounded-control bg-sable text-ink"
          >
            <X size={20} aria-hidden />
          </button>
        </div>

        {success ? (
          <div className="mt-5 space-y-4 rounded-control bg-sable p-5 text-center">
            <CheckCircle2 size={36} className="mx-auto text-ok" aria-hidden />
            <p className="font-display text-card font-extrabold text-ink">
              Merci pour votre contribution !
            </p>
            <p className="text-small text-ink-soft">
              Votre proposition a bien été enregistrée et apparaîtra sur la carte après validation.
            </p>
            <button
              type="button"
              onClick={resetAndClose}
              className="min-h-11 rounded-control bg-primary px-5 font-bold text-white"
            >
              Fermer
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-4 space-y-3.5">
            <p className="text-small text-ink-soft">
              Partagez un sentier, un point de vue ou un élément du patrimoine permanent dans la Somme (hors événements ponctuels).
            </p>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => handleTypeChange("balade")}
                className={`min-h-11 rounded-control font-bold text-small ${
                  type === "balade" ? "bg-territoire text-white" : "bg-territoire-tint text-territoire"
                }`}
              >
                Balade / site naturel
              </button>
              <button
                type="button"
                onClick={() => handleTypeChange("patrimoine")}
                className={`min-h-11 rounded-control font-bold text-small ${
                  type === "patrimoine" ? "bg-balades text-white" : "bg-balades-tint text-balades"
                }`}
              >
                Patrimoine / curiosité
              </button>
            </div>

            <div>
              <label className="block text-small font-bold text-ink">Catégorie</label>
              <select
                value={categorie}
                onChange={(e) => setCategorie(e.target.value)}
                className="mt-1 min-h-11 w-full rounded-control border border-line bg-sable px-3 text-body text-ink"
              >
                {CATEGORIES_PAR_TYPE[type].map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-small font-bold text-ink">Nom du lieu ou du parcours *</label>
              <input
                type="text"
                required
                value={titre}
                onChange={(e) => setTitre(e.target.value)}
                placeholder="Ex. Sentier du marais, Belvédère de la vallée..."
                className="mt-1 min-h-11 w-full rounded-control border border-line bg-sable px-3 text-body text-ink"
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-small font-bold text-ink">Commune *</label>
                <input
                  type="text"
                  required
                  value={commune}
                  onChange={(e) => setCommune(e.target.value)}
                  placeholder="Ex. Saint-Valery-sur-Somme"
                  className="mt-1 min-h-11 w-full rounded-control border border-line bg-sable px-3 text-body text-ink"
                />
              </div>

              <div>
                <label className="block text-small font-bold text-ink">Distance (km, optionnel)</label>
                <input
                  type="text"
                  inputMode="decimal"
                  value={distanceKm}
                  onChange={(e) => setDistanceKm(e.target.value)}
                  placeholder="Ex. 6.5"
                  className="mt-1 min-h-11 w-full rounded-control border border-line bg-sable px-3 text-body text-ink"
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between">
                <label className="block text-small font-bold text-ink">Coordonnées GPS *</label>
                <button
                  type="button"
                  onClick={handleUseMyPosition}
                  className="text-xs font-bold text-primary underline"
                >
                  Utiliser ma position actuelle
                </button>
              </div>
              <div className="mt-1 grid grid-cols-2 gap-3">
                <input
                  type="text"
                  required
                  inputMode="decimal"
                  value={lat}
                  onChange={(e) => setLat(e.target.value)}
                  placeholder="Latitude (ex. 50.1842)"
                  className="min-h-11 w-full rounded-control border border-line bg-sable px-3 text-body text-ink"
                />
                <input
                  type="text"
                  required
                  inputMode="decimal"
                  value={lon}
                  onChange={(e) => setLon(e.target.value)}
                  placeholder="Longitude (ex. 1.6315)"
                  className="min-h-11 w-full rounded-control border border-line bg-sable px-3 text-body text-ink"
                />
              </div>
            </div>

            <div>
              <label className="block text-small font-bold text-ink">Description &amp; accès</label>
              <textarea
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Point de départ, intérêt paysager ou historique, accessibilité..."
                className="mt-1 w-full rounded-control border border-line bg-sable p-3 text-body text-ink"
              />
            </div>

            <div>
              <label className="block text-small font-bold text-ink">Votre prénom / pseudo (optionnel)</label>
              <input
                type="text"
                value={auteurNom}
                onChange={(e) => setAuteurNom(e.target.value)}
                className="mt-1 min-h-11 w-full rounded-control border border-line bg-sable px-3 text-body text-ink"
              />
            </div>

            {errorMsg && (
              <p className="rounded-control bg-cat-sante-tint p-3 text-small font-semibold text-danger">
                {errorMsg}
              </p>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={resetAndClose}
                className="min-h-11 rounded-control bg-sable px-4 font-bold text-ink-soft"
              >
                Annuler
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="min-h-11 rounded-control bg-primary px-5 font-bold text-white disabled:opacity-60"
              >
                {submitting ? "Envoi..." : "Envoyer la proposition"}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
