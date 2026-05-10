import { createCategoryFields, normalizeImportedType } from "./categoryRules.js";

const stripAmount = (value = "") => {
  const normalized = String(value || "").replace(/[^\d.-]/g, "");
  return Number(normalized) || 0;
};

export function normalizeDate(value, fallbackYear = new Date().getFullYear()) {
  const raw = String(value || "").trim();
  if (!raw) return "";

  const iso = raw.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);
  if (iso) {
    return `${iso[1]}-${String(Number(iso[2])).padStart(2, "0")}-${String(Number(iso[3])).padStart(2, "0")}`;
  }

  const short = raw.match(/^(\d{1,2})[-/.](\d{1,2})$/);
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

  const fields = parseLine(lines[0]);
  const rows = lines.slice(1).map((line) => {
    const values = parseLine(line);
    return fields.reduce((row, field, index) => ({ ...row, [field]: values[index] || "" }), {});
  });

  return {
    fields,
    rows: rows.filter((row) => Object.values(row).some((value) => String(value || "").trim())),
    errors: [],
  };
}

export function guessCsvMapping(fields = []) {
  const find = (...keywords) =>
    fields.find((field) => keywords.some((keyword) => field.toLowerCase().includes(keyword.toLowerCase()))) || "";

  return {
    date: find("date", "날짜", "일자", "거래일"),
    amount: find("amount", "금액", "결제", "출금", "입금"),
    memo: find("memo", "메모", "내용", "가맹점", "사용처", "상호"),
    type: find("type", "구분", "수입지출"),
    category: find("category", "카테고리", "분류"),
  };
}

export function buildCsvPreview(rows, mapping, fallbackYear) {
  return rows
    .map((row, index) => {
      const memo = String(row[mapping.memo] || "").trim();
      const type = normalizeImportedType(row[mapping.type]);
      const amount = Math.abs(stripAmount(row[mapping.amount]));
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
        isRecurring: false,
      };
    })
    .filter((item) => item.date && item.amount > 0);
}
