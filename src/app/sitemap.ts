import type { MetadataRoute } from "next";

const APP_URL = process.env.NEXT_PUBLIC_APP_URL ?? "https://pulse-vpp.vercel.app";

// Only public pages: everything else sits behind sign-in.
export default function sitemap(): MetadataRoute.Sitemap {
  return [
    { url: `${APP_URL}/`, changeFrequency: "monthly", priority: 1 },
    { url: `${APP_URL}/login`, changeFrequency: "yearly", priority: 0.5 },
  ];
}
