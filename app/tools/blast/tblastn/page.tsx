import ProgramPage from "../ProgramPage";
import { programBySlug } from "../programs";

export default function Page() {
  return <ProgramPage program={programBySlug["tblastn"]} />;
}
