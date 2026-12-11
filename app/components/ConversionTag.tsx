"use client";

import Script from "next/script";
import { ADS_ID } from "../lib/analytics";

/**
 * Loads the Google Ads tag, and only when NEXT_PUBLIC_GOOGLE_ADS_ID is set.
 * With no campaign running, no third-party script is loaded at all.
 */
export default function ConversionTag() {
  if (!ADS_ID) return null;
  return (
    <>
      <Script
        id="gtag-src"
        src={`https://www.googletagmanager.com/gtag/js?id=${ADS_ID}`}
        strategy="afterInteractive"
      />
      <Script id="gtag-init" strategy="afterInteractive">
        {`window.dataLayer = window.dataLayer || [];
function gtag(){dataLayer.push(arguments);}
window.gtag = gtag;
gtag('js', new Date());
gtag('config', '${ADS_ID}', { anonymize_ip: true });`}
      </Script>
    </>
  );
}
