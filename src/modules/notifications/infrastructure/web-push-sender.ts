import "server-only";
import webpush from "web-push";
import { getVapidEnv } from "@/lib/env";
import type { ReminderNotification } from "../domain/types";

export type PushTarget = { endpoint: string; p256dh: string; auth: string };
export type SendOutcome = { ok: true } | { ok: false; gone: boolean; status: number | null };

let configured = false;
function configure() {
  if (configured) return;
  const env = getVapidEnv();
  webpush.setVapidDetails(env.VAPID_SUBJECT, env.NEXT_PUBLIC_VAPID_PUBLIC_KEY, env.VAPID_PRIVATE_KEY);
  configured = true;
}

/** Sends one notification to one device. Never throws: a dead or failing endpoint is an outcome. */
export async function sendPush(target: PushTarget, n: Pick<ReminderNotification, "title" | "body" | "tag" | "url">): Promise<SendOutcome> {
  try {
    configure();
    await webpush.sendNotification(
      { endpoint: target.endpoint, keys: { p256dh: target.p256dh, auth: target.auth } },
      JSON.stringify({ title: n.title, body: n.body, tag: n.tag, url: n.url }),
      { TTL: 15 * 60, urgency: "normal", timeout: 5000 },
    );
    return { ok: true };
  } catch (err) {
    const status = typeof (err as { statusCode?: unknown })?.statusCode === "number" ? (err as { statusCode: number }).statusCode : null;
    return { ok: false, gone: status === 404 || status === 410, status };
  }
}
