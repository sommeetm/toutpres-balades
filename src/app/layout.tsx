import type { Metadata } from "next";
import "./globals.css";
import AppHeader from "@/components/AppHeader";
import BottomNav from "@/components/BottomNav";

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
    <html
      lang="fr"
      style={
        {
          "--font-nunito": "'Nunito', sans-serif",
          "--font-inter": "'Inter', sans-serif",
        } as React.CSSProperties
      }
    >
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Nunito:wght@700;800&display=swap"
        />
      </head>
      <body className="min-h-screen bg-sable pb-24 font-sans text-body text-ink antialiased">
        <AppHeader active="balades" showBackToPortal={true} />
        {children}
        <BottomNav active="balades" />
      </body>
    </html>
  );
}

