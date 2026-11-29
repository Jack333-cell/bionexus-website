import Link from "next/link";
import { site } from "../lib/site";

export const EFFECTIVE_DATE = "29 November 2026";

export function ContactLine() {
  return site.contactEmail ? (
    <>
      email <a href={`mailto:${site.contactEmail}`}>{site.contactEmail}</a> or use our{" "}
      <Link href="/feedback?type=Privacy%20request">feedback form</Link> (choose “Privacy request”)
    </>
  ) : (
    <>
      use our <Link href="/feedback?type=Privacy%20request">feedback form</Link> and choose “Privacy request”
    </>
  );
}

export default function LegalPage({ eyebrow, title, intro, children }: {
  eyebrow: string; title: string; intro: string; children: React.ReactNode;
}) {
  return (
    <>
      <div className="page-hero">
        <div className="container">
          <div className="eyebrow">{eyebrow}</div>
          <h1>{title}</h1>
          <p>{intro}</p>
        </div>
      </div>
      <section>
        <div className="container prose legal">
          <p className="small">Effective {EFFECTIVE_DATE}</p>
          {children}
        </div>
      </section>
    </>
  );
}
