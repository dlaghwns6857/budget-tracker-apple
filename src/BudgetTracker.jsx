import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { inferKnownExpenseCategory } from "./categoryRules.js";
import { buildBackupPayload, mergeBackupData, parseBackupPayload } from "./backup.js";
import { buildCsvPreview, guessCsvMapping, parseDelimitedText } from "./csvImport.js";

// ─── Constants ───────────────────────────────────────────────────────
const EXPENSE_CATEGORY_TREE = {
  "주거·공과금": ["월세·대출이자", "관리비", "전기·가스·수도", "생활설비"],
  "식비": ["집밥·식재료", "외식", "배달", "카페·간식", "술·유흥성 식비"],
  "교통·이동": ["대중교통", "택시·대리", "차량유지", "주유·충전", "주차·하이패스"],
  "통신·디지털": ["휴대폰요금", "인터넷·TV", "기기·수리", "클라우드·앱결제"],
  "구독서비스": ["AI 구독", "영상 구독", "음악·오디오", "쇼핑멤버십", "배달멤버십", "뉴스·학습구독", "기타 구독"],
  "쇼핑·생활용품": ["생필품", "의류·잡화", "뷰티·미용", "전자제품·소형가전", "선물·기념품", "반려동물"],
  "건강·의료": ["병원·약국", "운동·헬스", "영양제·건강식품", "심리·상담"],
  "여가·관계": ["문화생활", "여행·숙박", "취미", "모임·경조사", "데이트"],
  "금융·보험·세금": ["보험료", "세금·공과", "수수료·이자", "벌금·과태료"],
  "자기계발·투자성 지출": ["교육·강의", "도서·자료", "업무도구", "자격증·시험", "커리어투자"],
  "자산이동·충전": ["카드값 납부", "계좌이체", "간편결제 충전", "지역화폐 충전", "현금인출", "투자금 이동"],
  "일회성·예비비": ["가전·가구 대형구매", "이사·수리", "가족지원", "분실·사고", "기타 예외지출"]
};

const EXPENSE_MAIN_CATEGORIES = Object.keys(EXPENSE_CATEGORY_TREE);
const DEFAULT_EXPENSE_MAIN = "식비";
const DEFAULT_EXPENSE_CATEGORIES = EXPENSE_MAIN_CATEGORIES.flatMap((main) => EXPENSE_CATEGORY_TREE[main]);

const DEFAULT_INCOME_CATEGORIES = [
  "월급", "부수입", "용돈", "상여금", "금융소득", "중고거래", "기타수입"
];

const CATEGORY_COLORS = {
  "주거·공과금": "#45B7D1", "식비": "#FF6B6B", "교통·이동": "#4ECDC4", "통신·디지털": "#96CEB4",
  "구독서비스": "#DDA0DD", "쇼핑·생활용품": "#F7DC6F", "건강·의료": "#98D8C8", "여가·관계": "#BB8FCE",
  "금융·보험·세금": "#82E0AA", "자기계발·투자성 지출": "#85C1E9", "자산이동·충전": "#A3AAB8", "일회성·예비비": "#7F8CFF",
  "월세·대출이자": "#45B7D1", "관리비": "#7EB7D6", "전기·가스·수도": "#8AC6D1", "생활설비": "#9AD0E6",
  "집밥·식재료": "#FF8A8A", "외식": "#FF6B6B", "배달": "#FF7A59", "카페·간식": "#E59866", "술·유흥성 식비": "#C96A6A",
  "대중교통": "#4ECDC4", "택시·대리": "#53A8E8", "차량유지": "#6FB7B2", "주유·충전": "#F6A04D", "주차·하이패스": "#72B7D2",
  "휴대폰요금": "#96CEB4", "인터넷·TV": "#86BFA9", "기기·수리": "#A7C7E7", "클라우드·앱결제": "#91A7FF",
  "AI 구독": "#B47AFF", "영상 구독": "#DDA0DD", "음악·오디오": "#C084FC", "쇼핑멤버십": "#F7B267", "배달멤버십": "#FF8C42", "뉴스·학습구독": "#85C1E9", "기타 구독": "#B5A7D6",
  "생필품": "#FFB347", "의류·잡화": "#F7DC6F", "뷰티·미용": "#F5A6C8", "전자제품·소형가전": "#8EA7E9", "선물·기념품": "#F1948A", "반려동물": "#D2B48C",
  "병원·약국": "#98D8C8", "운동·헬스": "#82E0AA", "영양제·건강식품": "#9BDAB0", "심리·상담": "#A3C8E8",
  "문화생활": "#BB8FCE", "여행·숙박": "#6C9CFF", "취미": "#BFA8E0", "모임·경조사": "#F1948A", "데이트": "#FF8BA5",
  "보험료": "#82E0AA", "세금·공과": "#96D4AE", "수수료·이자": "#D4B088", "벌금·과태료": "#F24565",
  "교육·강의": "#85C1E9", "도서·자료": "#A3C0E0", "업무도구": "#6C9CFF", "자격증·시험": "#5E60CE", "커리어투자": "#2A9D8F",
  "카드값 납부": "#A3AAB8", "계좌이체": "#B8C0CC", "간편결제 충전": "#A7B4C4", "지역화폐 충전": "#9DA7B6", "현금인출": "#B0B8C4", "투자금 이동": "#7F8C8D",
  "가전·가구 대형구매": "#7F8CFF", "이사·수리": "#8EA7E9", "가족지원": "#E59866", "분실·사고": "#F1948A", "기타 예외지출": "#B5B5E0",
  "월급": "#2ECC71", "부수입": "#27AE60", "용돈": "#1ABC9C",
  "상여금": "#F39C12", "금융소득": "#3498DB", "중고거래": "#9B59B6", "기타수입": "#FF8C42"
};

const CATEGORY_COLOR_PALETTE = [
  "#FF6B6B", "#4ECDC4", "#45B7D1", "#F7B267", "#7F8CFF", "#2ECC71",
  "#B47AFF", "#FF8C42", "#FF5D8F", "#00C2A8", "#FFD166", "#5E60CE",
  "#2A9D8F", "#E76F51", "#6C9CFF", "#F28482", "#84A59D", "#F6BD60"
];

const PASTEL_CATEGORIES = {
  ...CATEGORY_COLORS,
  "월급": "#96D4AE",
  "부수입": "#9BDAB0",
  "용돈": "#8FD9D0",
  "상여금": "#FFC996",
  "금융소득": "#A3C8E8",
  "중고거래": "#C9A3E0",
  "기타수입": "#FFBE8A",
};

const STORAGE_KEYS = {
  transactions: "transactions",
  recurring: "recurring",
  expenseCategories: "expense-cats",
  incomeCategories: "income-cats",
  budgets: "budgets",
  categoryColors: "cat-colors"
};
const THEME_KEY = "ui-theme-mode";

// ─── Helpers ─────────────────────────────────────────────────────────
// [BUG FIX] crypto.randomUUID 사용으로 ID 충돌 방지
const genId = () =>
  typeof crypto !== "undefined" && crypto.randomUUID
    ? crypto.randomUUID()
    : Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

const formatNum = (n) => n.toLocaleString("ko-KR");

// [BUG FIX] today()를 로컬 타임존 기준으로 계산 (UTC 기준 날짜 어긋남 방지)
const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

const getYM = (d) => d.slice(0, 7);

// [BUG FIX] 날짜 파싱을 로컬 타임존 기준으로 처리
const parseLocalDate = (dateStr) => new Date(dateStr + "T00:00:00");
const getDaysInMonth = (ym) => {
  const [y, m] = ym.split("-").map(Number);
  return new Date(y, m, 0).getDate();
};
const getRecurringDateForMonth = (ym, day) => {
  const clampedDay = Math.min(Number(day), getDaysInMonth(ym));
  return `${ym}-${String(clampedDay).padStart(2, "0")}`;
};

// [BUG FIX] CSV 필드 이스케이프 (쉼표/따옴표 포함된 메모 깨짐 방지)
const csvEscape = (v) => `"${String(v).replace(/"/g, '""')}"`;

const getCategoryColor = (name, colors = {}) => {
  if (colors[name]) return colors[name];
  if (PASTEL_CATEGORIES[name]) return PASTEL_CATEGORIES[name];
  if (CATEGORY_COLORS[name]) return CATEGORY_COLORS[name];
  const hash = Array.from(name).reduce((sum, char) => sum + char.charCodeAt(0), 0);
  return CATEGORY_COLOR_PALETTE[hash % CATEGORY_COLOR_PALETTE.length];
};

const buildCategoryColorMap = (categories, existingColors = {}) => {
  const nextColors = { ...existingColors };
  categories.forEach((name) => {
    if (!nextColors[name]) {
      nextColors[name] = getCategoryColor(name, nextColors);
    }
  });
  return nextColors;
};

const getExpenseSubCategories = (mainCategory) =>
  EXPENSE_CATEGORY_TREE[mainCategory] || EXPENSE_CATEGORY_TREE[DEFAULT_EXPENSE_MAIN];

const findMainBySubCategory = (subCategory) =>
  EXPENSE_MAIN_CATEGORIES.find((main) => EXPENSE_CATEGORY_TREE[main].includes(subCategory));

const textHas = (text, keywords) => keywords.some((keyword) => text.includes(keyword));

const inferExpenseCategory = (category = "", memo = "") => {
  const current = String(category || "").trim();
  const text = `${current} ${memo || ""}`.toLowerCase();
  const known = inferKnownExpenseCategory(current, memo);
  if (known) return { mainCategory: known.mainCategory, subCategory: known.subCategory };
  const exactMain = findMainBySubCategory(current);
  if (exactMain) return { mainCategory: exactMain, subCategory: current };

  if (textHas(text, ["카드값", "카드대금", "카드 납부", "선결제", "리볼빙"])) return { mainCategory: "자산이동·충전", subCategory: "카드값 납부" };
  if (textHas(text, ["계좌이체", "이체", "생활비통장", "비상금"])) return { mainCategory: "자산이동·충전", subCategory: "계좌이체" };
  if (textHas(text, ["카카오페이 충전", "네이버페이 충전", "토스머니", "페이 충전"])) return { mainCategory: "자산이동·충전", subCategory: "간편결제 충전" };
  if (textHas(text, ["동백전", "지역화폐", "제로페이", "상품권 충전"])) return { mainCategory: "자산이동·충전", subCategory: "지역화폐 충전" };
  if (textHas(text, ["atm", "현금인출", "출금"])) return { mainCategory: "자산이동·충전", subCategory: "현금인출" };
  if (textHas(text, ["증권", "주식", "코인", "isa", "투자금"])) return { mainCategory: "자산이동·충전", subCategory: "투자금 이동" };

  if (textHas(text, ["월세", "전세", "대출이자"])) return { mainCategory: "주거·공과금", subCategory: "월세·대출이자" };
  if (textHas(text, ["관리비", "주거/관리비"])) return { mainCategory: "주거·공과금", subCategory: "관리비" };
  if (textHas(text, ["전기", "가스", "수도"])) return { mainCategory: "주거·공과금", subCategory: "전기·가스·수도" };
  if (textHas(text, ["도어락", "수리", "설비", "전구"])) return { mainCategory: "주거·공과금", subCategory: "생활설비" };

  if (textHas(text, ["배민", "배달", "요기요", "쿠팡이츠"])) return { mainCategory: "식비", subCategory: "배달" };
  if (textHas(text, ["카페", "커피", "스타벅스", "메가커피", "간식", "빵", "디저트"])) return { mainCategory: "식비", subCategory: "카페·간식" };
  if (textHas(text, ["술", "포차", "맥주", "와인", "소주", "유흥"])) return { mainCategory: "식비", subCategory: "술·유흥성 식비" };
  if (textHas(text, ["마트", "식재료", "장보기", "반찬", "정육", "채소"])) return { mainCategory: "식비", subCategory: "집밥·식재료" };
  if (textHas(text, ["식비", "외식", "식당", "점심", "저녁", "음식"])) return { mainCategory: "식비", subCategory: "외식" };

  if (textHas(text, ["택시", "대리", "타다"])) return { mainCategory: "교통·이동", subCategory: "택시·대리" };
  if (textHas(text, ["주유", "충전소", "lpg"])) return { mainCategory: "교통·이동", subCategory: "주유·충전" };
  if (textHas(text, ["주차", "하이패스", "통행료"])) return { mainCategory: "교통·이동", subCategory: "주차·하이패스" };
  if (textHas(text, ["세차", "정비", "타이어", "차량"])) return { mainCategory: "교통·이동", subCategory: "차량유지" };
  if (textHas(text, ["교통", "버스", "지하철", "교통카드"])) return { mainCategory: "교통·이동", subCategory: "대중교통" };

  if (textHas(text, ["휴대폰", "skt", "kt", "lgu", "통신"])) return { mainCategory: "통신·디지털", subCategory: "휴대폰요금" };
  if (textHas(text, ["인터넷", "iptv", "tv"])) return { mainCategory: "통신·디지털", subCategory: "인터넷·TV" };
  if (textHas(text, ["icloud", "google one", "앱스토어", "플레이스토어", "클라우드"])) return { mainCategory: "통신·디지털", subCategory: "클라우드·앱결제" };
  if (textHas(text, ["충전기", "케이블", "기기", "수리"])) return { mainCategory: "통신·디지털", subCategory: "기기·수리" };

  if (textHas(text, ["chatgpt", "claude", "perplexity", "openai", "ai"])) return { mainCategory: "구독서비스", subCategory: "AI 구독" };
  if (textHas(text, ["넷플릭스", "netflix", "유튜브", "youtube", "티빙", "웨이브", "디즈니"])) return { mainCategory: "구독서비스", subCategory: "영상 구독" };
  if (textHas(text, ["멜론", "spotify", "스포티파이", "음악", "오디오", "윌라"])) return { mainCategory: "구독서비스", subCategory: "음악·오디오" };
  if (textHas(text, ["쿠팡와우", "와우", "네이버플러스", "컬리멤버스"])) return { mainCategory: "구독서비스", subCategory: "쇼핑멤버십" };
  if (textHas(text, ["배민클럽", "요기패스", "배달멤버십"])) return { mainCategory: "구독서비스", subCategory: "배달멤버십" };
  if (textHas(text, ["클래스101", "리디셀렉트", "뉴스", "신문", "학습구독"])) return { mainCategory: "구독서비스", subCategory: "뉴스·학습구독" };
  if (textHas(text, ["구독", "멤버십", "서비스"])) return { mainCategory: "구독서비스", subCategory: "기타 구독" };

  if (textHas(text, ["화장품", "미용", "네일", "헤어", "뷰티"])) return { mainCategory: "쇼핑·생활용품", subCategory: "뷰티·미용" };
  if (textHas(text, ["옷", "의류", "신발", "가방", "잡화"])) return { mainCategory: "쇼핑·생활용품", subCategory: "의류·잡화" };
  if (textHas(text, ["전자", "가전", "키보드", "이어폰"])) return { mainCategory: "쇼핑·생활용품", subCategory: "전자제품·소형가전" };
  if (textHas(text, ["선물", "꽃", "기념품"])) return { mainCategory: "쇼핑·생활용품", subCategory: "선물·기념품" };
  if (textHas(text, ["반려", "동물", "강아지", "고양이", "펫"])) return { mainCategory: "쇼핑·생활용품", subCategory: "반려동물" };
  if (textHas(text, ["생활용품", "생필품", "휴지", "세제", "샴푸", "쿠팡", "쇼핑"])) return { mainCategory: "쇼핑·생활용품", subCategory: "생필품" };

  if (textHas(text, ["병원", "약국", "의료", "치과"])) return { mainCategory: "건강·의료", subCategory: "병원·약국" };
  if (textHas(text, ["헬스", "운동", "pt", "필라테스"])) return { mainCategory: "건강·의료", subCategory: "운동·헬스" };
  if (textHas(text, ["영양제", "비타민", "유산균", "단백질"])) return { mainCategory: "건강·의료", subCategory: "영양제·건강식품" };

  if (textHas(text, ["여행", "숙박", "호텔", "항공", "렌터카"])) return { mainCategory: "여가·관계", subCategory: "여행·숙박" };
  if (textHas(text, ["영화", "공연", "전시", "문화"])) return { mainCategory: "여가·관계", subCategory: "문화생활" };
  if (textHas(text, ["게임", "취미", "악기"])) return { mainCategory: "여가·관계", subCategory: "취미" };
  if (textHas(text, ["경조사", "축의", "조의", "모임", "회비"])) return { mainCategory: "여가·관계", subCategory: "모임·경조사" };
  if (textHas(text, ["데이트", "기념일"])) return { mainCategory: "여가·관계", subCategory: "데이트" };

  if (textHas(text, ["보험"])) return { mainCategory: "금융·보험·세금", subCategory: "보험료" };
  if (textHas(text, ["세금", "주민세", "자동차세"])) return { mainCategory: "금융·보험·세금", subCategory: "세금·공과" };
  if (textHas(text, ["수수료", "이자", "연체"])) return { mainCategory: "금융·보험·세금", subCategory: "수수료·이자" };
  if (textHas(text, ["벌금", "과태료", "범칙금"])) return { mainCategory: "금융·보험·세금", subCategory: "벌금·과태료" };

  if (textHas(text, ["강의", "학원", "교육"])) return { mainCategory: "자기계발·투자성 지출", subCategory: "교육·강의" };
  if (textHas(text, ["책", "도서", "전자책", "자료"])) return { mainCategory: "자기계발·투자성 지출", subCategory: "도서·자료" };
  if (textHas(text, ["업무", "툴", "노션", "개발", "템플릿"])) return { mainCategory: "자기계발·투자성 지출", subCategory: "업무도구" };
  if (textHas(text, ["자격증", "시험", "토익", "접수비"])) return { mainCategory: "자기계발·투자성 지출", subCategory: "자격증·시험" };

  if (textHas(text, ["가구", "냉장고", "침대", "책상"])) return { mainCategory: "일회성·예비비", subCategory: "가전·가구 대형구매" };
  if (textHas(text, ["이사", "도배", "수리"])) return { mainCategory: "일회성·예비비", subCategory: "이사·수리" };
  if (textHas(text, ["가족", "부모님", "지원"])) return { mainCategory: "일회성·예비비", subCategory: "가족지원" };
  if (textHas(text, ["분실", "사고"])) return { mainCategory: "일회성·예비비", subCategory: "분실·사고" };

  return { mainCategory: "일회성·예비비", subCategory: "기타 예외지출" };
};

