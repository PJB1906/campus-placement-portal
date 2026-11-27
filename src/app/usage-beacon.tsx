"use client";
/**
 * Reports each page once it is shown (Phase 7, D22): on the first load and after every client-side
 * navigation, including those that need no request of their own. It sends only the path, never the
 * query string; the server turns it into a page pattern. A failure is ignored.
 */
import { usePathname } from "next/navigation";
import { useEffect } from "react";

export function UsageBeacon() {
  const pathname = usePathname();
  useEffect(() => {
    fetch("/usage/page-view", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ path: pathname }),
      keepalive: true,
    }).catch(() => {});
  }, [pathname]);
  return null;
}
