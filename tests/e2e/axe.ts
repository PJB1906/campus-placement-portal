// The accessibility rules shared by the e2e tests: WCAG 2.0 to 2.2, levels A and AA.
import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";

/** One line per rule the page breaks as it stands now, naming up to three of the places. */
export async function axeProblems(page: Page): Promise<string[]> {
  const result = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  return result.violations.map((v) => {
    const where = v.nodes
      .slice(0, 3)
      .map((n) => n.target.join(" "))
      .join(" | ");
    return `${v.id} [${v.impact}] ${v.nodes.length} place(s): ${where}`;
  });
}
