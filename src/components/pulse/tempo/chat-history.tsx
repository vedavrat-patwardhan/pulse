"use client";

import { useEffect, useState } from "react";
import { Sheet } from "@/components/sheet";
import { Button } from "@/components/button";
import type { DisplayItem } from "@/modules/assistant/application/conversations";
import { TempoMarkdown } from "./tempo-markdown";

type Conversation = { id: string; title: string | null; lastMessageAt: string };

export function ChatHistory({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const [list, setList] = useState<Conversation[]>();
  const [selected, setSelected] = useState<Conversation>();
  const [items, setItems] = useState<DisplayItem[]>();
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    const load = async () => {
      try {
        const endpoint = "/api/assistant/conversations" + (selected ? "?id=" + selected.id : "");
        const response = await fetch(endpoint, { signal: controller.signal, cache: "no-store" });
        if (!response.ok) throw new Error("Could not open conversation");
        if (selected) setItems((await response.json()).items as DisplayItem[]);
        else setList(await response.json() as Conversation[]);
      } catch {
        if (!controller.signal.aborted) setError(true);
      }
    };
    void load();
    return () => controller.abort();
  }, [attempt, open, selected]);

  return (
    <Sheet open={open} onOpenChange={onOpenChange} title={selected?.title ?? "Tempo chat history"}
      description={selected ? undefined : "Recent conversations and activity reviews"}>
      {selected && <Button size="sm" variant="ghost" onClick={() => { setSelected(undefined); setError(false); }}>Back to history</Button>}
      {error ? (
        <div className="mt-4 space-y-2"><p role="alert">Couldn’t load this history.</p><Button onClick={() => { setError(false); setAttempt((value) => value + 1); }}>Try again</Button></div>
      ) : selected ? (
        items ? <ol className="space-y-3 pt-3">{items.map((item) => (
          <li key={item.id} className="rounded-lg border border-border p-3 text-sm [overflow-wrap:anywhere]">
            <p className="mb-1 text-xs text-muted-foreground">{item.kind === "user" ? "You" : "Tempo"}</p>
            {item.kind === "action" ? item.summary : item.kind === "assistant" ? <TempoMarkdown text={item.text} /> :
              <p className="whitespace-pre-wrap">{item.text}{item.images > 0 ? ` · ${item.images} photo(s)` : ""}</p>}
          </li>
        ))}</ol> : <p role="status" className="mt-4 text-sm">Loading conversation…</p>
      ) : list ? (
        list.length ? <ul className="divide-y divide-border">{list.map((item) => (
          <li key={item.id}>
            <button type="button" className="min-h-12 w-full rounded-lg px-2 py-2 text-left hover:bg-accent"
              onClick={() => { setItems(undefined); setSelected(item); }}>
              <span className="block font-medium [overflow-wrap:anywhere]">{item.title ?? "Conversation"}</span>
              <time className="text-xs text-muted-foreground" dateTime={item.lastMessageAt}>{new Date(item.lastMessageAt).toLocaleString()}</time>
            </button>
          </li>
        ))}</ul> : <p className="py-3 text-sm text-muted-foreground">Saved chats will appear here.</p>
      ) : <p role="status" className="text-sm">Loading history…</p>}
    </Sheet>
  );
}
