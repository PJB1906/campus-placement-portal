// The read-only checks of the live site (Phase 9, PR 9.1), run against a made-up site held in memory. The
// healthy site must pass every check, and each single fault must be found by the check meant for it.
import { describe, expect, it } from "vitest";
import { checkLive, countFigures, liveAddress, SECURITY_HEADERS } from "../../scripts/lib/live-checks";

const SITE = "https://demo.example.test";
const FIGURES = 5;

/** Two years of one institute, written the way React sends them, then the copy inside a script. */
const BENCHMARKS = `<main><h1>Benchmarks</h1>
<li><p>Graduating year <!-- -->2023-24</p><dl><div><dt>Graduating</dt> <dd data-figure="" class="x">400</dd></div><div><dt>Placed</dt> <dd data-figure="" class="x">300</dd></div><div><dt>Median salary</dt> <dd data-figure="" class="x">₹12,00,000 a year</dd></div></dl></li>
<li><p>Graduating year <!-- -->2022-23</p><dl><div><dt>Graduating</dt> <dd data-figure="" class="x">380</dd></div><div><dt>Placed</dt> <dd data-figure="" class="x">290</dd></div><div><dt>Median salary</dt> <dd class="x">not published</dd></div></dl></li>
</main><script>self.push('<dd data-figure="">400</dd>')</script>`;

type Answer = { status: number; body?: string; headers?: Record<string, string> };

function healthySite(): Record<string, Answer> {
  const sentTo = (location: string) => ({ status: 307, headers: { location } });
  return {
    "https://demo.example.test/": { status: 200, body: "<h1>Campus Placement Portal</h1>" },
    "http://demo.example.test/": { status: 308, headers: { location: "https://demo.example.test/" } },
    "https://demo.example.test/login": { status: 200, body: "<h1>Log in</h1>" },
    "https://demo.example.test/benchmarks": { status: 200, body: BENCHMARKS },
    "https://demo.example.test/account": sentTo("/login"),
    "https://demo.example.test/student": sentTo("/login/student"),
    "https://demo.example.test/recruiter": sentTo("/login/recruiter"),
    "https://demo.example.test/officer": sentTo("/login/officer"),
    "https://demo.example.test/officer/reports/export": sentTo("/login/officer"),
    "https://demo.example.test/cron/cleanup": { status: 401 },
    "https://demo.example.test/no-such-page": { status: 404, body: "<h1>Page not found</h1>" },
  };
}

/** Answers from the made-up site, and records how each page was asked for. */
function fakeFetch(site: Record<string, Answer>, asked: { url: string; method: string }[] = []): typeof fetch {
  return async (input, init) => {
    const url = String(input);
    asked.push({ url, method: init?.method ?? "GET" });
    const answer = site[url];
    if (!answer) throw new Error(`no answer for ${url}`);
    return new Response(answer.body ?? null, {
      status: answer.status,
      headers: { ...SECURITY_HEADERS, ...answer.headers },
    });
  };
}

async function failures(site: Record<string, Answer>): Promise<string[]> {
  const results = await checkLive(SITE, FIGURES, fakeFetch(site));
  return results.filter((r) => r.problem !== null).map((r) => r.name);
}

