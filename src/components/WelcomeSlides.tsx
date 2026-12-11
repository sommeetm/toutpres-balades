"use client";

import { useEffect, useState } from "react";
import {
  Bike,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Compass,
  Footprints,
  Landmark,
  MapPin,
  Sparkles,
  SunMedium,
  X,
} from "lucide-react";

const STORAGE_KEY = "toutpres_hide_intro";

interface SlideItem {
  id: number;
  badge: string;
  title: string;
  subtitle: string;
  highlights: {
    label: string;
    detail: string;
    icon: "compass" | "footprints" | "bike" | "calendar" | "landmark" | "weather";
  }[];
}

const SLIDES: SlideItem[] = [
  {
    id: 1,
    badge: "Bienvenue sur toutpres.org",
    title: "Tout près de chez vous, dans la Somme",
    subtitle:
      "Un point d'entrée simple et local pour retrouver sorties, balades, patrimoine, services et météo sans multiplier les recherches.",
    highlights: [
      {
        label: "Ancrage local (80)",
        detail: "Des idées et infos pensées pour la Somme, du littoral aux vallées et villages.",
        icon: "map",
      } as never,
      {
        label: "Accès rapide",
        detail: "Passez d'une brique à l'autre en un geste, sur mobile comme sur ordinateur.",
        icon: "compass",
      },
    ],
  },
  {
    id: 2,
    badge: "Sortir, Balades & Patrimoine",
    title: "Bougez à votre rythme, à pied ou à vélo",
    subtitle:
      "Explorez les idées de sorties, les sites naturels, monuments et sentiers, ou générez un parcours sur mesure selon votre temps et votre mode de déplacement.",
    highlights: [
      {
        label: "À pied ou à vélo",
        detail: "Repérez en un coup d'œil les lieux et itinéraires adaptés à la marche ou au vélo.",
        icon: "footprints",
      },
      {
        label: "Idées de balades",
        detail: "Composez une boucle autour d'une commune ou de votre position GPS.",
        icon: "bike",
      },
      {
        label: "Agenda & patrimoine",
        detail: "Sorties datées et pépites locales réunies au même endroit.",
        icon: "landmark",
      },
    ],
  },
  {
    id: 3,
    badge: "Services, Territoire & Météo",
    title: "Pratique au quotidien, toute l'année",
    subtitle:
      "Préparez vos journées avec les repères utiles du territoire, les services de proximité et les prévisions météo locales.",
    highlights: [
      {
        label: "Sorties & agenda",
        detail: "Gardez un œil sur les rendez-vous et animations du moment.",
        icon: "calendar",
      },
      {
        label: "Météo & territoire",
        detail: "Adaptez facilement vos balades et déplacements aux conditions du jour.",
        icon: "weather",
      },
    ],
  },
];

function SlideIcon({ name }: { name: string }) {
  switch (name) {
    case "footprints":
      return <Footprints className="h-4 w-4 text-primary shrink-0" aria-hidden />;
    case "bike":
      return <Bike className="h-4 w-4 text-amber-ink shrink-0" aria-hidden />;
    case "calendar":
      return <CalendarDays className="h-4 w-4 text-agenda shrink-0" aria-hidden />;
    case "landmark":
      return <Landmark className="h-4 w-4 text-balades shrink-0" aria-hidden />;
    case "weather":
      return <SunMedium className="h-4 w-4 text-amber-ink shrink-0" aria-hidden />;
    case "map":
      return <MapPin className="h-4 w-4 text-territoire shrink-0" aria-hidden />;
    default:
      return <Compass className="h-4 w-4 text-primary shrink-0" aria-hidden />;
  }
}

