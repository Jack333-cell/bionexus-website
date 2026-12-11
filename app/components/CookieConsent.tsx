"use client";

import { useEffect, useState } from "react";
import { ADS_ID, CONSENT_EVENT, CONSENT_KEY, readConsent } from "../lib/analytics";

/**
 * Asks before any advertising cookie is set.
 *
 * Shown only when a campaign is actually configured: with no ads running the
 * site sets no advertising cookies, so a banner would be theatre. Until the
 * visitor chooses, the Google tag is not loaded at all.
 */
export default function CookieConsent() {
  const [show, setShow] = useState(false);

  useEffect(() => {
    if (!ADS_ID) return;
    if (readConsent() === null) setShow(true);
  }, []);

  function choose(value: "granted" | "denied") {
    try {
      localStorage.setItem(CONSENT_KEY, value);
    } catch {
      /* private mode: the choice simply isn't remembered */
    }
    window.dispatchEvent(new CustomEvent(CONSENT_EVENT, { detail: value }));
    setShow(false);
  }

  if (!show) return null;

  return (
    <div className="cookie-consent" role="dialog" aria-modal="false" aria-labelledby="cc-title">
      <div className="cookie-consent-text">
        <b id="cc-title">Measuring our adverts</b>
        <p>
          We&rsquo;d like to set one Google cookie to count how many people who click a BioNexus advert go on to run an
          analysis. It never receives your sequences, files or results. The tools work exactly the same either way.{" "}
          <a href="/privacy">Privacy policy</a>
        </p>
      </div>
      <div className="cookie-consent-actions">
        <button type="button" className="btn btn-outline btn-sm" onClick={() => choose("denied")}>
          No thanks
        </button>
        <button type="button" className="btn btn-primary btn-sm" onClick={() => choose("granted")}>
          Allow
        </button>
      </div>
    </div>
  );
}
