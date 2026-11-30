import type { OpName, OpResult, SyncResponse } from "@/modules/sync/envelope";
import { OP_DEFS } from "@/modules/sync/envelope";
import { BATCH_SIZE, applyResults, failAttempt, isForeign, reconcileSession, resetForRetry, selectBatch, sortOps, toEnvelope } from "./queue";
import { MemoryStore, type OfflineStore } from "./storage";
import { INITIAL_STATUS, computeStatus } from "./status";
import type { QueuedOp, SyncStatus } from "./types";

export type EngineDeps = {
  openStore: () => Promise<OfflineStore>;
  fetch: typeof fetch;
  now: () => number;
  isOnline: () => boolean;
  uuid: () => string;
  random?: () => number;
  /** Single-flight across tabs. Resolves undefined when someone else holds the lock. */
  withLock: <T>(fn: () => Promise<T>) => Promise<T | undefined>;
  /** Tell other tabs the queue changed. */
  broadcast?: (message: string) => void;
};

export type EngineSnapshot = {
  ops: readonly QueuedOp[];
  status: SyncStatus;
  deviceId: string | null;
  userId: string | null;
  ready: boolean;
};

const MAX_BATCHES_PER_FLUSH = 20;
const MAX_DISCARDED_KEPT = 50;
const NETWORK_ERROR = "Couldn't reach the server.";

export type DiscardedOp = { discardedAt: string; op: QueuedOp };

/**
 * Browser sync engine: owns the queue, talks to /api/sync, exposes an immutable snapshot for
 * useSyncExternalStore. All timing/IO is injected so it is testable without a browser.
 */
export class SyncEngine {
  private store: OfflineStore = new MemoryStore();
  private ops: QueuedOp[] = [];
  private online: boolean;
  private syncing = false;
  private authRequired = false;
  private lastSyncAt: number | null = null;
  private deviceId: string | null = null;
  private userId: string | null = null;
  private ready = false;
  /** Server-verified user of the current page session (from the app layout). */
  private sessionUser: string | null = null;
  private sessionPromise: Promise<void> | null = null;
  private initPromise: Promise<void> | null = null;
  private listeners = new Set<() => void>();
  private snapshot: EngineSnapshot;
  private flushTimer: ReturnType<typeof setTimeout> | null = null;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  onSynced: (() => void) | null = null;
  onConflicts: ((count: number) => void) | null = null;

  constructor(private deps: EngineDeps) {
    this.online = deps.isOnline();
    this.snapshot = this.build();
  }

  // ---- store for useSyncExternalStore -------------------------------------------------------
  subscribe = (cb: () => void) => {
    this.listeners.add(cb);
    return () => void this.listeners.delete(cb);
  };
  getSnapshot = () => this.snapshot;

  private build(): EngineSnapshot {
    const status = this.ready
      ? computeStatus({
          online: this.online,
          ops: this.ops,
          userId: this.userId,
          lastSyncAt: this.lastSyncAt,
          syncing: this.syncing,
          persistent: this.store.persistent,
          authRequired: this.authRequired,
        })
      : { ...INITIAL_STATUS, kind: this.online ? ("synced" as const) : ("offline" as const) };
    return { ops: this.ops, status, deviceId: this.deviceId, userId: this.userId, ready: this.ready };
  }
  private emit() {
    this.snapshot = this.build();
    for (const l of this.listeners) l();
  }

  // ---- lifecycle ----------------------------------------------------------------------------
  init(): Promise<void> {
    this.initPromise ??= (async () => {
      this.store = await this.deps.openStore();
      this.ops = await this.store.listOps();
      this.deviceId = (await this.store.getMeta<string>("deviceId")) ?? null;
      if (!this.deviceId) {
        this.deviceId = this.deps.uuid();
        await this.store.setMeta("deviceId", this.deviceId);
      }
      this.lastSyncAt = (await this.store.getMeta<number>("lastSyncAt")) ?? null;
      this.userId = (await this.store.getMeta<string>("userId")) ?? null;
      this.ready = true;
      this.emit();
    })();
    return this.initPromise;
  }

  /**
   * Called with the user the server verified for this page. Ops are stamped with this id (never the
   * stored meta). If the device last belonged to someone else, the meta resets and the old ops are quarantined.
   */
  setSessionUser(userId: string): Promise<void> {
    this.sessionUser = userId;
    const p = (async () => {
      await this.init();
      await this.reconcile();
    })();
    this.sessionPromise = p;
    return p;
  }

