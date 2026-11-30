"use client";

import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { formatUsd } from "@/modules/assistant/domain/pricing";

export type UsageViewData = {
  tz: string;
  usdInr: number;
  days: Array<{ date: string; usd: number }>;
  month: { usd: number; estimate: boolean };
  today: { usd: number; calls: number };
  turns: Array<{ id: string; at: string; prompt: string; tools: string[]; tiers: string[]; tokens: number; usd: number; estimate: boolean; unpriced: boolean }>;
  quota: { messages: { used: number; limit: number; remaining: number }; images: { used: number; limit: number; remaining: number } };
};

const dayLabel = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
const inr = (usd: number, rate: number) => "₹" + (usd * rate).toFixed(usd * rate < 10 ? 2 : 0);
const firstWords = (text: string) => {
  const w = text.trim().split(/\s+/).filter(Boolean);
  return w.length === 0 ? "(photo)" : w.slice(0, 8).join(" ") + (w.length > 8 ? "..." : "");
};
const toolNames = (tools: string[]) => (tools.length === 0 ? "no tools" : tools.map((t) => t.replaceAll("_", " ")).join(", "));

function Stat({ label, usd, rate, note }: { label: string; usd: number; rate: number; note?: string }) {
  return (
    <div className="min-w-0 flex-1">
      <p className="text-[12px] font-medium tracking-wide text-muted-foreground uppercase">{label}</p>
      <p className="mt-1 font-display text-[28px] leading-none tabular-nums">≈ {formatUsd(usd)}</p>
      <p className="mt-1 text-[12.5px] text-muted-foreground tabular-nums">
        ≈ {inr(usd, rate)}
        {note ? " · " + note : ""}
      </p>
    </div>
  );
}

function Limit({ label, used, limit, remaining }: { label: string; used: number; limit: number; remaining: number }) {
  return (
    <li className="flex min-h-11 items-center justify-between border-b border-border">
      <span>{label}</span>
      <span className="tabular-nums text-muted-foreground">
        {used} of {limit} · {remaining} left
      </span>
    </li>
  );
}

/** Tempo's model usage: this month and today, 30 days of cost, the latest turns and today's limits. All amounts are estimates. */
export function UsageView({ data }: { data: UsageViewData }) {
  const { quota, usdInr: rate } = data;
  const max = Math.max(0.01, ...data.days.map((d) => d.usd));
  const time = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: data.tz });
  return (
    <div className="motion-fade space-y-8">
      <section aria-label="Cost" className="flex gap-6 border-t border-border pt-4">
        <Stat label="This month" usd={data.month.usd} rate={rate} note={data.month.estimate ? "partly estimated" : undefined} />
        <Stat label="Today" usd={data.today.usd} rate={rate} note={data.today.calls + (data.today.calls === 1 ? " model call" : " model calls")} />
      </section>

      <section aria-label="Daily limits" className="border-t border-border pt-4">
        <h2 className="text-[12px] font-medium tracking-wide text-muted-foreground uppercase">Today&apos;s limits</h2>
        <ul className="mt-2 text-[14px]">
          <Limit label="Messages" {...quota.messages} />
          <Limit label="Photos" {...quota.images} />
        </ul>
      </section>

      <section aria-label="Last 30 days" className="border-t border-border pt-4">
        <h2 className="text-[12px] font-medium tracking-wide text-muted-foreground uppercase">Last 30 days</h2>
        <div className="mt-3 h-52 w-full" role="img" aria-label="Estimated Tempo cost per day for the last 30 days">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data.days} margin={{ top: 8, right: 8, bottom: 0, left: -8 }}>
              <CartesianGrid vertical={false} stroke="var(--border)" />
              <XAxis dataKey="date" tickFormatter={dayLabel} tick={{ fontSize: 11, fill: "var(--muted-foreground)" }} tickLine={false} axisLine={false} interval="preserveStartEnd" minTickGap={28} />
              <YAxis domain={[0, max]} tickFormatter={(v: number) => "$" + v.toFixed(2)} tick={{ fontSize: 11, fill: "var(--muted-foreground)" }} tickLine={false} axisLine={false} width={48} />
              <Tooltip
                cursor={{ fill: "var(--muted)" }}
                contentStyle={{ background: "var(--card)", border: "1px solid var(--border)", borderRadius: 8, fontSize: 12 }}
                labelFormatter={(v) => dayLabel(String(v))}
                formatter={(v) => ["≈ " + formatUsd(Number(v)), "Cost"]}
              />
              <Bar dataKey="usd" fill="var(--chart-1)" radius={[3, 3, 0, 0]} isAnimationActive={false} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </section>

      <section aria-label="Recent turns" className="border-t border-border pt-4">
        <h2 className="text-[12px] font-medium tracking-wide text-muted-foreground uppercase">Recent turns</h2>
        {data.turns.length === 0 ? (
          <p className="mt-2 text-sm text-muted-foreground">Nothing yet. Ask Tempo something and it shows up here.</p>
        ) : (
          <ul className="mt-1">
            {data.turns.map((t) => (
              <li key={t.id} className="border-b border-border py-3">
                <p className="text-[14.5px]">{firstWords(t.prompt)}</p>
                <p className="mt-0.5 text-[12.5px] text-muted-foreground tabular-nums">
                  {time.format(new Date(t.at))} · {t.tiers.length > 0 ? t.tiers.join(" + ") : "Model"} · {t.unpriced ? "cost unknown" : "≈ " + formatUsd(t.usd)}
                  {t.estimate ? " (estimate)" : ""} · {t.tokens.toLocaleString("en-GB")} tokens
                </p>
                <p className="text-[12.5px] text-muted-foreground">{toolNames(t.tools)}</p>
              </li>
            ))}
          </ul>
        )}
      </section>

      <p className="text-[12px] leading-relaxed text-muted-foreground">
        Costs are estimates from the token counts each reply reports and published per-token prices. Rupee amounts use an approximate rate of ₹{rate} to the dollar.
      </p>
    </div>
  );
}
