import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildCsvPreview, guessCsvMapping, normalizeDate, parseDelimitedText } from "./csvImport.js";

describe("csv import helpers", () => {
  it("normalizes common date formats", () => {
    assert.equal(normalizeDate("2026.05.10"), "2026-05-10");
    assert.equal(normalizeDate("5/9", 2026), "2026-05-09");
  });

  it("parses mapped rows into preview transactions", () => {
    const parsed = parseDelimitedText("날짜,금액,내용\n5/9,9300,커피\n");
    const mapping = guessCsvMapping(parsed.fields);
    const preview = buildCsvPreview(parsed.rows, mapping, 2026);

    assert.deepEqual({
      date: preview[0].date,
      amount: preview[0].amount,
      mainCategory: preview[0].mainCategory,
      subCategory: preview[0].subCategory,
    }, {
      date: "2026-05-09",
      amount: 9300,
      mainCategory: "식비",
      subCategory: "카페·간식",
    });
  });
});