const normalizeRecordCategory = (item) => {
  if (item.type === "income") {
    const subCategory = item.subCategory || item.category || DEFAULT_INCOME_CATEGORIES[0];
    return { ...item, mainCategory: "수입", subCategory, category: subCategory };
  }
  const inferred = inferExpenseCategory(item.subCategory || item.category, item.memo);
  return { ...item, ...inferred, category: inferred.subCategory };
};

const normalizeBudgetMap = (buds = {}) => Object.fromEntries(
  Object.entries(buds || {}).map(([ym, monthBudget]) => {
    const next = {};
    Object.entries(monthBudget || {}).forEach(([cat, amount]) => {
      const { subCategory } = inferExpenseCategory(cat);
      next[subCategory] = (next[subCategory] || 0) + amount;
    });
    return [ym, next];
  })
);

const isActualExpense = (tx) =>
  tx.type === "expense" && (tx.mainCategory || findMainBySubCategory(tx.category)) !== "자산이동·충전";

const IGNORE_ORDER_LINES = [
  "주문상세", "결제금액", "배달 완료", "주문 완료", "영수증", "리뷰 쓰기", "재주문하기",
  "배달팁 무료", "오픈 전 가게예요", "주소에서 먼 가게예요", "리뷰이벤트", "혜택 받음"
];
const moneyPattern = /(\d{1,3}(?:,\d{3})+|\d+)\s*원/g;
const shortDatePattern = /^(\d{1,2})\s*\.\s*(\d{1,2})(?:\s*\([^)]*\))?/;
const fullDatePattern = /(\d{4})-(\d{2})-(\d{2})/;

const cleanOrderLine = (line) => String(line || "")
  .replace(/[·•]+/g, " ")
  .replace(/…|\.{2,}/g, "")
  .replace(/\s+/g, " ")
  .trim();

const isIgnoredOrderLine = (line) => {
  const cleaned = cleanOrderLine(line);
  return !cleaned || IGNORE_ORDER_LINES.some((keyword) => cleaned.includes(keyword));
};

const parseMoneyValues = (text) =>
  Array.from(String(text || "").matchAll(moneyPattern)).map((m) => Number(m[1].replace(/,/g, "")));

const stripMoney = (text) => cleanOrderLine(String(text || "").replace(moneyPattern, ""));

const parseOrderText = (rawText, fallbackYear) => {
  const lines = String(rawText || "")
    .split(/\r?\n/)
    .map(cleanOrderLine)
    .filter(Boolean);
  const dateIndexes = lines
    .map((line, index) => ({ line, index }))
    .filter(({ line }) => shortDatePattern.test(line) || fullDatePattern.test(line));

  return dateIndexes.map(({ line, index }, orderIndex) => {
    const nextIndex = dateIndexes[orderIndex + 1]?.index ?? lines.length;
    const store = cleanOrderLine(lines[index - 1] || "배달 주문");
    const full = line.match(fullDatePattern);
    const short = line.match(shortDatePattern);
    const year = full ? Number(full[1]) : fallbackYear;
    const monthNum = full ? Number(full[2]) : Number(short?.[1] || 1);
    const dayNum = full ? Number(full[3]) : Number(short?.[2] || 1);
    const date = `${year}-${String(monthNum).padStart(2, "0")}-${String(dayNum).padStart(2, "0")}`;
    const block = lines.slice(index + 1, nextIndex);
    const amounts = parseMoneyValues(block.join(" "));
    const amount = amounts[amounts.length - 1] || 0;
    const menuParts = block
      .filter((part) => !isIgnoredOrderLine(part))
      .map(stripMoney)
      .filter(Boolean)
      .filter((part) => !/^[A-Z]$/.test(part));
    const menu = menuParts[0] || "주문 메뉴";

    return {
      id: genId(),
      type: "expense",
      amount,
      mainCategory: "식비",
      subCategory: "배달",
      category: "배달",
      date,
      memo: `${store} / ${menu}`,
      store,
      menu,
    };
  }).filter((item) => item.amount > 0 && item.date);
};

const evaluateAmountExpression = (expr) => {
  const normalized = String(expr || "").replace(/,/g, "").replace(/\s+/g, "");
  if (!/^[0-9+\-*/().]+$/.test(normalized)) return null;
  try {
    const value = Function(`"use strict"; return (${normalized})`)();
    return Number.isFinite(value) && value > 0 ? Math.round(value) : null;
  } catch {
    return null;
  }
};

// ─── Storage Helper (Supabase) ──────────────────────────────────
import { load, save } from './db.js';

// ─── Icons (inline SVG) ─────────────────────────────────────────────
const Icon = ({ d, size = 20, color = "currentColor", ...props }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none"
    stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...props}>
    <path d={d} />
  </svg>
);
const Icons = {
  plus: "M12 5v14M5 12h14",
  minus: "M5 12h14",
  x: "M18 6L6 18M6 6l12 12",
  check: "M20 6L9 17l-5-5",
  chevDown: "M6 9l6 6 6-6",
  chevLeft: "M15 18l-6-6 6-6",
  chevRight: "M9 18l6-6-6-6",
  edit: "M11 4H4a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2v-7M18.5 2.5a2.121 2.121 0 013 3L12 15l-4 1 1-4 9.5-9.5z",
  trash: "M3 6h18M19 6v14a2 2 0 01-2 2H7a2 2 0 01-2-2V6m3 0V4a2 2 0 012-2h4a2 2 0 012 2v2M10 11v6M14 11v6",
  download: "M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4M7 10l5 5 5-5M12 15V3",
  repeat: "M17 1l4 4-4 4M3 11V9a4 4 0 014-4h14M7 23l-4-4 4-4M21 13v2a4 4 0 01-4 4H3",
  search: "M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z",
  wallet: "M21 12V7H5a2 2 0 010-4h14v4M3 5v14a2 2 0 002 2h16v-5M18 12a1 1 0 100 2 1 1 0 000-2z",
  chart: "M18 20V10M12 20V4M6 20v-6",
  settings: "M12 15a3 3 0 100-6 3 3 0 000 6zM19.4 15a1.65 1.65 0 00.33 1.82l.06.06a2 2 0 010 2.83 2 2 0 01-2.83 0l-.06-.06a1.65 1.65 0 00-1.82-.33 1.65 1.65 0 00-1 1.51V21a2 2 0 01-4 0v-.09A1.65 1.65 0 009 19.4a1.65 1.65 0 00-1.82.33l-.06.06a2 2 0 01-2.83-2.83l.06-.06A1.65 1.65 0 004.68 15a1.65 1.65 0 00-1.51-1H3a2 2 0 010-4h.09A1.65 1.65 0 004.6 9a1.65 1.65 0 00-.33-1.82l-.06-.06a2 2 0 012.83-2.83l.06.06A1.65 1.65 0 009 4.68a1.65 1.65 0 001-1.51V3a2 2 0 014 0v.09a1.65 1.65 0 001 1.51 1.65 1.65 0 001.82-.33l.06-.06a2 2 0 012.83 2.83l-.06.06A1.65 1.65 0 0019.4 9a1.65 1.65 0 001.51 1H21a2 2 0 010 4h-.09a1.65 1.65 0 00-1.51 1z",
  home: "M3 9l9-7 9 7v11a2 2 0 01-2 2H5a2 2 0 01-2-2z",
  list: "M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01",
  copy: "M8 4H6a2 2 0 00-2 2v14a2 2 0 002 2h12a2 2 0 002-2V8l-4-4H8zM14 2v6h4",
  arrowDownLeft: "M17 7L7 17M17 17H7V7",
  arrowUpRight: "M7 17L17 7M7 7h10v10",
};

