import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "You're offline", robots: { index: false } };

export default function OfflinePage() {
  return (
    <>
      <div className="page-hero">
        <div className="container">
          <div className="eyebrow">Offline</div>
          <h1>You&apos;re offline</h1>
          <p>BioNexus needs an internet connection for analyses, PubMed and AI explanations. Reconnect and try again.</p>
        </div>
      </div>
      <section>
        <div className="container prose">
          <p>
            Pages you visited recently — and the <Link href="/demo">DNA demo</Link>, which runs entirely on your device —
            may still work while you&apos;re offline.
          </p>
          <p><Link href="/" className="btn btn-primary">Try again</Link></p>
        </div>
      </section>
    </>
  );
}
