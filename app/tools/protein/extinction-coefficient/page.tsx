import CalculatorPage from "../CalculatorPage";
import { calculatorBySlug } from "../calculators";

export default function Page() {
  return <CalculatorPage calc={calculatorBySlug["extinction-coefficient"]} />;
}
