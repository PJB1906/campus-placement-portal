import type { NextConfig } from "next";

/**
 * Sent with every page, file, redirect and other answer of the app. (Next's own redirects that only tidy up an
 * address, such as /benchmarks/ to /benchmarks, go out without them. They show nothing.)
 * scripts/lib/live-checks.ts holds the copy that the tests and the live check expect.
 */
const SECURITY_HEADERS = [
  // No other site may show this one inside its own page (X-Frame-Options says so to older browsers). Forms may
  // only be sent to this site, relative links can't be pointed elsewhere, and plug-ins are off.
  {
    key: "Content-Security-Policy",
    value: "frame-ancestors 'none'; form-action 'self'; base-uri 'self'; object-src 'none'",
  },
  { key: "X-Frame-Options", value: "DENY" },
  // The browser must use the content type we send, not guess one.
  { key: "X-Content-Type-Options", value: "nosniff" },
  // Other sites learn this site's address when someone follows a link to them, but not which page it was on.
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  // The site never needs these, so nothing on it may ask for them.
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
];

const nextConfig: NextConfig = {
  headers: async () => [{ source: "/:path*", headers: SECURITY_HEADERS }],
  // The page's address before each role had a login page of its own (D25).
  redirects: async () => [{ source: "/onboarding", destination: "/login", permanent: false }],
  // Don't announce the framework in every response.
  poweredByHeader: false,
  cacheComponents: true,
  partialPrefetching: true,
  reactCompiler: true,
  agentRules: false,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
