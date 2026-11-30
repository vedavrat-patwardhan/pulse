import type { MetadataRoute } from "next";

const APP_URL = process.env.NEXT_PUBLIC_APP_URL ?? "https://pulse-vp.netlify.app";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: ["/", "/login"],
      disallow: ["/today", "/plan", "/train", "/nutrition", "/insights", "/me", "/onboarding", "/api", "/auth"],
    },
    sitemap: `${APP_URL}/sitemap.xml`,
  };
}
