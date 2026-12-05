import type { Metadata } from "next";
import { pageMetadata } from "../../lib/seo";
import ToolSeoFooter from "../ToolSeoFooter";
import { toolFaqs } from "../faqs";

const PATH = "/tools/microbiome";
export const metadata: Metadata = pageMetadata(PATH);

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <>
      {children}
      <ToolSeoFooter path={PATH} faqs={toolFaqs[PATH]} />
    </>
  );
}
