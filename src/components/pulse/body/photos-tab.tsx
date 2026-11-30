"use client";

import { Camera, Eye, EyeOff, ImagePlus, RefreshCw, Trash2 } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { deletePhotoAction, listPhotosAction } from "@/app/(app)/me/body/actions";
import { Alert } from "@/components/alert";
import { Button } from "@/components/button";
import { DatePicker } from "@/components/date-picker";
import { Dialog } from "@/components/dialog";
import { EmptyState } from "@/components/empty-state";
import { ImageCompare } from "@/components/image-compare";
import { ImageViewer } from "@/components/image-viewer";
import { Select } from "@/components/select";
import { Skeleton } from "@/components/skeleton";
import { toast } from "@/components/toast-stack";
import { plannedToInstant } from "@/lib/time";
import type { PhotoWithUrl } from "@/modules/metrics/application/photos";
import type { PHOTO_POSES } from "@/modules/metrics/schemas";
import { localDateLabel } from "./body-model";
import { uploadProgressPhoto } from "./photo-upload";
import { useBodyRunner, useKeyedData } from "./use-body-data";
import { useMediaQuery } from "../today/use-clock";

type Pose = (typeof PHOTO_POSES)[number];
type Props = { tz: string; today: string };

const BTN = "min-h-11";
const POSE_OPTIONS: { value: Pose; label: string }[] = [
  { value: "front", label: "Front" },
  { value: "side", label: "Side" },
  { value: "back", label: "Back" },
  { value: "other", label: "Other" },
];
const poseLabel = (pose: string) => POSE_OPTIONS.find((p) => p.value === pose)?.label ?? pose;
const STAGE_TEXT = { preparing: "Preparing the photo...", uploading: "Uploading...", saving: "Saving..." } as const;
const BLUR = "blur-2xl scale-110";

const loadPhotos = () => listPhotosAction();

