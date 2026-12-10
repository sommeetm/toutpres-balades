import { Home, MapPin, CalendarDays, Cloud, Compass, type LucideIcon } from "lucide-react";

type Univers = "accueil" | "services" | "agenda" | "meteo" | "balades";

const ITEMS: { key: Univers; label: string; href: string; icon: LucideIcon; actif: string }[] = [
  { key: "accueil", label: "Accueil", href: "https://toutpres.org", icon: Home, actif: "bg-primary-tint text-primary" },
  { key: "services", label: "Services", href: "https://territoire.toutpres.org/somme/", icon: MapPin, actif: "bg-territoire-tint text-territoire" },
  { key: "balades", label: "Balades", href: "https://balades.toutpres.org", icon: Compass, actif: "bg-balades-tint text-balades" },
  { key: "agenda", label: "Agenda", href: "https://sortirdanslasomme.toutpres.org", icon: CalendarDays, actif: "bg-agenda-tint text-agenda" },
  { key: "meteo", label: "Météo", href: "https://meteo.toutpres.org/somme/", icon: Cloud, actif: "bg-meteo-tint text-meteo" },
];

export default function BottomNav({ active, nuit = false }: { active: Univers; nuit?: boolean }) {
  return (
    <nav
      aria-label="Navigation Tout près"
      className={`fixed inset-x-0 bottom-0 z-50 flex justify-around rounded-t-card px-2 pt-2 shadow-nav pb-[max(0.5rem,env(safe-area-inset-bottom))] ${nuit ? "bg-nuit-surface" : "bg-surface"}`}
    >
      {ITEMS.map(({ key, label, href, icon: Icon, actif }) => {
        const on = key === active;
        const style = on ? (nuit ? "bg-nuit-accent text-nuit" : actif) : nuit ? "text-nuit-soft" : "text-ink-soft";
        return (
          <a
            key={key}
            href={href}
            aria-current={on ? "page" : undefined}
            className={`flex min-h-14 min-w-[64px] flex-col items-center justify-center gap-0.5 rounded-[18px] text-xs font-bold ${style}`}
          >
            <Icon size={20} aria-hidden />
            {label}
          </a>
        );
      })}
    </nav>
  );
}
