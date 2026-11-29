import type { MetadataRoute } from "next";

// Web app manifest: only the /tools pages are installable, so the rest of the website always opens in the browser.
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "BioNexus — AI-assisted biotechnology & bioinformatics",
    short_name: "BioNexus",
    description:
      "Analyse DNA and proteins, search PubMed and understand results — validated computation with clearly labelled AI explanations.",
    start_url: "/tools?source=pwa",
    scope: "/tools",
    display: "standalone",
    orientation: "portrait",
    background_color: "#f6f8f5",
    theme_color: "#062a30",
    categories: ["education", "medical", "productivity"],
    lang: "en",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
