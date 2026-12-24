// Draws the picture that a chat shows beside a link to the site, and the icons for the home screen of a phone, from the
// site's own icon, colours, font and home page. They change only when one of those does.
import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { SITE_NAME } from "../../src/lib/site";

// Phones cut the icon to a shape of their own, so its colour has to reach the edges.
const ICON = readFileSync("src/app/icon.svg", "utf8").replace('rx="7"', "");

test("the icons", async ({ browser }, info) => {
  test.skip(info.project.name !== "home", "once is enough");
  for (const [size, path] of [
    [180, "src/app/apple-icon.png"],
    [192, "public/icon-192.png"],
    [512, "public/icon-512.png"],
  ] as const) {
    const page = await browser.newPage({ viewport: { width: size, height: size }, deviceScaleFactor: 1 });
    await page.setContent(`<style>* { margin: 0 } svg { display: block; width: 100vw }</style>${ICON}`);
    await page.screenshot({ path });
    await page.close();
  }
});

test("the picture for a shared link", async ({ browser, baseURL }, info) => {
  test.skip(info.project.name !== "home", "once is enough");
  const page = await browser.newPage({ baseURL, viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
  await page.goto("/");
  const overview = readFileSync("src/app/pictures/overview-light.webp").toString("base64");
  await page.evaluate(
    ([icon, name, picture]) => {
      document.body.innerHTML = `
        <div style="position: fixed; inset: 0; overflow: hidden; background: linear-gradient(115deg, var(--band), var(--band-warm))">
          <div style="position: absolute; left: 64px; top: 0; bottom: 0; width: 470px; display: flex; flex-direction: column; justify-content: center; gap: 28px">
            <div style="display: flex; align-items: center; gap: 18px; font-size: 26px; font-weight: 600">
              <div style="width: 64px; border-radius: 14px; overflow: hidden">${icon}</div>${name}
            </div>
            <div style="font-size: 54px; font-weight: 700; line-height: 1.12; letter-spacing: -0.025em; text-wrap: balance">From a posted job to an accepted offer</div>
            <div style="font-size: 25px; line-height: 1.4">For students, placement officers and recruiters. A demo, with no real users.</div>
          </div>
          <img src="data:image/webp;base64,${picture}" style="position: absolute; left: 590px; top: 80px; width: 900px; max-width: none; border-radius: 16px; border: 8px solid var(--card); box-shadow: 0 30px 70px rgb(20 30 45 / 0.3)">
        </div>`;
    },
    [ICON, SITE_NAME, overview] as const,
  );
  await expect(page.locator("img")).toBeVisible();
  await page.locator("img").evaluate((el: HTMLImageElement) => el.decode());
  await page.screenshot({ path: "src/app/opengraph-image.jpg", type: "jpeg", quality: 88 });
  await page.close();
});
