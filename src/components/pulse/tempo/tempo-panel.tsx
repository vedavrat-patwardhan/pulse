"use client";

import { cn } from "@/lib/utils";
import { useCallback, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { History, Mic, MicOff, NotebookPen } from "lucide-react";
import { ActionReceipts, type Receipt } from "@/components/action-receipt";
import { AttachmentChip } from "@/components/attachment-chip";
import { ChatNotice } from "@/components/chat-notice";
import { ChatScroll } from "@/components/chat-scroll";
import { PromptComposer } from "@/components/prompt-composer";
import { StreamingText } from "@/components/streaming-answer";
import { ThinkingIndicator } from "@/components/thinking-indicator";
import { ToolCall } from "@/components/tool-call";
import { MAX_IMAGES, MAX_MESSAGE_CHARS, UNDO_WINDOW_MS } from "@/modules/assistant/domain/constants";
import { asksToLogDay } from "@/modules/assistant/domain/day-log";
import { formatUsd } from "@/modules/assistant/domain/pricing";
import { prepareImage, type PreparedImage } from "./image-resize";
import { TempoAvatar } from "./tempo-avatar";
import { TempoMarkdown } from "./tempo-markdown";
import { useTempoChat, type ChatItem } from "./use-tempo-chat";
import { useVoiceTyping } from "./use-voice-typing";
import { useVisualViewport } from "./use-visual-viewport";

const SUGGESTIONS = ["Remove my 4 PM snack", "Log 2 rotis and aloo sabzi for lunch", "I'm on vacation next week", "How did I sleep this week?"];
const DayLogSheet = dynamic(() => import("./day-log-sheet").then((module) => module.DayLogSheet));
const ChatHistory = dynamic(() => import("./chat-history").then((module) => module.ChatHistory));

type Attachment = { id: string; name: string; status: "processing" | "ready" | "error"; image?: PreparedImage; error?: string };

function EmptyState({ onPick }: { onPick: (text: string) => void }) {
  return (
    <div className="flex flex-col items-center gap-3 px-2 py-4 text-center md:gap-4 md:py-8">
      <TempoAvatar size={56} />
      <div>
        <p className="text-[15px] font-semibold">Hi, I&apos;m Tempo</p>
        <p className="mt-1 text-[13px] text-muted-foreground">I can adjust your routine, log meals and water, and plan a vacation. Just tell me.</p>
      </div>
      <ul className="-mx-2 flex w-[calc(100%+1rem)] gap-2 overflow-x-auto px-2 pb-1 [scrollbar-width:none] md:flex-wrap md:justify-center [&::-webkit-scrollbar]:hidden">
        {SUGGESTIONS.map((s) => (
          <li key={s} className="shrink-0">
            <button
              type="button"
              onClick={() => onPick(s)}
              className="min-h-11 whitespace-nowrap rounded-full border border-border px-4 text-[13.5px] text-foreground outline-none transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring"
            >
              {s}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Receipts({ items, onUndo }: { items: Extract<ChatItem, { kind: "receipt" }>[]; onUndo: (id: string) => Promise<void> }) {
  const actions: Receipt[] = items.map((r) => ({
    id: r.id,
    title: r.summary,
    status: r.state === "undoing" ? "done" : r.state,
    error: r.error,
    undoUntil: r.state === "done" && r.undoUntil ? r.undoUntil : undefined,
  }));
  return <ActionReceipts actions={actions} onUndo={onUndo} undoWindow={UNDO_WINDOW_MS} />;
}

/** The chat itself: transcript, composer and notices. Shared by the floating sheet and the /tempo page. */
export function TempoPanel({ active = true, voiceEnabled = active, className = "", initialDraft = "" }: {
  active?: boolean; voiceEnabled?: boolean; className?: string; initialDraft?: string;
}) {
  const chat = useTempoChat(active);
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const busy = chat.status === "submitted" || chat.status === "streaming";
  const [draft, setDraft] = useState(initialDraft);
  const [dayLog, setDayLog] = useState<{ open: boolean; text: string; auto: boolean; key: number }>();
  const [history, setHistory] = useState(false);
  const blocked = chat.notice?.kind === "unconfigured" || chat.notice?.kind === "rate-limit";
  const appendDictation = useCallback((text: string) => {
    setDraft((current) => {
      if (current.length >= MAX_MESSAGE_CHARS) return current;
      const separator = current.length && !/\s$/.test(current) ? " " : "";
      return (current + separator + text).slice(0, MAX_MESSAGE_CHARS);
    });
  }, []);
  const voice = useVoiceTyping(voiceEnabled && !busy && !blocked && !dayLog?.open, appendDictation);
  const root = useRef<HTMLDivElement>(null);
  // Bumped when the composer gets focus or the keyboard opens/closes, so the latest message stays in view.
  const [viewTick, setViewTick] = useState(0);
  const nudge = useCallback(() => setViewTick((t) => t + 1), []);
  useVisualViewport(active, nudge);
  // A tapped suggestion fills the composer to edit; it is not sent.
  const pick = (text: string) => {
    voice.cancel();
    setDraft(text);
    root.current?.querySelector("textarea")?.focus();
  };

  const addFiles = (files: File[]) => {
    const room = MAX_IMAGES - attachments.length;
    for (const file of files.filter((f) => f.type.startsWith("image/")).slice(0, Math.max(0, room))) {
      const id = `${file.name}-${file.size}-${Math.random().toString(36).slice(2)}`;
      setAttachments((a) => [...a, { id, name: file.name, status: "processing" }]);
      prepareImage(file)
        .then((image) => setAttachments((a) => a.map((x) => (x.id === id ? { ...x, status: "ready", image } : x))))
        .catch(() => setAttachments((a) => a.map((x) => (x.id === id ? { ...x, status: "error", error: "Couldn't read this photo" } : x))));
    }
  };
  const remove = (id: string) =>
    setAttachments((a) => {
      const gone = a.find((x) => x.id === id);
      if (gone?.image) URL.revokeObjectURL(gone.image.previewUrl);
      return a.filter((x) => x.id !== id);
    });

  const ready = attachments.filter((a) => a.status === "ready" && a.image);
  const openDayLog = (text: string, auto: boolean) => {
    voice.cancel();
    setDayLog((current) => current && !auto && !text
      ? { ...current, open: true }
      : { open: true, text, auto, key: (current?.key ?? 0) + 1 });
  };
  const submit = (text: string) => {
    if (attachments.length === 0 && asksToLogDay(text)) {
      openDayLog(text, true);
      setDraft("");
      return;
    }
    voice.cancel();
    const images = ready.map((a) => ({ mediaType: a.image!.mediaType, dataBase64: a.image!.dataBase64, previewUrl: a.image!.previewUrl }));
    setAttachments((a) => a.filter((x) => x.status === "processing"));
    setDraft("");
    void chat.send(text, images);
  };

  const last = chat.items[chat.items.length - 1];
  const streamingText = last?.kind === "assistant" && last.state === "streaming" && last.text.length > 0;

  // Group consecutive receipts so three or more fold into "N actions · Undo all".
  type ReceiptItem = Extract<ChatItem, { kind: "receipt" }>;
  type Row = Exclude<ChatItem, ReceiptItem> | { kind: "receipts"; id: string; items: ReceiptItem[] };
  const rows: Row[] = [];
  for (const item of chat.items) {
    const prev = rows[rows.length - 1];
    if (item.kind === "receipt" && prev?.kind === "receipts") prev.items.push(item);
    else if (item.kind === "receipt") rows.push({ kind: "receipts", id: `r-${item.id}`, items: [item] });
    else rows.push(item);
  }

  return (
    <div ref={root} className={cn("flex h-full min-h-0 flex-col", className)}>
      <div role="status" aria-live="polite" className="sr-only">
        {chat.announce}
      </div>
      <ChatScroll className="min-h-0 flex-1" streaming={busy} followKey={`${chat.items.length}:${viewTick}`} contentClassName="flex flex-col gap-3 py-2">
        {chat.items.length === 0 && !chat.loading && <EmptyState onPick={pick} />}
        {rows.map((row) => {
          if (row.kind === "user")
            return (
              <div key={row.id} className="flex flex-col items-end gap-1.5">
                {row.previews && row.previews.length > 0 && (
                  <div className="flex gap-1.5">
                    {row.previews.map((src) => (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img key={src} src={src} alt="Your photo" className="size-16 rounded-xl object-cover" />
                    ))}
                  </div>
                )}
                {row.previews === undefined && row.images > 0 && <span className="text-[12px] text-muted-foreground">{row.images === 1 ? "Photo attached" : `${row.images} photos attached`}</span>}
                {row.text && <p className="max-w-[85%] whitespace-pre-wrap rounded-2xl bg-muted px-3.5 py-2 text-[13.5px]">{row.text}</p>}
              </div>
            );
          if (row.kind === "assistant")
            return (
              <div key={row.id} className="flex gap-2.5">
                <TempoAvatar size={24} thinking={row.state === "streaming" && row.text.length === 0} className="mt-0.5" />
                <div className="min-w-0 flex-1">
                  <StreamingText status={row.state === "streaming" ? "streaming" : row.state} onRetry={chat.retry}>
                    <TempoMarkdown text={row.text} />
                  </StreamingText>
                  {typeof row.costUsd === "number" && row.state === "done" && (
                    <p className="mt-1 text-[11.5px] tabular-nums text-muted-foreground">≈ {formatUsd(row.costUsd)}</p>
                  )}
                </div>
              </div>
            );
          if (row.kind === "note")
            return (
              <p key={row.id} className="text-center text-[12.5px] text-muted-foreground">
                {row.text}
              </p>
            );
          if (row.kind === "tool")
            return (
              <ToolCall
                key={row.id}
                name={row.name}
                title={row.label}
                status={row.state === "running" ? "running" : row.state === "done" ? "done" : "error"}
                errorText={row.state === "error" ? row.summary : undefined}
                renderOutput={() => <p className="text-[12.5px] text-muted-foreground">{row.summary}</p>}
                output={row.state === "done" ? row.summary : undefined}
              />
            );
          return <Receipts key={row.id} items={row.items} onUndo={chat.undo} />;
        })}
        {busy && !streamingText && <ThinkingIndicator variant="dots" label="Thinking" />}
        {chat.notice?.kind === "error" && <ChatNotice kind="error" description={chat.notice.description} onRetry={chat.retry} retrying={busy} />}
        {chat.notice?.kind === "rate-limit" && <ChatNotice kind="rate-limit" description={chat.notice.description} resetAt={chat.notice.resetAt} onReset={chat.dismissNotice} />}
        {chat.notice?.kind === "unconfigured" && <ChatNotice kind="error" title="Tempo isn't set up yet" description="An administrator needs to connect Tempo before it can help. Everything else in PULSE works as usual." />}
      </ChatScroll>
      <div className="pt-2 max-md:pb-[max(0.5rem,var(--tempo-sab,env(safe-area-inset-bottom)))]" onFocusCapture={() => window.setTimeout(nudge, 300)}>
        {voice.notice && <p role="status" className="px-2 pb-2 text-xs text-muted-foreground">{voice.notice}</p>}
        <PromptComposer
          value={draft}
          onValueChange={setDraft}
          maxHeight={160}
          newlineOnTouchEnter
          status={chat.status}
          onSubmit={submit}
          onStop={chat.stop}
          placeholder="Ask Tempo"
          maxLength={MAX_MESSAGE_CHARS}
          allowEmpty={ready.length > 0}
          toolbar={
            <div className="flex min-w-0 flex-wrap items-center gap-1.5">
              <button
                type="button"
                aria-label={voice.state === "ready" ? "Start voice typing" : "Stop voice typing"}
                aria-pressed={voice.state !== "ready"}
                title="Voice typing uses your browser’s dictation service"
                disabled={!voiceEnabled || blocked || busy || voice.state === "finishing"}
                onClick={voice.toggle}
                className={cn(
                  "flex size-11 shrink-0 items-center justify-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40 disabled:opacity-40 sm:size-8",
                  voice.state === "ready" ? "text-muted-foreground hover:bg-accent hover:text-foreground" : "bg-primary/10 text-primary",
                )}
              >
                {voice.state === "ready" ? <Mic aria-hidden className="size-4" /> : <MicOff aria-hidden className="size-4" />}
              </button>
              <button type="button" onClick={() => openDayLog(draft, false)} disabled={busy}
                className="inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-full px-2.5 text-xs font-medium text-primary outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring/40 disabled:opacity-40">
                <NotebookPen aria-hidden className="size-3.5" /> Log my day
              </button>
              <button type="button" aria-haspopup="dialog" onClick={() => setHistory(true)}
                className="inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-full px-2.5 text-xs text-muted-foreground hover:bg-accent">
                <History aria-hidden className="size-3.5" /> Chat history
              </button>
              <span role="status" className="truncate text-xs text-muted-foreground">
                {voice.state === "listening" ? "Listening…" : voice.state === "finishing" ? "Transcribing…" : ""}
              </span>
            </div>
          }
          disabled={blocked}
          disabledReason={chat.notice?.kind === "unconfigured" ? "Tempo isn't set up yet." : chat.notice?.kind === "rate-limit" ? chat.notice.description : undefined}
          onFilesSelected={attachments.length < MAX_IMAGES ? addFiles : undefined}
          accept="image/*"
          attachments={
            attachments.length > 0
              ? attachments.map((a) => (
                  <AttachmentChip
                    key={a.id}
                    name={a.name}
                    type="image/jpeg"
                    size={a.image?.bytes}
                    previewUrl={a.image?.previewUrl}
                    status={a.status === "error" ? "error" : a.status === "ready" ? "ready" : "processing"}
                    error={a.error}
                    onRemove={() => remove(a.id)}
                  />
                ))
              : undefined
          }
        />
      </div>
      {dayLog && <DayLogSheet key={dayLog.key} open={dayLog.open} initialText={dayLog.text} autoReview={dayLog.auto}
        onOpenChange={(open) => setDayLog((current) => current ? { ...current, open } : current)} />}
      {history && <ChatHistory open onOpenChange={setHistory} />}
    </div>
  );
}
