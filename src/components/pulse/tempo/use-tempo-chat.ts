"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import type { ComposerStatus } from "@/components/prompt-composer";
import { UNDO_WINDOW_MS } from "@/modules/assistant/domain/constants";
import { parseSse, type ChatEvent } from "@/modules/assistant/domain/sse";

export type ChatItem =
  | { kind: "user"; id: string; text: string; images: number; previews?: string[] }
  | { kind: "assistant"; id: string; text: string; state: "streaming" | "done" | "stopped" | "error"; costUsd?: number | null }
  | { kind: "note"; id: string; text: string }
  | { kind: "tool"; id: string; name: string; label: string; state: "running" | "done" | "error"; summary?: string }
  | { kind: "receipt"; id: string; summary: string; undoUntil: number | null; state: "done" | "undoing" | "undone" | "failed"; error?: string };

export type SendImage = { mediaType: "image/jpeg"; dataBase64: string; previewUrl?: string };
export type Notice =
  | { kind: "error"; title?: string; description: string }
  | { kind: "rate-limit"; description: string; resetAt: number }
  | { kind: "unconfigured" };

type Latest = {
  conversationId: string | null;
  configured: boolean;
  items: Array<
    | { kind: "user"; id: string; text: string; images: number }
    | { kind: "assistant"; id: string; text: string }
    | { kind: "action"; id: string; summary: string; undone: boolean; undoUntil: string | null }
  >;
};

const fromLatest = (data: Latest): ChatItem[] =>
  data.items.map((i): ChatItem =>
    i.kind === "user"
      ? { kind: "user", id: i.id, text: i.text, images: i.images }
      : i.kind === "assistant"
        ? { kind: "assistant", id: i.id, text: i.text, state: "done" }
        : { kind: "receipt", id: i.id, summary: i.summary, undoUntil: i.undoUntil ? Date.parse(i.undoUntil) : null, state: i.undone ? "undone" : "done" },
  );

let counter = 0;
const nid = (p: string) => `${p}-${Date.now()}-${++counter}`;

