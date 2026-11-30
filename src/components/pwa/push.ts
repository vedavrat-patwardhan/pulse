"use client";

/** Browser-side Web Push helpers. Nothing here prompts on its own: permission is asked only from `enablePush`. */

export type PushSupport =
  /** Push works here. */
  | "supported"
  /** iPhone/iPad in Safari: needs PULSE added to the Home Screen first (iOS 16.4+). */
  | "ios-needs-install"
  | "unsupported";

function isIos(): boolean {
  const ua = navigator.userAgent;
  return /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
}

function isStandalone(): boolean {
  return window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

export function getPushSupport(): PushSupport {
  if (typeof window === "undefined") return "unsupported";
  if (isIos() && !isStandalone()) return "ios-needs-install";
  if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) return "unsupported";
  return "supported";
}

export function getPermission(): NotificationPermission | "unsupported" {
  return typeof Notification === "undefined" ? "unsupported" : Notification.permission;
}

async function registration(): Promise<ServiceWorkerRegistration | null> {
  if (!("serviceWorker" in navigator)) return null;
  return (await navigator.serviceWorker.getRegistration()) ?? null;
}

/** This device's push subscription, if any. */
export async function getDeviceSubscription(): Promise<PushSubscription | null> {
  try {
    const reg = await registration();
    return reg ? await reg.pushManager.getSubscription() : null;
  } catch {
    return null;
  }
}

/** True when this device is subscribed and allowed, so the in-app fallback should stay quiet. */
export async function isPushActiveOnDevice(): Promise<boolean> {
  if (getPermission() !== "granted") return false;
  return (await getDeviceSubscription()) !== null;
}

function keyBytes(base64Url: string): Uint8Array<ArrayBuffer> {
  const padded = base64Url.padEnd(base64Url.length + ((4 - (base64Url.length % 4)) % 4), "=").replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(padded);
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

export type EnableResult =
  | { ok: true; subscription: { endpoint: string; keys: { p256dh: string; auth: string }; userAgent: string } }
  | { ok: false; reason: "denied" | "no-worker" | "failed" };

/** Asks for permission (call from a tap) and subscribes. The caller saves the result on the server. */
export async function enablePush(publicKey: string): Promise<EnableResult> {
  try {
    const permission = await Notification.requestPermission();
    if (permission !== "granted") return { ok: false, reason: "denied" };
    const reg = await registration();
    if (!reg) return { ok: false, reason: "no-worker" };
    const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(publicKey) }));
    const json = sub.toJSON();
    if (!json.endpoint || !json.keys?.p256dh || !json.keys.auth) return { ok: false, reason: "failed" };
    return { ok: true, subscription: { endpoint: json.endpoint, keys: { p256dh: json.keys.p256dh, auth: json.keys.auth }, userAgent: navigator.userAgent.slice(0, 500) } };
  } catch {
    return { ok: false, reason: "failed" };
  }
}

/** Unsubscribes this device and returns the endpoint so the server can forget it. */
export async function disablePush(): Promise<string | null> {
  const sub = await getDeviceSubscription();
  if (!sub) return null;
  const endpoint = sub.endpoint;
  await sub.unsubscribe().catch(() => false);
  return endpoint;
}
