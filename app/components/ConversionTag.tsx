"use client";

import Script from "next/script";
import { useEffect, useState } from "react";
import { ADS_ID, CONSENT_EVENT, readConsent } from "../lib/analytics";

/**
 * Loads the Google Ads tag only when a campaign is configured AND the visitor
 * has allowed it. Before that, no third-party script is fetched and no
 * advertising cookie is set.
 */
export default function ConversionTag() {
  const [allowed, setAllowed] = useState(false);

  useEffect(() => {
    if (!ADS_ID) return;
    setAllowed(readConsent() === "granted");
    const onChange = (e: Event) => {
      setAllowed((e as CustomEvent).detail === "granted");
    };
    window.addEventListener(CONSENT_EVENT, onChange);
    return () => window.removeEventListener(CONSENT_EVENT, onChange);
  }, []);

  if (!ADS_ID || !allowed) return null;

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
gtag('consent', 'default', { ad_storage: 'granted', ad_user_data: 'granted', ad_personalization: 'denied', analytics_storage: 'denied' });
gtag('js', new Date());
gtag('config', '${ADS_ID}', { anonymize_ip: true });`}
      </Script>
    </>
  );
}
