import type { Metadata } from "next";
import { pageMetadata } from "../../../lib/seo";
import { calculatorBySlug } from "../calculators";

export const metadata: Metadata = pageMetadata("/tools/protein/molecular-weight", calculatorBySlug["molecular-weight"].seo);

export default function Layout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