// ─── Styles ──────────────────────────────────────────────────────────
const S = {
  root: { fontFamily: "'Pretendard Variable', 'Apple SD Gothic Neo', -apple-system, sans-serif", background: "var(--bg-page)", color: "var(--text)", minHeight: "100vh", maxWidth: 520, margin: "0 auto", padding: "0 0 100px", position: "relative", lineHeight: 1.5 },
  nav: { position: "fixed", bottom: 0, left: "50%", transform: "translateX(-50%)", width: "100%", maxWidth: 520, background: "var(--nav-bg)", backdropFilter: "blur(20px) saturate(180%)", borderTop: "1px solid var(--border-soft)", display: "flex", zIndex: 100, padding: "6px 0 env(safe-area-inset-bottom, 8px)" },
  navBtn: (active) => ({ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", gap: 2, padding: "8px 4px 4px", background: "none", border: "none", color: active ? "#2DC7B0" : "var(--text-muted)", fontSize: 10, fontWeight: 500, cursor: "pointer", transition: "color .2s" }),
  header: { padding: "20px 20px 0", paddingTop: "env(safe-area-inset-top)", display: "flex", justifyContent: "space-between", alignItems: "center" },
  title: { fontSize: 26, fontWeight: 800, letterSpacing: -0.8, color: "var(--text)" },
  card: { background: "var(--bg-surface)", borderRadius: 16, padding: "18px 20px", margin: "12px 20px", border: "1px solid var(--border-soft)", boxShadow: "0 1px 2px rgba(0,0,0,0.04)" },
  cardTitle: { fontSize: 13, color: "var(--text-sub)", fontWeight: 600, marginBottom: 8, letterSpacing: -0.2 },
  btn: (bg = "#2DC7B0") => ({ background: bg, color: "#fff", border: "none", borderRadius: 12, padding: "12px 20px", fontSize: 15, fontWeight: 600, cursor: "pointer", width: "100%", transition: "opacity .2s" }),
  btnSm: (bg = "rgba(45,199,176,0.1)", c = "#2DC7B0") => ({ background: bg, color: c, border: "none", borderRadius: 8, padding: "6px 14px", fontSize: 13, fontWeight: 600, cursor: "pointer", transition: "all .2s" }),
  btnGhost: { background: "none", border: "none", color: "var(--text-muted)", cursor: "pointer", padding: 6, display: "flex", alignItems: "center" },
  input: { width: "100%", padding: "12px 14px", background: "var(--input-bg)", border: "1px solid var(--border-soft)", borderRadius: 10, color: "var(--text)", fontSize: 15, outline: "none", boxSizing: "border-box", transition: "border-color .2s" },
  dateInput: (compact = false) => ({ width: "100%", minWidth: 0, maxWidth: "100%", height: compact ? 40 : 46, padding: compact ? "8px 10px" : "12px 14px", background: "var(--input-bg)", border: "1px solid var(--border-soft)", borderRadius: 10, color: "var(--text)", fontSize: compact ? 13 : 15, lineHeight: 1.2, outline: "none", boxSizing: "border-box", appearance: "none", WebkitAppearance: "none", colorScheme: "light dark" }),
  select: { width: "100%", padding: "12px 14px", background: "var(--input-bg)", border: "1px solid var(--border-soft)", borderRadius: 10, color: "var(--text)", fontSize: 15, outline: "none", boxSizing: "border-box", appearance: "none" },
  label: { fontSize: 13, color: "var(--text-sub)", fontWeight: 600, marginBottom: 6, display: "block" },
  tag: (bg) => ({ display: "inline-block", padding: "3px 10px", borderRadius: 6, fontSize: 12, fontWeight: 600, background: bg || "rgba(45,199,176,0.1)", color: "var(--text)" }),
  divider: { height: 1, background: "var(--border-soft)", margin: "12px 0" },
  modalOverlay: { position: "fixed", inset: 0, background: "var(--overlay-bg)", backdropFilter: "blur(8px)", zIndex: 200, display: "flex", alignItems: "flex-end", justifyContent: "center" },
  modalContent: { background: "var(--bg-surface)", borderRadius: "20px 20px 0 0", width: "100%", maxWidth: 520, maxHeight: "85vh", overflowY: "auto", overscrollBehavior: "contain", WebkitOverflowScrolling: "touch", padding: "24px 20px 40px" },
  empty: { textAlign: "center", padding: "40px 20px", color: "var(--text-muted)", fontSize: 14 },
};

// ─── Components ──────────────────────────────────────────────────────

// ── Month Picker ──
function MonthPicker({ value, onChange }) {
  const [y, m] = value.split("-").map(Number);
  const prev = () => { const d = new Date(y, m - 2, 1); onChange(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`); };
  const next = () => { const d = new Date(y, m, 1); onChange(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`); };
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
      <button onClick={prev} style={S.btnGhost}><Icon d={Icons.chevLeft} size={18} /></button>
      <span style={{ fontSize: 17, fontWeight: 600, minWidth: 110, textAlign: "center" }}>{y}년 {m}월</span>
      <button onClick={next} style={S.btnGhost}><Icon d={Icons.chevRight} size={18} /></button>
    </div>
  );
}

// ── Category Chip ──
function CatChip({ name, colors }) {
  const bg = getCategoryColor(name, colors);
  return <span style={{ ...S.tag(bg + "33"), color: bg }}>{name}</span>;
}

// ── Transaction Row ──
function TxRow({ tx, colors, onEdit, onDelete }) {
  const isIncome = tx.type === "income";
  const mainCategory = tx.mainCategory || (isIncome ? "수입" : findMainBySubCategory(tx.category));
  const subCategory = tx.subCategory || tx.category;
  return (
    <div style={{ display: "flex", alignItems: "center", padding: "12px 0", gap: 12, borderBottom: "1px solid var(--border-soft)" }}>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4 }}>
          <CatChip name={subCategory} colors={colors} />
          {mainCategory && !isIncome && <span style={{ fontSize: 11, color: "var(--text-muted)" }}>{mainCategory}</span>}
          {tx.isRecurring && <span style={{ fontSize: 11, color: "var(--text-muted)" }}>반복</span>}
        </div>
        {tx.memo && <div style={{ fontSize: 13, color: "var(--text-sub)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{tx.memo}</div>}
      </div>
      <div style={{ textAlign: "right", flexShrink: 0 }}>
        <div style={{ fontSize: 16, fontWeight: 600, color: isIncome ? "var(--income)" : "var(--expense)", fontVariantNumeric: "tabular-nums" }}>
          {isIncome ? "+" : "-"}{formatNum(tx.amount)}원
        </div>
        <div style={{ fontSize: 11, color: "var(--text-muted)" }}>{tx.date.slice(5)}</div>
      </div>
      <div style={{ display: "flex", gap: 4 }}>
        <button onClick={() => onEdit(tx)} style={S.btnGhost}><Icon d={Icons.edit} size={15} /></button>
        <button onClick={() => onDelete(tx.id)} style={S.btnGhost}><Icon d={Icons.trash} size={15} /></button>
      </div>
    </div>
  );
}

// ── Donut Chart ──
function DonutChart({ data }) {
  if (!data.length) return null;
  const total = data.reduce((s, d) => s + d.value, 0);
  let cum = 0;
  const size = 140, cx = 70, cy = 70, r = 54, sw = 24;
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 20, flexWrap: "wrap" }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        {data.map((d, i) => {
          const pct = d.value / total;
          const dashLen = 2 * Math.PI * r;
          const offset = cum * dashLen;
          cum += pct;
          return (
            <circle key={i} cx={cx} cy={cy} r={r} fill="none"
              stroke={d.color} strokeWidth={sw}
              strokeDasharray={`${pct * dashLen} ${dashLen}`}
              strokeDashoffset={-offset}
              transform={`rotate(-90 ${cx} ${cy})`}
              style={{ transition: "stroke-dasharray .5s" }} />
          );
        })}
        <text x={cx} y={cy - 6} textAnchor="middle" fill="var(--text-muted)" fontSize={11}>총 지출</text>
        <text x={cx} y={cy + 14} textAnchor="middle" fill="var(--text)" fontSize={16} fontWeight="700">{formatNum(total)}</text>
      </svg>
      <div style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 13 }}>
        {data.slice(0, 6).map((d, i) => (
          <div key={i} style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <span style={{ width: 10, height: 10, borderRadius: 3, background: d.color, flexShrink: 0 }} />
            <span style={{ color: d.color, fontWeight: 600 }}>{d.name}</span>
            <span style={{ color: "var(--text)", fontWeight: 600, marginLeft: "auto" }}>{Math.round(d.value / total * 100)}%</span>
          </div>
        ))}
      </div>
    </div>
  );
}