  private async reconcile() {
    const session = this.sessionUser;
    if (!session || this.userId === session) return;
    const r = reconcileSession(this.ops, this.userId, session);
    if (r.updates.length) await this.commit(r.updates, []);
    this.userId = session;
    await this.store.setMeta("userId", session);
    if (r.mismatch) {
      this.lastSyncAt = null;
      await this.store.setMeta("lastSyncAt", null);
    }
    this.authRequired = false;
    this.emit();
  }

  setOnline(online: boolean) {
    if (this.online === online) return;
    this.online = online;
    this.emit();
    if (online) this.scheduleFlush(0);
  }

  /** Another tab changed the queue. */
  async reload() {
    if (!this.ready) return;
    this.ops = await this.store.listOps();
    this.emit();
  }

  dispose() {
    if (this.flushTimer) clearTimeout(this.flushTimer);
    if (this.retryTimer) clearTimeout(this.retryTimer);
    this.flushTimer = this.retryTimer = null;
  }

  // ---- queue --------------------------------------------------------------------------------
  /** True when a send is outstanding: new work must queue behind it to keep the order. */
  hasUnsent(): boolean {
    return this.ops.some((o) => (o.status === "pending" || o.status === "inflight") && !isForeign(o, this.userId));
  }

  async enqueue(name: OpName, payload: Record<string, unknown>): Promise<QueuedOp> {
    await this.init();
    await this.sessionPromise;
    const def = OP_DEFS[name];
    const baseVersion = typeof payload.baseVersion === "number" ? payload.baseVersion : undefined;
    const op: QueuedOp = {
      opId: this.deps.uuid(),
      name,
      entity: def.entity,
      kind: def.kind,
      payload,
      ...(baseVersion !== undefined ? { baseVersion } : {}),
      createdAt: this.deps.now(),
      userId: this.userId,
      attempts: 0,
      status: "pending",
      lastError: null,
      nextAttemptAt: 0,
    };
    await this.store.putOps([op]);
    this.ops = [...this.ops, op];
    this.emit();
    this.deps.broadcast?.("changed");
    this.scheduleFlush(1_000);
    return op;
  }

  async retry(opIds?: readonly string[]) {
    await this.init();
    const want = opIds ? new Set(opIds) : null;
    const next = this.ops.map((o) =>
      (want ? want.has(o.opId) : o.status === "rejected" || o.status === "failed" || o.status === "conflict") &&
      !isForeign(o, this.userId) &&
      o.status !== "pending" &&
      o.status !== "inflight"
        ? resetForRetry(o)
        : o,
    );
    await this.commit(next.filter((o, i) => o !== this.ops[i]), []);
    this.authRequired = false;
    this.emit();
    this.scheduleFlush(0);
  }

  /** Removes an op but keeps a JSON copy (meta `discarded`) so nothing is lost for good. */
  async discard(opId: string) {
    await this.init();
    const op = this.ops.find((o) => o.opId === opId);
    if (!op) return;
    const kept = (await this.store.getMeta<DiscardedOp[]>("discarded")) ?? [];
    await this.store.setMeta("discarded", [...kept, { discardedAt: new Date(this.deps.now()).toISOString(), op }].slice(-MAX_DISCARDED_KEPT));
    await this.commit([], [opId]);
    this.emit();
  }

  async getDiscarded(): Promise<DiscardedOp[]> {
    await this.init();
    return (await this.store.getMeta<DiscardedOp[]>("discarded")) ?? [];
  }

  private async commit(updates: readonly QueuedOp[], removals: readonly string[]) {
    if (updates.length) await this.store.putOps(updates);
    if (removals.length) await this.store.deleteOps(removals);
    const rm = new Set(removals);
    const up = new Map(updates.map((o) => [o.opId, o]));
    this.ops = this.ops.filter((o) => !rm.has(o.opId)).map((o) => up.get(o.opId) ?? o);
    this.deps.broadcast?.("changed");
  }

  // ---- sync ---------------------------------------------------------------------------------
  scheduleFlush(delayMs: number) {
    if (this.flushTimer) clearTimeout(this.flushTimer);
    this.flushTimer = setTimeout(() => {
      this.flushTimer = null;
      void this.flush();
    }, delayMs);
  }

  private scheduleRetry() {
    if (this.retryTimer) clearTimeout(this.retryTimer);
    this.retryTimer = null;
    const waits = this.ops.filter((o) => o.status === "pending" && o.nextAttemptAt > 0 && !isForeign(o, this.userId)).map((o) => o.nextAttemptAt);
    if (!waits.length) return;
    const delay = Math.max(1_000, Math.min(...waits) - this.deps.now());
    this.retryTimer = setTimeout(() => void this.flush(), delay);
  }

