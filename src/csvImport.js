import { createCategoryFields, normalizeImportedType } from "./categoryRules.js";

const FIELD_KEYWORDS = {
  date: ["date", "날짜", "일자", "거래일", "거래일자", "이용일", "이용일자", "승인일", "승인일자", "매출일", "매출일자"],
  amount: ["amount", "금액", "결제", "출금", "입금", "이용금액", "승인금액", "청구금액", "국내이용금액", "해외이용금액"],
  memo: ["memo", "메모", "내용", "가맹점", "사용처", "상호", "이용처", "가맹점명", "이용가맹점", "적요"],
  merchant: ["merchant", "상호", "가맹점", "사용처", "이용처"],
  type: ["type", "구분", "수입지출", "이용구분", "승인구분", "취소구분", "상태", "거래구분"],
  category: ["category", "카테고리", "분류", "업종", "업종명"],
};

const normalizeComparableText = (value = "") =>
  String(value || "").replace(/^\uFEFF/, "").trim().toLowerCase().replace(/\s+/g, "");

const fieldMatches = (field, keywords) => {
  const normalizedField = normalizeComparableText(field);
  return keywords.some((keyword) => normalizedField.includes(normalizeComparableText(keyword)));
};

const findField = (fields, fieldType) =>
  fields.find((field) => fieldMatches(field, FIELD_KEYWORDS[fieldType])) || "";

const stripAmount = (value = "") => {
  const text = String(value || "").trim();
  const normalized = text.replace(/^\((.*)\)$/, "-$1").replace(/[^\d.-]/g, "");
  return Number(normalized) || 0;
};

const inferCsvType = (typeValue = "", amount = 0) => {
  const text = normalizeComparableText(typeValue);
  if (["취소", "환불", "반품", "입금", "승인취소", "매출취소", "결제취소"].some((keyword) => text.includes(keyword))) {
    return "income";
  }
  if (amount < 0) return "income";
  return normalizeImportedType(typeValue);
};

export function normalizeDate(value, fallbackYear = new Date().getFullYear()) {
  const raw = String(value || "").replace(/^\uFEFF/, "").trim();
  if (!raw) return "";

  const compact = raw.match(/^(\d{4})(\d{2})(\d{2})$/);
  if (compact) {
    return `${compact[1]}-${compact[2]}-${compact[3]}`;
  }

  const iso = raw.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:\s+.*)?$/);
  if (iso) {
    return `${iso[1]}-${String(Number(iso[2])).padStart(2, "0")}-${String(Number(iso[3])).padStart(2, "0")}`;
  }

  const short = raw.match(/^(\d{1,2})[-/.](\d{1,2})(?:\s+.*)?$/);
  if (short) {
    return `${fallbackYear}-${String(Number(short[1])).padStart(2, "0")}-${String(Number(short[2])).padStart(2, "0")}`;
  }

  return raw;
}

export function parseDelimitedText(text) {
  const lines = String(text || "")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  if (!lines.length) return { fields: [], rows: [], errors: [] };

  const delimiter = lines[0].includes("\t") ? "\t" : ",";
  const parseLine = (line) => {
    const cells = [];
    let current = "";
    let quoted = false;
    for (let i = 0; i < line.length; i += 1) {
      const char = line[i];
      const next = line[i + 1];
      if (char === '"' && quoted && next === '"') {
        current += '"';
        i += 1;
      } else if (char === '"') {
        quoted = !quoted;
      } else if (char === delimiter && !quoted) {
        cells.push(current.trim());
        current = "";
      } else {
        current += char;
      }
    }
    cells.push(current.trim());
    return cells;
  };

  const reconcileOverflowCells = (fields, values) => {
    if (values.length <= fields.length) return values;
    const overflow = values.length - fields.length;
    const amountIndex = fields.findIndex((field) => fieldMatches(field, FIELD_KEYWORDS.amount));
    const mergeIndex = amountIndex >= 0 ? amountIndex : fields.length - 1;

    return [
      ...values.slice(0, mergeIndex),
      values.slice(mergeIndex, mergeIndex + overflow + 1).join(","),
      ...values.slice(mergeIndex + overflow + 1),
    ];
  };

  const fields = parseLine(lines[0]).map((field) => field.replace(/^\uFEFF/, ""));
  const rows = lines.slice(1).map((line) => {
    const values = reconcileOverflowCells(fields, parseLine(line));
    return fields.reduce((row, field, index) => ({ ...row, [field]: values[index] || "" }), {});
  });

  return {
    fields,
    rows: rows.filter((row) => Object.values(row).some((value) => String(value || "").trim())),
    errors: [],
  };
}

export function guessCsvMapping(fields = []) {
  return {
    date: findField(fields, "date"),
    amount: findField(fields, "amount"),
    memo: fields.find(f => /^(memo|메모|내용|적요)$/i.test(f.trim())) || findField(fields, "memo"),
    merchant: findField(fields, "merchant"),
    type: findField(fields, "type"),
    category: findField(fields, "category"),
  };
}

export function buildCsvPreview(rows, mapping, fallbackYear) {
  return rows
    .map((row, index) => {
      const memo = String(row[mapping.memo] || "").trim();
      const merchant = String(row[mapping.merchant] || "").trim();
      const rawAmount = stripAmount(row[mapping.amount]);
      const type = inferCsvType(row[mapping.type], rawAmount);
      const amount = Math.abs(rawAmount);
      const category = String(row[mapping.category] || "").trim();
      const fields = createCategoryFields({ type, category, memo });
      const date = normalizeDate(row[mapping.date], fallbackYear);

      return {
        id: `csv-${date || "unknown"}-${amount}-${index}`,
        type,
        amount,
        ...fields,
        date,
        memo,
        merchant,
        isRecurring: false,
      };
    })
    .filter((item) => item.date && item.amount > 0);
}

/**
 * Identity of an imported row for duplicate detection.
 *
 * Comparing the memo verbatim meant one differing space or a change of case
 * let the same charge in twice, which is the failure that matters: a card
 * statement re-imported after an edit silently doubles the month.
 */
export function importKey({ date, amount, memo, merchant }) {
  const normalizedMemo = String(memo || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ')
  return `${date}|${Number(amount) || 0}|${normalizedMemo}|${String(merchant || '').trim().toLowerCase()}`
}

/**
 * Drop rows already present, and rows repeated inside the batch itself — a
 * statement listing the same charge twice used to import both.
 */
export function dedupeImport(items, existing = []) {
  const seen = new Set(existing.map(importKey))
  const kept = []
  items.forEach((item) => {
    const key = importKey(item)
    if (seen.has(key)) return
    seen.add(key)
    kept.push(item)
  })
  return { kept, skipped: items.length - kept.length }
}
