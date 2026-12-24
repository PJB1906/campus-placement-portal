import type { NextConfig } from "next";

/** Sent with every response. scripts/lib/live-checks.ts holds the copy that the tests and the live check expect. */
const SECURITY_HEADERS = [
  // No other site may show this one inside its own page. The second header is for older browsers.
  { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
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
