import type { Metadata, Viewport } from "next";
import { Fraunces, Inter } from "next/font/google";
import "./globals.css";

// Self-hosted at build time. Google Fonts over a <link> cost a render-blocking
// round trip to fonts.googleapis.com before any text could paint; serving the
// woff2 from our own origin removes that request and both preconnects.
const inter = Inter({ subsets: ["latin"], display: "swap", variable: "--font-inter" });
const fraunces = Fraunces({ subsets: ["latin"], style: ["normal", "italic"], display: "swap", variable: "--font-fraunces" });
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
    <html lang="en" className={`${inter.variable} ${fraunces.variable}`}>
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
