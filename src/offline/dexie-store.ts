import Dexie, { type EntityTable } from "dexie";
import type { OfflineStore } from "./storage";
import type { MetaKey, QueuedOp } from "./types";

type MetaRow = { key: MetaKey; value: unknown };

class PulseDb extends Dexie {
  ops!: EntityTable<QueuedOp, "opId">;
  meta!: EntityTable<MetaRow, "key">;
  constructor() {
    super("pulse");
    this.version(1).stores({
      ops: "opId, status, createdAt, userId",
      meta: "key",
    });
  }
}

/** IndexedDB via Dexie. Throws on any failure: wrap it in ResilientStore. */
export class DexieStore implements OfflineStore {
  readonly persistent = true;
  private constructor(private db: PulseDb) {}

  static async open(): Promise<DexieStore> {
    if (typeof indexedDB === "undefined") throw new Error("IndexedDB is not available");
    const db = new PulseDb();
    await db.open();
    return new DexieStore(db);
  }

  listOps() {
    return this.db.ops.toArray();
  }
  async putOps(ops: readonly QueuedOp[]) {
    await this.db.ops.bulkPut([...ops]);
  }
  async deleteOps(opIds: readonly string[]) {
    await this.db.ops.bulkDelete([...opIds]);
  }
  async getMeta<T>(key: MetaKey) {
    return (await this.db.meta.get(key))?.value as T | undefined;
  }
  async setMeta(key: MetaKey, value: unknown) {
    await this.db.meta.put({ key, value });
  }
}

/** Opens Dexie, or returns null when IndexedDB is unusable (private mode, blocked). */
export async function openDexieOrNull(): Promise<DexieStore | null> {
  try {
    return await DexieStore.open();
  } catch {
    return null;
  }
}
