/**
 * Checks of the live site from outside, used by `npm run check:live`. They only read: each page is asked for once,
 * nothing signs in, and no page view is counted (that takes a browser running the page's script).
 */

/** What each answer must carry. A copy on purpose: next.config.ts sets the real ones. */
export const SECURITY_HEADERS: Record<string, string> = {
  "content-security-policy": "frame-ancestors 'none'; form-action 'self'; base-uri 'self'; object-src 'none'",
  "x-frame-options": "DENY",
  "x-content-type-options": "nosniff",
  "referrer-policy": "strict-origin-when-cross-origin",
  "permissions-policy": "camera=(), microphone=(), geolocation=()",
};

/** Pages a visitor who isn't logged in must be sent away from, and the login page each of them leads to. */
const CLOSED_PAGES = {
  "/account": "/login",
  "/student": "/login/student",
  "/recruiter": "/login/recruiter",
  "/officer": "/login/officer",
  "/officer/reports/export": "/login/officer",
};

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

type Answer = { status: number; headers: Headers; body: string };

/** Asks for one address, without following a redirect. When no answer comes, says why instead. */
async function ask(url: string, get: typeof fetch): Promise<Answer | string> {
  try {
    const response = await get(url, { redirect: "manual", signal: AbortSignal.timeout(20_000) });
    return { status: response.status, headers: response.headers, body: await response.text() };
  } catch (err) {
    return `no answer (${err instanceof Error ? err.name : "unknown error"})`;
  }
}

/** The page answers with this status and shows this text. */
const shows =
  (status: number, text: string) =>
  (answer: Answer): string | null => {
    if (answer.status !== status) return `answered ${answer.status}, not ${status}`;
    return answer.body.includes(text) ? null : `doesn't show "${text}"`;
  };

/** Asks for each page once, then runs every check. `figures` is how many benchmark figures the live database holds. */
export async function checkLive(site: string, figures: number, get: typeof fetch = fetch): Promise<CheckResult[]> {
  const paths = ["/", "/login", "/benchmarks", "/no-such-page", "/cron/cleanup", ...Object.keys(CLOSED_PAGES)];
  const overHttp = site.startsWith("https:") ? ask(`${site.replace("https:", "http:")}/`, get) : null;
  const answers = new Map(await Promise.all(paths.map(async (path) => [path, await ask(site + path, get)] as const)));

  const check = (name: string, answer: Answer | string, judge: (answer: Answer) => string | null): CheckResult => ({
    name,
    problem: typeof answer === "string" ? answer : judge(answer),
  });
  /** The redirect leads to this page of this site: the same site, not only the same path. */
  const leadsTo = (path: string, { headers }: Answer): boolean => {
    const target = headers.get("location") ?? "";
    return target !== "" && URL.canParse(target, site) && new URL(target, site).href === site + path;
  };

  const results = [
    check("home page", answers.get("/")!, shows(200, "Campus Placement Portal")),
    check("login page", answers.get("/login")!, shows(200, "Log in")),
    check("benchmark figures", answers.get("/benchmarks")!, ({ status, body }) => {
      if (status !== 200) return `answered ${status}, not 200`;
      const shown = countFigures(body);
      return shown === figures ? null : `shows ${shown} figures, not ${figures}`;
    }),
    check("unknown page", answers.get("/no-such-page")!, shows(404, "Page not found")),
    check("cleanup needs its secret", answers.get("/cron/cleanup")!, ({ status }) =>
      status === 401 ? null : `answered ${status} to a call without the secret, not 401`,
    ),
    ...Object.entries(CLOSED_PAGES).map(([path, login]) =>
      check(`${path} is closed`, answers.get(path)!, (answer) => {
        if (answer.status !== 307) return `answered ${answer.status} instead of sending visitors to a login page`;
        return leadsTo(login, answer) ? null : `sends visitors somewhere other than this site's ${login}`;
      }),
    ),
  ];

  const wrongHeaders = [...answers].flatMap(([path, answer]) =>
    typeof answer === "string"
      ? [] // its own check above says that it didn't answer
      : Object.entries(SECURITY_HEADERS)
          .filter(([name, value]) => answer.headers.get(name) !== value)
          .map(([name]) => `${name} on ${path}`),
  );
  results.push({
    name: "security headers",
    problem: wrongHeaders.length === 0 ? null : `missing or different: ${wrongHeaders.join(", ")}`,
  });

  if (overHttp) {
    results.push(
      check("plain http", await overHttp, (answer) =>
        [301, 308].includes(answer.status) && leadsTo("/", answer)
          ? null
          : "doesn't move visitors to the https address",
      ),
    );
  }
  return results;
}
