import Link from "next/link";
import ToolSeoFooter from "../ToolSeoFooter";
import { toolFaqs } from "../faqs";
import DockingTool from "./DockingTool";

const PATH = "/tools/docking";

// Server component. The explainer and footer below are static HTML, which is
// all a search engine sees of this page -- the tool itself renders client-side.
// The route path is unchanged, so the cross-origin isolation headers in
// next.config.mjs that AutoDock Vina needs for threading still apply.
export default function Page() {
  return (
    <>
      <DockingTool />

      <section className="tool-seo" aria-labelledby="about-docking">
        <h2 id="about-docking">AutoDock Vina, running on your own computer</h2>
        <p>
          Molecular docking predicts how a small molecule sits in a protein binding site and scores how
          favourable that fit is. Normally it means installing AutoDock Vina and a toolchain to prepare
          files, or sending your structure to someone else&apos;s queue. This page does neither: Vina 1.2.3 is
          compiled to WebAssembly through <a href="https://durrantlab.pitt.edu/webina/" target="_blank" rel="noopener">Webina</a>,
          so the search runs on your processor and your receptor never leaves the machine.
        </p>

        <h3>What the run actually does</h3>
        <p>
          Open Babel prepares both structures in the browser — adding hydrogens, assigning atom types and
          writing PDBQT — then Vina searches the box you defined and returns up to nine poses ranked by
          estimated binding free energy in kcal/mol. Waters, ions and any bound ligand are stripped from the
          receptor first, which is what you would do by hand before a command-line run. Every parameter is
          shown, the random seed is fixed at 42, and you can download a Vina config file to reproduce the
          same run on a desktop install.
        </p>

        <h3>Reading the affinity score</h3>
        <p>
          More negative is stronger. Around −7 to −10 kcal/mol is typical for a good small-molecule binder,
          but the number is a scoring-function estimate for ranking poses, not a measured affinity — it will
          not reliably tell you that one compound binds twice as tightly as another. Treat docking as a way
          to generate hypotheses and prioritise what to test, and check the top pose makes chemical sense
          against the contact residues listed beneath it.
        </p>

        <h3>Where it is weakest</h3>
        <p>
          The receptor is held rigid, so a pocket that must open to accept your ligand will dock poorly.
          Scoring also ignores explicit water, and metal coordination is handled crudely. If the box is too
          large the search spreads thin and pose quality drops, which is usually the real cause of a
          disappointing result rather than the ligand itself. Raising exhaustiveness helps a flexible ligand;
          it does not fix a badly placed box.
        </p>

        <p className="small">
          Related: <Link href="/tools/databases">fetch a receptor from the PDB or AlphaFold</Link>,{" "}
          <Link href="/tools/visualise">view a structure in 3D</Link>, or{" "}
          <Link href="/tools/protein">check the protein&apos;s properties</Link> before docking.
        </p>
      </section>

      <ToolSeoFooter path={PATH} faqs={toolFaqs[PATH]} />
    </>
  );
}
