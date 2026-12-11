import type { Metadata, Viewport } from "next";
import "./globals.css";
import Header from "./components/Header";
import Footer from "./components/Footer";
import PwaSetup from "./components/PwaSetup";
import { site } from "./lib/site";
import ConversionTag from "./components/ConversionTag";
import CookieConsent from "./components/CookieConsent";
import { SiteStructuredData } from "./components/StructuredData";

export const metadata: Metadata = {
  metadataBase: new URL(site.url),
  title: { default: `${site.name} — ${site.tagline}`, template: `%s · ${site.name}` },
  description: site.description,
  keywords: ["bioinformatics", "biotechnology", "DNA analysis", "protein analysis", "BLAST", "gene expression", "AI research assistant", "Biopython"],
  openGraph: { title: site.name, description: site.description, type: "website" },
  icons: { icon: [{ url: "/favicon.ico", sizes: "any" }, { url: "/favicon.png", type: "image/png" }], apple: "/apple-touch-icon.png" },
  appleWebApp: { capable: true, title: "BioNexus", statusBarStyle: "black-translucent" },
  applicationName: "BioNexus",
  // Search-engine ownership verification. Set these in Vercel → Settings → Environment Variables
  // (no code change needed): NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION, NEXT_PUBLIC_BING_SITE_VERIFICATION.
  verification: {
    google: process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION || "xZSDoVuWd0sJG0Qpabt32yV5KM2vlln99lWUJYYVPLQ",
    other: process.env.NEXT_PUBLIC_BING_SITE_VERIFICATION ? { "msvalidate.01": process.env.NEXT_PUBLIC_BING_SITE_VERIFICATION } : undefined,
  },
};

export const viewport: Viewport = {
  themeColor: "#062a30",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Fraunces:ital,opsz,wght@0,9..144,600;1,9..144,600&family=Inter:wght@400;600;700&display=swap"
        />
      </head>
      <body>
        <ConversionTag />
        <CookieConsent />
        <SiteStructuredData />
        <Header />
        <main>{children}</main>
        <Footer />
        <PwaSetup />
      </body>
    </html>
  );
}