  /** Sends everything that is due. Safe to call any time: single-flight per tab and across tabs. */
  async flush(): Promise<void> {
    await this.init();
    await this.sessionPromise;
    if (this.syncing || !this.online) return;
    this.syncing = true;
    this.emit();
    try {
      await this.deps.withLock(async () => {
        await this.reload(); // other tabs may have changed the queue
        await this.resetStaleInflight();
        await this.sendAll();
      });
    } catch {
      // never throw into timers/event handlers; the ops are still queued
    } finally {
      this.syncing = false;
      this.emit();
      this.scheduleRetry();
    }
  }

  private async resetStaleInflight() {
    // Under the lock nobody else is sending, so "inflight" rows are leftovers of a crashed tab.
    const stale = this.ops.filter((o) => o.status === "inflight").map((o) => ({ ...o, status: "pending" as const }));
    if (stale.length) await this.commit(stale, []);
  }

  /** Who is signed in right now. Called before sending so one account's ops never go out under another. */
  private async identify(): Promise<boolean> {
    let res: Response;
    try {
      res = await this.deps.fetch("/api/sync", { method: "GET", credentials: "same-origin", cache: "no-store" });
    } catch {
      return false;
    }
    if (res.status === 401) {
      this.authRequired = true;
      return false;
    }
    if (!res.ok) return false;
    const { userId } = (await res.json()) as { userId: string };
    this.authRequired = false;
    if (this.sessionUser && userId !== this.sessionUser) return false; // the cookie changed under this page: reload first
    if (this.userId !== userId) {
      this.userId = userId;
      await this.store.setMeta("userId", userId);
    }
    // First sign-in on this device: adopt ops queued before we knew who the user was.
    const adopt = this.ops.filter((o) => o.userId === null).map((o) => ({ ...o, userId }));
    if (adopt.length) await this.commit(adopt, []);
    return true;
  }

  private async sendAll() {
    if (!selectBatch(this.ops, { now: this.deps.now(), userId: this.userId }).length && this.userId !== null) return;
    if (!(await this.identify())) return;
    for (let i = 0; i < MAX_BATCHES_PER_FLUSH && this.online; i++) {
      const batch = selectBatch(this.ops, { now: this.deps.now(), userId: this.userId, size: BATCH_SIZE });
      if (!batch.length) break;
      const ok = await this.sendBatch(batch);
      if (!ok) break;
    }
  }

  private async sendBatch(batch: QueuedOp[]): Promise<boolean> {
    const deviceId = this.deviceId ?? "unknown";
    await this.commit(batch.map((o) => ({ ...o, status: "inflight" as const })), []);
    this.emit();
    const fail = async (error: string, countAttempt = true) => {
      const now = this.deps.now();
      await this.commit(
        batch.map((o) => (countAttempt ? failAttempt(o, error, { now, random: this.deps.random }) : { ...o, status: "pending" as const })),
        [],
      );
      this.emit();
      return false;
    };

    let res: Response;
    try {
      res = await this.deps.fetch("/api/sync", {
        method: "POST",
        credentials: "same-origin",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ops: sortOps(batch).map((o) => toEnvelope(o, deviceId)) }),
      });
    } catch {
      return fail(NETWORK_ERROR);
    }
    if (res.status === 401) {
      this.authRequired = true;
      return fail("You're signed out. Sign in again to sync.", false);
    }
    if (res.status === 400) {
      // The server refused the batch shape: a bug, not something a retry fixes. Keep the ops visible.
      const now = this.deps.now();
      await this.commit(batch.map((o) => ({ ...o, status: "failed" as const, attempts: o.attempts + 1, lastError: "The server couldn't read this change." , nextAttemptAt: now })), []);
      this.emit();
      return false;
    }
    if (!res.ok) return fail("The server had a problem. Trying again.");

    let body: SyncResponse;
    try {
      body = (await res.json()) as SyncResponse;
    } catch {
      return fail("The server had a problem. Trying again.");
    }
    const outcome = applyResults(batch, body.results as OpResult[], { now: this.deps.now(), random: this.deps.random });
    this.lastSyncAt = this.deps.now();
    await this.store.setMeta("lastSyncAt", this.lastSyncAt);
    await this.commit(outcome.updates, outcome.removals);
    this.emit();
    if (outcome.applied + outcome.conflicts > 0) this.onSynced?.();
    if (outcome.conflicts > 0) this.onConflicts?.(outcome.conflicts);
    return !outcome.updates.some((o) => o.status === "pending");
  }
}
