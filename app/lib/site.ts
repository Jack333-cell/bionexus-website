// Central site settings — edit these before going live.
export const site = {
  name: "BioNexus",
  tagline: "AI-assisted analysis for biotechnology and bioinformatics",
  description:
    "BioNexus helps biotechnology students, researchers, lecturers and laboratories analyse biological data, interpret results and understand scientific literature — with validated computation and clearly labelled AI explanations.",
  // Set your real domain once you have one (used for SEO metadata).
  url: process.env.NEXT_PUBLIC_SITE_URL || "https://bionexus.co.ke",
  // Add a public contact email when you have one; leave empty to hide it.
  contactEmail: process.env.NEXT_PUBLIC_CONTACT_EMAIL || "hello@bionexus.co.ke",
  privacyEmail: "privacy@bionexus.co.ke",
  supportEmail: "support@bionexus.co.ke",
  founder: "Jack Odoyo Otieno",
  github: "https://github.com/Jack333-cell",
  appUrl: "/tools",
  streamlitUrl: "https://bionexus-app.streamlit.app",
};

export const nav = [
  { href: "/features", label: "Features" },
  { href: "/demo", label: "Live demo" },
  { href: "/#how-it-works", label: "How it works" },
  { href: "/#pricing", label: "Pricing" },
  { href: "/about", label: "About" },
];
