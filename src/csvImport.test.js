import assert from "node:assert/strict";
import { buildCsvPreview, dedupeImport, guessCsvMapping, importKey, normalizeDate, parseDelimitedText } from "./csvImport.js";

describe("csv import helpers", () => {
  it("normalizes common date formats", () => {
    assert.equal(normalizeDate("2026.05.10"), "2026-05-10");
    assert.equal(normalizeDate("20260510"), "2026-05-10");
    assert.equal(normalizeDate("2026.05.10 13:24:00"), "2026-05-10");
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

  it("auto maps Hyundai Card style CSV fields", () => {
    const parsed = parseDelimitedText("이용일,카드명,가맹점명,이용금액,이용구분\n2026.05.10,현대카드,오므라이스,10,900,일시불\n");
    const mapping = guessCsvMapping(parsed.fields);
    const preview = buildCsvPreview(parsed.rows, mapping, 2026);

    assert.deepEqual(mapping, {
      date: "이용일",
      amount: "이용금액",
      memo: "가맹점명",
      merchant: "가맹점명",
      type: "이용구분",
      category: "",
    });
    assert.equal(preview[0].date, "2026-05-10");
    assert.equal(preview[0].memo, "오므라이스");
    assert.equal(preview[0].amount, 10900);
    assert.equal(preview[0].type, "expense");
  });

  it("treats Hyundai Card cancel rows as income/refund rows", () => {
    const parsed = parseDelimitedText("이용일,가맹점명,이용금액,승인구분\n2026.05.09,택시,\"17,300\",승인취소\n");
    const mapping = guessCsvMapping(parsed.fields);
    const preview = buildCsvPreview(parsed.rows, mapping, 2026);

    assert.equal(preview[0].amount, 17300);
    assert.equal(preview[0].type, "income");
  });
});

describe("import duplicate detection", () => {
  const row = (memo, amount = 12000, date = "2026-08-01") => ({ date, amount, memo });

  it("treats memos differing only by spacing or case as the same charge", () => {
    assert.equal(importKey(row("GS25  편의점")), importKey(row("gs25 편의점")));
    assert.equal(importKey(row(" 점심 ")), importKey(row("점심")));
  });

  it("keeps genuinely different charges apart", () => {
    assert.notEqual(importKey(row("점심")), importKey(row("저녁")));
    assert.notEqual(importKey(row("점심", 12000)), importKey(row("점심", 13000)));
    assert.notEqual(importKey(row("점심", 12000, "2026-08-01")), importKey(row("점심", 12000, "2026-08-02")));
  });

  it("skips rows already recorded", () => {
    const { kept, skipped } = dedupeImport([row("점심"), row("커피", 4500)], [row("점심")]);
    assert.equal(kept.length, 1);
    assert.equal(skipped, 1);
    assert.equal(kept[0].memo, "커피");
  });

  it("skips a row repeated inside the same batch", () => {
    // A statement listing the same charge twice used to import both.
    const { kept, skipped } = dedupeImport([row("점심"), row("점심")], []);
    assert.equal(kept.length, 1);
    assert.equal(skipped, 1);
  });

  it("imports everything when nothing collides", () => {
    const { kept, skipped } = dedupeImport([row("점심"), row("커피", 4500)], []);
    assert.equal(kept.length, 2);
    assert.equal(skipped, 0);
  });
});
