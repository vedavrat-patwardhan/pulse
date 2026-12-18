import { summarizeRecording, type Recording } from "@/modules/wear/recording";

function clock(seconds: number) {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

function Trace({ heart, duration }: { heart: Recording["heart"]; duration: number }) {
  const rates = heart.map(([, bpm]) => bpm);
  const low = Math.min(...rates) - 4, high = Math.max(...rates) + 4;
  // Keep the server-rendered graph small while preserving spikes and gaps.
  const stride = Math.ceil(heart.length / 350);
  const plot: Recording["heart"] = [];
  for (let i = 0; i < heart.length; i += stride) {
    const batch = heart.slice(i, i + stride);
    const bottom = batch.reduce((a, b) => a[1] < b[1] ? a : b);
    const top = batch.reduce((a, b) => a[1] > b[1] ? a : b);
    plot.push(...[...new Set([batch[0], bottom, top, batch.at(-1)!])].sort((a, b) => a[0] - b[0]));
  }
  const path = plot.map(([time, bpm], i) => {
    const x = Math.round(1000 * time / Math.max(duration, 1));
    const y = Math.round(180 * (high - bpm) / (high - low));
    // Leave a visible gap across pauses and loss of contact.
    return `${i && time - plot[i - 1][0] <= Math.max(stride, 15) ? "L" : "M"}${x} ${y}h0.5`;
  }).join("");
  return (
    <figure className="mt-4 rounded-xl bg-[#15251e] p-4 text-[#f4f8ef]">
      <figcaption className="flex justify-between text-xs"><span>Heart rate · bpm</span><span>{high - 4} peak</span></figcaption>
      <svg className="my-2 h-28 w-full" viewBox="0 0 1000 180" preserveAspectRatio="none" role="img"
        aria-label={`Heart rate from ${low + 4} to ${high - 4} beats per minute over ${clock(duration)}`}>
        {[0, 45, 90, 135, 180].map(y => <path key={y} d={`M0 ${y}h1000`} stroke="#ffffff24" />)}
        <path d={path} stroke="#ff9e86" strokeWidth={2.25} fill="none" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
      </svg>
      <div className="flex justify-between text-xs text-white/75"><span>0:00</span><span>{low + 4} low</span><span>{clock(duration)}</span></div>
    </figure>
  );
}

export function WatchHistory({ history, tz }: { history: Recording[]; tz: string }) {
  const date = new Intl.DateTimeFormat("en-IN", { timeZone: tz, dateStyle: "medium", timeStyle: "short" });
  if (!history.length) return null;
  const active = history.reduce((sum, session) => sum + summarizeRecording(session).workSec, 0);
  const completed = history.reduce((sum, session) => sum + session.segments.filter(s => !s.rest && !s.skipped).length, 0);
  return (
    <section aria-label="Watch workouts" className="rounded-2xl border border-border bg-card px-5 pt-5 tabular-nums">
      <h2 className="font-display text-2xl">Watch workouts</h2>
      <p className="mt-1 text-sm text-muted-foreground">Last {history.length} {history.length === 1 ? "session" : "sessions"} · {clock(active)} work · {completed} intervals completed</p>
      <div className="divide-y divide-border">
        {history.map((s, i) => {
          const stats = summarizeRecording(s);
          const duration = Math.floor((s.end - s.start) / 1000);
          const metrics = [
            ["Work", clock(stats.workSec)], ["Rest", clock(stats.restSec)], ["Other time", clock(Math.max(0, duration - stats.workSec - stats.restSec))],
            ["Steps", s.steps], ["Energy", s.kcal, "kcal"], ["Distance", s.meters, "m"], ["Climbed", s.ascent, "m"], ["Floors", s.floors],
            ["Detected reps", s.detectedReps], ["Avg cadence", s.cadence, "spm"], ["Avg speed", s.speed, "m/s"],
          ] as const;
          return (
            <details key={s.id} open={i === 0} className="py-4">
              <summary className="cursor-pointer text-sm font-medium">
                {s.title}
                <span className="mt-1 block text-xs font-normal text-muted-foreground">
                  {date.format(s.start)} · {clock(duration)}{stats.avgHr && ` · ${stats.avgHr} avg bpm`}
                </span>
              </summary>
              {s.heart.length > 0 ? <Trace heart={s.heart} duration={duration} /> :
                <p className="mt-3 text-sm text-muted-foreground">No heart-rate samples recorded.</p>}
              <dl className="my-4 grid grid-cols-3 gap-3">
                {metrics.map(([name, value, unit]) => value != null && (
                  <div key={name}><dt className="text-xs text-muted-foreground">{name}</dt>
                    <dd className="font-semibold">{value} <span className="text-xs font-normal">{unit}</span></dd></div>
                ))}
              </dl>
              <details>
                <summary className="cursor-pointer text-sm text-primary">Intervals · {s.segments.filter(a => !a.rest && !a.skipped).length} completed · {stats.skipped} skipped</summary>
                <ol className="mt-2 divide-y divide-border text-sm">
                  {s.segments.map((a, index) => (
                    <li key={index} className={`flex justify-between gap-3 py-2 ${a.rest || a.skipped ? "text-muted-foreground" : ""}`}>
                      <span className="min-w-0 break-words">{a.name}
                        {a.reps != null && ` · ${a.reps} reps`}{a.kg != null && ` · ${a.kg} kg`}</span>
                      <span>{a.skipped ? "Skipped" : clock(a.seconds)}</span>
                    </li>
                  ))}
                </ol>
              </details>
            </details>
          );
        })}
      </div>
    </section>
  );
}
