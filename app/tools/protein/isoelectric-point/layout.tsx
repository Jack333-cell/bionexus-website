import type { Metadata } from "next";
import { pageMetadata } from "../../../lib/seo";
import { calculatorBySlug } from "../calculators";

export const metadata: Metadata = pageMetadata("/tools/protein/isoelectric-point", calculatorBySlug["isoelectric-point"].seo);

export default function Layout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
