import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildBackupPayload, mergeBackupData } from "./backup.js";

describe("backup helpers", () => {
  it("exports and merges by stable ids without duplicating", () => {
    const current = {
      transactions: [{ id: "tx-1", amount: 100 }],
      recurring: [],
      expenseCategories: ["외식"],
      incomeCategories: ["월급"],
      budgets: { "2026-05": { 외식: 10000 } },
      categoryColors: { 외식: "#fff" },
    };
    const backup = buildBackupPayload({
      ...current,
      transactions: [{ id: "tx-1", amount: 200 }, { id: "tx-2", amount: 300 }],
      budgets: { "2026-05": { 카페: 5000 } },
    });

    const merged = mergeBackupData(current, backup);

    assert.equal(merged.transactions.length, 2);
    assert.equal(merged.transactions.find((item) => item.id === "tx-1").amount, 200);
    assert.deepEqual(merged.budgets["2026-05"], { 외식: 10000, 카페: 5000 });
  });
});
