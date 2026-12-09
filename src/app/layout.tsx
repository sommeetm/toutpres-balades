import type { Metadata } from "next";
import { Nunito, Inter } from "next/font/google";
import "./globals.css";
import BottomNav from "@/components/BottomNav";

const nunito = Nunito({
  subsets: ["latin"],
  weight: ["700", "800"],
  variable: "--font-nunito",
});

const inter = Inter({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-inter",
});

export const metadata: Metadata = {
  metadataBase: new URL("https://balades.toutpres.org"),
  title: {
    default: "Balades & Patrimoine • Tout près ! dans la Somme",
    template: "%s • Tout près ! dans la Somme",
  },
  description:
    "Parcours de découverte, sites naturels et patrimoine de proximité dans la Somme avec Tout près ! dans la Somme.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fr" className={`${nunito.variable} ${inter.variable}`}>
      <body className="min-h-screen bg-sable pb-24 font-sans text-body text-ink antialiased">
        {children}
        <BottomNav active="balades" />
      </body>
    </html>
  );
}
