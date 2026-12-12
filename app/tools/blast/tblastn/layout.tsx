import type { Metadata } from "next";
import { pageMetadata } from "../../../lib/seo";
import { programBySlug } from "../programs";

export const metadata: Metadata = pageMetadata("/tools/blast/tblastn", programBySlug["tblastn"].seo);

export default function Layout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
