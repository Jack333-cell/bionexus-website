import ToolSeoFooter from "../ToolSeoFooter";
import { toolFaqs } from "../faqs";
import BlastTool from "./BlastTool";

const PATH = "/tools/blast";

// Server component: the footer below is static HTML and must not be pulled into
// the client bundle. It lives here rather than in layout.tsx so that the named
// program pages nested under this route do not inherit it.
export default function Page() {
  return (
    <>
      <BlastTool />
      <ToolSeoFooter path={PATH} faqs={toolFaqs[PATH]} />
    </>
  );
}
