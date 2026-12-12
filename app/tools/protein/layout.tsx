import type { Metadata } from "next";
import { pageMetadata } from "../../lib/seo";

export const metadata: Metadata = pageMetadata("/tools/protein");

export default function Layout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
