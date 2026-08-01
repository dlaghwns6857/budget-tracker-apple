import assert from "node:assert/strict";
import { buildBackupPayload, mergeBackupData, mergeSettings, parseBackupPayload } from "./backup.js";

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

describe("settings in backups", () => {
  const settings = {
    carryOverBudget: true,
    hiddenCategories: ["술·유흥성 식비"],
    customCategoryParents: { 헬스보충제: "건강·의료" },
  };

  it("carries settings into the payload", () => {
    const payload = buildBackupPayload({ settings });
    assert.deepEqual(payload.data.settings, settings);
  });

  it("reads a file written before settings existed", () => {
    // Version 1 files have no settings key at all and must still restore.
    const parsed = parseBackupPayload(
      JSON.stringify({ version: 1, data: { transactions: [], budgets: {} } }),
    );
    assert.deepEqual(parsed.settings, {});
  });

  it("unions hidden categories rather than replacing them", () => {
    const merged = mergeSettings(
      { hiddenCategories: ["관리비"] },
      { hiddenCategories: ["배달", "관리비"] },
    );
    assert.deepEqual(merged.hiddenCategories.sort(), ["관리비", "배달"]);
  });

  it("merges custom parents, incoming winning a conflict", () => {
    const merged = mergeSettings(
      { customCategoryParents: { A: "식비", B: "교통·이동" } },
      { customCategoryParents: { A: "건강·의료" } },
    );
    assert.deepEqual(merged.customCategoryParents, { A: "건강·의료", B: "교통·이동" });
  });

  it("lets the incoming file decide the carry-over flag", () => {
    assert.equal(mergeSettings({ carryOverBudget: false }, { carryOverBudget: true }).carryOverBudget, true);
    assert.equal(mergeSettings({ carryOverBudget: true }, { carryOverBudget: false }).carryOverBudget, false);
  });

  it("keeps current settings when the file has none", () => {
    const merged = mergeBackupData(
      { transactions: [], settings },
      { data: { transactions: [] } },
    );
    assert.deepEqual(merged.settings.hiddenCategories, settings.hiddenCategories);
    assert.equal(merged.settings.carryOverBudget, true);
  });
});
