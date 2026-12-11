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

export const CONSENT_KEY = "bnx-ads-consent";
export const CONSENT_EVENT = "bnx-ads-consent-change";

export type Consent = "granted" | "denied";

/** The visitor's choice, or null if they have not been asked yet. */
export function readConsent(): Consent | null {
  if (typeof window === "undefined") return null;
  try {
    const v = localStorage.getItem(CONSENT_KEY);
    return v === "granted" || v === "denied" ? v : null;
  } catch {
    return null; // private mode or storage disabled: treat as not asked
  }
}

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