export function PhotosTab({ tz, today }: Props) {
  const run = useBodyRunner();
  const photos = useKeyedData<PhotoWithUrl[]>("photos", loadPhotos);
  const list = photos.data ?? [];

  const [blurAll, setBlurAll] = useState(true);
  const [revealed, setRevealed] = useState<ReadonlySet<string>>(new Set());
  const [failed, setFailed] = useState<ReadonlySet<string>>(new Set());
  const [deleting, setDeleting] = useState<PhotoWithUrl | null>(null);
  const [busyDelete, setBusyDelete] = useState(false);

  const isBlurred = (id: string) => blurAll && !revealed.has(id);
  const toggleAll = () => {
    setRevealed(new Set());
    setBlurAll((b) => !b);
  };
  const refresh = () => {
    setFailed(new Set());
    photos.reload();
  };

  const confirmDelete = async () => {
    if (!deleting) return;
    setBusyDelete(true);
    const done = await run(() => deletePhotoAction({ id: deleting.id, baseVersion: deleting.version }));
    setBusyDelete(false);
    if (done) {
      toast.success("Photo deleted");
      setDeleting(null);
      photos.reload();
    }
  };

  return (
    <div className="space-y-8">
      <Uploader tz={tz} today={today} onUploaded={photos.reload} />

      {photos.error && (
        <Alert tone="danger" title="Couldn't load your photos" action={<Button size="sm" variant="secondary" className={BTN} onClick={photos.reload}>Try again</Button>}>
          {photos.error}
        </Alert>
      )}

      {!photos.error && photos.loading && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4" role="status" aria-label="Loading photos">
          {Array.from({ length: 4 }, (_, i) => (
            <Skeleton key={i} shape="block" height={200} />
          ))}
        </div>
      )}

      {!photos.error && !photos.loading && list.length === 0 && (
        <EmptyState scene="inbox" title="No progress photos yet. They stay private to you." description="Photos are stored in a private folder and only shown to you through short-lived links." />
      )}

      {list.length > 0 && (
        <section aria-labelledby="photos-h">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 id="photos-h" className="text-base font-medium">
              Your photos
            </h2>
            <div className="flex items-center gap-2">
              <Button variant="ghost" className={BTN} icon={<RefreshCw aria-hidden className="size-4" />} onClick={refresh}>
                Refresh
              </Button>
              <Button variant="secondary" className={BTN} icon={blurAll ? <Eye aria-hidden className="size-4" /> : <EyeOff aria-hidden className="size-4" />} onClick={toggleAll} aria-pressed={blurAll}>
                {blurAll ? "Show all" : "Blur all"}
              </Button>
            </div>
          </div>
          <p className="mt-1 text-xs text-muted-foreground">
            {blurAll ? "Photos are blurred. Tap one to reveal it, then tap again to open it." : "Photos are visible. Tap one to open it."} Links expire after a minute; use Refresh if a photo won&apos;t load.
          </p>

          <ImageViewer selector="img[data-viewable]" className="mt-4">
            <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
              {list.map((p) => {
                const blurred = isBlurred(p.id);
                const label = `${poseLabel(p.pose)} photo from ${localDateLabel(p.localDate)}`;
                return (
                  <li key={p.id}>
                    <div className="relative aspect-[3/4] overflow-hidden rounded-lg bg-muted">
                      {p.url && !failed.has(p.id) ? (
                        // Signed storage URLs change every minute, so next/image can't cache or optimise them.
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={p.url}
                          alt={blurred ? "Hidden progress photo" : label}
                          data-viewable={blurred ? undefined : ""}
                          loading="lazy"
                          draggable={false}
                          onError={() => setFailed((s) => new Set(s).add(p.id))}
                          className={`size-full object-cover transition-[filter] ${blurred ? BLUR : ""}`}
                        />
                      ) : (
                        <div className="flex size-full flex-col items-center justify-center gap-2 p-3 text-center text-xs text-muted-foreground">
                          <p>Couldn&apos;t load this photo.</p>
                          <Button size="sm" variant="secondary" className={BTN} onClick={refresh}>
                            Refresh
                          </Button>
                        </div>
                      )}
                      {blurred && p.url && !failed.has(p.id) && (
                        <button
                          type="button"
                          aria-label={`Reveal ${label}`}
                          onClick={() => setRevealed((s) => new Set(s).add(p.id))}
                          className="absolute inset-0 flex items-end justify-center bg-background/10 pb-3 outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          <span className="rounded-full bg-background px-2.5 py-1 text-xs font-medium ring-1 ring-border">Tap to reveal</span>
                        </button>
                      )}
                    </div>
                    <div className="mt-1.5 flex items-center justify-between gap-2">
                      <p className="min-w-0 text-xs">
                        <span className="font-medium">{poseLabel(p.pose)}</span>
                        <span className="block text-muted-foreground tabular-nums">{localDateLabel(p.localDate)}</span>
                      </p>
                      <Button variant="ghost" className="min-h-11 min-w-11" aria-label={`Delete ${label}`} icon={<Trash2 aria-hidden className="size-4" />} onClick={() => setDeleting(p)} />
                    </div>
                  </li>
                );
              })}
            </ul>
          </ImageViewer>
        </section>
      )}

      {list.length >= 2 && <ComparePhotos photos={list} blurred={blurAll} />}

      <p className="text-xs text-muted-foreground">PULSE is a personal wellness tool, not medical advice.</p>

      <Dialog
        open={deleting !== null}
        onOpenChange={(o) => !o && setDeleting(null)}
        size="sm"
        title="Delete this photo?"
        description="The photo is removed from your account and can't be recovered."
        footer={
          <div className="flex w-full justify-end gap-2">
            <Button variant="secondary" className={BTN} onClick={() => setDeleting(null)}>
              Keep it
            </Button>
            <Button variant="destructive" className={BTN} onClick={confirmDelete} loading={busyDelete}>
              Delete
            </Button>
          </div>
        }
      />
    </div>
  );
}