export default function WelcomeSlides() {
  const [visible, setVisible] = useState(false);
  const [step, setStep] = useState(0);
  const [dontShowAgain, setDontShowAgain] = useState(false);

  useEffect(() => {
    try {
      const hidden = window.localStorage.getItem(STORAGE_KEY);
      if (!hidden) {
        setVisible(true);
      }
    } catch {
      setVisible(true);
    }
  }, []);

  function handleDismiss() {
    if (dontShowAgain) {
      try {
        window.localStorage.setItem(STORAGE_KEY, "1");
      } catch {
        // Ignorer si le stockage est bloqué
      }
    }
    setVisible(false);
  }

  if (!visible) return null;

  const current = SLIDES[step];
  const isLast = step === SLIDES.length - 1;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="welcome-slide-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink/50 p-4 backdrop-blur-[2px]"
    >
      <div className="w-full max-w-xl rounded-card border border-line bg-surface shadow-card overflow-hidden">
        {/* En-tête charté */}
        <div className="flex items-center justify-between gap-3 border-b border-line bg-balades-tint px-5 py-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <img
              src="/logo-toutpres.svg"
              alt="Tout près ! dans la Somme"
              className="h-9 w-9 rounded-full object-cover shrink-0"
            />
            <span className="inline-flex items-center gap-1.5 rounded-full bg-surface px-3 py-1 text-xs font-display font-bold text-primary border border-line truncate">
              <Sparkles className="h-3.5 w-3.5 shrink-0" aria-hidden />
              <span>{current.badge}</span>
            </span>
          </div>

          <button
            type="button"
            onClick={handleDismiss}
            aria-label="Ignorer la présentation"
            className="min-h-10 min-w-10 inline-flex items-center justify-center rounded-control bg-surface border border-line text-ink hover:bg-sable transition cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden />
          </button>
        </div>

        {/* Corps de la slide */}
        <div className="p-5 sm:p-6 space-y-5">
          <div className="space-y-2">
            <h2
              id="welcome-slide-title"
              className="font-display text-h2 sm:text-2xl font-extrabold tracking-tight text-ink"
            >
              {current.title}
            </h2>
            <p className="text-body text-ink-soft leading-relaxed">
              {current.subtitle}
            </p>
          </div>

          <ul className="space-y-2.5">
            {current.highlights.map((item) => (
              <li
                key={item.label}
                className="flex items-start gap-3 rounded-control border border-line bg-sable p-3"
              >
                <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-surface border border-line">
                  <SlideIcon name={item.icon} />
                </div>
                <div className="min-w-0">
                  <p className="text-small font-display font-bold text-ink">
                    {item.label}
                  </p>
                  <p className="text-small text-ink-soft leading-snug">
                    {item.detail}
                  </p>
                </div>
              </li>
            ))}
          </ul>

          {/* Indicateurs de progression */}
          <div className="flex items-center justify-between gap-3 pt-1">
            <span className="text-xs font-display font-bold text-ink-soft">
              Étape {step + 1} sur {SLIDES.length}
            </span>

            <div className="flex items-center gap-2" role="tablist" aria-label="Slides de présentation">
              {SLIDES.map((s, idx) => (
                <button
                  key={s.id}
                  type="button"
                  role="tab"
                  aria-selected={idx === step}
                  aria-label={`Aller à la slide ${idx + 1}`}
                  onClick={() => setStep(idx)}
                  className={`h-2.5 rounded-full transition-all cursor-pointer ${
                    idx === step ? "w-7 bg-primary" : "w-2.5 bg-line hover:bg-ink-soft/40"
                  }`}
                />
              ))}
            </div>
          </div>

          {/* Case à cocher pour ignorer au prochain lancement */}
          <label className="flex items-center gap-2.5 rounded-control bg-sable px-3.5 py-2.5 border border-line cursor-pointer select-none">
            <input
              type="checkbox"
              checked={dontShowAgain}
              onChange={(e) => setDontShowAgain(e.target.checked)}
              className="h-4 w-4 rounded border-line text-primary focus:ring-primary cursor-pointer"
            />
            <span className="text-small font-medium text-ink">
              Ne plus afficher la présentation au prochain lancement
            </span>
          </label>

          {/* Actions */}
          <div className="flex flex-wrap items-center justify-between gap-2.5 pt-1">
            <button
              type="button"
              onClick={handleDismiss}
              className="min-h-11 px-4 py-2 rounded-control bg-sable hover:bg-line/50 border border-line text-small font-display font-bold text-ink-soft hover:text-ink transition cursor-pointer"
            >
              Ignorer la présentation
            </button>

            <div className="flex items-center gap-2">
              {step > 0 && (
                <button
                  type="button"
                  onClick={() => setStep((prev) => Math.max(0, prev - 1))}
                  className="min-h-11 inline-flex items-center gap-1 px-3.5 py-2 rounded-control bg-surface hover:bg-sable border border-line text-small font-display font-bold text-ink transition cursor-pointer"
                >
                  <ChevronLeft className="h-4 w-4" aria-hidden />
                  <span>Précédent</span>
                </button>
              )}

              {!isLast ? (
                <button
                  type="button"
                  onClick={() => setStep((prev) => Math.min(SLIDES.length - 1, prev + 1))}
                  className="min-h-11 inline-flex items-center gap-1.5 px-4 py-2 rounded-control bg-primary hover:bg-primary/90 text-white text-small font-display font-bold shadow-card transition cursor-pointer"
                >
                  <span>Suivant</span>
                  <ChevronRight className="h-4 w-4" aria-hidden />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleDismiss}
                  className="min-h-11 inline-flex items-center gap-1.5 px-5 py-2 rounded-control bg-primary hover:bg-primary/90 text-white text-small font-display font-bold shadow-card transition cursor-pointer"
                >
                  <span>Découvrir Tout près !</span>
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
