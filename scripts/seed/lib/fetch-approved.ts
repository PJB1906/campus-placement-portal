/**
 * fetch() that follows redirects itself, so every hop is checked before it is requested:
 * https only, and only to the approved hosts. A redirect to anywhere else stops the request.
 * The same headers go to every hop (including storage hosts such as S3), so never pass credentials here.
 */
import { requireHttpsHost } from "./sources";

export type FetchApprovedOptions = {
  method?: "GET" | "HEAD";
  headers?: Record<string, string>;
  maxHops?: number;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
};

export async function fetchApproved(
  url: string,
  hosts: string[],
  options: FetchApprovedOptions = {},
): Promise<Response> {
  const { method = "GET", headers = {}, maxHops = 5, timeoutMs = 60_000, fetchImpl = fetch } = options;
  const signal = AbortSignal.timeout(timeoutMs);
  let current = requireHttpsHost(url, hosts, "request");
  for (let hop = 0; hop <= maxHops; hop++) {
    const res = await fetchImpl(current, { method, headers, redirect: "manual", signal });
    if (res.status < 300 || res.status >= 400) return res;
    await res.body?.cancel().catch(() => {});
    const location = res.headers.get("location");
    if (!location) throw new Error(`HTTP ${res.status} redirect without a location`);
    // Resolve relative locations, then check the next hop before requesting it.
    current = requireHttpsHost(new URL(location, current).toString(), hosts, "redirect");
  }
  throw new Error(`more than ${maxHops} redirects`);
}
