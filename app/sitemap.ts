import type { MetadataRoute } from "next";
import { programs } from "./tools/blast/programs";
import { calculators } from "./tools/protein/calculators";
import { features } from "./lib/content";
import { site } from "./lib/site";

/** Every page Google should know about. Tool pages rank highest after the home page. */
export default function sitemap(): MetadataRoute.Sitemap {
  const now = new Date();
  const page = (path: string, priority: number, changeFrequency: "daily" | "weekly" | "monthly" | "yearly") =>
    ({ url: `${site.url}${path}`, lastModified: now, changeFrequency, priority });

  const toolPaths = Array.from(new Set(features.map((f) => f.href).filter((h): h is string => !!h)));
  return [
    page("", 1.0, "weekly"),
    page("/tools", 0.9, "weekly"),
    page("/features", 0.8, "monthly"),
    page("/about", 0.6, "monthly"),
    page("/demo", 0.6, "monthly"),
    ...toolPaths.map((p) => page(p, 0.8, "weekly")),
    // Named single-property calculators. People search for these by name, so
    // they are listed in their own right rather than only via /tools/protein.
    ...calculators.map((c) => page(`/tools/protein/${c.slug}`, 0.7, "monthly")),
    // Named BLAST programs, for the same reason.
    ...programs.map((x) => page(`/tools/blast/${x.slug}`, 0.7, "monthly")),
    page("/feedback", 0.3, "yearly"),
    page("/privacy", 0.2, "yearly"),
    page("/terms", 0.2, "yearly"),
  ];
}
