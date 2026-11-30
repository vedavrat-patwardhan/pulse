import { renderBrandCard } from "@/components/pulse/og-card";

// Route segment config must be literal in each file, so it is repeated here.
export const alt = "PULSE — Your health. Your rhythm.";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default async function Image() {
  return renderBrandCard();
}