function ComparePhotos({ photos, blurred }: { photos: PhotoWithUrl[]; blurred: boolean }) {
  const options = useMemo(() => photos.map((p) => ({ value: p.id, label: `${poseLabel(p.pose)} · ${localDateLabel(p.localDate)}` })), [photos]);
  // Newest first from the server: compare the oldest with the newest by default.
  const [beforeId, setBeforeId] = useState<string | null>(null);
  const [afterId, setAfterId] = useState<string | null>(null);
  const before = photos.find((p) => p.id === (beforeId ?? photos[photos.length - 1]?.id));
  const after = photos.find((p) => p.id === (afterId ?? photos[0]?.id));

  return (
    <section aria-labelledby="pcompare-h" className="border-t border-border pt-6">
      <h2 id="pcompare-h" className="text-base font-medium">
        Compare photos
      </h2>
      <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Select label="Before" options={options} value={before?.id ?? null} onValueChange={setBeforeId} />
        <Select label="After" options={options} value={after?.id ?? null} onValueChange={setAfterId} />
      </div>
      {before?.url && after?.url && (
        <div className="mx-auto mt-4 max-w-sm">
          <ImageCompare
            before={{ src: before.url, alt: `${poseLabel(before.pose)} photo from ${localDateLabel(before.localDate)}`, className: blurred ? BLUR : "" }}
            after={{ src: after.url, alt: `${poseLabel(after.pose)} photo from ${localDateLabel(after.localDate)}`, className: blurred ? BLUR : "" }}
            beforeLabel={localDateLabel(before.localDate)}
            afterLabel={localDateLabel(after.localDate)}
            label="Compare progress photos"
            aspectRatio={3 / 4}
          />
          {blurred && <p className="mt-2 text-xs text-muted-foreground">Blurred for privacy. Choose Show all to see them.</p>}
        </div>
      )}
    </section>
  );
}

function Uploader({ tz, today, onUploaded }: { tz: string; today: string; onUploaded: () => void }) {
  const coarse = useMediaQuery("(pointer: coarse)");
  const pick = useRef<HTMLInputElement>(null);
  const shoot = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [pose, setPose] = useState<Pose>("front");
  const [date, setDate] = useState<string | null>(today);
  const [stage, setStage] = useState<keyof typeof STAGE_TEXT | null>(null);
  const [over, setOver] = useState(false);

  const take = (f: File | undefined | null) => {
    if (!f) return;
    if (!f.type.startsWith("image/")) return void toast.error("Choose an image file.");
    setFile(f);
  };

  const upload = async () => {
    if (!file || !date) return;
    // Today keeps the real time; another day is set to midday so it lands on the right local date.
    const takenAt = date === today ? new Date().toISOString() : plannedToInstant(date, 720, tz).toISOString();
    try {
      await uploadProgressPhoto(file, { pose, takenAt }, setStage);
      toast.success("Photo saved");
      setFile(null);
      onUploaded();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "The upload didn't finish. Please try again.");
    } finally {
      setStage(null);
    }
  };

  return (
    <section
      aria-labelledby="upload-h"
      onDragOver={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        take(e.dataTransfer.files[0]);
      }}
      className={`rounded-lg border border-dashed p-4 ${over ? "border-primary bg-primary/5" : "border-border"}`}
    >
      <h2 id="upload-h" className="text-base font-medium">
        Add a photo
      </h2>
      <p className="mt-1 text-sm text-muted-foreground">Private to you. Location and camera details are removed from the photo on your device before it is uploaded.</p>

      <input ref={pick} type="file" accept="image/*" hidden onChange={(e) => { take(e.target.files?.[0]); e.target.value = ""; }} />
      <input ref={shoot} type="file" accept="image/*" capture="environment" hidden onChange={(e) => { take(e.target.files?.[0]); e.target.value = ""; }} />

      {!file ? (
        <div className="mt-3 flex flex-wrap gap-2">
          <Button className={BTN} icon={<ImagePlus aria-hidden className="size-4" />} onClick={() => pick.current?.click()}>
            Choose photo
          </Button>
          {coarse && (
            <Button variant="secondary" className={BTN} icon={<Camera aria-hidden className="size-4" />} onClick={() => shoot.current?.click()}>
              Take photo
            </Button>
          )}
          {!coarse && <span className="self-center text-xs text-muted-foreground">or drop an image here</span>}
        </div>
      ) : (
        <div className="mt-3 space-y-3">
          <p className="text-sm">
            <span className="font-medium">{file.name}</span>
            <span className="text-muted-foreground"> {"·"} {(file.size / 1_048_576).toFixed(1)} MB</span>
          </p>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Select label="Pose" options={POSE_OPTIONS} value={pose} onValueChange={(v) => setPose(v as Pose)} />
            <DatePicker label="Date taken" value={date} onValueChange={setDate} max={today} />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button className={BTN} onClick={upload} loading={stage !== null} disabled={!date}>
              Upload
            </Button>
            <Button variant="ghost" className={BTN} onClick={() => setFile(null)} disabled={stage !== null}>
              Cancel
            </Button>
            <p role="status" className="text-xs text-muted-foreground">{stage ? STAGE_TEXT[stage] : ""}</p>
          </div>
        </div>
      )}
    </section>
  );
}
