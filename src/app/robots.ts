import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/site";

/** Search engines may look at the public pages. The role areas only lead them to a login. */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: "/", disallow: ["/student", "/recruiter", "/officer", "/account"] },
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
