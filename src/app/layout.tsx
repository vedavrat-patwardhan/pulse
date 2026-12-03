import type { Metadata, Viewport } from "next";
import { Inter_Tight, Newsreader } from "next/font/google";
import { ServiceWorkerRegister } from "@/components/pwa/register-sw";
import "./globals.css";

const interTight = Inter_Tight({
  variable: "--font-sans",
  subsets: ["latin"],
  display: "swap",
});

const newsreader = Newsreader({
  variable: "--font-display",
  subsets: ["latin"],
  display: "swap",
});

const APP_URL = process.env.NEXT_PUBLIC_APP_URL ?? "https://pulse-vpp.vercel.app";
const TITLE = "PULSE — Your health. Your rhythm.";
const DESCRIPTION =
  "PULSE is a personal health and performance OS: plan, track and understand your training, nutrition, sleep and recovery in one calm daily rhythm.";

export const metadata: Metadata = {
  metadataBase: new URL(APP_URL),
  title: { template: "%s · PULSE", default: TITLE },
  description: DESCRIPTION,
  applicationName: "PULSE",
  keywords: ["health", "fitness", "training", "nutrition", "sleep", "recovery", "habits", "daily planner", "performance"],
  authors: [{ name: "PULSE" }],
  creator: "PULSE",
  category: "health",
  // Icons come from the file conventions: icon.svg, favicon.ico and apple-icon.png.
  appleWebApp: { capable: true, title: "PULSE", statusBarStyle: "default" },
  formatDetection: { telephone: false },
  openGraph: {
    type: "website",
    siteName: "PULSE",
    locale: "en_IN",
    url: "/",
    title: TITLE,
    description: DESCRIPTION,
  },
  twitter: { card: "summary_large_image", title: TITLE, description: DESCRIPTION },
  robots: { index: true, follow: true },
};

export const viewport: Viewport = {
  themeColor: "#F7F5EF",
  viewportFit: "cover",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${interTight.variable} ${newsreader.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        {children}
        <ServiceWorkerRegister />
      </body>
    </html>
  );
}
