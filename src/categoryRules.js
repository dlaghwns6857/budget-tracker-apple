export const INCOME_MAIN_CATEGORY = "수입";

export const KNOWN_EXPENSE_RULES = [
  {
    mainCategory: "구독서비스",
    subCategory: "배달멤버십",
    keywords: ["배민클럽", "요기패스", "배달멤버십", "배달 멤버십"],
  },
  {
    mainCategory: "주거·공과금",
    subCategory: "전기·가스·수도",
    keywords: ["도시가스", "부산도시가스", "전기료", "전기요금", "가스요금", "수도요금"],
  },
  {
    mainCategory: "금융·보험·세금",
    subCategory: "수수료·이자",
    keywords: ["연회비", "카드 연회비", "수수료", "이자"],
  },
  {
    mainCategory: "식비",
    subCategory: "카페·간식",
    keywords: ["커피", "카페", "간식", "디저트", "스타벅스", "메가커피"],
  },
  {
    mainCategory: "교통·이동",
    subCategory: "택시·대리",
    keywords: ["택시", "대리", "타다"],
  },
  {
    mainCategory: "쇼핑·생활용품",
    subCategory: "생필품",
    keywords: ["쿠팡", "생필품", "메디폼", "도마"],
  },
];

const normalizeText = (value = "") =>
  String(value || "").trim().toLowerCase();

export function inferKnownExpenseCategory(category = "", memo = "") {
  const text = `${normalizeText(category)} ${normalizeText(memo)}`;
  return KNOWN_EXPENSE_RULES.find((rule) =>
    rule.keywords.some((keyword) => text.includes(keyword.toLowerCase())),
  ) || null;
}

export function normalizeImportedType(value = "") {
  const text = normalizeText(value);
  if (["income", "수입", "입금", "매출", "급여"].some((keyword) => text.includes(keyword))) {
    return "income";
  }
  return "expense";
}

export function createCategoryFields({ type, mainCategory, subCategory, category, memo }) {
  if (type === "income") {
    const incomeCategory = subCategory || category || "기타수입";
    return {
      mainCategory: INCOME_MAIN_CATEGORY,
      subCategory: incomeCategory,
      category: incomeCategory,
    };
  }

  const known = inferKnownExpenseCategory(subCategory || category, memo);
  if (known) {
    return {
      mainCategory: known.mainCategory,
      subCategory: known.subCategory,
      category: known.subCategory,
    };
  }

  const fallback = subCategory || category || "기타 예외지출";
  return {
    mainCategory: mainCategory || "",
    subCategory: fallback,
    category: fallback,
  };
}
