import { ImageResponse } from "next/og";

const IVORY = "#F7F5EF";
const FOREST = "#2F5D46";
const INK = "#1F2321";
const MUTED = "#6B706B";
const HAIRLINE = "#E2DED4";

type OgFont = { name: string; data: ArrayBuffer; weight: 400 | 500; style: "normal" };

/** One static Google Fonts file. Resolves to null on any failure so the card falls back to system fonts. */
async function loadFont(family: string, weight: 400 | 500): Promise<OgFont | null> {
  try {
    const css = await (
      await fetch(`https://fonts.googleapis.com/css2?family=${family.replace(/ /g, "+")}:wght@${weight}`, {
        signal: AbortSignal.timeout(4000),
      })
    ).text();
    const url = /src: url\((https:[^)]+)\) format\('(?:truetype|opentype)'\)/.exec(css)?.[1];
    if (!url) return null;
    const res = await fetch(url, { signal: AbortSignal.timeout(4000) });
    if (!res.ok) return null;
    return { name: family, data: await res.arrayBuffer(), weight, style: "normal" };
  } catch {
    return null;
  }
}

/** Shared by the Open Graph and Twitter cards. */
export async function renderBrandCard() {
  const loaded = await Promise.all([loadFont("Newsreader", 500), loadFont("Inter Tight", 400)]);
  const fonts = loaded.filter((f): f is OgFont => f !== null);
  const display = fonts.some((f) => f.name === "Newsreader") ? "Newsreader" : "Georgia, serif";
  const sans = fonts.some((f) => f.name === "Inter Tight") ? "Inter Tight" : "Helvetica, Arial, sans-serif";

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          background: IVORY,
          padding: "72px 88px",
          position: "relative",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 28 }}>
          <svg width="96" height="96" viewBox="0 0 512 512">
            <rect width="512" height="512" rx="112" fill={FOREST} />
            <g transform="translate(256 256) scale(1.4) translate(-258 -271)">
              <path
                d="M132 276 H212 L238 196 L276 346 L304 276 H340"
                fill="none"
                stroke="#FFFFFF"
                strokeWidth="14"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <circle cx="372" cy="276" r="14" fill="#FFFFFF" />
            </g>
          </svg>
          <div style={{ fontFamily: display, fontSize: 84, fontWeight: 500, color: INK, letterSpacing: "0.2em" }}>
            PULSE
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
          <svg width="1024" height="64" viewBox="0 0 1024 64">
            <path
              d="M0 32 H380 L404 8 L438 56 L466 32 H560 L580 20 L600 32 H1024"
              fill="none"
              stroke={FOREST}
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <line x1="0" y1="63" x2="1024" y2="63" stroke={HAIRLINE} strokeWidth="1" />
          </svg>
          <div style={{ fontFamily: display, fontSize: 64, fontWeight: 500, color: INK, lineHeight: 1.1 }}>
            Your health. Your rhythm.
          </div>
          <div style={{ fontFamily: sans, fontSize: 28, color: MUTED, lineHeight: 1.4 }}>
            Plan, track and understand training, nutrition, sleep and recovery.
          </div>
        </div>
      </div>
    ),
    { width: 1200, height: 630, fonts },
  );
}
