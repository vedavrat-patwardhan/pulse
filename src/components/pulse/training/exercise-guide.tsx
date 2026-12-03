"use client";

import { useEffect, useState } from "react";

type Media = { photos: string[]; instructions?: string[] };
type Guide = { name: string; slug?: string | null; instructions?: string | null; cautions?: string | null };
const ORIGIN = "https://raw.githubusercontent.com/yuhonas/free-exercise-db/f00c92c7dcf1216a928a52c3706c7ce8e2f71ed5/exercises/";
const normalize = (value: string) => value.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const ALIASES: Record<string, string> = {
  "goblet squat": "goblet_squat",
  "goblet squats": "goblet_squat",
  "bodyweight squats": "bodyweight_squat",
  "bodyweight squat": "bodyweight_squat",
  "push up": "pushups",
  "push ups": "pushups",
  "glute bridge": "butt_lift_bridge",
  "child s pose balasana": "childs_pose",
  "child s pose": "childs_pose",
  "balasana": "childs_pose",
};
const YOGA: Record<string, { file: string; author: string; license: "by/3.0" | "by-sa/4.0" | "by-sa/3.0" }> = {
  "adho-mukha-svanasana": { file: "Downward-Facing-Dog.JPG", author: "Iveto", license: "by/3.0" },
  tadasana: { file: "Tadasana.jpg", author: "Hindisign", license: "by-sa/4.0" },
  bhujangasana: { file: "Bhujangasana.jpg", author: "Joseph RENGER", license: "by-sa/3.0" },
  "low-lunge": { file: "Low_Lunge.jpg", author: "BameSanah88", license: "by-sa/4.0" },
};
const LOCAL: Record<string, string> = {
  "adho-mukha-svanasana": "/exercise-guides/downward-dog.jpg",
  tadasana: "/exercise-guides/mountain.jpg",
  bhujangasana: "/exercise-guides/cobra.jpg",
  "low-lunge": "/exercise-guides/low-lunge.jpg",
};
let catalog: Promise<Record<string, Media & { name: string }>> | undefined;

function getCatalog() {
  catalog ??= fetch("/exercise-guides/catalog.json")
    .then((response) => {
      if (!response.ok) throw new Error("Exercise media unavailable");
      return response.json() as Promise<Record<string, Media & { name: string }>>;
    }).catch((error) => { catalog = undefined; throw error; });
  return catalog;
}

export function ExerciseGuide({ exercise }: { exercise: Guide }) {
  const [open, setOpen] = useState(false);
  const [media, setMedia] = useState<Media | null>();
  const [missing, setMissing] = useState<string[]>([]);
  const name = normalize(exercise.name);
  const yogaKey = exercise.slug && exercise.slug in YOGA ? exercise.slug :
    name.includes("downward") && name.includes("dog") ? "adho-mukha-svanasana" :
    name.includes("tadasana") || name === "mountain pose" ? "tadasana" :
    name.includes("bhujangasana") || name === "cobra pose" ? "bhujangasana" :
    name.includes("low lunge") || name === "anjaneyasana" ? "low-lunge" : null;
  const yoga = yogaKey ? YOGA[yogaKey] : null;
  const slug = exercise.slug;
  useEffect(() => {
    if (!open || yoga) return;
    let current = true;
    void getCatalog().then((rows) => {
      const alias = ALIASES[name];
      const found = (slug && rows[slug]) || (alias && rows["free-exercise-db-" + alias]) || Object.values(rows).find((entry) => normalize(entry.name) === name);
      if (current) setMedia(found || null);
    }).catch(() => { if (current) setMedia(null); });
    return () => { current = false; };
  }, [name, open, slug, yoga]);

  const pictures = (yogaKey ? [LOCAL[yogaKey]] : media?.photos.map((path) => ORIGIN + path.split("/").map(encodeURIComponent).join("/")) ?? [])
    .filter((url) => !missing.includes(url));
  return (
    <details className="my-3 rounded-lg border border-border bg-background text-left" onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary className="cursor-pointer px-3 py-2.5 text-sm font-medium text-primary">How to do {exercise.name}</summary>
      {open && (
        <div className="space-y-3 px-3 pb-3 text-sm text-muted-foreground">
          {pictures.length > 0 && (
            <div className={pictures.length > 1 ? "grid grid-cols-2 gap-2" : ""}>
              {pictures.map((url, index) => (
                // The source hosts paired position photos. Loading is deferred until the guide is opened.
                // eslint-disable-next-line @next/next/no-img-element
                <img key={url} src={url} alt={`${exercise.name} · ${pictures.length > 1 ? `position ${index + 1}` : "demonstration"}`}
                  loading="lazy" decoding="async" className="mx-auto max-h-72 w-full rounded-md bg-white object-contain"
                  onError={() => setMissing((old) => [...old, url])} />
              ))}
            </div>
          )}
          {exercise.instructions ? <p className="whitespace-pre-line">{exercise.instructions}</p> :
            Boolean(media?.instructions?.length) && <ol className="list-decimal space-y-1.5 pl-5">{media?.instructions?.map((line) => <li key={line}>{line}</li>)}</ol>}
          {exercise.cautions && <p>{exercise.cautions}</p>}
          {!yoga && media === undefined && <p role="status">Loading guide…</p>}
          {!exercise.instructions && !media?.instructions?.length && !pictures.length && media === null && <p>No demonstration has been added for this exercise.</p>}
          {yoga && <p className="text-xs">Photo by {yoga.author} · <a className="underline" href={`https://commons.wikimedia.org/wiki/File:${yoga.file}`}>source</a> · <a className="underline" href={`https://creativecommons.org/licenses/${yoga.license}/`}>license</a></p>}
          {media && !yoga && <a className="text-xs underline" href="https://github.com/yuhonas/free-exercise-db">Free Exercise DB</a>}
        </div>
      )}
    </details>
  );
}
