import type { Metadata, Viewport } from "next";
import { Analytics } from "@vercel/analytics/next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Globe Trip",
  description: "Turn TikTok and Instagram travel videos into routes on a 3D globe. · Convierte vídeos de viajes de TikTok e Instagram en rutas sobre un globo 3D.",
  applicationName: "Globe Trip",
  appleWebApp: { capable: true, title: "Globe Trip", statusBarStyle: "black-translucent" },
  icons: { apple: "/icons/apple-touch-icon.png" },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#05070d" },
    { media: "(prefers-color-scheme: dark)", color: "#05070d" },
  ],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Fraunces:ital,wght@0,600;1,600&family=Manrope:wght@400;500;600;700&family=JetBrains+Mono:wght@500&display=swap"
        />
        <link rel="preload" as="image" href="/textures/earth.jpg" />
      </head>
      <body>
        {children}
        {/* Anonymous visit counts, no cookies: the number that decides the next phase. */}
        <Analytics />
      </body>
    </html>
  );
}