describe("checkLive", () => {
  it("passes a healthy site, asking only to read", async () => {
    const asked: { url: string; method: string }[] = [];
    const results = await checkLive(SITE, FIGURES, fakeFetch(healthySite(), asked));
    expect(results.filter((r) => r.problem !== null)).toEqual([]);
    expect(results.length).toBeGreaterThanOrEqual(10);
    expect(asked.every((a) => a.method === "GET")).toBe(true);
    // Every page of the made-up site was really asked for.
    expect(new Set(asked.map((a) => a.url))).toEqual(new Set(Object.keys(healthySite())));
  });

  it.each([
    ["the home page is an error page", "/", { status: 500 }, "home page"],
    ["the home page is some other site", "/", { status: 200, body: "<h1>Parked domain</h1>" }, "home page"],
    ["the login page is an error page", "/login", { status: 500 }, "login page"],
    [
      "a figure is missing",
      "/benchmarks",
      { status: 200, body: BENCHMARKS.replace('<dd data-figure="" class="x">380', '<dd class="x">not published') },
      "benchmark figures",
    ],
    [
      "a closed page opens for anyone",
      "/officer",
      { status: 200, body: "<h1>Placement officer</h1>" },
      "/officer is closed",
    ],
    [
      "a closed page shows its content although it names the login page",
      "/recruiter",
      { status: 200, body: "<h1>Recruiter</h1>", headers: { location: "/login/recruiter" } },
      "/recruiter is closed",
    ],
    [
      "a closed page sends visitors to another role's login",
      "/student",
      { status: 307, headers: { location: "/login/officer" } },
      "/student is closed",
    ],
    [
      "the report download is open",
      "/officer/reports/export",
      { status: 200, body: "Company" },
      "/officer/reports/export is closed",
    ],
    ["an unknown page looks fine", "/no-such-page", { status: 200, body: "<h1>Page not found</h1>" }, "unknown page"],
  ])("finds that %s", async (_fault, path, answer, check) => {
    expect(await failures({ ...healthySite(), [`${SITE}${path}`]: answer })).toEqual([check]);
  });

  it.each([
    ["shows a page", { status: 200, body: "x" }],
    ["moves visitors to another site", { status: 308, headers: { location: "https://elsewhere.example.test/" } }],
  ])("finds that plain http %s", async (_fault, answer) => {
    expect(await failures({ ...healthySite(), "http://demo.example.test/": answer })).toEqual(["plain http"]);
  });

  it("finds that anyone can start the cleanup", async () => {
    expect(await failures({ ...healthySite(), [`${SITE}/cron/cleanup`]: { status: 200, body: "{}" } })).toEqual([
      "cleanup needs its secret",
    ]);
  });

  it("finds a closed page that sends visitors to another site", async () => {
    const away = { status: 307, headers: { location: "http://localhost:3000/login/officer" } };
    expect(await failures({ ...healthySite(), [`${SITE}/officer`]: away })).toEqual(["/officer is closed"]);
  });

  it.each(Object.keys(SECURITY_HEADERS))("finds a wrong %s header", async (header) => {
    const site = healthySite();
    site[`${SITE}/`] = { ...site[`${SITE}/`]!, headers: { [header]: "wrong" } };
    expect(await failures(site)).toEqual(["security headers"]);
  });

  it.each(Object.keys(healthySite()).filter((url) => url.startsWith("https:")))(
    "finds a security header missing on %s",
    async (url) => {
      const site = healthySite();
      site[url] = { ...site[url]!, headers: { ...site[url]!.headers, "x-frame-options": "" } };
      expect(await failures(site)).toEqual(["security headers"]);
    },
  );

  it("reports a page that doesn't answer, instead of stopping", async () => {
    const site = healthySite();
    delete site[`${SITE}/benchmarks`];
    expect(await failures(site)).toEqual(["benchmark figures"]);
  });
});

describe("countFigures", () => {
  it("counts each published value once, and not the copy inside a script", () => {
    expect(countFigures(BENCHMARKS)).toBe(FIGURES);
    expect(countFigures("<p>No benchmark figures are loaded in this database.</p>")).toBe(0);
  });

  it("doesn't count a mark without a number", () => {
    for (const broken of ["", "NaN", "undefined", "not published"]) {
      expect(countFigures(`<dd data-figure="">${broken}</dd>`), broken).toBe(0);
    }
  });
});

describe("liveAddress", () => {
  it("keeps only the site's own address", () => {
    expect(liveAddress("https://demo.example.test/benchmarks?x=1")).toBe("https://demo.example.test");
    expect(liveAddress("http://localhost:3100")).toBe("http://localhost:3100");
  });

  it.each(["", "demo.example.test", "http://demo.example.test", "ftp://demo.example.test"])("refuses %j", (address) => {
    expect(() => liveAddress(address)).toThrow(/https/);
  });
});