/** Client state of one Tempo conversation: loads the recent chat, streams a turn, undoes actions. */
export function useTempoChat(enabled: boolean) {
  const router = useRouter();
  const [items, setItems] = useState<ChatItem[]>([]);
  const [status, setStatus] = useState<ComposerStatus>("ready");
  const [notice, setNotice] = useState<Notice | null>(null);
  const [loading, setLoading] = useState(false);
  const conversationId = useRef<string | null>(null);
  const loaded = useRef(false);
  const abort = useRef<AbortController | null>(null);
  const last = useRef<{ text: string; images: SendImage[] } | null>(null);
  const [announce, setAnnounce] = useState("");

  useEffect(() => {
    if (!enabled || loaded.current) return;
    loaded.current = true;
    setLoading(true);
    fetch("/api/assistant/conversations/latest", { cache: "no-store" })
      .then((r) => (r.ok ? (r.json() as Promise<Latest>) : null))
      .then((data) => {
        if (!data) return;
        conversationId.current = data.conversationId;
        if (!data.configured) setNotice({ kind: "unconfigured" });
        setItems(fromLatest(data));
      })
      .catch(() => undefined)
      .finally(() => setLoading(false));
  }, [enabled]);

  const send = useCallback(
    async (text: string, images: SendImage[] = []) => {
      const message = text.trim();
      if (!message && images.length === 0) return;
      last.current = { text: message, images };
      setNotice(null);
      setStatus("submitted");
      const controller = new AbortController();
      abort.current = controller;
      setItems((prev) => [...prev, { kind: "user", id: nid("u"), text: message, images: images.length, previews: images.map((i) => i.previewUrl).filter((u): u is string => Boolean(u)) }]);

      let current: string | null = null; // id of the assistant item text is appending to
      let lastAssistant: string | null = null; // the turn's final reply: the "≈ $0.02" line goes under it
      let gotDone = false;
      let mutated = false;
      let spoken = "";
      const patch = (id: string, f: (i: ChatItem) => ChatItem) => setItems((prev) => prev.map((i) => (i.id === id ? f(i) : i)));
      const closeCurrent = (state: "done" | "stopped" | "error") => {
        if (current) patch(current, (i) => (i.kind === "assistant" ? { ...i, state } : i));
        current = null;
      };

      const handle = (e: ChatEvent) => {
        if (e.type === "text") {
          spoken += e.delta;
          setStatus("streaming");
          if (!current) {
            const id = nid("a");
            current = id;
            lastAssistant = id;
            setItems((prev) => [...prev, { kind: "assistant", id, text: e.delta, state: "streaming" }]);
          } else patch(current, (i) => (i.kind === "assistant" ? { ...i, text: i.text + e.delta } : i));
        } else if (e.type === "tool_start") {
          setStatus("streaming");
          closeCurrent("done");
          setItems((prev) => [...prev, { kind: "tool", id: e.id, name: e.name, label: e.label, state: "running" }]);
        } else if (e.type === "tool_end") {
          patch(e.id, (i) => (i.kind === "tool" ? { ...i, state: e.ok ? "done" : "error", summary: e.summary } : i));
          if (e.ok && e.actionId) {
            mutated = true;
            const rid = e.actionId;
            setItems((prev) => [...prev, { kind: "receipt", id: rid, summary: e.summary, undoUntil: Date.now() + UNDO_WINDOW_MS, state: "done" }]);
          }
        } else if (e.type === "done") {
          gotDone = true;
          conversationId.current = e.conversationId;
          if (lastAssistant && typeof e.costUsd === "number") {
            const cost = e.costUsd;
            patch(lastAssistant, (i) => (i.kind === "assistant" ? { ...i, costUsd: cost } : i));
          }
          if (spoken) setAnnounce(`Tempo: ${spoken}`);
          closeCurrent("done");
        } else if (e.type === "error") {
          gotDone = true; // the server answered, with an error
          closeCurrent("error");
          setNotice({ kind: "error", description: e.message });
        }
      };

      /** The connection dropped mid-turn: the server may well have finished. Show what it saved instead of an error. */
      const recover = async (): Promise<boolean> => {
        try {
          const res = await fetch("/api/assistant/conversations/latest", { cache: "no-store" });
          if (!res.ok) return false;
          const data = (await res.json()) as Latest;
          if (!data.conversationId) return false;
          conversationId.current = data.conversationId;
          const next = fromLatest(data);
          const lastUser = next.map((i) => i.kind).lastIndexOf("user");
          const after = next.slice(lastUser + 1);
          const saved = after.some((i) => i.kind === "receipt");
          const answered = after.some((i) => i.kind === "assistant");
          if (lastUser < 0 || (!saved && !answered)) return false;
          setItems(saved ? [...next, { kind: "note", id: nid("n"), text: "Connection dropped. Changes saved." }] : next);
          mutated ||= saved;
          return true;
        } catch {
          return false;
        }
      };

      try {
        const res = await fetch("/api/assistant/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            conversationId: conversationId.current ?? undefined,
            message,
            images: images.map((i) => ({ mediaType: i.mediaType, dataBase64: i.dataBase64 })),
          }),
          signal: controller.signal,
        });
        if (!res.ok || !res.body) {
          const body = (await res.json().catch(() => ({}))) as { error?: string; message?: string; retryAfterSec?: number };
          if (res.status === 429) setNotice({ kind: "rate-limit", description: body.message ?? "You've reached today's limit with Tempo.", resetAt: Date.now() + (body.retryAfterSec ?? 3600) * 1000 });
          else if (res.status === 503) setNotice({ kind: "unconfigured" });
          else setNotice({ kind: "error", description: body.message ?? "Tempo couldn't answer that. Please try again." });
          return;
        }
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const { events, rest } = parseSse(buffer);
          buffer = rest;
          events.forEach(handle);
        }
        if (!gotDone && !(await recover())) {
          closeCurrent("error");
          setNotice({ kind: "error", description: "The connection dropped. Please try again." });
        }
      } catch (err) {
        if ((err as { name?: string }).name === "AbortError") closeCurrent("stopped");
        else if (!(await recover())) {
          closeCurrent("error");
          setNotice({ kind: "error", description: "The connection dropped. Please try again." });
        }
      } finally {
        closeCurrent("done");
        abort.current = null;
        setStatus("ready");
        if (mutated) router.refresh(); // Today, Plan and Nutrition reflect what Tempo changed
      }
    },
    [router],
  );

  const stop = useCallback(() => abort.current?.abort(), []);
  const retry = useCallback(() => {
    if (last.current) void send(last.current.text, last.current.images);
  }, [send]);

  const undo = useCallback(
    async (id: string) => {
      const setState = (state: "undoing" | "undone" | "failed", error?: string) =>
        setItems((prev) => prev.map((i) => (i.id === id && i.kind === "receipt" ? { ...i, state, error } : i)));
      try {
        const res = await fetch(`/api/assistant/actions/${id}/undo`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
        if (res.ok) {
          setState("undone");
          router.refresh();
        } else {
          const body = (await res.json().catch(() => ({}))) as { message?: string };
          setState("failed", body.message ?? "I couldn't undo that.");
        }
      } catch {
        setState("failed", "I couldn't undo that. Check your connection.");
      }
    },
    [router],
  );

  return { items, status, notice, loading, announce, send, stop, retry, undo, dismissNotice: () => setNotice(null) };
}
