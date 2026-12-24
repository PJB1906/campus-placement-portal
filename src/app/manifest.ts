import type { MetadataRoute } from "next";
import { SITE_ABOUT, SITE_NAME } from "@/lib/site";

/** The site's name and icon on the home screen of an Android phone. (An iPhone takes apple-icon.png.) */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: SITE_NAME,
    short_name: "Placements",
    description: SITE_ABOUT,
    start_url: "/",
    // It opens in the browser as always: the demo has no buttons of its own for going back.
    display: "browser",
    background_color: "#f6f6f4",
    theme_color: "#435b76",
    icons: [192, 512].map((size) => ({ src: `/icon-${size}.png`, sizes: `${size}x${size}`, type: "image/png" })),
  };
}
