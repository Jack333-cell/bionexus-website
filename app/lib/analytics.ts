// Google Ads conversion measurement.
//
// Inert unless NEXT_PUBLIC_GOOGLE_ADS_ID is set, so the tag ships nothing to
// Google until the campaign is actually running. The conversion we care about
// is "someone ran an analysis", not "someone loaded a page".

declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
  }
}

export const ADS_ID = process.env.NEXT_PUBLIC_GOOGLE_ADS_ID || "";
export const ADS_LABEL = process.env.NEXT_PUBLIC_GOOGLE_ADS_CONVERSION_LABEL || "";

/** Count one completed analysis. Safe to call when tracking is off. */
export function trackAnalysis(tool: string) {
  if (!ADS_ID || !ADS_LABEL) return;
  if (typeof window === "undefined" || typeof window.gtag !== "function") return;
  try {
    window.gtag("event", "conversion", {
      send_to: `${ADS_ID}/${ADS_LABEL}`,
      value: 0,
      currency: "USD",
      bn_tool: tool,
    });
  } catch {
    /* measurement must never break an analysis */
  }
}