// ── [NEW] Trend Chart - 6개월 수입/지출 막대 ──
function TrendChart({ transactions }) {
  const months = [];
  const now = new Date();
  for (let i = 5; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    months.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`);
  }
  const data = months.map(ym => {
    const txs = transactions.filter(t => getYM(t.date) === ym);
    const income = txs.filter(t => t.type === "income").reduce((s, t) => s + t.amount, 0);
    const expense = txs.filter(isActualExpense).reduce((s, t) => s + t.amount, 0);
    return { ym, income, expense, label: ym.slice(5) + "월" };
  });
  const maxVal = Math.max(...data.flatMap(d => [d.income, d.expense]), 1);
  return (
    <div>
      <div style={{ display: "flex", alignItems: "flex-end", gap: 6, height: 100 }}>
        {data.map((d, i) => (
          <div key={i} style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", height: "100%" }}>
            <div style={{ flex: 1, display: "flex", alignItems: "flex-end", gap: 2, width: "100%" }}>
              <div style={{ flex: 1, background: "rgba(46,204,113,0.5)", borderRadius: "3px 3px 0 0", height: `${d.income / maxVal * 100}%`, minHeight: d.income > 0 ? 3 : 0, transition: "height .5s" }} />
              <div style={{ flex: 1, background: "rgba(255,107,107,0.5)", borderRadius: "3px 3px 0 0", height: `${d.expense / maxVal * 100}%`, minHeight: d.expense > 0 ? 3 : 0, transition: "height .5s" }} />
            </div>
            <span style={{ fontSize: 10, color: "var(--text-muted)", marginTop: 4, whiteSpace: "nowrap" }}>{d.label}</span>
          </div>
        ))}
      </div>
      <div style={{ display: "flex", gap: 16, marginTop: 10, fontSize: 12 }}>
        <span style={{ display: "flex", alignItems: "center", gap: 4, color: "var(--text-sub)" }}>
          <span style={{ width: 10, height: 10, borderRadius: 2, background: "var(--income)", display: "inline-block" }} />수입
        </span>
        <span style={{ display: "flex", alignItems: "center", gap: 4, color: "var(--text-sub)" }}>
          <span style={{ width: 10, height: 10, borderRadius: 2, background: "var(--expense)", display: "inline-block" }} />지출
        </span>
      </div>
    </div>
  );
}

// ── Budget Bar ──
function BudgetBar({ spent, budget }) {
  const pct = budget > 0 ? Math.min(spent / budget * 100, 100) : 0;
  const over = spent > budget && budget > 0;
  return (
    <div style={{ marginTop: 6 }}>
      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13, marginBottom: 4 }}>
        <span style={{ color: over ? "var(--expense)" : "var(--text-sub)" }}>{formatNum(spent)}원 사용</span>
        <span style={{ color: "var(--text-muted)" }}>{formatNum(budget)}원</span>
      </div>
      <div style={{ height: 6, background: "var(--input-bg)", borderRadius: 3, overflow: "hidden" }}>
        <div style={{ height: "100%", width: `${pct}%`, background: over ? "linear-gradient(90deg,var(--expense),#FF8BA5)" : "linear-gradient(90deg,#4A90E2,var(--accent))", borderRadius: 3, transition: "width .5s" }} />
      </div>
    </div>
  );
}

// ── Calendar ──
function Calendar({ month, transactions, onDateClick, selectedDate }) {
  const [y, m] = month.split("-").map(Number);
  const firstDay = new Date(y, m - 1, 1).getDay();
  const daysInMonth = new Date(y, m, 0).getDate();
  const todayStr = today();

  const dailyMap = useMemo(() => {
    const map = {};
    transactions.forEach(t => {
      const day = parseInt(t.date.slice(8, 10));
      if (!map[day]) map[day] = { income: 0, expense: 0 };
      if (t.type === "income") map[day].income += t.amount;
      else map[day].expense += t.amount;
    });
    return map;
  }, [transactions]);

  const weeks = [];
  let week = new Array(firstDay).fill(null);
  for (let d = 1; d <= daysInMonth; d++) {
    week.push(d);
    if (week.length === 7) { weeks.push(week); week = []; }
  }
  if (week.length > 0) { while (week.length < 7) week.push(null); weeks.push(week); }

  const dayLabels = ["일", "월", "화", "수", "목", "금", "토"];

  return (
    <div style={{ margin: "12px 20px", background: "var(--bg-surface)", borderRadius: 16, border: "1px solid var(--border-soft)", overflow: "hidden", boxShadow: "0 1px 2px rgba(0,0,0,0.04)" }}>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", borderBottom: "1px solid var(--border-soft)" }}>
        {dayLabels.map((l, i) => (
          <div key={i} style={{ textAlign: "center", padding: "10px 0 8px", fontSize: 11, fontWeight: 600, color: i === 0 ? "#F24565" : i === 6 ? "#4A90E2" : "var(--text-muted)" }}>{l}</div>
        ))}
      </div>
      {weeks.map((wk, wi) => (
        <div key={wi} style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", borderBottom: wi < weeks.length - 1 ? "1px solid var(--border-soft)" : "none" }}>
          {wk.map((d, di) => {
            if (d === null) return <div key={di} />;
            const dateStr = `${month}-${String(d).padStart(2, "0")}`;
            const isToday = dateStr === todayStr;
            const isSelected = dateStr === selectedDate;
            const data = dailyMap[d];
            const dayOfWeek = new Date(y, m - 1, d).getDay();
            return (
              <div key={di} onClick={() => onDateClick && onDateClick(dateStr)}
                style={{
                  padding: "8px 2px 10px", textAlign: "center", cursor: "pointer",
                  background: isSelected ? "rgba(45,199,176,0.12)" : isToday ? "rgba(45,199,176,0.06)" : "transparent",
                  borderRadius: 0, minHeight: 72, transition: "background .15s", position: "relative",
                  borderLeft: isSelected ? "2px solid #2DC7B0" : "2px solid transparent",
                }}>
                <div style={{
                  fontSize: 13, fontWeight: isToday || isSelected ? 700 : 400, marginBottom: 4,
                  color: isSelected ? "#2DC7B0" : isToday ? "#2DC7B0" : dayOfWeek === 0 ? "#F24565" : dayOfWeek === 6 ? "#4A90E2" : "var(--text-sub)",
                }}>
                  {isToday
                    ? <span style={{ background: "#2DC7B0", color: "#FFFFFF", borderRadius: "50%", width: 22, height: 22, display: "inline-flex", alignItems: "center", justifyContent: "center", fontSize: 12, fontWeight: 700 }}>{d}</span>
                    : d}
                </div>
                {data && (
                  <div style={{ display: "flex", flexDirection: "column", gap: 2, alignItems: "center" }}>
                    {data.income > 0 && <span style={{ fontSize: 10, color: "#00B87A", fontWeight: 600, lineHeight: 1.2, fontVariantNumeric: "tabular-nums" }}>+{formatNum(data.income)}</span>}
                    {data.expense > 0 && <span style={{ fontSize: 10, color: "#F24565", fontWeight: 600, lineHeight: 1.2, fontVariantNumeric: "tabular-nums" }}>-{formatNum(data.expense)}</span>}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
}

// ── Modal ──
function Modal({ open, onClose, title, children, disableClose = false }) {
  if (!open) return null;
  return (
    <div style={S.modalOverlay} onClick={disableClose ? undefined : onClose}>
      <div style={S.modalContent} onClick={e => e.stopPropagation()}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 20 }}>
          <span style={{ fontSize: 19, fontWeight: 700 }}>{title}</span>
          <button onClick={onClose} style={S.btnGhost} disabled={disableClose}><Icon d={Icons.x} size={22} /></button>
        </div>
        {children}
      </div>
    </div>
  );
}

// ── Form Field ──
function Field({ label, children }) {
  return <div style={{ marginBottom: 16 }}><label style={S.label}>{label}</label>{children}</div>;
}

// ── [NEW] Amount Input - 자동 콤마 포맷 ──
function AmountInput({ value, onChange, style, inputRef, disabled = false }) {
  const display = value ? parseInt(value).toLocaleString("ko-KR") : "";
  return (
    <input
      ref={inputRef}
      style={style}
      type="text"
      inputMode="numeric"
      placeholder="0"
      value={display}
      disabled={disabled}
      onChange={e => onChange(e.target.value.replace(/[^0-9]/g, ""))}
    />
  );
};

// ── [NEW] Toast - 실행취소 알림 ──
function Toast({ toast, onHide }) {
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(onHide, 3500);
    return () => clearTimeout(t);
  }, [toast, onHide]);

  if (!toast) return null;
  return (
    <div style={{
      position: "fixed", bottom: 90, left: "50%", transform: "translateX(-50%)",
      background: "var(--bg-surface)", border: "1px solid var(--border-soft)",
      borderRadius: 12, padding: "12px 16px", display: "flex", alignItems: "center",
      gap: 12, zIndex: 300, maxWidth: 320, width: "calc(100% - 40px)",
      boxShadow: "0 8px 32px rgba(0,0,0,0.4)",
    }}>
      <span style={{ flex: 1, fontSize: 14, color: "var(--text)" }}>{toast.message}</span>
      {toast.undo && (
        <button onClick={() => { toast.undo(); onHide(); }}
          style={{ ...S.btnSm("rgba(45,199,176,0.1)", "#2DC7B0"), flexShrink: 0 }}>
          실행취소
        </button>
      )}
    </div>
  );
}

// ─── Main App ────────────────────────────────────────────────────────
export default function BudgetTracker() {
  const [themeMode, setThemeMode] = useState(() => {
    if (typeof window === "undefined") return "light";
    return localStorage.getItem(THEME_KEY) || "light";
  });
  const [loaded, setLoaded] = useState(false);
  const [tab, setTab] = useState("home");
  const [month, setMonth] = useState(getYM(today()));
  const [transactions, setTransactions] = useState([]);
  const [recurring, setRecurring] = useState([]);
  const [expCats, setExpCats] = useState(DEFAULT_EXPENSE_CATEGORIES);
  const [incCats, setIncCats] = useState(DEFAULT_INCOME_CATEGORIES);
  const [catColors, setCatColors] = useState(CATEGORY_COLORS);
  const [budgets, setBudgets] = useState({});
  const [showTxModal, setShowTxModal] = useState(false);
  const [showRecModal, setShowRecModal] = useState(false);
  const [showCatModal, setShowCatModal] = useState(false);
  const [showBudgetModal, setShowBudgetModal] = useState(false);
  const [showImportModal, setShowImportModal] = useState(false);
  const [editTx, setEditTx] = useState(null);
  const [editRec, setEditRec] = useState(null);
  const [searchQ, setSearchQ] = useState("");
  const [filterType, setFilterType] = useState("all");
  const [minAmt, setMinAmt] = useState("");   // [NEW] 금액 범위 필터
  const [maxAmt, setMaxAmt] = useState("");
  const [filterCategory, setFilterCategory] = useState("all");
  const [filterRecurring, setFilterRecurring] = useState("all");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [toast, setToast] = useState(null);   // [NEW] 토스트
  const hideToast = useCallback(() => setToast(null), []);

  // Form state
  const [fType, setFType] = useState("expense");
  const [fAmount, setFAmount] = useState("");
  const [fMainCat, setFMainCat] = useState(DEFAULT_EXPENSE_MAIN);
  const [fCat, setFCat] = useState("");
  const [fDate, setFDate] = useState(today());
  const [fMemo, setFMemo] = useState("");
  const [showCalc, setShowCalc] = useState(false);
  const [calcExpr, setCalcExpr] = useState("");
  // Order import
  const [importText, setImportText] = useState("");
  const [importItems, setImportItems] = useState([]);
  const [importMode, setImportMode] = useState("orders");
  const [csvText, setCsvText] = useState("");
  const [csvRows, setCsvRows] = useState([]);
  const [csvFields, setCsvFields] = useState([]);
  const [csvMapping, setCsvMapping] = useState({ date: "", amount: "", memo: "", type: "", category: "" });
  const [restorePreview, setRestorePreview] = useState(null);
  const restoreInputRef = useRef(null);
  // Recurring form
  const [rType, setRType] = useState("expense");
  const [rAmount, setRAmount] = useState("");
  const [rMainCat, setRMainCat] = useState(DEFAULT_EXPENSE_MAIN);
  const [rCat, setRCat] = useState("");
  const [rDay, setRDay] = useState("1");
  const [rMemo, setRMemo] = useState("");
  const [syncCurrentMonthRecurring, setSyncCurrentMonthRecurring] = useState(true);
  // Category form
  const [newCatName, setNewCatName] = useState("");
  const [newCatType, setNewCatType] = useState("expense");
  const [newCatColor, setNewCatColor] = useState("#6C9CFF");
  // Budget form
  const [budgetMainCat, setBudgetMainCat] = useState(DEFAULT_EXPENSE_MAIN);
  const [budgetCat, setBudgetCat] = useState("");
  const [budgetAmt, setBudgetAmt] = useState("");
  // Calendar
  const [selectedDate, setSelectedDate] = useState(null);
  const [isSubmittingTx, setIsSubmittingTx] = useState(false);
  const amountInputRef = useRef(null);

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", themeMode);
    localStorage.setItem(THEME_KEY, themeMode);
  }, [themeMode]);

  useEffect(() => {
    const isModalOpen = showTxModal || showRecModal || showCatModal || showBudgetModal || showImportModal;
    if (!isModalOpen || typeof document === "undefined") return;

    const scrollY = window.scrollY;
    const previousBody = {
      position: document.body.style.position,
      top: document.body.style.top,
      left: document.body.style.left,
      right: document.body.style.right,
      width: document.body.style.width,
      overflow: document.body.style.overflow,
    };
    const previousHtmlOverflow = document.documentElement.style.overflow;

    document.body.style.position = "fixed";
    document.body.style.top = `-${scrollY}px`;
    document.body.style.left = "0";
    document.body.style.right = "0";
    document.body.style.width = "100%";
    document.body.style.overflow = "hidden";
    document.documentElement.style.overflow = "hidden";

    return () => {
      document.body.style.position = previousBody.position;
      document.body.style.top = previousBody.top;
      document.body.style.left = previousBody.left;
      document.body.style.right = previousBody.right;
      document.body.style.width = previousBody.width;
      document.body.style.overflow = previousBody.overflow;
      document.documentElement.style.overflow = previousHtmlOverflow;
      window.scrollTo(0, scrollY);
    };
  }, [showTxModal, showRecModal, showCatModal, showBudgetModal, showImportModal]);

  // ── Load Data ──
  useEffect(() => {
    (async () => {
      const [txs, recs, ecs, ics, buds, cols] = await Promise.all([
        load(STORAGE_KEYS.transactions, []),
        load(STORAGE_KEYS.recurring, []),
        load(STORAGE_KEYS.expenseCategories, DEFAULT_EXPENSE_CATEGORIES),
        load(STORAGE_KEYS.incomeCategories, DEFAULT_INCOME_CATEGORIES),
        load(STORAGE_KEYS.budgets, {}),
        load(STORAGE_KEYS.categoryColors, CATEGORY_COLORS),
      ]);
      const normalizedTxs = (txs || []).map(normalizeRecordCategory);
      const normalizedRecs = (recs || []).map(normalizeRecordCategory);
      const normalizedBudgets = normalizeBudgetMap(buds);
      const defaultExpenseCats = DEFAULT_EXPENSE_CATEGORIES;

      setTransactions(normalizedTxs);
      setRecurring(normalizedRecs);

      setExpCats(defaultExpenseCats);
      setIncCats(ics && ics.length > 0 ? ics : DEFAULT_INCOME_CATEGORIES);
      setBudgets(normalizedBudgets);
      setCatColors(buildCategoryColorMap([...EXPENSE_MAIN_CATEGORIES, ...defaultExpenseCats, ...(ics && ics.length > 0 ? ics : DEFAULT_INCOME_CATEGORIES)], cols));
      setLoaded(true);

      if (JSON.stringify(txs || []) !== JSON.stringify(normalizedTxs)) save(STORAGE_KEYS.transactions, normalizedTxs);
      if (JSON.stringify(recs || []) !== JSON.stringify(normalizedRecs)) save(STORAGE_KEYS.recurring, normalizedRecs);
      if (JSON.stringify(buds || {}) !== JSON.stringify(normalizedBudgets)) save(STORAGE_KEYS.budgets, normalizedBudgets);
      if (JSON.stringify(ecs || []) !== JSON.stringify(defaultExpenseCats)) save(STORAGE_KEYS.expenseCategories, defaultExpenseCats);
    })();
  }, []);

  // ── [BUG FIX] Auto-apply recurring
  // functional setState 사용으로 stale closure 방지 (transactions를 deps에서 제거)
  useEffect(() => {
    if (!loaded || !recurring.length) return;
    const ym = getYM(today());
    setTransactions(prev => {
      const existingRecIds = prev
        .filter(t => t.recurringId && getYM(t.date) === ym)
        .map(t => t.recurringId);
      const missing = recurring.filter(r => !existingRecIds.includes(r.id));
      if (!missing.length) return prev;
      const newTxs = missing.map(r => ({
        id: genId(), type: r.type, amount: r.amount, category: r.category,
        mainCategory: r.mainCategory, subCategory: r.subCategory || r.category,
        date: `${ym}-${String(r.day).padStart(2, "0")}`,
        memo: r.memo || "", isRecurring: true, recurringId: r.id
      }));
      const updated = [...prev, ...newTxs];
      save(STORAGE_KEYS.transactions, updated).then((result) => {
        if (result?.storage === "local" && result.error) {
          setToast({ message: "고정비 자동 반영이 이 기기에 저장됐어요. 네트워크가 돌아오면 다시 저장해주세요." });
        }
      }).catch((error) => {
        console.error("Recurring auto-apply save error:", error);
        setTransactions(prev);
        setToast({ message: "고정비 자동 반영 저장에 실패했어요. 네트워크를 확인해주세요." });
      });
      return updated;
    });
  }, [loaded, recurring]);

  // ── Save helpers ──
  const showSaveError = useCallback((label) => {
    setToast({ message: `${label} 저장에 실패했어요. 네트워크를 확인해주세요.` });
  }, []);
  const showLocalBackupNotice = useCallback((label) => {
    setToast({ message: `${label}이 서버 대신 이 기기에 저장됐어요. 네트워크가 돌아오면 다시 저장해주세요.` });
  }, []);

  const saveTx = useCallback((txs) => {
    const rollback = transactions;
    setTransactions(txs);
    save(STORAGE_KEYS.transactions, txs).then((result) => {
      if (result?.storage === "local" && result.error) showLocalBackupNotice("거래 내역");
    }).catch((error) => {
      console.error("Transaction save error:", error);
      setTransactions(rollback);
      showSaveError("거래 내역");
    });
  }, [transactions, showLocalBackupNotice, showSaveError]);
  const saveRec = useCallback((recs) => {
    const rollback = recurring;
    setRecurring(recs);
    save(STORAGE_KEYS.recurring, recs).then((result) => {
      if (result?.storage === "local" && result.error) showLocalBackupNotice("고정비");
    }).catch((error) => {
      console.error("Recurring save error:", error);
      setRecurring(rollback);
      showSaveError("고정비");
    });
  }, [recurring, showLocalBackupNotice, showSaveError]);
  const saveCats = useCallback((type, cats) => {
    if (type === "expense") {
      const rollback = expCats;
      setExpCats(cats);
      save(STORAGE_KEYS.expenseCategories, cats).then((result) => {
        if (result?.storage === "local" && result.error) showLocalBackupNotice("카테고리");
      }).catch((error) => {
        console.error("Expense category save error:", error);
        setExpCats(rollback);
        showSaveError("카테고리");
      });
    }
    else {
      const rollback = incCats;
      setIncCats(cats);
      save(STORAGE_KEYS.incomeCategories, cats).then((result) => {
        if (result?.storage === "local" && result.error) showLocalBackupNotice("카테고리");
      }).catch((error) => {
        console.error("Income category save error:", error);
        setIncCats(rollback);
        showSaveError("카테고리");
      });
    }
  }, [expCats, incCats, showLocalBackupNotice, showSaveError]);
  const saveColors = useCallback((cols) => {
    const rollback = catColors;
    setCatColors(cols);
    save(STORAGE_KEYS.categoryColors, cols).then((result) => {
      if (result?.storage === "local" && result.error) showLocalBackupNotice("카테고리 색상");
    }).catch((error) => {
      console.error("Category color save error:", error);
      setCatColors(rollback);
      showSaveError("카테고리 색상");
    });
  }, [catColors, showLocalBackupNotice, showSaveError]);
  const saveBudgets = useCallback((buds) => {
    const rollback = budgets;
    setBudgets(buds);
    save(STORAGE_KEYS.budgets, buds).then((result) => {
      if (result?.storage === "local" && result.error) showLocalBackupNotice("예산");
    }).catch((error) => {
      console.error("Budget save error:", error);
      setBudgets(rollback);
      showSaveError("예산");
    });
  }, [budgets, showLocalBackupNotice, showSaveError]);

  useEffect(() => {
    if (!loaded) return;
    const allCategories = [...new Set([...EXPENSE_MAIN_CATEGORIES, ...expCats, ...incCats, ...transactions.flatMap((tx) => [tx.mainCategory, tx.subCategory || tx.category]).filter(Boolean)])];
    const nextColors = buildCategoryColorMap(allCategories, catColors);
    if (JSON.stringify(nextColors) !== JSON.stringify(catColors)) {
      saveColors(nextColors);
    }
  }, [loaded, expCats, incCats, transactions, catColors, saveColors]);

  // ── Computed ──
  const monthTxs = useMemo(() =>
    transactions.filter(t => getYM(t.date) === month).sort((a, b) => b.date.localeCompare(a.date)),
    [transactions, month]
  );

  const filteredTxs = useMemo(() => {
    let list = monthTxs;
    if (filterType !== "all") list = list.filter(t => t.type === filterType);
    if (searchQ) list = list.filter(t => (t.category && t.category.includes(searchQ)) || (t.subCategory && t.subCategory.includes(searchQ)) || (t.mainCategory && t.mainCategory.includes(searchQ)) || (t.memo && t.memo.includes(searchQ)));
    if (filterCategory !== "all") list = list.filter(t => (t.subCategory || t.category) === filterCategory || t.mainCategory === filterCategory);
    if (filterRecurring === "only") list = list.filter(t => t.isRecurring);
    if (filterRecurring === "exclude") list = list.filter(t => !t.isRecurring);
    if (dateFrom) list = list.filter(t => t.date >= dateFrom);
    if (dateTo) list = list.filter(t => t.date <= dateTo);
    // [NEW] 금액 범위 필터
    if (minAmt) list = list.filter(t => t.amount >= parseInt(minAmt));
    if (maxAmt) list = list.filter(t => t.amount <= parseInt(maxAmt));
    return list;
  }, [monthTxs, filterType, searchQ, filterCategory, filterRecurring, dateFrom, dateTo, minAmt, maxAmt]);

  const filterCategories = useMemo(() => {
    const scoped = filterType === "all" ? monthTxs : monthTxs.filter((tx) => tx.type === filterType);
    return [...new Set(scoped.map((tx) => tx.subCategory || tx.category).filter(Boolean))].sort((a, b) => a.localeCompare(b, "ko"));
  }, [monthTxs, filterType]);

  const summary = useMemo(() => {
    const income = monthTxs.filter(t => t.type === "income").reduce((s, t) => s + t.amount, 0);
    const expense = monthTxs.filter(isActualExpense).reduce((s, t) => s + t.amount, 0);
    return { income, expense, balance: income - expense };
  }, [monthTxs]);

  const expByCategory = useMemo(() => {
    const map = {};
    monthTxs.filter(isActualExpense).forEach(t => {
      const name = t.subCategory || t.category;
      map[name] = (map[name] || 0) + t.amount;
    });
    return Object.entries(map).map(([name, value]) => ({ name, value, color: getCategoryColor(name, catColors) })).sort((a, b) => b.value - a.value);
  }, [monthTxs, catColors]);

  const expByMainCategory = useMemo(() => {
    const map = {};
    monthTxs.filter(isActualExpense).forEach(t => {
      const name = t.mainCategory || findMainBySubCategory(t.category) || "일회성·예비비";
      map[name] = (map[name] || 0) + t.amount;
    });
    return Object.entries(map).map(([name, value]) => ({ name, value, color: getCategoryColor(name, catColors) })).sort((a, b) => b.value - a.value);
  }, [monthTxs, catColors]);

  const monthBudget = budgets[month] || {};
  const actualBudgetEntries = Object.entries(monthBudget).filter(([cat]) => findMainBySubCategory(cat) !== "자산이동·충전");
  const totalBudget = actualBudgetEntries.reduce((s, [, v]) => s + v, 0);
  const upcomingRecurringExpenses = useMemo(() => {
    const currentYM = getYM(today());
    if (month < currentYM) return [];

    const baseDate = parseLocalDate(today());
    const minDate = month === currentYM ? today() : `${month}-01`;

    return recurring
      .filter((item) => item.type === "expense")
      .map((item) => {
        const scheduledDate = getRecurringDateForMonth(month, item.day);
        const diffDays = Math.ceil((parseLocalDate(scheduledDate) - baseDate) / (1000 * 60 * 60 * 24));
        return {
          ...item,
          scheduledDate,
          diffDays,
        };
      })
      .filter((item) => item.scheduledDate >= minDate)
      .sort((a, b) => a.scheduledDate.localeCompare(b.scheduledDate) || a.amount - b.amount);
  }, [recurring, month]);
  const upcomingRecurringTotal = upcomingRecurringExpenses.reduce((sum, item) => sum + item.amount, 0);

  // ── Handlers ──
  const openAddTx = (overrideDate) => {
    const safeDate = typeof overrideDate === "string" ? overrideDate : today();
    setEditTx(null);
    setFType("expense"); setFAmount(""); setFMainCat(DEFAULT_EXPENSE_MAIN); setFCat(""); setFDate(safeDate); setFMemo("");
    setShowTxModal(true);
  };
  const openEditTx = (tx) => {
    const normalized = normalizeRecordCategory(tx);
    setEditTx(tx);
    setFType(normalized.type); setFAmount(String(normalized.amount));
    setFMainCat(normalized.type === "expense" ? normalized.mainCategory : DEFAULT_EXPENSE_MAIN);
    setFCat(normalized.subCategory || normalized.category); setFDate(normalized.date); setFMemo(normalized.memo || "");
    setShowTxModal(true);
  };

  useEffect(() => {
    if (!showTxModal) return;

    const timer = window.setTimeout(() => {
      amountInputRef.current?.focus();
    }, 0);

    return () => window.clearTimeout(timer);
  }, [showTxModal, editTx]);

  const submitTx = async ({ keepOpen = false } = {}) => {
    const amt = parseInt(fAmount);
    // [BUG FIX] amt <= 0 체크 추가 (음수/0 입력 방지)
    if (!amt || amt <= 0 || !fCat) return;
    const knownTxCategory = fType === "expense" ? inferKnownExpenseCategory(fCat, fMemo) : null;
    const categoryFields = fType === "expense"
      ? (knownTxCategory
        ? { mainCategory: knownTxCategory.mainCategory, subCategory: knownTxCategory.subCategory, category: knownTxCategory.subCategory }
        : { mainCategory: fMainCat, subCategory: fCat, category: fCat })
      : { mainCategory: "수입", subCategory: fCat, category: fCat };

    const nextTxs = editTx
      ? transactions.map(t => t.id === editTx.id ? { ...t, type: fType, amount: amt, ...categoryFields, date: fDate, memo: fMemo } : t)
      : [...transactions, { id: genId(), type: fType, amount: amt, ...categoryFields, date: fDate, memo: fMemo, isRecurring: false }];

    setIsSubmittingTx(true);

    try {
      setTransactions(nextTxs);
      const result = await save(STORAGE_KEYS.transactions, nextTxs);
      if (result?.storage === "local" && result.error) showLocalBackupNotice("거래 내역");

      if (editTx || !keepOpen) {
        setShowTxModal(false);
        return;
      }

      const preservedDate = fDate;
      setFAmount("");
      setFCat("");
      setFDate(preservedDate);
      setFMemo("");

      window.setTimeout(() => {
        amountInputRef.current?.focus();
      }, 0);
    } catch (error) {
      console.error("Transaction submit error:", error);
      setTransactions(transactions);
      setToast({ message: "저장에 실패했어요. Supabase 설정과 네트워크를 확인해주세요." });
    } finally {
      setIsSubmittingTx(false);
    }
  };

  // [NEW] 삭제 시 실행취소 토스트
  const deleteTx = (id) => {
    const tx = transactions.find(t => t.id === id);
    if (!tx) return;
    const newTxs = transactions.filter(t => t.id !== id);
    saveTx(newTxs);
    setToast({
      message: "내역이 삭제되었어요",
      undo: () => saveTx([...newTxs, tx].sort((a, b) => b.date.localeCompare(a.date))),
    });
  };

  const openAddRec = () => {
    setEditRec(null);
    setRType("expense"); setRAmount(""); setRMainCat(DEFAULT_EXPENSE_MAIN); setRCat(""); setRDay("1"); setRMemo("");
    setSyncCurrentMonthRecurring(true);
    setShowRecModal(true);
  };
  const openEditRec = (r) => {
    const normalized = normalizeRecordCategory(r);
    setEditRec(r);
    setRType(normalized.type); setRAmount(String(normalized.amount));
    setRMainCat(normalized.type === "expense" ? normalized.mainCategory : DEFAULT_EXPENSE_MAIN);
    setRCat(normalized.subCategory || normalized.category); setRDay(String(normalized.day)); setRMemo(normalized.memo || "");
    setSyncCurrentMonthRecurring(true);
    setShowRecModal(true);
  };
  const submitRec = () => {
    const amt = parseInt(rAmount);
    // [BUG FIX] amt <= 0 체크 추가
    if (!amt || amt <= 0 || !rCat) return;
    const knownRecCategory = rType === "expense" ? inferKnownExpenseCategory(rCat, rMemo) : null;
    const categoryFields = rType === "expense"
      ? (knownRecCategory
        ? { mainCategory: knownRecCategory.mainCategory, subCategory: knownRecCategory.subCategory, category: knownRecCategory.subCategory }
        : { mainCategory: rMainCat, subCategory: rCat, category: rCat })
      : { mainCategory: "수입", subCategory: rCat, category: rCat };
    if (editRec) {
      saveRec(recurring.map(r => r.id === editRec.id
        ? { ...r, type: rType, amount: amt, ...categoryFields, day: parseInt(rDay), memo: rMemo }
        : r));
      // [NEW] 고정비 수정 시 이번 달 이미 생성된 거래도 함께 업데이트
      if (syncCurrentMonthRecurring) {
        const ym = getYM(today());
        saveTx(transactions.map(t =>
          getYM(t.date) === ym && (
            t.recurringId === editRec.id ||
            (!t.recurringId && t.memo === editRec.memo && Number(t.amount) === Number(editRec.amount) && t.date === `${ym}-${String(Number(editRec.day)).padStart(2, "0")}`)
          )
            ? { ...t, type: rType, amount: amt, ...categoryFields, memo: rMemo, date: `${ym}-${String(parseInt(rDay)).padStart(2, "0")}` }
            : t
        ));
      }
    } else {
      saveRec([...recurring, { id: genId(), type: rType, amount: amt, ...categoryFields, day: parseInt(rDay), memo: rMemo }]);
    }
    setShowRecModal(false);
  };
  const deleteRec = (id) => saveRec(recurring.filter(r => r.id !== id));

  const addCategory = () => {
    if (!newCatName.trim()) return;
    const cats = newCatType === "expense" ? expCats : incCats;
    if (cats.includes(newCatName.trim())) return;
    saveCats(newCatType, [...cats, newCatName.trim()]);
    saveColors({ ...catColors, [newCatName.trim()]: newCatColor });
    setNewCatName("");
  };
  const deleteCategory = (type, name) => {
    saveCats(type, (type === "expense" ? expCats : incCats).filter(c => c !== name));
  };

  const setBudgetForCat = () => {
    const amt = parseInt(budgetAmt);
    // [BUG FIX] amt <= 0 체크 추가
    if (!amt || amt <= 0 || !budgetCat) {
      setToast({ message: "카테고리를 선택하고 금액을 입력해주세요." });
      return;
    }
    saveBudgets({ ...budgets, [month]: { ...monthBudget, [budgetCat]: amt } });
    setBudgetAmt("");
    setToast({ message: "예산이 설정되었어요." });
  };

  // [BUG FIX] 예산 삭제 로직 중복 제거 - 단일 함수로 통합
  const deleteBudgetCat = (cat) => {
    saveBudgets({ ...budgets, [month]: Object.fromEntries(Object.entries(monthBudget).filter(([k]) => k !== cat)) });
  };

  // [NEW] 전월 예산 복사
  const copyBudgetFromPrevMonth = () => {
    const [y, m] = month.split("-").map(Number);
    const prev = new Date(y, m - 2, 1);
    const prevYM = `${prev.getFullYear()}-${String(prev.getMonth() + 1).padStart(2, "0")}`;
    const prevBudget = budgets[prevYM];
    if (!prevBudget || Object.keys(prevBudget).length === 0) {
      setToast({ message: "전월 예산 데이터가 없어요" });
      return;
    }
    saveBudgets({ ...budgets, [month]: { ...prevBudget } });
    setToast({ message: "전월 예산을 복사했어요" });
  };

  // [NEW] 거래 내역 전체 초기화
  const resetAllData = () => {
    if (!window.confirm("모든 거래 내역을 초기화할까요?\n고정비와 예산 설정은 유지됩니다.")) return;
    saveTx([]);
    setToast({ message: "거래 내역이 초기화되었어요" });
  };

  const clearListFilters = () => {
    setSearchQ("");
    setFilterType("all");
    setFilterCategory("all");
    setFilterRecurring("all");
    setDateFrom("");
    setDateTo("");
    setMinAmt("");
    setMaxAmt("");
  };

  const openImportOrders = () => {
    setImportText("");
    setImportItems([]);
    setImportMode("orders");
    setCsvText("");
    setCsvRows([]);
    setCsvFields([]);
    setCsvMapping({ date: "", amount: "", memo: "", type: "", category: "" });
    setShowImportModal(true);
  };

  const parseImportOrders = () => {
    const fallbackYear = Number(month.slice(0, 4)) || new Date().getFullYear();
    const parsed = parseOrderText(importText, fallbackYear);
    setImportItems(parsed);
    setToast({ message: parsed.length ? `${parsed.length}건을 찾았어요. 확인 후 저장해주세요.` : "인식된 주문이 없어요. 텍스트를 조금 더 포함해 붙여넣어주세요." });
  };

  const updateImportItem = (id, patch) => {
    setImportItems(items => items.map(item => item.id === id ? { ...item, ...patch, category: patch.subCategory || item.subCategory } : item));
  };

  const saveImportedOrders = () => {
    if (!importItems.length) return;
    const existingKeys = new Set(transactions.map(t => `${t.date}|${t.amount}|${t.memo || ""}`));
    const nextItems = importItems
      .map(item => ({ ...item, id: genId(), isRecurring: false }))
      .filter(item => !existingKeys.has(`${item.date}|${item.amount}|${item.memo || ""}`));
    if (!nextItems.length) {
      setToast({ message: "이미 등록된 주문으로 보여요." });
      return;
    }
    saveTx([...transactions, ...nextItems].sort((a, b) => b.date.localeCompare(a.date)));
    setShowImportModal(false);
    setToast({ message: `${nextItems.length}건을 가계부에 추가했어요.` });
  };

  const parseCsvImport = (text = csvText) => {
    const parsed = parseDelimitedText(text);
    setCsvText(text);
    setCsvRows(parsed.rows);
    setCsvFields(parsed.fields);
    setCsvMapping(guessCsvMapping(parsed.fields));
    setImportItems([]);
    setToast({ message: parsed.rows.length ? `${parsed.rows.length} CSV rows loaded.` : "CSV rows were not found." });
  };

  const handleCsvFile = (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => parseCsvImport(String(reader.result || ""));
    reader.readAsText(file, "utf-8");
    event.target.value = "";
  };

  const previewCsvImport = () => {
    const fallbackYear = Number(month.slice(0, 4)) || new Date().getFullYear();
    const preview = buildCsvPreview(csvRows, csvMapping, fallbackYear).map((item) => normalizeRecordCategory(item));
    setImportItems(preview);
    setToast({ message: preview.length ? `${preview.length} CSV items are ready.` : "No valid CSV items were found." });
  };

  const exportBackup = () => {
    const payload = buildBackupPayload({
      transactions,
      recurring,
      expenseCategories: expCats,
      incomeCategories: incCats,
      budgets,
      categoryColors: catColors,
    });
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `budget-backup-${today()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleRestoreFile = (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = parseBackupPayload(String(reader.result || ""));
        setRestorePreview(parsed);
        setToast({ message: `Backup preview: ${parsed.transactions.length} transactions, ${parsed.recurring.length} recurring items.` });
      } catch (error) {
        console.error("Backup parse error:", error);
        setToast({ message: "Backup JSON could not be read." });
      }
    };
    reader.readAsText(file, "utf-8");
    event.target.value = "";
  };

  const applyRestorePreview = () => {
    if (!restorePreview) return;
    const merged = mergeBackupData({
      transactions,
      recurring,
      expenseCategories: expCats,
      incomeCategories: incCats,
      budgets,
      categoryColors: catColors,
    }, restorePreview);
    saveTx(merged.transactions.map(normalizeRecordCategory));
    saveRec(merged.recurring.map(normalizeRecordCategory));
    saveCats("expense", merged.expenseCategories.length ? merged.expenseCategories : expCats);
    saveCats("income", merged.incomeCategories.length ? merged.incomeCategories : incCats);
    saveBudgets(normalizeBudgetMap(merged.budgets));
    saveColors(buildCategoryColorMap([
      ...EXPENSE_MAIN_CATEGORIES,
      ...merged.expenseCategories,
      ...merged.incomeCategories,
    ], merged.categoryColors));
    setRestorePreview(null);
    setToast({ message: "Backup restored and merged." });
  };

  const applyCalculator = () => {
    const result = evaluateAmountExpression(calcExpr);
    if (!result) {
      setToast({ message: "계산식을 확인해주세요." });
      return;
    }
    setFAmount(String(result));
    setCalcExpr("");
    setShowCalc(false);
  };

  // [BUG FIX] CSV 메모 필드 쉼표/따옴표 이스케이프
  const exportCSV = (targetTxs = monthTxs, suffix = month) => {
    const exportTxs = Array.isArray(targetTxs) ? targetTxs : monthTxs;
    const rows = [["날짜", "유형", "대분류", "세부카테고리", "금액", "메모"]];
    exportTxs.forEach(t => rows.push([
      t.date,
      t.type === "income" ? "수입" : "지출",
      csvEscape(t.mainCategory || (t.type === "income" ? "수입" : findMainBySubCategory(t.category) || "")),
      csvEscape(t.subCategory || t.category),
      t.amount,
      csvEscape(t.memo || ""),
    ]));
    const csv = rows.map(r => r.join(",")).join("\n");
    const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = `가계부_${suffix}.csv`; a.click();
    URL.revokeObjectURL(url);
  };

  // ── Loading ──
  if (!loaded) return (
    <div style={{ ...S.root, display: "flex", alignItems: "center", justifyContent: "center" }}>
      <div style={{ color: "var(--text-sub)", fontSize: 15 }}>데이터 불러오는 중...</div>
    </div>
  );

  // ── Tab: Home (Dashboard) ──
  const renderHome = () => {
    // [BUG FIX] 날짜 레이블 계산 - parseLocalDate로 타임존 문제 방지
    const dayLabel = (dateStr) => {
      const d = parseLocalDate(dateStr);
      const [, sm] = dateStr.split("-").map(Number);
      return `${sm}월 ${d.getDate()}일 (${["일", "월", "화", "수", "목", "금", "토"][d.getDay()]})`;
    };

    const dayTxs = selectedDate ? monthTxs.filter(t => t.date === selectedDate) : [];
    const dayInc = dayTxs.filter(t => t.type === "income").reduce((s, t) => s + t.amount, 0);
    const dayExp = dayTxs.filter(t => t.type === "expense").reduce((s, t) => s + t.amount, 0);
    const displayTxs = selectedDate ? dayTxs : monthTxs.slice(0, 5);

    // [NEW] 남은 일수 및 하루 권장 예산 계산
    const [y, m] = month.split("-").map(Number);
    const daysInMonth = new Date(y, m, 0).getDate();
    const todayDate = new Date();
    let remainingDays = daysInMonth;
    if (todayDate.getFullYear() === y && todayDate.getMonth() + 1 === m) {
      remainingDays = daysInMonth - todayDate.getDate() + 1; // 오늘 포함
    } else if (todayDate.getFullYear() > y || (todayDate.getFullYear() === y && todayDate.getMonth() + 1 > m)) {
      remainingDays = 0; // 지난 달인 경우 남은 일수 0
    }
    
    // 예산에서 전체 지출(고정비+변동비) 차감
    const remainingBudget = Math.max(0, totalBudget - summary.expense);
    const dailyBudget = remainingDays > 0 ? Math.floor(remainingBudget / remainingDays) : 0;

    return (
      <>
        <div style={S.header}>
          <span style={S.title}>가계부</span>
          <MonthPicker value={month} onChange={(m) => { setMonth(m); setSelectedDate(null); }} />
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "14px 20px", borderBottom: "1px solid var(--border-soft)", marginBottom: 4 }}>
          <div style={{ flex: 1, display: "flex", alignItems: "center", gap: 8 }}>
            <div style={{ width: 26, height: 26, borderRadius: 8, background: "rgba(0,184,122,0.12)", display: "flex", alignItems: "center", justifyContent: "center" }}>
              <Icon d={Icons.arrowDownLeft} size={14} color="var(--income)" />
            </div>
            <div>
              <div style={{ fontSize: 11, color: "var(--text-muted)", fontWeight: 600 }}>수입</div>
              <div style={{ fontSize: 16, fontWeight: 800, color: "var(--income)", fontVariantNumeric: "tabular-nums" }}>{formatNum(summary.income)}</div>
            </div>
          </div>
          <div style={{ flex: 1, display: "flex", alignItems: "center", gap: 8 }}>
            <div style={{ width: 26, height: 26, borderRadius: 8, background: "rgba(242,69,101,0.12)", display: "flex", alignItems: "center", justifyContent: "center" }}>
              <Icon d={Icons.arrowUpRight} size={14} color="var(--expense)" />
            </div>
            <div>
              <div style={{ fontSize: 11, color: "var(--text-muted)", fontWeight: 600 }}>지출</div>
              <div style={{ fontSize: 16, fontWeight: 800, color: "var(--expense)", fontVariantNumeric: "tabular-nums" }}>{formatNum(summary.expense)}</div>
            </div>
          </div>
          <div style={{ paddingLeft: 10, borderLeft: "1px solid var(--border-soft)", display: "flex", alignItems: "center", gap: 8 }}>
            <div style={{ width: 26, height: 26, borderRadius: 8, background: summary.balance >= 0 ? "var(--accent-soft)" : "rgba(242,69,101,0.16)", display: "flex", alignItems: "center", justifyContent: "center" }}>
              <Icon d={Icons.wallet} size={14} color={summary.balance >= 0 ? "var(--accent)" : "var(--expense)"} />
            </div>
            <div>
              <div style={{ fontSize: 11, color: "var(--text-muted)", fontWeight: 600 }}>잔액</div>
              <div style={{ fontSize: 16, fontWeight: 800, color: summary.balance >= 0 ? "var(--accent)" : "var(--expense)", fontVariantNumeric: "tabular-nums" }}>{formatNum(summary.balance)}</div>
            </div>
          </div>
        </div>

        <Calendar month={month} transactions={monthTxs} selectedDate={selectedDate} onDateClick={(d) => setSelectedDate(selectedDate === d ? null : d)} />

        {totalBudget > 0 && (
          <div style={S.card}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <span style={S.cardTitle}>이달 예산</span>
              <button onClick={() => setShowBudgetModal(true)} style={S.btnSm()}>설정</button>
            </div>
            <BudgetBar spent={summary.expense} budget={totalBudget} />
            <div style={{ fontSize: 13, color: "var(--text-sub)", marginTop: 8 }}>
              잔여 예산: <span style={{ color: remainingBudget >= 0 ? "var(--income)" : "var(--expense)", fontWeight: 600 }}>
                {formatNum(remainingBudget)}원
              </span>
              {remainingDays > 0 && remainingBudget > 0 && (
                <span style={{ marginLeft: 8, paddingLeft: 8, borderLeft: "1px solid var(--border-soft)" }}>
                  하루 <span style={{ color: "var(--accent)", fontWeight: 600 }}>{formatNum(dailyBudget)}원</span> 사용 가능
                </span>
              )}
            </div>
          </div>
        )}

        <div style={S.card}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
            <span style={S.cardTitle}>
              {selectedDate ? dayLabel(selectedDate) : "사용내역"}
            </span>
            <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
              {selectedDate && (
                <div style={{ display: "flex", gap: 10, fontSize: 13 }}>
                  {dayInc > 0 && <span style={{ color: "var(--income)", fontWeight: 600 }}>+{formatNum(dayInc)}</span>}
                  {dayExp > 0 && <span style={{ color: "var(--expense)", fontWeight: 600 }}>-{formatNum(dayExp)}</span>}
                </div>
              )}
              {selectedDate
                ? <button onClick={() => setSelectedDate(null)} style={{ ...S.btnGhost, fontSize: 12, color: "var(--text-sub)" }}>전체보기</button>
                : <button onClick={() => setTab("list")} style={{ ...S.btnGhost, fontSize: 13, color: "#2DC7B0" }}>전체보기</button>
              }
            </div>
          </div>
          {displayTxs.length === 0
            ? <div style={S.empty}>{selectedDate ? "이 날짜에 내역이 없어요" : "이번 달 내역이 없어요"}</div>
            : displayTxs.map(tx => <TxRow key={tx.id} tx={tx} colors={catColors} onEdit={openEditTx} onDelete={deleteTx} />)
          }
          {selectedDate && (
            <button onClick={() => openAddTx(selectedDate)}
              style={{ ...S.btnSm("rgba(45,199,176,0.1)", "#2DC7B0"), marginTop: 8, width: "100%", padding: "8px 0", textAlign: "center" }}>
              이 날짜에 추가
            </button>
          )}
        </div>

        <div style={S.card}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
            <span style={S.cardTitle}>다가오는 고정비</span>
            <span style={{ fontSize: 12, color: "var(--text-sub)" }}>
              {upcomingRecurringExpenses.length > 0 ? `${formatNum(upcomingRecurringTotal)}원 예정` : month < getYM(today()) ? "지난 달" : "예정 없음"}
            </span>
          </div>
          {upcomingRecurringExpenses.length === 0 ? (
            <div style={S.empty}>
              {month < getYM(today()) ? "선택한 달은 이미 지났어요" : "남은 고정비가 없어요"}
            </div>
          ) : (
            upcomingRecurringExpenses.slice(0, 5).map((item) => {
              const dueLabel = item.diffDays <= 0 ? "오늘" : `D-${item.diffDays}`;
              return (
                <div key={`${item.id}-${item.scheduledDate}`} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "10px 0", borderBottom: "1px solid var(--border-soft)" }}>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4 }}>
                      <CatChip name={item.subCategory || item.category} colors={catColors} />
                      <span style={{ fontSize: 12, color: "var(--text-sub)" }}>{item.scheduledDate.slice(5)} · {dueLabel}</span>
                    </div>
                    <div style={{ fontSize: 13, color: "var(--text-sub)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {item.memo || "고정비"}
                    </div>
                  </div>
                  <div style={{ fontSize: 15, fontWeight: 700, color: "#F24565", flexShrink: 0 }}>
                    -{formatNum(item.amount)}원
                  </div>
                </div>
              );
            })
          )}
          {upcomingRecurringExpenses.length > 5 && (
            <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 10 }}>
              나머지 {upcomingRecurringExpenses.length - 5}건도 이번 달 예정돼 있어요.
            </div>
          )}
        </div>

        {/* [NEW] 카테고리 차트를 최근 내역 아래로 이동 */}
        {expByCategory.length > 0 && (
          <div style={S.card}>
            <span style={S.cardTitle}>카테고리별 지출</span>
            <DonutChart data={expByCategory} />
          </div>
        )}

        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, margin: "0 20px" }}>
          <button onClick={openAddTx} style={S.btn("#2DC7B0")}>
            <span style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 6 }}>
              <Icon d={Icons.plus} size={18} /> 내역 추가
            </span>
          </button>
          <button onClick={openImportOrders} style={S.btn("rgba(74,144,226,0.9)")}>
            주문 붙여넣기
          </button>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr", gap: 10, margin: "10px 20px 0" }}>
          <button onClick={openAddRec} style={S.btn("rgba(180,122,255,0.8)")}>
            <span style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 6 }}>
              <Icon d={Icons.repeat} size={18} /> 고정비
            </span>
          </button>
        </div>
      </>
    );
  };

  // ── Tab: List ──
  const renderList = () => (
    <>
      <div style={S.header}>
        <span style={{ fontSize: 20, fontWeight: 700 }}>내역 목록</span>
        <MonthPicker value={month} onChange={setMonth} />
      </div>
      <div style={{ padding: "12px 20px 0", display: "flex", gap: 8 }}>
        <div style={{ position: "relative", flex: 1 }}>
          <input style={{ ...S.input, paddingLeft: 36 }} placeholder="메모/카테고리 검색" value={searchQ} onChange={e => setSearchQ(e.target.value)} />
          <Icon d={Icons.search} size={16} color="var(--text-muted)" style={{ position: "absolute", left: 12, top: 14 }} />
        </div>
        <select style={{ ...S.select, width: 90 }} value={filterType} onChange={e => setFilterType(e.target.value)}>
          <option value="all" style={{ color: "#000" }}>전체</option>
          <option value="income" style={{ color: "#000" }}>수입</option>
          <option value="expense" style={{ color: "#000" }}>지출</option>
        </select>
      </div>
      <div style={{ padding: "8px 20px 0", display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
        <select style={S.select} value={filterCategory} onChange={e => setFilterCategory(e.target.value)}>
          <option value="all" style={{ color: "#000" }}>전체 카테고리</option>
          {filterCategories.map((cat) => <option key={cat} value={cat} style={{ color: "#000" }}>{cat}</option>)}
        </select>
        <select style={S.select} value={filterRecurring} onChange={e => setFilterRecurring(e.target.value)}>
          <option value="all" style={{ color: "#000" }}>반복 포함 전체</option>
          <option value="only" style={{ color: "#000" }}>반복만</option>
          <option value="exclude" style={{ color: "#000" }}>일반 내역만</option>
        </select>
      </div>
      <div style={{ padding: "8px 20px 0", display: "grid", gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1fr) auto", gap: 8, alignItems: "center" }}>
        <input style={S.dateInput(true)} type="date" value={dateFrom} onChange={e => setDateFrom(e.target.value)} />
        <input style={S.dateInput(true)} type="date" value={dateTo} onChange={e => setDateTo(e.target.value)} />
        {(searchQ || filterType !== "all" || filterCategory !== "all" || filterRecurring !== "all" || dateFrom || dateTo || minAmt || maxAmt) && (
          <button onClick={clearListFilters} style={{ ...S.btnSm("var(--input-bg)", "var(--text-sub)"), padding: "12px 14px", whiteSpace: "nowrap" }}>
            초기화
          </button>
        )}
      </div>
      {/* [NEW] 금액 범위 필터 */}
      <div style={{ padding: "8px 20px 0", display: "flex", gap: 6, alignItems: "center" }}>
        <AmountInput
          style={{ ...S.input, fontSize: 13, padding: "8px 10px" }}
          value={minAmt} onChange={setMinAmt}
        />
        <span style={{ color: "var(--text-muted)", flexShrink: 0, fontSize: 13 }}>~</span>
        <AmountInput
          style={{ ...S.input, fontSize: 13, padding: "8px 10px" }}
          value={maxAmt} onChange={setMaxAmt}
        />
        <span style={{ color: "var(--text-muted)", flexShrink: 0, fontSize: 13 }}>원</span>
        {(minAmt || maxAmt) && (
          <button onClick={() => { setMinAmt(""); setMaxAmt(""); }} style={{ ...S.btnGhost, flexShrink: 0 }}>
            <Icon d={Icons.x} size={14} />
          </button>
        )}
      </div>
      <div style={{ padding: "10px 20px 0", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, fontSize: 12, color: "var(--text-muted)" }}>
        <span>필터 결과 {filteredTxs.length}건</span>
        {filteredTxs.length > 0 && (
          <button onClick={() => exportCSV(filteredTxs, `${month}_필터`)} style={{ ...S.btnGhost, fontSize: 12, color: "var(--accent)" }}>
            CSV
          </button>
        )}
      </div>
      <div style={{ padding: "0 20px" }}>
        {filteredTxs.length === 0
          ? <div style={S.empty}>내역이 없습니다</div>
          : filteredTxs.map(tx => <TxRow key={tx.id} tx={tx} colors={catColors} onEdit={openEditTx} onDelete={deleteTx} />)
        }
      </div>
      <div style={{ padding: "16px 20px" }}>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
        <button onClick={openAddTx} style={S.btn()}>
          <span style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 6 }}>
            <Icon d={Icons.plus} size={18} /> 내역 추가
          </span>
        </button>
        <button onClick={openImportOrders} style={S.btn("rgba(74,144,226,0.9)")}>주문 붙여넣기</button>
        </div>
      </div>
    </>
  );

  // ── Tab: Chart/Stats ──
  const renderChart = () => {
    const catBudgets = actualBudgetEntries;
    return (
      <>
        <div style={S.header}>
          <span style={{ fontSize: 20, fontWeight: 700 }}>통계</span>
          <MonthPicker value={month} onChange={setMonth} />
        </div>
        {/* [NEW] 월별 추세 차트 */}
        <div style={S.card}>
          <span style={S.cardTitle}>월별 수입/지출 추세 (6개월)</span>
          <TrendChart transactions={transactions} />
        </div>
        <div style={S.card}>
          <span style={S.cardTitle}>대분류별 지출 비율</span>
          {expByMainCategory.length > 0 ? <DonutChart data={expByMainCategory} /> : <div style={S.empty}>지출 내역이 없어요</div>}
        </div>
        <div style={S.card}>
          <span style={S.cardTitle}>세부카테고리별 지출 비율</span>
          {expByCategory.length > 0 ? <DonutChart data={expByCategory} /> : <div style={S.empty}>지출 내역이 없어요</div>}
        </div>
        <div style={S.card}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span style={S.cardTitle}>카테고리별 예산 현황</span>
            <button onClick={() => setShowBudgetModal(true)} style={S.btnSm()}>설정</button>
          </div>
          {catBudgets.length === 0
            ? <div style={S.empty}>예산을 설정해보세요</div>
            : catBudgets.map(([cat, amt]) => {
              const spent = monthTxs.filter(t => t.type === "expense" && t.category === cat).reduce((s, t) => s + t.amount, 0);
              return (
                <div key={cat} style={{ marginBottom: 16 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 2 }}>
                    <CatChip name={cat} colors={catColors} />
                  </div>
                  <BudgetBar spent={spent} budget={amt} />
                </div>
              );
            })
          }
        </div>
        <div style={{ padding: "0 20px" }}>
          <button onClick={exportCSV} style={S.btn("rgba(45,199,176,0.12)")}>
            <span style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 6, color: "#2DC7B0" }}>
              <Icon d={Icons.download} size={18} color="#2DC7B0" /> CSV 내보내기
            </span>
          </button>
        </div>
      </>
    );
  };

  // ── Tab: Settings ──
  const renderSettings = () => (
    <>
      <div style={S.header}>
        <span style={{ fontSize: 20, fontWeight: 700 }}>설정</span>
      </div>
      <div style={S.card}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <div>
            <div style={{ fontSize: 14, fontWeight: 700, color: "var(--text)" }}>화면 모드</div>
            <div style={{ fontSize: 12, color: "var(--text-sub)", marginTop: 2 }}>
              {themeMode === "dark" ? "다크 모드" : "라이트 모드"}
            </div>
          </div>
          <button
            onClick={() => setThemeMode((prev) => (prev === "dark" ? "light" : "dark"))}
            style={{
              width: 56,
              height: 30,
              borderRadius: 15,
              background: themeMode === "dark" ? "#2DC7B0" : "rgba(45,199,176,0.35)",
              border: "none",
              cursor: "pointer",
              position: "relative",
              transition: "background .2s",
            }}
          >
            <span
              style={{
                width: 24,
                height: 24,
                borderRadius: "50%",
                background: "#fff",
                position: "absolute",
                top: 3,
                left: themeMode === "dark" ? 29 : 3,
                transition: "left .2s",
                display: "inline-block",
              }}
            />
          </button>
        </div>
      </div>
      <div style={S.card}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <span style={S.cardTitle}>고정비 관리</span>
          <button onClick={openAddRec} style={S.btnSm()}>추가</button>
        </div>
        {recurring.length === 0
          ? <div style={S.empty}>등록된 고정비가 없어요</div>
          : recurring.map(r => (
            <div key={r.id} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "10px 0", borderBottom: "1px solid var(--border-soft)" }}>
              <div>
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <CatChip name={r.subCategory || r.category} colors={catColors} />
                  {r.mainCategory && r.type === "expense" && <span style={{ fontSize: 12, color: "var(--text-muted)" }}>{r.mainCategory}</span>}
                  <span style={{ fontSize: 12, color: "var(--text-sub)" }}>매월 {r.day}일</span>
                </div>
                {r.memo && <div style={{ fontSize: 12, color: "var(--text-sub)", marginTop: 4 }}>{r.memo}</div>}
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <span style={{ fontSize: 15, fontWeight: 600, color: r.type === "income" ? "#00B87A" : "#F24565" }}>
                  {r.type === "income" ? "+" : "-"}{formatNum(r.amount)}원
                </span>
                <button onClick={() => openEditRec(r)} style={S.btnGhost}><Icon d={Icons.edit} size={15} /></button>
                <button onClick={() => deleteRec(r.id)} style={S.btnGhost}><Icon d={Icons.trash} size={15} /></button>
              </div>
            </div>
          ))
        }
      </div>
      <div style={S.card}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
          <span style={{ ...S.cardTitle, marginBottom: 0 }}>카테고리 관리</span>
          <div style={{ display: "flex", gap: 8 }}>
            <button onClick={() => {
              if (window.confirm("기본 필수 카테고리를 복구/추가할까요?")) {
                saveCats("expense", Array.from(new Set([...expCats, ...DEFAULT_EXPENSE_CATEGORIES])));
                saveCats("income", Array.from(new Set([...incCats, ...DEFAULT_INCOME_CATEGORIES])));
                saveColors({ ...catColors, ...CATEGORY_COLORS });
                setToast({ message: "필수 카테고리가 추가/복구되었어요" });
              }
            }} style={S.btnSm("var(--input-bg)", "var(--text-sub)")}>기본 복구</button>
            <button onClick={() => setShowCatModal(true)} style={S.btnSm()}>추가</button>
          </div>
        </div>
        <div style={{ fontSize: 13, color: "var(--text-sub)", marginBottom: 8 }}>지출</div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 12 }}>
          {expCats.map(c => (
            <div key={c} style={{ display: "flex", alignItems: "center", gap: 4 }}>
              <CatChip name={c} colors={catColors} />
              {!DEFAULT_EXPENSE_CATEGORIES.includes(c) && (
                <button onClick={() => deleteCategory("expense", c)} style={{ ...S.btnGhost, padding: 2 }}>
                  <Icon d={Icons.x} size={12} />
                </button>
              )}
            </div>
          ))}
        </div>
        <div style={{ fontSize: 13, color: "var(--text-sub)", marginBottom: 8 }}>수입</div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
          {incCats.map(c => (
            <div key={c} style={{ display: "flex", alignItems: "center", gap: 4 }}>
              <CatChip name={c} colors={catColors} />
              {!DEFAULT_INCOME_CATEGORIES.includes(c) && (
                <button onClick={() => deleteCategory("income", c)} style={{ ...S.btnGhost, padding: 2 }}>
                  <Icon d={Icons.x} size={12} />
                </button>
              )}
            </div>
          ))}
        </div>
      </div>
      <div style={S.card}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <span style={S.cardTitle}>예산 설정 ({month})</span>
          <button onClick={() => setShowBudgetModal(true)} style={S.btnSm()}>설정</button>
        </div>
        {Object.keys(monthBudget).length === 0
          ? <div style={S.empty}>설정된 예산이 없어요</div>
          : Object.entries(monthBudget).map(([cat, amt]) => (
            <div key={cat} style={{ display: "flex", justifyContent: "space-between", padding: "8px 0", borderBottom: "1px solid var(--border-soft)" }}>
              <CatChip name={cat} colors={catColors} />
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <span style={{ fontSize: 14, fontWeight: 600 }}>{formatNum(amt)}원</span>
                {/* [BUG FIX] deleteBudgetCat으로 중복 로직 제거 */}
                <button onClick={() => deleteBudgetCat(cat)} style={S.btnGhost}><Icon d={Icons.x} size={14} /></button>
              </div>
            </div>
          ))
        }
      </div>
      <div style={S.card}>
        <span style={S.cardTitle}>백업 / 복원</span>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
          <button onClick={exportBackup} style={S.btn("rgba(45,199,176,0.12)")}>JSON 백업</button>
          <button onClick={() => restoreInputRef.current?.click()} style={S.btn("var(--input-bg)")}>JSON 복원</button>
        </div>
        <input ref={restoreInputRef} type="file" accept="application/json" onChange={handleRestoreFile} style={{ display: "none" }} />
        {restorePreview && (
          <div style={{ marginTop: 12, padding: 12, borderRadius: 8, background: "var(--input-bg)", color: "var(--text-sub)", fontSize: 13 }}>
            <div style={{ marginBottom: 8 }}>
              미리보기: 거래 {restorePreview.transactions.length}건, 고정비 {restorePreview.recurring.length}건, 예산 {Object.keys(restorePreview.budgets).length}개월
            </div>
            <div style={{ display: "flex", gap: 8 }}>
              <button onClick={applyRestorePreview} style={S.btnSm()}>병합 복원</button>
              <button onClick={() => setRestorePreview(null)} style={S.btnSm("transparent", "var(--text-sub)")}>취소</button>
            </div>
          </div>
        )}
      </div>
      {/* [NEW] 데이터 초기화 */}
      <div style={S.card}>
        <span style={{ ...S.cardTitle, color: "#F24565" }}>위험 구역</span>
        <button onClick={resetAllData} style={{ ...S.btn("rgba(242,69,101,0.10)"), color: "#F24565" }}>
          <span style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 6 }}>
            <Icon d={Icons.trash} size={16} color="#F24565" /> 거래 내역 초기화
          </span>
        </button>
      </div>
    </>
  );

  const customExpenseCats = expCats.filter(c => !DEFAULT_EXPENSE_CATEGORIES.includes(c));
  const getSelectableExpenseCats = (main) => main === "일회성·예비비"
    ? [...getExpenseSubCategories(main), ...customExpenseCats]
    : getExpenseSubCategories(main);
  const cats = fType === "expense" ? getSelectableExpenseCats(fMainCat) : incCats;
  const rCats = rType === "expense" ? getSelectableExpenseCats(rMainCat) : incCats;
  const budgetCats = getSelectableExpenseCats(budgetMainCat);

  return (
    <div style={S.root}>
      {tab === "home" && renderHome()}
      {tab === "list" && renderList()}
      {tab === "chart" && renderChart()}
      {tab === "settings" && renderSettings()}

      <nav style={S.nav}>
        {[
          { id: "home", icon: Icons.home, label: "홈" },
          { id: "list", icon: Icons.list, label: "내역" },
          { id: "chart", icon: Icons.chart, label: "통계" },
          { id: "settings", icon: Icons.settings, label: "설정" },
        ].map(n => (
          <button key={n.id} onClick={() => setTab(n.id)} style={S.navBtn(tab === n.id)}>
            <Icon d={n.icon} size={22} color={tab === n.id ? "#2DC7B0" : "var(--text-muted)"} />
            {n.label}
          </button>
        ))}
      </nav>

      {/* [NEW] 위플 가계부 스타일 플로팅 추가 버튼 (FAB) */}
      {(tab === "home" || tab === "list") && (
        <div style={{ position: "fixed", bottom: "calc(90px + env(safe-area-inset-bottom, 0px))", left: 0, right: 0, display: "flex", justifyContent: "center", pointerEvents: "none", zIndex: 150 }}>
          <div style={{ width: "100%", maxWidth: 520, display: "flex", justifyContent: "flex-end", padding: "0 20px" }}>
            <button
              onClick={() => openAddTx(tab === "home" && selectedDate ? selectedDate : today())}
              style={{
                pointerEvents: "auto", width: 56, height: 56, flexShrink: 0,
                background: "#2DC7B0", borderRadius: 18, border: "none", color: "#fff",
                display: "flex", alignItems: "center", justifyContent: "center",
                boxShadow: "0 6px 20px rgba(45,199,176,0.35)", cursor: "pointer", transition: "transform 0.2s"
              }}
            >
              <Icon d={Icons.plus} size={28} />
            </button>
          </div>
        </div>
      )}

      {/* [NEW] Toast */}
      <Toast toast={toast} onHide={hideToast} />

      <Modal open={showImportModal} onClose={() => setShowImportModal(false)} title="내역 가져오기">
        <div style={{ display: "flex", gap: 8, marginBottom: 14 }}>
          {[
            { id: "orders", label: "주문내역" },
            { id: "csv", label: "CSV" },
          ].map((mode) => (
            <button key={mode.id} onClick={() => { setImportMode(mode.id); setImportItems([]); }}
              style={{ ...S.btnSm(importMode === mode.id ? "rgba(45,199,176,0.12)" : "var(--input-bg)", importMode === mode.id ? "#2DC7B0" : "var(--text-sub)"), flex: 1, padding: "10px 0" }}>
              {mode.label}
            </button>
          ))}
        </div>

        {importMode === "orders" ? (
          <>
            <Field label="주문내역 텍스트">
              <textarea
                style={{ ...S.input, minHeight: 160, resize: "vertical" }}
                placeholder={"배민/쿠팡이츠 주문내역 텍스트를 붙여넣으세요.\n\n이삭토스트 통영죽림점\n4. 30 (목)\n에그토스트 팩 1개\n결제금액\n74,300원 K 11,500원"}
                value={importText}
                onChange={e => setImportText(e.target.value)}
              />
            </Field>
            <button onClick={parseImportOrders} style={S.btn()}>분석하기</button>
          </>
        ) : (
          <>
            <Field label="CSV / TSV 텍스트">
              <textarea
                style={{ ...S.input, minHeight: 120, resize: "vertical" }}
                placeholder={"날짜,금액,내용\n5/9,9300,커피"}
                value={csvText}
                onChange={e => setCsvText(e.target.value)}
              />
            </Field>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
              <button onClick={() => parseCsvImport()} style={S.btn()}>CSV 분석</button>
              <label style={{ ...S.btn("var(--input-bg)"), color: "var(--text)", textAlign: "center", cursor: "pointer" }}>
                파일 선택
                <input type="file" accept=".csv,.tsv,text/csv,text/tab-separated-values" onChange={handleCsvFile} style={{ display: "none" }} />
              </label>
            </div>
            {csvFields.length > 0 && (
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginTop: 12 }}>
                {[
                  ["date", "날짜"],
                  ["amount", "금액"],
                  ["memo", "메모"],
                  ["type", "수입/지출"],
                  ["category", "카테고리"],
                ].map(([key, label]) => (
                  <Field key={key} label={label}>
                    <select style={S.select} value={csvMapping[key]} onChange={e => setCsvMapping({ ...csvMapping, [key]: e.target.value })}>
                      <option value="" style={{ color: "#000" }}>선택 안 함</option>
                      {csvFields.map(field => <option key={field} value={field} style={{ color: "#000" }}>{field}</option>)}
                    </select>
                  </Field>
                ))}
                <button onClick={previewCsvImport} style={{ ...S.btn(), gridColumn: "1 / -1" }}>미리보기 만들기</button>
              </div>
            )}
          </>
        )}

        {importItems.length > 0 && (
          <div style={{ marginTop: 18 }}>
            <div style={{ ...S.cardTitle, marginBottom: 10 }}>미리보기</div>
            {importItems.map((item) => (
              <div key={item.id} style={{ padding: "12px 0", borderBottom: "1px solid var(--border-soft)" }}>
                <input style={{ ...S.input, marginBottom: 8 }} value={item.memo || item.store || ""} onChange={e => updateImportItem(item.id, { memo: e.target.value, store: e.target.value })} />
                {importMode === "orders" && <input style={{ ...S.input, marginBottom: 8 }} value={item.menu || ""} onChange={e => updateImportItem(item.id, { menu: e.target.value, memo: `${item.store || ""} / ${e.target.value}` })} />}
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginBottom: 8 }}>
                  <input style={S.dateInput()} type="date" value={item.date} onChange={e => updateImportItem(item.id, { date: e.target.value })} />
                  <AmountInput style={S.input} value={String(item.amount)} onChange={v => updateImportItem(item.id, { amount: Number(v) || 0 })} />
                </div>
                {item.type === "income" ? (
                  <select style={S.select} value={item.subCategory} onChange={e => updateImportItem(item.id, { mainCategory: "수입", subCategory: e.target.value, category: e.target.value })}>
                    {incCats.map(c => <option key={c} value={c} style={{ color: "#000" }}>{c}</option>)}
                  </select>
                ) : (
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                    <select style={S.select} value={item.mainCategory} onChange={e => updateImportItem(item.id, { mainCategory: e.target.value, subCategory: getExpenseSubCategories(e.target.value)[0], category: getExpenseSubCategories(e.target.value)[0] })}>
                      {EXPENSE_MAIN_CATEGORIES.map(c => <option key={c} value={c} style={{ color: "#000" }}>{c}</option>)}
                    </select>
                    <select style={S.select} value={item.subCategory} onChange={e => updateImportItem(item.id, { subCategory: e.target.value, category: e.target.value })}>
                      {getExpenseSubCategories(item.mainCategory).map(c => <option key={c} value={c} style={{ color: "#000" }}>{c}</option>)}
                    </select>
                  </div>
                )}
              </div>
            ))}
            <button onClick={saveImportedOrders} style={{ ...S.btn(), marginTop: 14 }}>미리보기 저장</button>
          </div>
        )}
      </Modal>

      {/* ── Transaction Modal ── */}
      <Modal open={showTxModal} onClose={() => !isSubmittingTx && setShowTxModal(false)} title={editTx ? "내역 수정" : "내역 추가"} disableClose={isSubmittingTx}>
        <div style={{ display: "flex", gap: 8, marginBottom: 16 }}>
          {["expense", "income"].map(t => (
            <button key={t} onClick={() => { setFType(t); setFMainCat(t === "expense" ? DEFAULT_EXPENSE_MAIN : DEFAULT_EXPENSE_MAIN); setFCat(""); }} disabled={isSubmittingTx}
              style={{ ...S.btnSm(fType === t ? (t === "expense" ? "rgba(242,69,101,0.12)" : "rgba(0,184,122,0.12)") : "var(--input-bg)",
                fType === t ? (t === "expense" ? "#F24565" : "#00B87A") : "var(--text-sub)"), flex: 1, padding: "10px 0", fontSize: 15, opacity: isSubmittingTx ? 0.6 : 1, cursor: isSubmittingTx ? "not-allowed" : "pointer" }}>
              {t === "expense" ? "지출" : "수입"}
            </button>
          ))}
        </div>
        <Field label="금액">
          {/* [NEW] 자동 콤마 AmountInput */}
          <AmountInput style={S.input} value={fAmount} onChange={setFAmount} inputRef={amountInputRef} disabled={isSubmittingTx} />
          <button onClick={() => setShowCalc(v => !v)} type="button" style={{ ...S.btnGhost, fontSize: 12, color: "var(--accent)", marginTop: 6, padding: 0 }}>
            계산기
          </button>
          {showCalc && (
            <div style={{ display: "grid", gridTemplateColumns: "1fr auto", gap: 8, marginTop: 8 }}>
              <input style={S.input} placeholder="예: 11500+3000" value={calcExpr} onChange={e => setCalcExpr(e.target.value)} />
              <button onClick={applyCalculator} type="button" style={{ ...S.btnSm(), padding: "0 14px" }}>적용</button>
            </div>
          )}
        </Field>
        {fType === "expense" && (
          <Field label="대분류">
            <select style={S.select} value={fMainCat} onChange={e => { setFMainCat(e.target.value); setFCat(""); }} disabled={isSubmittingTx}>
              {EXPENSE_MAIN_CATEGORIES.map(c => <option key={c} value={c} style={{ color: "#000" }}>{c}</option>)}
            </select>
          </Field>
        )}
        <Field label="카테고리">
          <select style={S.select} value={fCat} onChange={e => setFCat(e.target.value)} disabled={isSubmittingTx}>
            <option value="" style={{ color: "#000" }}>{fType === "expense" ? "세부카테고리 선택" : "선택"}</option>
            {cats.map(c => <option key={c} value={c} style={{ color: "#000" }}>{c}</option>)}
          </select>
        </Field>
        <Field label="날짜">
          <input
            style={S.dateInput()}
            type="date"
            value={fDate}
            onChange={e => setFDate(e.target.value)}
            disabled={isSubmittingTx}
          />
        </Field>
        <Field label="메모">
          <input style={S.input} placeholder="메모 (선택)" value={fMemo} onChange={e => setFMemo(e.target.value)} disabled={isSubmittingTx} />
        </Field>

        {editTx ? (
          <button
            onClick={() => submitTx()}
            disabled={isSubmittingTx}
            style={{ ...S.btn(), opacity: isSubmittingTx ? 0.7 : 1, cursor: isSubmittingTx ? "not-allowed" : "pointer" }}
          >
            {isSubmittingTx ? "저장 중..." : "수정"}
          </button>
        ) : (
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
            <button
              onClick={() => submitTx()}
              disabled={isSubmittingTx}
              style={{ ...S.btn(), opacity: isSubmittingTx ? 0.7 : 1, cursor: isSubmittingTx ? "not-allowed" : "pointer" }}
            >
              {isSubmittingTx ? "저장 중..." : "추가"}
            </button>
            <button
              onClick={() => submitTx({ keepOpen: true })}
              disabled={isSubmittingTx}
              style={{ ...S.btn("var(--input-bg)"), color: "var(--text)", opacity: isSubmittingTx ? 0.7 : 1, cursor: isSubmittingTx ? "not-allowed" : "pointer" }}
            >
              {isSubmittingTx ? "저장 중..." : "계속입력"}
            </button>
          </div>
        )}
      </Modal>

      {/* ── Recurring Modal ── */}
      <Modal open={showRecModal} onClose={() => setShowRecModal(false)} title={editRec ? "고정비 수정" : "고정비 등록"}>
        <div style={{ display: "flex", gap: 8, marginBottom: 16 }}>
          {["expense", "income"].map(t => (
            <button key={t} onClick={() => { setRType(t); setRMainCat(t === "expense" ? DEFAULT_EXPENSE_MAIN : DEFAULT_EXPENSE_MAIN); setRCat(""); }}
              style={{ ...S.btnSm(rType === t ? (t === "expense" ? "rgba(242,69,101,0.12)" : "rgba(0,184,122,0.12)") : "var(--input-bg)",
                rType === t ? (t === "expense" ? "#F24565" : "#00B87A") : "var(--text-sub)"), flex: 1, padding: "10px 0", fontSize: 15 }}>
              {t === "expense" ? "지출" : "수입"}
            </button>
          ))}
        </div>
        <Field label="금액">
          <AmountInput style={S.input} value={rAmount} onChange={setRAmount} />
        </Field>
        {rType === "expense" && (
          <Field label="대분류">
            <select style={S.select} value={rMainCat} onChange={e => { setRMainCat(e.target.value); setRCat(""); }}>
              {EXPENSE_MAIN_CATEGORIES.map(c => <option key={c} value={c} style={{ color: "#000" }}>{c}</option>)}
            </select>
          </Field>
        )}
        <Field label="카테고리">
          <select style={S.select} value={rCat} onChange={e => setRCat(e.target.value)}>
            <option value="" style={{ color: "#000" }}>{rType === "expense" ? "세부카테고리 선택" : "선택"}</option>
            {rCats.map(c => <option key={c} value={c} style={{ color: "#000" }}>{c}</option>)}
          </select>
        </Field>
        <Field label="매월 결제일">
          <select style={S.select} value={rDay} onChange={e => setRDay(e.target.value)}>
            {Array.from({ length: 31 }, (_, i) => <option key={i + 1} value={i + 1} style={{ color: "#000" }}>{i + 1}일</option>)}
          </select>
        </Field>
        <Field label="메모">
          <input style={S.input} placeholder="예: 넷플릭스, 월세 등" value={rMemo} onChange={e => setRMemo(e.target.value)} />
        </Field>
        {editRec && (
          <label style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 14, color: "var(--text-sub)", fontSize: 13 }}>
            <input
              type="checkbox"
              checked={syncCurrentMonthRecurring}
              onChange={e => setSyncCurrentMonthRecurring(e.target.checked)}
            />
            이번 달 생성된 내역도 같이 수정
          </label>
        )}
        <button onClick={submitRec} style={S.btn("rgba(180,122,255,0.9)")}>{editRec ? "수정" : "등록"}</button>
      </Modal>

      {/* ── Category Modal ── */}
      <Modal open={showCatModal} onClose={() => setShowCatModal(false)} title="카테고리 추가">
        <div style={{ display: "flex", gap: 8, marginBottom: 16 }}>
          {["expense", "income"].map(t => (
            <button key={t} onClick={() => setNewCatType(t)}
              style={{ ...S.btnSm(newCatType === t ? "rgba(45,199,176,0.12)" : "var(--input-bg)",
                newCatType === t ? "#2DC7B0" : "var(--text-sub)"), flex: 1, padding: "10px 0", fontSize: 15 }}>
              {t === "expense" ? "지출" : "수입"}
            </button>
          ))}
        </div>
        <Field label="카테고리 이름">
          <input style={S.input} placeholder="새 카테고리" value={newCatName} onChange={e => setNewCatName(e.target.value)} />
        </Field>
        <Field label="색상">
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            {["#FF6B6B", "#4ECDC4", "#45B7D1", "#F7DC6F", "#BB8FCE", "#E59866", "#82E0AA", "#F1948A", "#6C9CFF", "#B47AFF"].map(c => (
              <button key={c} onClick={() => setNewCatColor(c)}
                style={{ width: 32, height: 32, borderRadius: 8, background: c, border: newCatColor === c ? "3px solid #fff" : "3px solid transparent", cursor: "pointer" }} />
            ))}
          </div>
        </Field>
        <button onClick={addCategory} style={S.btn()}>추가</button>
      </Modal>

      {/* ── Budget Modal ── */}
      <Modal open={showBudgetModal} onClose={() => setShowBudgetModal(false)} title={`예산 설정 (${month})`}>
        <Field label="대분류">
          <select style={S.select} value={budgetMainCat} onChange={e => { setBudgetMainCat(e.target.value); setBudgetCat(""); }}>
            {EXPENSE_MAIN_CATEGORIES.filter(main => main !== "자산이동·충전").map(c => <option key={c} value={c} style={{ color: "#000" }}>{c}</option>)}
          </select>
        </Field>
        <Field label="카테고리">
          <select style={S.select} value={budgetCat} onChange={e => setBudgetCat(e.target.value)}>
            <option value="" style={{ color: "#000" }}>세부카테고리 선택</option>
            {budgetCats.map(c => <option key={c} value={c} style={{ color: "#000" }}>{c}</option>)}
          </select>
        </Field>
        <Field label="예산 금액">
          <AmountInput style={S.input} value={budgetAmt} onChange={setBudgetAmt} />
        </Field>
        {/* [NEW] 전월 복사 버튼 */}
        <div style={{ display: "flex", gap: 8, marginBottom: 8 }}>
          <button onClick={setBudgetForCat} style={{ ...S.btn(), flex: 2 }}>설정</button>
          <button onClick={copyBudgetFromPrevMonth}
            style={{ ...S.btnSm("var(--input-bg)", "var(--text-sub)"), flex: 1, padding: "12px 0", fontSize: 13 }}>
            <span style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 4 }}>
              <Icon d={Icons.copy} size={13} /> 전월복사
            </span>
          </button>
        </div>
        {Object.keys(monthBudget).length > 0 && (
          <div style={{ marginTop: 20 }}>
            <div style={{ fontSize: 13, color: "var(--text-sub)", marginBottom: 8 }}>설정된 예산</div>
            {Object.entries(monthBudget).map(([cat, amt]) => (
              <div key={cat} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "8px 0" }}>
                <CatChip name={cat} colors={catColors} />
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <span style={{ fontWeight: 600 }}>{formatNum(amt)}원</span>
                  {/* [BUG FIX] deleteBudgetCat으로 통합 */}
                  <button onClick={() => deleteBudgetCat(cat)} style={S.btnGhost}>
                    <Icon d={Icons.x} size={14} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </Modal>
    </div>
  );
}
