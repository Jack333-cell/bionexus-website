import Link from "next/link";
import Logo from "./Logo";
import { site } from "../lib/site";
import { features } from "../lib/content";

export default function Footer() {
  return (
    <footer className="site-footer">
      <div className="container">
        <div className="footer-grid">
          <div>
            <div className="brand" style={{ color: "#fff", marginBottom: 12 }}>
              <Logo /> <span>Bio<b>Nexus</b></span>
            </div>
            <p style={{ margin: 0, maxWidth: 320 }}>{site.tagline}. Validated computation, clearly labelled AI.</p>
          </div>
          <div>
            <h5>Platform</h5>
            {features.slice(0, 5).map((f) => (
              <Link key={f.slug} href={`/features#${f.slug}`}>{f.title}</Link>
            ))}
          </div>
          <div>
            <h5>Explore</h5>
            <a href={site.appUrl} target="_blank" rel="noopener">Open the app ↗</a>
            <Link href="/demo">Live DNA demo</Link>
            <Link href="/#how-it-works">How it works</Link>
            <Link href="/#pricing">Pricing</Link>
            <Link href="/#faq">FAQ</Link>
          </div>
          <div>
            <h5>Company</h5>
            <Link href="/about">About BioNexus</Link>
            <Link href="/#waitlist">Early access</Link>
            <Link href="/feedback">Send feedback</Link>
            <Link href="/privacy">Privacy Policy</Link>
            <Link href="/terms">Terms of Use</Link>
            {site.contactEmail && <a href={`mailto:${site.contactEmail}`}>{site.contactEmail}</a>}
          </div>
        </div>
        <div className="footer-base">
          <span>© {new Date().getFullYear()} {site.name}. Founded by {site.founder}.</span>
          <span>AI explanations are not a substitute for expert review.</span>
        </div>
      </div>
    </footer>
  );
}
