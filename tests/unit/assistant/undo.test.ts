import { describe, expect, it } from "vitest";
import { deleteAfterCreate, groupBy, parseUndo, restoreAfterDelete, undoDeadline, undoPayload } from "@/modules/assistant/domain/undo";

const id = "0192f3a0-0000-7000-8000-000000000001";

describe("undo payload builders", () => {
  it("restoring a soft delete expects the version after the delete", () => {
    expect(restoreAfterDelete("routine_item", [{ id, version: 3 }])).toEqual({ op: "restore", table: "routine_item", rows: [{ id, version: 4 }] });
    expect(restoreAfterDelete("routine_item", [])).toBeNull();
  });
  it("undoing a create soft-deletes at the created version", () => {
    expect(deleteAfterCreate("meal_entry", [{ id, version: 1 }])).toEqual({ op: "soft_delete", table: "meal_entry", rows: [{ id, version: 1 }] });
    expect(deleteAfterCreate("meal_entry", [])).toBeNull();
  });
  it("round-trips through the parser and rejects garbage", () => {
    const p = undoPayload({ op: "restore_vacation", id, version: 2, endDate: "2026-12-07" });
    expect(parseUndo(JSON.parse(JSON.stringify(p)))).toEqual(p);
    expect(parseUndo(null)).toBeNull();
    expect(parseUndo({ v: 1, ops: [{ op: "drop_table" }] })).toBeNull();
    expect(parseUndo({ v: 1, ops: [] })).toBeNull();
  });
  it("groups rows that share a key", () => {
    expect(groupBy([1, 2, 3, 4], (n) => String(n % 2))).toEqual([[1, 3], [2, 4]]);
  });
  it("computes the undo deadline", () => {
    expect(undoDeadline(new Date("2026-11-30T10:00:00Z"), 3_600_000).toISOString()).toBe("2026-11-30T11:00:00.000Z");
  });
});
