import type { MetaKey, QueuedOp } from "./types";

/** Everything the sync logic needs from persistence. Dexie is one implementation; memory is the fallback. */
export interface OfflineStore {
  readonly persistent: boolean;
  listOps(): Promise<QueuedOp[]>;
  putOps(ops: readonly QueuedOp[]): Promise<void>;
  deleteOps(opIds: readonly string[]): Promise<void>;
  getMeta<T>(key: MetaKey): Promise<T | undefined>;
  setMeta(key: MetaKey, value: unknown): Promise<void>;
}

export class MemoryStore implements OfflineStore {
  readonly persistent = false;
  private ops = new Map<string, QueuedOp>();
  private meta = new Map<MetaKey, unknown>();

  async listOps() {
    return [...this.ops.values()].map((o) => structuredClone(o));
  }
  async putOps(ops: readonly QueuedOp[]) {
    for (const o of ops) this.ops.set(o.opId, structuredClone(o));
  }
  async deleteOps(opIds: readonly string[]) {
    for (const id of opIds) this.ops.delete(id);
  }
  async getMeta<T>(key: MetaKey) {
    return this.meta.get(key) as T | undefined;
  }
  async setMeta(key: MetaKey, value: unknown) {
    this.meta.set(key, value);
  }
}

/**
 * Wraps a persistent store; the first time it throws (private mode, quota, blocked upgrade) it switches
 * to memory for the rest of the session and reports `persistent: false` so the UI can say so.
 */
export class ResilientStore implements OfflineStore {
  private fallback = new MemoryStore();
  private failed: boolean;
  constructor(private primary: OfflineStore | null) {
    this.failed = primary === null;
  }
  get persistent() {
    return !this.failed && (this.primary?.persistent ?? false);
  }
  private async run<T>(fn: (s: OfflineStore) => Promise<T>): Promise<T> {
    if (!this.failed && this.primary) {
      try {
        return await fn(this.primary);
      } catch {
        this.failed = true;
      }
    }
    return fn(this.fallback);
  }
  listOps() {
    return this.run((s) => s.listOps());
  }
  putOps(ops: readonly QueuedOp[]) {
    return this.run((s) => s.putOps(ops));
  }
  deleteOps(ids: readonly string[]) {
    return this.run((s) => s.deleteOps(ids));
  }
  getMeta<T>(key: MetaKey) {
    return this.run((s) => s.getMeta<T>(key));
  }
  setMeta(key: MetaKey, value: unknown) {
    return this.run((s) => s.setMeta(key, value));
  }
}
