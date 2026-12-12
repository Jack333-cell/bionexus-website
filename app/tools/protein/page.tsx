import ToolSeoFooter from "../ToolSeoFooter";
import { toolFaqs } from "../faqs";
import ProteinTool from "./ProteinTool";

const PATH = "/tools/protein";

// Server component: the footer below is static HTML and must not be pulled into
// the client bundle. It lives here rather than in layout.tsx so that the named
// calculator pages nested under this route do not inherit it.
export default function Page() {
  return (
    <>
      <ProteinTool />
      <ToolSeoFooter path={PATH} faqs={toolFaqs[PATH]} />
    </>
  );
}
