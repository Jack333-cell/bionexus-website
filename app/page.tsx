import type { Metadata } from "next";
import Link from "next/link";
import Icon from "./components/Icon";
import Label from "./components/Label";
import { FaqStructuredData } from "./components/StructuredData";

export const metadata: Metadata = {
  title: { absolute: "BioNexus — Free Online Bioinformatics and Biotechnology Analysis Tools" },
  description:
    "Run BLAST, DNA and protein analysis, RNA-seq differential expression, single-cell clustering, molecular docking, phylogenetics and more — free in your browser. Results come from established scientific software; AI explains them in plain language.",
  alternates: { canonical: "/" },
  openGraph: { title: "BioNexus — Free Online Bioinformatics Tools", description: "BLAST, RNA-seq, docking, single-cell and more — free in your browser.", url: "/", type: "website", images: ["/opengraph-image"] },
  twitter: { card: "summary_large_image", images: ["/opengraph-image"] },
};
import WaitlistForm from "./components/WaitlistForm";
import { audience, faqs, features, pipeline, stack } from "./lib/content";
import { site } from "./lib/site";

function HelixBackground() {
  const rungs = Array.from({ length: 28 }, (_, i) => i);
  return (
    <svg className="helix-bg" viewBox="0 0 1200 600" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      {rungs.map((i) => {
        const x = 40 + i * 44;
        const y1 = 300 + 140 * Math.sin(i / 2.2);
        const y2 = 300 - 140 * Math.sin(i / 2.2);
        return (
          <g key={i}>
            <line x1={x} y1={y1} x2={x} y2={y2} stroke="#8fd3cf" strokeWidth="2" />
            <circle cx={x} cy={y1} r="5" fill="#8fd3cf" />
            <circle cx={x} cy={y2} r="5" fill="#0f8b8d" />
          </g>
        );
      })}
    </svg>
  );
}

