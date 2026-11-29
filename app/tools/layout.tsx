import type { Metadata } from "next";
import { ToolsNav } from "./components";

export const metadata: Metadata = {
  title: { default: "BioNexus Tools", template: "%s · BioNexus Tools" },
  description: "DNA and protein analysis, PubMed search, AI explanations and reports.",
};

export default function ToolsLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="tools-shell">
      <ToolsNav />
      <div className="container tools-main">{children}</div>
    </div>
  );
}
