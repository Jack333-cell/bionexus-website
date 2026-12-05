import type { Metadata } from "next";
import { Suspense } from "react";
import FeedbackForm from "../components/FeedbackForm";

export const metadata: Metadata = {
  title: "Feedback",
  description: "Tell us what works, what's missing and what's confusing in BioNexus.",
  alternates: { canonical: "/feedback" },
};

export default function FeedbackPage() {
  return (
    <>
      <div className="page-hero">
        <div className="container">
          <div className="eyebrow">Feedback</div>
          <h1>Help shape BioNexus</h1>
          <p>
            Found a bug, missing a tool, or confused by a result? Tell us — every message is read and directly decides
            what we build next.
          </p>
        </div>
      </div>
      <section>
        <div className="container" style={{ maxWidth: 720 }}>
          <div className="panel">
            <Suspense fallback={null}>
              <FeedbackForm />
            </Suspense>
          </div>
        </div>
      </section>
    </>
  );
}
