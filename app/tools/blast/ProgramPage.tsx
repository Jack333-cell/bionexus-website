// Server-rendered body shared by the named BLAST program pages.
// Only BlastTool is a client component; everything below it is static HTML.

import Link from "next/link";
import { BreadcrumbStructuredData, FaqStructuredData } from "../../components/StructuredData";
import BlastTool from "./BlastTool";
import type { ProgramPage as Program } from "./programs";
import { programs } from "./programs";

export default function ProgramPage({ program }: { program: Program }) {
  const others = programs.filter((p) => p.slug !== program.slug);
  const path = `/tools/blast/${program.slug}`;
  return (
    <>
      <BreadcrumbStructuredData
        trail={[
          { name: "BioNexus", path: "/" },
          { name: "Tools", path: "/tools" },
          { name: "BLAST", path: "/tools/blast" },
          { name: program.slug, path },
        ]}
      />
      <FaqStructuredData items={program.faqs} />

      <h1 className="tools-title">{program.h1}</h1>
      <p className="small">{program.lede}</p>

      <BlastTool initialProgram={program.slug} />

      <section className="tool-seo" aria-labelledby="about-this-program">
        <h2 id="about-this-program">About {program.slug}</h2>
        {program.sections.map((s) => (
          <div key={s.heading}>
            <h3>{s.heading}</h3>
            <p>{s.body}</p>
          </div>
        ))}

        <h2>Common questions</h2>
        <dl className="tool-faq">
          {program.faqs.map((f) => (
            <div key={f.q}>
              <dt>{f.q}</dt>
              <dd>{f.a}</dd>
            </div>
          ))}
        </dl>

        <h2>The other BLAST programs</h2>
        <ul className="tool-related">
          {others.map((p) => (
            <li key={p.slug}>
              <Link href={`/tools/blast/${p.slug}`}>{p.h1}</Link>
            </li>
          ))}
          <li>
            <Link href="/tools/blast">All four programs on one page</Link> — switch between them without
            losing a running search.
          </li>
        </ul>

        <p className="small">
          Part of <Link href="/tools">the free BioNexus bioinformatics toolkit</Link>. Searches run on the
          EMBL-EBI Job Dispatcher and hits are reported exactly as BLAST returns them; AI is used only to
          explain results, and is labelled wherever it appears.
        </p>
      </section>
    </>
  );
}
