// JSON-LD structured data. Helps Google show the site with rich results and
// understand that BioNexus is a free software application, not a blog.
import { features } from "../lib/content";
import { site } from "../lib/site";

const ld = (data: object) => (
  <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(data) }} />
);

export function SiteStructuredData() {
  const org = {
    "@context": "https://schema.org",
    "@type": "Organization",
    "@id": `${site.url}/#organization`,
    name: site.name,
    url: site.url,
    logo: `${site.url}/icon-512.png`,
    description: site.description,
    email: site.contactEmail,
    founder: { "@type": "Person", name: site.founder },
    foundingDate: "2025",
    areaServed: "Worldwide",
    sameAs: [site.github],
  };
  const website = {
    "@context": "https://schema.org",
    "@type": "WebSite",
    "@id": `${site.url}/#website`,
    name: site.name,
    url: site.url,
    description: site.description,
    publisher: { "@id": `${site.url}/#organization` },
    inLanguage: "en",
  };
  const app = {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    "@id": `${site.url}/#software`,
    name: site.name,
    applicationCategory: "Science & Research",
    applicationSubCategory: "Bioinformatics",
    operatingSystem: "Any (web browser)",
    url: `${site.url}/tools`,
    description:
      "Free online bioinformatics platform: BLAST, DNA and protein analysis, RNA-seq differential expression, single-cell clustering, molecular docking, phylogenetics, microbiome diversity, antimicrobial resistance screening, variant annotation and AI protein models.",
    offers: { "@type": "Offer", price: "0", priceCurrency: "USD", availability: "https://schema.org/InStock" },
    featureList: features.filter((f) => f.status === "Live").map((f) => f.title),
    publisher: { "@id": `${site.url}/#organization` },
    isAccessibleForFree: true,
  };
  return <>{ld(org)}{ld(website)}{ld(app)}</>;
}

/** One SoftwareApplication record per tool, so each tool page can rank on its own. */
export function ToolStructuredData({ path }: { path: string }) {
  const f = features.find((x) => x.href === path);
  if (!f) return null;
  return ld({
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    name: `${f.title} — ${site.name}`,
    applicationCategory: "Science & Research",
    operatingSystem: "Any (web browser)",
    url: `${site.url}${path}`,
    description: f.detail,
    softwareRequirements: f.engine,
    offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
    isAccessibleForFree: true,
    publisher: { "@id": `${site.url}/#organization` },
  });
}

export function FaqStructuredData({ items }: { items: { q: string; a: string }[] }) {
  return ld({
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: items.map(({ q, a }) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })),
  });
}

export function BreadcrumbStructuredData({ trail }: { trail: { name: string; path: string }[] }) {
  return ld({
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: trail.map((t, i) => ({ "@type": "ListItem", position: i + 1, name: t.name, item: `${site.url}${t.path}` })),
  });
}
