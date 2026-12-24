/**
 * Checks of the live site from outside, used by `npm run check:live`. They only read: each asks for one page,
 * nothing signs in, and no page view is counted (that takes a browser running the page's script).
 */

/** What every response must carry. A copy on purpose: next.config.ts sets the real ones. */
export const SECURITY_HEADERS: Record<string, string> = {
  "content-security-policy": "frame-ancestors 'none'",
  "x-frame-options": "DENY",
  "x-content-type-options": "nosniff",
  "referrer-policy": "strict-origin-when-cross-origin",
  "permissions-policy": "camera=(), microphone=(), geolocation=()",
};

/** Pages a visitor who hasn't started a demo must be sent away from. */
const CLOSED_PAGES = ["/account", "/onboarding", "/student", "/recruiter", "/officer", "/officer/reports/export"];

/** `problem` says what is wrong, or is null when the check passes. */
export type CheckResult = { name: string; problem: string | null };

/** The site's own address, without any page. Only https, or http on this computer. */
export function liveAddress(input: string): string {
  const url = URL.canParse(input) ? new URL(input) : null;
  const onThisComputer = url?.protocol === "http:" && ["localhost", "127.0.0.1"].includes(url.hostname);
  if (!url || (url.protocol !== "https:" && !onThisComputer)) {
    throw new Error("Give the site's full address, starting with https:// (or http://localhost while testing).");
  }
  return url.origin;
}

/** How many published values the Benchmarks page shows. Scripts are left out: they hold a second copy. */
export function countFigures(html: string): number {
  const text = html
    .replace(/<script[\s\S]*?<\/script>/g, "")
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<[^>]+>/g, " ");
  const row = /Graduating:\s*([^·]+?)\s*·\s*Placed:\s*([^·]+?)\s*·\s*Median salary:\s*(not published|₹[\d,]+)/g;
  return [...text.matchAll(row)].flatMap((m) => m.slice(1)).filter((value) => value !== "not published").length;
}

/** Runs every check at once. `figures` is how many benchmark figures the live database holds. */
export async function checkLive(site: string, figures: number, get: typeof fetch = fetch): Promise<CheckResult[]> {
  async function check(
    name: string,
    url: string,
    judge: (response: Response) => string | null | Promise<string | null>,
  ): Promise<CheckResult> {
    try {
      const response = await get(url, { redirect: "manual", signal: AbortSignal.timeout(20_000) });
      return { name, problem: await judge(response) };
    } catch (err) {
      return { name, problem: `no answer (${err instanceof Error ? err.name : "unknown error"})` };
    }
  }

  /** The page answers with this status and shows this text. */
  const shows = (status: number, text: string) => async (response: Response) => {
    if (response.status !== status) return `answered ${response.status}, not ${status}`;
    return (await response.text()).includes(text) ? null : `doesn't show "${text}"`;
  };

  const checks = [
    check("home page", `${site}/`, shows(200, "Campus Placement Portal")),
    check("security headers", `${site}/`, (response) => {
      const wrong = Object.entries(SECURITY_HEADERS).filter(([name, value]) => response.headers.get(name) !== value);
      return wrong.length === 0 ? null : `missing or different: ${wrong.map(([name]) => name).join(", ")}`;
    }),
    check("benchmark figures", `${site}/benchmarks`, async (response) => {
      if (response.status !== 200) return `answered ${response.status}, not 200`;
      const shown = countFigures(await response.text());
      return shown === figures ? null : `shows ${shown} figures, not ${figures}`;
    }),
    ...CLOSED_PAGES.map((page) =>
      check(`${page} is closed`, `${site}${page}`, (response) => {
        const target = response.headers.get("location");
        if (response.status !== 307 || !target) return `answered ${response.status} instead of sending visitors home`;
        const { pathname } = new URL(target, site);
        return pathname === "/" ? null : `sends visitors to ${pathname}, not to the home page`;
      }),
    ),
    check("unknown page", `${site}/no-such-page`, shows(404, "Page not found")),
  ];
  if (site.startsWith("https:")) {
    checks.push(
      check("plain http", `${site.replace("https:", "http:")}/`, (response) => {
        const target = response.headers.get("location") ?? "";
        const sentOn = [301, 308].includes(response.status) && target.startsWith("https://");
        return sentOn ? null : `answered ${response.status} instead of moving to https`;
      }),
    );
  }
  return Promise.all(checks);
}
