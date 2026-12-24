// The accessibility rules shared by the e2e tests: WCAG 2.0 to 2.2, levels A and AA.
import AxeBuilder from "@axe-core/playwright";
import { expect, type Page } from "@playwright/test";

/** One line per rule the page breaks as it stands now, naming up to three of the places. */
export async function axeProblems(page: Page): Promise<string[]> {
  // The page's own content can come later than the frame around it. Waiting for the animations below isn't enough then:
  // a placeholder pulses for ever, so that wait would end just as the content takes its place, still see-through.
  await expect(page.getByText(/^(Loading…|Checking…)$/).filter({ visible: true })).toHaveCount(0);
  // Buttons and links fade to their new colour, for example when light turns into dark. The rules are about the colours
  // a visitor reads, not the ones a fade passes through, so let it end first. Only what is drawn counts: a browser never
  // finishes the fade of a button inside a closed part of the page.
  await page.evaluate(async () => {
    const drawn = document.getAnimations().filter((a) => (a.effect as KeyframeEffect).target?.checkVisibility());
    await Promise.allSettled(drawn.map((a) => a.finished));
  });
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
