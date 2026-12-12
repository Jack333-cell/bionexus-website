import type { Metadata } from "next";
import { pageMetadata } from "../../../lib/seo";
import { programBySlug } from "../programs";

export const metadata: Metadata = pageMetadata("/tools/blast/blastx", programBySlug["blastx"].seo);

export default function Layout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