export default function Home() {
  return (
    <>
      {/* ---------- HERO ---------- */}
      <section className="hero">
        <HelixBackground />
        <div className="container hero-grid">
          <div>
            <div className="eyebrow">Biotechnology · Bioinformatics · AI</div>
            <h1>
              Analyse bioinformatics with <em>real computation</em>. Understand it with AI.
            </h1>
            <p className="lead">
              BioNexus helps students, researchers, lecturers and laboratories analyse sequences and datasets,
              interpret results and read scientific literature — with validated scientific software doing the
              maths and AI doing the explaining.
            </p>
            <div className="hero-cta">
              <a href={site.appUrl} className="btn btn-primary">Start analysing — free</a>
              <Link href="/demo" className="btn btn-ghost">Try the quick DNA demo</Link>
            </div>
            <p className="hero-note">Beta now live and free · Built on Biopython, NCBI, Gemini and Groq</p>
          </div>

          <div className="result-card" aria-label="Example BioNexus result">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <strong>human_INS_CDS</strong>
              <Label kind="computed" />
            </div>
            <div className="seq">ATGGCCCTGTGGATGCGCCTCCTGCCCCTGCTGGCGCTGCTGGCCCTCTGGGGACCTGACCCAGCC…</div>
            <div className="metric-row">
              <div className="metric"><small>Length</small><strong>333 nt</strong></div>
              <div className="metric"><small>GC</small><strong>64.56%</strong></div>
              <div className="metric"><small>ORF</small><strong>110 aa</strong></div>
            </div>
            <Label kind="ai" />
            <div className="ai-box" style={{ marginTop: 10 }}>
              A GC-rich coding sequence whose longest ORF encodes a 110-residue protein — consistent with
              preproinsulin. Confirm the identity with BLAST before reporting.
            </div>
          </div>
        </div>
      </section>

      {/* ---------- PRINCIPLE ---------- */}
      <section>
        <div className="container">
          <div className="section-head">
            <div className="kicker">Our core principle</div>
            <h2>Two kinds of output. Never mixed up.</h2>
            <p>
              Language models are good at explaining, not at calculating. BioNexus keeps the two apart, and
              labels every result so you always know what you can cite and what you should verify.
            </p>
          </div>
          <div className="principle">
            <div className="principle-card computed">
              <Label kind="computed" />
              <h3>Validated computational results</h3>
              <p style={{ margin: 0, color: "var(--muted)" }}>Produced by established scientific software — reproducible and citable.</p>
              <ul>
                <li>Sequence properties with Biopython</li>
                <li>Similarity searches with NCBI BLAST</li>
                <li>Statistics with SciPy and statsmodels</li>
                <li>Software versions and parameters recorded</li>
              </ul>
            </div>
            <div className="principle-card ai">
              <Label kind="ai" />
              <h3>AI-generated explanations</h3>
              <p style={{ margin: 0, color: "var(--muted)" }}>Written by a language model from the computed results it is given.</p>
              <ul>
                <li>Plain-language interpretation of results</li>
                <li>Method and concept explanations</li>
                <li>Paper summaries linked to the source</li>
                <li>Never invents numbers — always marked for verification</li>
              </ul>
            </div>
          </div>
        </div>
      </section>

      {/* ---------- FEATURES ---------- */}
      <section className="alt">
        <div className="container">
          <div className="section-head">
            <div className="kicker">Platform</div>
            <h2>Everything a biotech researcher reaches for, in one place</h2>
            <p>Twelve tools that take you from raw sequence, structure or dataset to an explained, reproducible report.</p>
          </div>
          <div className="features">
            {features.map((f) => (
              <Link key={f.slug} href={f.status === "Live" && f.href ? f.href : `/features#${f.slug}`} className="feature" style={{ textDecoration: "none" }}>
                <div className="icon"><Icon name={f.icon} /></div>
                <h3>{f.title}</h3>
                <p>{f.summary}</p>
                <div className="tags">{f.labels.map((l) => <Label key={l} kind={l} />)}</div>
                <span className="status">{f.status}</span>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* ---------- HOW IT WORKS ---------- */}
      <section id="how-it-works">
        <div className="container">
          <div className="section-head">
            <div className="kicker">How it works</div>
            <h2>From upload to report in six steps</h2>
            <p>You own your analysis; external services each provide one well-defined capability.</p>
          </div>
          <div className="pipeline">
            {pipeline.map((s) => (
              <div className="step" key={s.title}>
                <h4>{s.title}</h4>
                <p>{s.text}</p>
                <Label kind={s.label} />
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ---------- AUDIENCE ---------- */}
      <section className="alt">
        <div className="container">
          <div className="section-head">
            <div className="kicker">Who it&apos;s for</div>
            <h2>Built for the people doing the science</h2>
          </div>
          <div className="audience">
            {audience.map((a) => (
              <div className="persona" key={a.title}>
                <h4>{a.title}</h4>
                <p>{a.text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ---------- STACK ---------- */}
      <section>
        <div className="container">
          <div className="section-head">
            <div className="kicker">Under the hood</div>
            <h2>Trusted open science, not a black box</h2>
            <p>BioNexus is built on the same tools used in research laboratories worldwide.</p>
          </div>
          <div className="stack">
            {stack.map((s) => (
              <div className="stack-item" key={s.role}>
                <small>{s.role}</small>
                <strong>{s.tool}</strong>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ---------- PRICING ---------- */}
      <section id="pricing" className="alt">
        <div className="container">
          <div className="section-head center">
            <div className="kicker">Pricing</div>
            <h2>Free while we grow</h2>
            <p>Start free today. Paid plans arrive as BioNexus moves to faster, private AI models.</p>
          </div>
          <div className="pricing">
            <div className="plan featured">
              <h3>Early Access</h3>
              <div className="price">Free</div>
              <p className="small">For students and individual researchers</p>
              <ul>
                <li>DNA and protein analysis</li>
                <li>AI research assistant (daily limits)</li>
                <li>PubMed paper summaries</li>
                <li>BLAST searches and gene expression analysis</li>
                <li>Charts and PDF reports</li>
              </ul>
              <a href={site.appUrl} className="btn btn-primary">Start analysing — free</a>
            </div>
            <div className="plan">
              <h3>Pro</h3>
              <div className="price">Coming soon</div>
              <p className="small">For MSc/PhD researchers and lecturers</p>
              <ul>
                <li>Higher AI limits and faster models</li>
                <li>Higher BLAST and expression limits</li>
                <li>Larger datasets and DESeq2-style count models</li>
                <li>Saved projects and history</li>
              </ul>
              <Link href="/#waitlist" className="btn btn-outline">Get notified</Link>
            </div>
            <div className="plan">
              <h3>Lab &amp; Institution</h3>
              <div className="price">Contact us</div>
              <p className="small">For laboratories, departments and companies</p>
              <ul>
                <li>Team workspaces and shared projects</li>
                <li>Private, non-training AI tier</li>
                <li>Teaching licences for courses</li>
                <li>Priority support</li>
              </ul>
              <Link href="/#waitlist" className="btn btn-outline">Register interest</Link>
            </div>
          </div>
        </div>
      </section>

      {/* ---------- ROADMAP ---------- */}
      <section>
        <div className="container">
          <div className="section-head">
            <div className="kicker">Roadmap</div>
            <h2>The platform is live — and growing</h2>
          </div>
          <div className="roadmap">
            <div className="phase"><span className="status">Done</span><h4>Website &amp; demo</h4><p>Public website, live DNA demo and early-access list.</p></div>
            <div className="phase now"><Label kind="computed">Live now</Label><h4>Analysis tools (beta)</h4><p>DNA, protein, BLAST, gene expression, charts, paper assistant, AI assistant and reports. <a href={site.appUrl}>Use them now</a></p></div>
            <div className="phase"><span className="status">Then</span><h4>Deeper workflows</h4><p>Count-based RNA-seq models, multi-group designs, pathway enrichment and saved analyses.</p></div>
            <div className="phase"><span className="status">Later</span><h4>Teams &amp; paid tiers</h4><p>Accounts, saved projects, lab workspaces and private AI models.</p></div>
          </div>
        </div>
      </section>

      {/* ---------- FAQ ---------- */}
      <section id="faq" className="alt">
        <FaqStructuredData items={faqs} />
        <div className="container">
          <div className="section-head center">
            <div className="kicker">FAQ</div>
            <h2>Questions researchers ask</h2>
          </div>
          <div className="faq">
            {faqs.map((f) => (
              <details key={f.q}>
                <summary>{f.q}</summary>
                <p>{f.a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      {/* ---------- WAITLIST ---------- */}
      <section id="waitlist">
        <div className="container">
          <div className="cta-band">
            <div>
              <div className="eyebrow">Early access</div>
              <h2>Get updates as BioNexus grows</h2>
              <p>The beta app is open now. Join the list to hear first about new tools, accounts and lab plans.</p>
            </div>
            <WaitlistForm />
          </div>
        </div>
      </section>
    </>
  );
}
