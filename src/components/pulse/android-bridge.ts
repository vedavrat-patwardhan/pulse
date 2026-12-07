type AndroidBridge = {
  postMessage(message: string): void;
  onmessage: ((event: MessageEvent<string>) => void) | null;
};
type AndroidWindow = Window & { PulseAndroid?: AndroidBridge };

export type AndroidReminderStatus = {
  notifications: boolean; exact: boolean; configured: boolean; actions?: boolean; sounds?: boolean; nextReminder?: number;
};
export const ANDROID_RESUMED = "pulse:android-resumed";
export const ANDROID_REMINDERS_CHANGED = "pulse:android-reminders-changed";
export const ANDROID_REMINDER_STATUS = "pulse:android-reminder-status";

export function inPulseAndroid() {
  return typeof window !== "undefined" && typeof (window as AndroidWindow).PulseAndroid?.postMessage === "function";
}

let sequence = 0;
const pending = new Map<number, (value: unknown) => void>();

export function androidRequest<T>(command: string, value?: unknown, timeoutMs = 4000): Promise<T | undefined> {
  if (!inPulseAndroid()) return Promise.resolve(undefined);
  const bridge = (window as AndroidWindow).PulseAndroid!;
  bridge.onmessage = ({ data }) => {
    try {
      const reply = JSON.parse(data) as { id: number; value: unknown };
      pending.get(reply.id)?.(reply.value);
    } catch {
      // A response from a newer app version may use a different format.
    }
  };
  return new Promise((resolve) => {
    const id = ++sequence;
    const done = (result: unknown) => {
      pending.delete(id);
      window.clearTimeout(timeout);
      resolve(result as T | undefined);
    };
    const timeout = window.setTimeout(() => done(undefined), timeoutMs);
    pending.set(id, done);
    try {
      bridge.postMessage(JSON.stringify({ id, command, value }));
    } catch {
      done(undefined);
    }
  });
}
