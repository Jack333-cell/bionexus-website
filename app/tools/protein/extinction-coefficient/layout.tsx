import type { Metadata } from "next";
import { pageMetadata } from "../../../lib/seo";
import { calculatorBySlug } from "../calculators";

export const metadata: Metadata = pageMetadata("/tools/protein/extinction-coefficient", calculatorBySlug["extinction-coefficient"].seo);

export default function Layout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
