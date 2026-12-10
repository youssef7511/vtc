import type { Metadata } from "next";
import type { ReactNode } from "react";
import "maplibre-gl/dist/maplibre-gl.css";
import "./globals.css";

export const metadata: Metadata = {
  title: "Kours — Vos trajets en Île-de-France",
  description: "Kours pour les passagers, les chauffeurs et les opérations en France.",
  icons: { icon: "/api/demo/brand/icon" },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="fr">
      <body>{children}</body>
    </html>
  );
}
