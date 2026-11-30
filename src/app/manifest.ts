import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "PULSE",
    short_name: "PULSE",
    description:
      "Your health. Your rhythm. Plan, track and understand training, nutrition, sleep and recovery.",
    start_url: "/today",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#F7F5EF",
    theme_color: "#F7F5EF",
    categories: ["health", "fitness", "lifestyle"],
    screenshots: [
      { src: "/screenshots/today-narrow.png", sizes: "1080x1920", type: "image/png", form_factor: "narrow", label: "Today: your plan, water and meals at a glance" },
      { src: "/screenshots/today-wide.png", sizes: "1920x1080", type: "image/png", form_factor: "wide", label: "PULSE on a larger screen" },
    ],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
