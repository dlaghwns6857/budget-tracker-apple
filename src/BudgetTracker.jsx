import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { inferKnownExpenseCategory } from "./categoryRules.js";
import { buildBackupPayload, mergeBackupData, parseBackupPayload } from "./backup.js";
import { buildCsvPreview, dedupeImport, guessCsvMapping, parseDelimitedText } from "./csvImport.js";
import { useBudgetData } from "./hooks/useBudgetData.js";
import { evaluateAmountExpression } from "./lib/calculator.js";
import { countValid, parseQuickEntry } from "./lib/quickEntry.js";
import { frequentEntries, toQuickLine } from "./lib/frequent.js";
import { categoryEntries, effectiveTotal, previousMonth, totalOf } from "./lib/budget.js";
import { PERIODS, PERIOD_LABELS, WEEKDAY_LABELS, datesInMonth, describeRule } from "./lib/recurrence.js";
import CategoryManager from "./components/CategoryManager.jsx";
import BulkActionBar from "./components/BulkActionBar.jsx";
import AnnualReport from "./components/AnnualReport.jsx";
import AccountManager, { AccountForm, ReconcileForm } from "./components/AccountManager.jsx";
import ReceiptField from "./components/ReceiptField.jsx";
import { activeAccounts, defaultAccount, estimatedBalance } from "./lib/accounts.js";
import { buildAlerts } from "./lib/alerts.js";
import { subCategoriesFor, toggleHidden, visible } from "./lib/categoryVisibility.js";
import { S, GUTTER, rampColor, won, wonPlain } from "./lib/theme.js";
import { useFormFactor } from "./hooks/useFormFactor.js";
import {
  CATEGORY_COLORS,
  DEFAULT_EXPENSE_CATEGORIES,
  DEFAULT_EXPENSE_MAIN,
  DEFAULT_INCOME_CATEGORIES,
  EXPENSE_MAIN_CATEGORIES,
  buildCategoryColorMap,
  findMainBySubCategory,
  getCategoryColor,
  getExpenseSubCategories,
  isActualExpense,
  isPending,
  isSpent,
  normalizeRecordCategory,
} from "./lib/categories.js";

const THEME_KEY = "ui-theme-mode";

// ─── Helpers ─────────────────────────────────────────────────────────
const genId = () =>
  typeof crypto !== "undefined" && crypto.randomUUID
    ? crypto.randomUUID()
    : Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

// Local-timezone dates throughout: a UTC-based today() rolls over at 09:00 KST.
const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

const getYM = (d) => d.slice(0, 7);

const parseLocalDate = (dateStr) => new Date(dateStr + "T00:00:00");
// Quote every free-text CSV field so commas and quotes in memos survive.
const csvEscape = (v) => `"${String(v).replace(/"/g, '""')}"`;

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

// ─── Components ──────────────────────────────────────────────────────

// ── Month Picker ──
function MonthPicker({ value, onChange }) {
  const [y, m] = value.split("-").map(Number);
  const step = (delta) => {
    const d = new Date(y, m - 1 + delta, 1);
    onChange(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`);
  };
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
      <button onClick={() => step(-1)} style={S.iconPill} aria-label="이전 달">
        <Icon d={Icons.chevLeft} size={16} />
      </button>
      <span style={{
        fontSize: 15, fontWeight: 700, minWidth: 96, textAlign: "center",
        background: "var(--bg-surface)", boxShadow: "var(--shadow-card)",
        borderRadius: 999, padding: "7px 14px",
      }}>
        {y}년 {m}월
      </span>
      <button onClick={() => step(1)} style={S.iconPill} aria-label="다음 달">
        <Icon d={Icons.chevRight} size={16} />
      </button>
    </div>
  );
}

// ── Category Chip ──
function CatChip({ name, colors }) {
  const bg = getCategoryColor(name, colors);
  return <span style={{ ...S.tag(bg + "26"), color: bg }}>{name}</span>;
}

// ── Transaction Row ──
// A card per transaction, not a divider-separated list: the leading tile gives
// the eye somewhere to land when scanning a long month.
function TxRow({ tx, colors, onEdit, onDelete, hideDate = false, selectable = false, selected = false, onToggleSelect }) {
  const isIncome = tx.type === "income";
  const subCategory = tx.subCategory || tx.category;
  const tone = getCategoryColor(subCategory, colors);
  return (
    <div
      style={{
        ...S.row,
        cursor: selectable ? "pointer" : "default",
        background: selected ? "var(--accent-soft)" : S.row.background,
      }}
      onClick={selectable ? () => onToggleSelect(tx.id) : undefined}
    >
      <div style={S.rowIcon(selected ? "var(--accent)" : tone + "24")}>
        {selected ? (
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
            <path d="M20 6L9 17l-5-5" />
          </svg>
        ) : (
          <span style={{ fontSize: 15, fontWeight: 800, color: tone }}>
            {String(subCategory || "?").slice(0, 1)}
          </span>
        )}
      </div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{
          fontSize: 15, fontWeight: 600, color: "var(--text)",
          overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
        }}>
          {tx.merchant || tx.memo || subCategory}
        </div>
        {tx.merchant && tx.memo && <div style={{ fontSize: 13, color: "var(--text-sub)", marginTop: 3 }}>{tx.memo}</div>}
        {/* One text node, not flex children: separate spans wrapped mid-word
            and made every row a different height. */}
        <div style={{
          marginTop: 2, fontSize: 12, color: "var(--text-muted)",
          overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
        }}>
          {[subCategory, tx.isRecurring ? "반복" : null, hideDate ? null : tx.date.slice(5)]
            .filter(Boolean).join(" · ")}
        </div>
      </div>
      <div style={{
        fontSize: 15, fontWeight: 700, flexShrink: 0, whiteSpace: "nowrap",
        color: isIncome ? "var(--income)" : "var(--text)",
      }}>
        {isIncome ? "+" : "−"}{won(tx.amount)}
      </div>
      {!selectable && (
        <div style={{ display: "flex", gap: 2, flexShrink: 0 }}>
          <button onClick={() => onEdit(tx)} style={S.btnGhost} aria-label="수정"><Icon d={Icons.edit} size={14} /></button>
          <button onClick={() => onDelete(tx.id)} style={S.btnGhost} aria-label="삭제"><Icon d={Icons.trash} size={14} /></button>
        </div>
      )}
    </div>
  );
}

// ── Day-grouped transaction list ──
function groupByDate(list) {
  const groups = new Map();
  list.forEach((tx) => {
    if (!groups.has(tx.date)) groups.set(tx.date, []);
    groups.get(tx.date).push(tx);
  });
  return [...groups.entries()]
    .sort((a, b) => b[0].localeCompare(a[0]))
    .map(([date, items]) => ({
      date,
      items,
      spent: items.filter((t) => t.type === "expense").reduce((sum, t) => sum + t.amount, 0),
      earned: items.filter((t) => t.type === "income").reduce((sum, t) => sum + t.amount, 0),
    }));
}

function DayGroupedList({ groups, colors, onEdit, onDelete, todayStr, selectable = false, selectedIds, onToggleSelect }) {
  const weekday = ["일", "월", "화", "수", "목", "금", "토"];
  return groups.map((group) => {
    const d = parseLocalDate(group.date);
    const isToday = group.date === todayStr;
    return (
      <div key={group.date} style={{ marginBottom: 14 }}>
        <div style={{
          display: "flex", justifyContent: "space-between", alignItems: "baseline",
          padding: "0 4px 8px",
        }}>
          <span style={{ fontSize: 13, fontWeight: 700, color: isToday ? "var(--accent-strong)" : "var(--text-sub)" }}>
            {isToday ? "오늘" : `${d.getMonth() + 1}월 ${d.getDate()}일 (${weekday[d.getDay()]})`}
          </span>
          <span style={{ fontSize: 12, color: "var(--text-muted)" }}>
            {group.earned > 0 && <span style={{ color: "var(--income)" }}>+{won(group.earned)}</span>}
            {group.earned > 0 && group.spent > 0 && " · "}
            {group.spent > 0 && <span>−{won(group.spent)}</span>}
          </span>
        </div>
        {group.items.map((tx) => (
          <TxRow
            key={tx.id}
            tx={tx}
            colors={colors}
            onEdit={onEdit}
            onDelete={onDelete}
            hideDate
            selectable={selectable}
            selected={selectable && selectedIds.has(tx.id)}
            onToggleSelect={onToggleSelect}
          />
        ))}
      </div>
    );
  });
}

// ── Donut Chart ──
// One muted ramp ordered by share, so the ring reads as a single quantity split
// up rather than a set of unrelated categories. A small gap between segments
// keeps neighbouring shades apart.
function DonutChart({ data, centerLabel = "총 지출" }) {
  if (!data.length) return null;
  const total = data.reduce((sum, d) => sum + d.value, 0);
  if (total <= 0) return null;

  const size = 152, cx = 76, cy = 76, r = 58, sw = 20, gap = 0.006;
  const circumference = 2 * Math.PI * r;
  const segments = data.reduce((acc, d, i) => {
    const pct = d.value / total;
    const previous = acc[acc.length - 1];
    acc.push({ ...d, pct, tone: rampColor(i), start: previous ? previous.start + previous.pct : 0 });
    return acc;
  }, []);

  return (
    <div style={{ display: "flex", alignItems: "center", gap: 18, flexWrap: "wrap" }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} style={{ flexShrink: 0 }}>
        <circle cx={cx} cy={cy} r={r} fill="none" stroke="var(--bg-tile)" strokeWidth={sw} />
        {segments.map((d, i) => (
          <circle key={i} cx={cx} cy={cy} r={r} fill="none"
            stroke={d.tone} strokeWidth={sw}
            strokeDasharray={`${Math.max(d.pct - gap, 0.001) * circumference} ${circumference}`}
            strokeDashoffset={-d.start * circumference}
            transform={`rotate(-90 ${cx} ${cy})`}
            style={{ transition: "stroke-dasharray .5s" }} />
        ))}
        <text x={cx} y={cy - 5} textAnchor="middle" fill="var(--text-muted)" fontSize={12}>{centerLabel}</text>
        <text x={cx} y={cy + 15} textAnchor="middle" fill="var(--text)" fontSize={15} fontWeight="800">{won(total)}</text>
      </svg>
      <div style={{ display: "flex", flexDirection: "column", gap: 9, fontSize: 13, flex: 1, minWidth: 140 }}>
        {segments.slice(0, 5).map((d, i) => (
          <div key={i} style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <span style={{ width: 8, height: 8, borderRadius: 999, background: d.tone, flexShrink: 0 }} />
            <span style={{
              color: "var(--text)", fontWeight: 600, overflow: "hidden",
              textOverflow: "ellipsis", whiteSpace: "nowrap",
            }}>{d.name}</span>
            <span style={{ color: "var(--text-muted)", marginLeft: "auto", flexShrink: 0 }}>
              {Math.round(d.pct * 100)}%
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

// ── [NEW] Trend Chart - 6개월 수입/지출 막대 ──
function TrendChart({ transactions, months: span = 6, endMonth }) {
  const now = today();
  const months = [];
  const [endY, endM] = (endMonth || getYM(now)).split("-").map(Number);
  for (let i = span - 1; i >= 0; i--) {
    const d = new Date(endY, endM - 1 - i, 1);
    months.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`);
  }
  const data = months.map((ym) => {
    const txs = transactions.filter((t) => getYM(t.date) === ym);
    const income = txs.filter((t) => t.type === "income" && t.date <= now).reduce((sum, t) => sum + t.amount, 0);
    // Spent, not merely scheduled — a future recurring charge would otherwise
    // make the current month tower over the ones before it.
    const expense = txs.filter((t) => isSpent(t, now)).reduce((sum, t) => sum + t.amount, 0);
    return { ym, income, expense, label: `${Number(ym.slice(5))}월` };
  });
  const maxVal = Math.max(...data.flatMap((d) => [d.income, d.expense]), 1);

  return (
    <div>
      <div style={{ display: "flex", alignItems: "flex-end", gap: span > 6 ? 3 : 6, height: 110 }}>
        {data.map((d) => (
          <div key={d.ym} style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", alignItems: "center", height: "100%" }}>
            <div style={{ flex: 1, display: "flex", alignItems: "flex-end", gap: 2, width: "100%" }}>
              <div title={`수입 ${won(d.income)}`} style={{ flex: 1, background: "var(--income)", opacity: 0.85, borderRadius: "3px 3px 0 0", height: `${(d.income / maxVal) * 100}%`, minHeight: d.income > 0 ? 3 : 0, transition: "height .5s" }} />
              <div title={`지출 ${won(d.expense)}`} style={{ flex: 1, background: "var(--expense)", opacity: 0.85, borderRadius: "3px 3px 0 0", height: `${(d.expense / maxVal) * 100}%`, minHeight: d.expense > 0 ? 3 : 0, transition: "height .5s" }} />
            </div>
            <span style={{ fontSize: span > 6 ? 9 : 10, color: "var(--text-muted)", marginTop: 4, whiteSpace: "nowrap" }}>
              {d.label}
            </span>
          </div>
        ))}
      </div>
      <div style={{ display: "flex", gap: 16, marginTop: 10, fontSize: 12 }}>
        <span style={{ display: "flex", alignItems: "center", gap: 4, color: "var(--text-sub)" }}>
          <span style={{ width: 10, height: 10, borderRadius: 3, background: "var(--income)", display: "inline-block" }} />수입
        </span>
        <span style={{ display: "flex", alignItems: "center", gap: 4, color: "var(--text-sub)" }}>
          <span style={{ width: 10, height: 10, borderRadius: 3, background: "var(--expense)", display: "inline-block" }} />지출
        </span>
      </div>
    </div>
  );
}

// ── Month-over-month line ──
// The chart shows the shape; this says the one thing you actually wanted from
// it. Both sides count only what was spent, so a month still in progress is
// not compared against a full one on unequal terms.
function MonthComparison({ transactions, month }) {
  const now = today();
  const prev = previousMonth(month);
  const spentIn = (ym) => transactions
    .filter((t) => getYM(t.date) === ym && isSpent(t, now))
    .reduce((sum, t) => sum + t.amount, 0);

  const current = spentIn(month);
  const before = spentIn(prev);
  if (!before && !current) return null;
  if (!before) {
    return <div style={{ fontSize: 13, color: "var(--text-sub)" }}>지난달은 기록이 없어 비교할 수 없어요</div>;
  }

  const diff = current - before;
  const pct = Math.round((Math.abs(diff) / before) * 100);
  const more = diff > 0;
  const same = diff === 0;

  return (
    <div style={{ fontSize: 13, color: "var(--text-sub)", lineHeight: 1.6 }}>
      지난달 같은 항목 대비{" "}
      {same ? (
        <strong style={{ color: "var(--text)" }}>변화 없어요</strong>
      ) : (
        <>
          <strong style={{ color: more ? "var(--expense)" : "var(--income)" }}>
            {won(Math.abs(diff))} {more ? "더" : "덜"}
          </strong>
          {" "}썼어요 ({more ? "+" : "−"}{pct}%)
        </>
      )}
      <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 2 }}>
        {Number(prev.slice(5))}월 {won(before)} · {Number(month.slice(5))}월 {won(current)}
      </div>
    </div>
  );
}

// ── Budget Bar ──
function BudgetBar({ spent, budget, pending = 0 }) {
  const safeBudget = budget > 0 ? budget : 0;
  const spentPct = safeBudget ? Math.min((spent / safeBudget) * 100, 100) : 0;
  // Committed money rides on the same bar so the gap between "spent" and
  // "already promised" is visible in one glance instead of two numbers.
  const pendingPct = safeBudget
    ? Math.min((pending / safeBudget) * 100, Math.max(100 - spentPct, 0))
    : 0;
  const over = spent > safeBudget && safeBudget > 0;
  const willBeOver = !over && spent + pending > safeBudget && safeBudget > 0;

  return (
    <div style={{ marginTop: 6 }}>
      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13, marginBottom: 5 }}>
        <span style={{ color: over ? "var(--expense)" : "var(--text-sub)" }}>{won(spent)} 사용</span>
        <span style={{ color: "var(--text-muted)" }}>{won(safeBudget)}</span>
      </div>
      <div style={{ height: 8, background: "var(--input-bg)", borderRadius: 4, overflow: "hidden", display: "flex" }}>
        <div style={{
          height: "100%", width: `${spentPct}%`, transition: "width .5s",
          background: over ? "var(--expense)" : "var(--accent)",
        }} />
        <div style={{
          height: "100%", width: `${pendingPct}%`, transition: "width .5s",
          background: "var(--accent)", opacity: 0.32,
        }} />
      </div>
      {pending > 0 && (
        <div style={{ fontSize: 12, color: willBeOver ? "var(--expense)" : "var(--text-muted)", marginTop: 5 }}>
          {willBeOver
            ? `예정 ${won(pending)}까지 나가면 ${won(spent + pending - safeBudget)} 초과해요`
            : `예정 ${won(pending)} 포함하면 ${won(safeBudget - spent - pending)} 남아요`}
        </div>
      )}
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
      // Same predicate the monthly summary uses, so the two agree.
      else if (isActualExpense(t)) map[day].expense += t.amount;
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
    <div className="calendar-card" style={{ background: "var(--bg-surface)", borderRadius: 16, border: "1px solid var(--border-soft)", overflow: "hidden", boxShadow: "0 1px 2px rgba(0,0,0,0.04)" }}>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", borderBottom: "1px solid var(--border-soft)" }}>
        {dayLabels.map((l, i) => (
          <div key={i} style={{ textAlign: "center", padding: "10px 0 8px", fontSize: 11, fontWeight: 600, color: i === 0 ? "var(--weekend-sun)" : i === 6 ? "var(--weekend-sat)" : "var(--text-muted)" }}>{l}</div>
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
                className="calendar-day"
                style={{
                  padding: "7px 1px 8px", textAlign: "center", cursor: "pointer",
                  background: isSelected ? "var(--accent-soft)" : isToday ? "rgba(45,199,176,0.06)" : "transparent",
                  borderRadius: 0, transition: "background .15s", position: "relative",
                  borderLeft: isSelected ? "2px solid var(--accent)" : "2px solid transparent",
                }}>
                <div style={{
                  fontSize: 13, fontWeight: isToday || isSelected ? 700 : 400, marginBottom: 4,
                  color: isSelected ? "var(--accent)" : isToday ? "var(--accent)" : dayOfWeek === 0 ? "var(--weekend-sun)" : dayOfWeek === 6 ? "var(--weekend-sat)" : "var(--text-sub)",
                }}>
                  {isToday
                    ? <span style={{ background: "var(--accent)", color: "#FFFFFF", borderRadius: "50%", width: 22, height: 22, display: "inline-flex", alignItems: "center", justifyContent: "center", fontSize: 12, fontWeight: 700 }}>{d}</span>
                    : d}
                </div>
                {data && (
                  <div style={{ display: "flex", flexDirection: "column", gap: 2, alignItems: "center" }}>
                    {data.income > 0 && (
                      <span style={{ fontSize: 10, color: "var(--income)", fontWeight: 600, lineHeight: 1.2, whiteSpace: "nowrap" }}>
                        +{wonPlain(data.income)}
                      </span>
                    )}
                    {data.expense > 0 && (
                      <span style={{ fontSize: 10, color: "var(--expense)", fontWeight: 600, lineHeight: 1.2, whiteSpace: "nowrap" }}>
                        −{wonPlain(data.expense)}
                      </span>
                    )}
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
  useEffect(() => {
    if (!open || disableClose || typeof window === "undefined") return undefined;
    const onKey = (e) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, disableClose, onClose]);

  if (!open) return null;
  return (
    <div className="app-modal-overlay" onClick={disableClose ? undefined : onClose}>
      <div className="app-modal-sheet" onClick={e => e.stopPropagation()} role="dialog" aria-modal="true" aria-label={title}>
        {/* The handle says this sheet is draggable-looking and where its top is,
            which a flat edge against a blurred backdrop does not. */}
        <div className="app-modal-handle">
          <span style={{ width: 36, height: 4, borderRadius: 999, background: "var(--border-soft)" }} />
        </div>
        <div style={S.modalHeader}>
          <span style={{ fontSize: 19, fontWeight: 800, letterSpacing: -0.3 }}>{title}</span>
          <button onClick={onClose} style={{ ...S.iconPill, boxShadow: "none", background: "var(--bg-tile)" }} disabled={disableClose} aria-label="닫기">
            <Icon d={Icons.x} size={17} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

// ── Form Field ──
function Field({ label, hint, children }) {
  return (
    <div style={{ marginBottom: 18 }}>
      <label style={S.label}>{label}</label>
      {children}
      {hint && <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 6 }}>{hint}</div>}
    </div>
  );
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
    <div className="app-toast" style={{
      background: "var(--bg-surface)", border: "1px solid var(--border-soft)",
      borderRadius: 12, padding: "12px 16px", display: "flex", alignItems: "center",
      gap: 12, boxShadow: "0 8px 32px rgba(0,0,0,0.4)",
    }}>
      <span style={{ flex: 1, fontSize: 14, color: "var(--text)" }}>{toast.message}</span>
      {toast.undo && (
        <button onClick={() => { toast.undo(); onHide(); }}
          style={{ ...S.btnSm("var(--accent-soft)", "var(--accent)"), flexShrink: 0 }}>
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
  const { tablet, wide } = useFormFactor();
  const [tab, setTab] = useState("home");
  const [month, setMonth] = useState(getYM(today()));
  const [toastState, setToastState] = useState(null);
  const showNotice = useCallback((message) => setToastState({ message }), []);

  // All persisted state and every write to it lives in this hook.
  const {
    loaded, transactions, recurring, expCats, incCats, budgets, catColors, pendingWrites,
    addTransaction, updateTransaction, deleteTransaction, addTransactions, clearTransactions,
    saveRecurring, deleteRecurring, addCategory, deleteCategory, setCategoryColor,
    setBudget, setTotalBudget, deleteBudget, setMonthBudgets, restoreBackup,
    updateTransactions, deleteTransactions,
    settings, updateSettings,
    accounts, saveAccount, deleteAccount, reconcileAccount,
    attachReceipt, removeReceipt, receiptUrl,
  } = useBudgetData({ onNotice: showNotice });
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
  const [allMonths, setAllMonths] = useState(false);
  const [trendSpan, setTrendSpan] = useState(6);
  const [statsView, setStatsView] = useState("month");
  const [reportYear, setReportYear] = useState(() => Number(today().slice(0, 4)));
  const [showAccountModal, setShowAccountModal] = useState(false);
  const [showReconcileModal, setShowReconcileModal] = useState(false);
  const [accountDraft, setAccountDraft] = useState({ name: "", kind: "bank", isDefault: false });
  const [reconcileTarget, setReconcileTarget] = useState(null);
  const [reconcileBalance, setReconcileBalance] = useState("");
  const [reconcileDate, setReconcileDate] = useState(today());
  const [accountBusy, setAccountBusy] = useState(false);
  const [fAccount, setFAccount] = useState("");
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState(() => new Set());
  const [bulkBusy, setBulkBusy] = useState(false);
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const toast = toastState;
  const setToast = setToastState;
  const hideToast = useCallback(() => setToastState(null), []);

  // Form state
  const [fType, setFType] = useState("expense");
  const [fAmount, setFAmount] = useState("");
  const [fMainCat, setFMainCat] = useState(DEFAULT_EXPENSE_MAIN);
  const [fCat, setFCat] = useState("");
  const [fDate, setFDate] = useState(today());
  const [fMemo, setFMemo] = useState("");
  const [fMerchant, setFMerchant] = useState("");
  const [showCalc, setShowCalc] = useState(false);
  const [calcExpr, setCalcExpr] = useState("");
  const [txMode, setTxMode] = useState("quick");
  const [quickText, setQuickText] = useState("");
  // Keyed by the line itself, so correcting one row's category survives edits
  // to the others.
  const [quickOverrides, setQuickOverrides] = useState({});
  const [isSavingQuick, setIsSavingQuick] = useState(false);
  // Order import
  const [importText, setImportText] = useState("");
  const [importItems, setImportItems] = useState([]);
  const [importMode, setImportMode] = useState("orders");
  const [csvText, setCsvText] = useState("");
  const [csvRows, setCsvRows] = useState([]);
  const [csvFields, setCsvFields] = useState([]);
  const [csvMapping, setCsvMapping] = useState({ date: "", amount: "", merchant: "", memo: "", type: "", category: "" });
  const [restorePreview, setRestorePreview] = useState(null);
  const restoreInputRef = useRef(null);
  // Recurring form
  const [rType, setRType] = useState("expense");
  const [rAmount, setRAmount] = useState("");
  const [rMainCat, setRMainCat] = useState(DEFAULT_EXPENSE_MAIN);
  const [rCat, setRCat] = useState("");
  const [rDay, setRDay] = useState("1");
  const [rPeriod, setRPeriod] = useState("monthly");
  const [rWeekday, setRWeekday] = useState("1");
  const [rMonth, setRMonth] = useState("1");
  const [rMemo, setRMemo] = useState("");
  const [syncCurrentMonthRecurring, setSyncCurrentMonthRecurring] = useState(true);
  // Category form
  const [newCatName, setNewCatName] = useState("");
  const [newCatType, setNewCatType] = useState("expense");
  const [newCatColor, setNewCatColor] = useState("#6C9CFF");
  const [newCatParent, setNewCatParent] = useState(DEFAULT_EXPENSE_MAIN);
  // Budget form
  const [budgetMainCat, setBudgetMainCat] = useState(DEFAULT_EXPENSE_MAIN);
  const [budgetCat, setBudgetCat] = useState("");
  const [budgetAmt, setBudgetAmt] = useState("");
  const [totalBudgetAmt, setTotalBudgetAmt] = useState("");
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

  // Give every category a colour, including ones that only exist on old rows.
  useEffect(() => {
    if (!loaded) return;
    const named = transactions
      .flatMap((tx) => [tx.mainCategory, tx.subCategory || tx.category])
      .filter(Boolean);
    const missing = [...new Set([...EXPENSE_MAIN_CATEGORIES, ...expCats, ...incCats, ...named])]
      .filter((name) => !catColors[name]);
    if (!missing.length) return;
    const filled = buildCategoryColorMap(missing, catColors);
    missing.forEach((name) => {
      const kind = incCats.includes(name) ? "income" : "expense";
      setCategoryColor(kind, name, filled[name]);
    });
  }, [loaded, expCats, incCats, transactions, catColors, setCategoryColor]);

  // ── Computed ──
  const monthTxs = useMemo(() =>
    transactions.filter(t => getYM(t.date) === month).sort((a, b) => b.date.localeCompare(a.date)),
    [transactions, month]
  );

  // The list tab can look past the selected month; searching a memo you cannot
  // date is the main reason to search at all.
  const searchScope = useMemo(
    () => (allMonths
      ? [...transactions].sort((a, b) => b.date.localeCompare(a.date))
      : monthTxs),
    [allMonths, transactions, monthTxs],
  );

  const filteredTxs = useMemo(() => {
    let list = searchScope;
    if (filterType !== "all") list = list.filter(t => t.type === filterType);
    if (searchQ) {
      // Case-insensitive: "Netflix" has to find a memo typed "netflix".
      const needle = searchQ.trim().toLowerCase();
      const hit = (value) => Boolean(value) && String(value).toLowerCase().includes(needle);
      list = list.filter(t => hit(t.category) || hit(t.subCategory) || hit(t.mainCategory) || hit(t.memo) || hit(t.merchant));
    }
    if (filterCategory !== "all") list = list.filter(t => (t.subCategory || t.category) === filterCategory || t.mainCategory === filterCategory);
    if (filterRecurring === "only") list = list.filter(t => t.isRecurring);
    if (filterRecurring === "exclude") list = list.filter(t => !t.isRecurring);
    if (dateFrom) list = list.filter(t => t.date >= dateFrom);
    if (dateTo) list = list.filter(t => t.date <= dateTo);
    if (minAmt) list = list.filter(t => t.amount >= parseInt(minAmt));
    if (maxAmt) list = list.filter(t => t.amount <= parseInt(maxAmt));
    return list;
  }, [searchScope, filterType, searchQ, filterCategory, filterRecurring, dateFrom, dateTo, minAmt, maxAmt]);

  const filterCategories = useMemo(() => {
    const scoped = filterType === "all" ? searchScope : searchScope.filter((tx) => tx.type === filterType);
    const present = [...new Set(scoped.map((tx) => tx.subCategory || tx.category).filter(Boolean))];
    // A category absent from this month must stay in the list. Dropping it made
    // the select look unset while the filter was still applied, so the result
    // was empty with nothing on screen explaining why.
    if (filterCategory !== "all" && !present.includes(filterCategory)) present.push(filterCategory);
    return present.sort((a, b) => a.localeCompare(b, "ko"));
  }, [searchScope, filterType, filterCategory]);

  const filterCategoryMissing = filterCategory !== "all"
    && !filteredTxs.length
    && !searchScope.some((tx) => (tx.subCategory || tx.category) === filterCategory || tx.mainCategory === filterCategory);

  const summary = useMemo(() => {
    const now = today();
    const income = monthTxs
      .filter(t => t.type === "income" && t.date <= now)
      .reduce((sum, t) => sum + t.amount, 0);
    const expense = monthTxs.filter(t => isSpent(t, now)).reduce((sum, t) => sum + t.amount, 0);
    const pending = monthTxs.filter(t => isPending(t, now)).reduce((sum, t) => sum + t.amount, 0);
    return { income, expense, pending, balance: income - expense };
  }, [monthTxs]);

  const expByCategory = useMemo(() => {
    const map = {};
    const now = today();
    monthTxs.filter(t => isSpent(t, now)).forEach(t => {
      const name = t.subCategory || t.category;
      map[name] = (map[name] || 0) + t.amount;
    });
    return Object.entries(map).map(([name, value]) => ({ name, value, color: getCategoryColor(name, catColors) })).sort((a, b) => b.value - a.value);
  }, [monthTxs, catColors]);

  const expByMainCategory = useMemo(() => {
    const map = {};
    const now = today();
    monthTxs.filter(t => isSpent(t, now)).forEach(t => {
      const name = t.mainCategory || findMainBySubCategory(t.category) || "일회성·예비비";
      map[name] = (map[name] || 0) + t.amount;
    });
    return Object.entries(map).map(([name, value]) => ({ name, value, color: getCategoryColor(name, catColors) })).sort((a, b) => b.value - a.value);
  }, [monthTxs, catColors]);

  const monthBudget = budgets[month] || {};
  const actualBudgetEntries = categoryEntries(monthBudget)
    .filter(([cat]) => findMainBySubCategory(cat) !== "자산이동·충전");
  const explicitTotal = totalOf(monthBudget);
  const totalBudget = effectiveTotal(monthBudget, {
    excludeCategory: (cat) => findMainBySubCategory(cat) === "자산이동·충전",
  });
  const upcomingRecurringExpenses = useMemo(() => {
    const now = today();
    const baseDate = parseLocalDate(now);
    return monthTxs
      .filter((t) => isPending(t, now))
      .map((t) => ({
        ...t,
        scheduledDate: t.date,
        diffDays: Math.ceil((parseLocalDate(t.date) - baseDate) / (1000 * 60 * 60 * 24)),
      }))
      .sort((a, b) => a.scheduledDate.localeCompare(b.scheduledDate) || a.amount - b.amount);
  }, [monthTxs]);
  const upcomingRecurringTotal = upcomingRecurringExpenses.reduce((sum, item) => sum + item.amount, 0);

  // ── Handlers ──
  const openAddTx = useCallback((overrideDate) => {
    const safeDate = typeof overrideDate === "string" ? overrideDate : today();
    setEditTx(null);
    setFMerchant("");
    setFType("expense"); setFAmount(""); setFMainCat(DEFAULT_EXPENSE_MAIN); setFCat(""); setFDate(safeDate); setFMemo("");
    setFAccount(defaultAccount(accounts)?.id || "");
    setQuickText(""); setTxMode("quick");
    setShowTxModal(true);
  }, [accounts]);
  const openEditTx = (tx) => {
    const normalized = normalizeRecordCategory(tx);
    setEditTx(tx);
    setFMerchant(tx.merchant || "");
    setTxMode("manual");
    setFType(normalized.type); setFAmount(String(normalized.amount));
    setFMainCat(normalized.type === "expense" ? normalized.mainCategory : DEFAULT_EXPENSE_MAIN);
    setFCat(normalized.subCategory || normalized.category); setFDate(normalized.date); setFMemo(normalized.memo || "");
    setFAccount(normalized.accountId || "");
    setShowTxModal(true);
  };

  // Launched from the home screen shortcut. The parameter is cleared so a
  // reload later does not reopen the sheet unasked.
  useEffect(() => {
    if (typeof window === "undefined" || !loaded) return;
    const params = new URLSearchParams(window.location.search);
    if (params.get("action") !== "add") return;
    params.delete("action");
    const rest = params.toString();
    window.history.replaceState({}, "", window.location.pathname + (rest ? `?${rest}` : ""));
    // Opening the sheet is the whole point of arriving with this parameter.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    openAddTx();
  }, [loaded, openAddTx]);

  useEffect(() => {
    if (!showTxModal) return;

    const timer = window.setTimeout(() => {
      amountInputRef.current?.focus();
    }, 0);

    return () => window.clearTimeout(timer);
  }, [showTxModal, editTx]);

  const submitTx = async ({ keepOpen = false } = {}) => {
    const amt = parseInt(fAmount);
    if (!amt || amt <= 0 || !fCat) return;
    const knownTxCategory = fType === "expense" ? inferKnownExpenseCategory(fCat, fMemo) : null;
    const categoryFields = fType === "expense"
      ? (knownTxCategory
        ? { mainCategory: knownTxCategory.mainCategory, subCategory: knownTxCategory.subCategory, category: knownTxCategory.subCategory }
        : { mainCategory: fMainCat, subCategory: fCat, category: fCat })
      : { mainCategory: "수입", subCategory: fCat, category: fCat };

    setIsSubmittingTx(true);
    try {
      const draft = { type: fType, amount: amt, ...categoryFields, date: fDate, merchant: fMerchant.trim(), memo: fMemo, accountId: fAccount || null };
      if (editTx) await updateTransaction({ ...editTx, ...draft });
      else await addTransaction(draft);

      if (editTx || !keepOpen) {
        setShowTxModal(false);
        return;
      }

      const preservedDate = fDate;
      setFAmount(""); setFCat(""); setFDate(preservedDate); setFMemo("");
      setFMerchant("");
      window.setTimeout(() => amountInputRef.current?.focus(), 0);
    } finally {
      setIsSubmittingTx(false);
    }
  };

  const quickItems = useMemo(
    () => parseQuickEntry(quickText, { today: today(), makeId: (i) => `q-${i}`, incomeCategories: incCats }),
    [quickText, incCats],
  );
  const quickValidCount = countValid(quickItems);
  const frequent = useMemo(() => frequentEntries(transactions), [transactions]);

  const alerts = useMemo(
    () => buildAlerts({
      transactions, budgets, accounts,
      month: getYM(today()), today: today(), settings,
    }),
    [transactions, budgets, accounts, settings],
  );
  const [dismissedAlerts, setDismissedAlerts] = useState(() => new Set());
  const visibleAlerts = alerts.filter((a) => !dismissedAlerts.has(a.id));

  const appendQuickLine = (entry) => {
    const line = toQuickLine(entry);
    setQuickText((prev) => (prev.trim() ? `${prev.replace(/\s+$/, "")}\n${line}` : line));
  };

  const applyQuickOverride = (item) => {
    const picked = quickOverrides[item.raw];
    if (!picked || item.type === "income") return item;
    return {
      ...item,
      mainCategory: findMainBySubCategory(picked) || item.mainCategory,
      subCategory: picked,
      category: picked,
    };
  };

  const saveQuickEntries = async () => {
    const fallbackAccount = defaultAccount(accounts)?.id || null;
    const drafts = quickItems
      .filter((item) => item.valid)
      .map(applyQuickOverride)
      .map((item) => ({ ...item, accountId: fallbackAccount }));
    if (!drafts.length) return;
    setIsSavingQuick(true);
    try {
      await addTransactions(drafts.map(({ id: _id, raw: _raw, valid: _valid, ...draft }) => draft));
      setQuickText("");
      setQuickOverrides({});
      setShowTxModal(false);
      setToast({ message: `${drafts.length}건을 추가했어요` });
    } finally {
      setIsSavingQuick(false);
    }
  };

  const deleteTx = async (id) => {
    const removed = await deleteTransaction(id);
    if (!removed) return;
    setToast({
      message: removed.recurringId ? "이 회차만 삭제했어요. 고정비 설정은 그대로예요." : "내역이 삭제되었어요",
      undo: () => addTransaction(removed),
    });
  };

  const openAddRec = () => {
    setEditRec(null);
    setRType("expense"); setRAmount(""); setRMainCat(DEFAULT_EXPENSE_MAIN); setRCat(""); setRDay("1"); setRMemo("");
    setRPeriod("monthly"); setRWeekday("1"); setRMonth("1");
    setSyncCurrentMonthRecurring(true);
    setShowRecModal(true);
  };
  const openEditRec = (r) => {
    const normalized = normalizeRecordCategory(r);
    setEditRec(r);
    setRType(normalized.type); setRAmount(String(normalized.amount));
    setRMainCat(normalized.type === "expense" ? normalized.mainCategory : DEFAULT_EXPENSE_MAIN);
    setRCat(normalized.subCategory || normalized.category); setRDay(String(normalized.day)); setRMemo(normalized.memo || "");
    setRPeriod(normalized.period || "monthly");
    setRWeekday(String(Number.isInteger(normalized.weekday) ? normalized.weekday : 1));
    setRMonth(String(normalized.month || 1));
    setSyncCurrentMonthRecurring(true);
    setShowRecModal(true);
  };
  const submitRec = async () => {
    const amt = parseInt(rAmount);
    if (!amt || amt <= 0 || !rCat) return;
    const knownRecCategory = rType === "expense" ? inferKnownExpenseCategory(rCat, rMemo) : null;
    const categoryFields = rType === "expense"
      ? (knownRecCategory
        ? { mainCategory: knownRecCategory.mainCategory, subCategory: knownRecCategory.subCategory, category: knownRecCategory.subCategory }
        : { mainCategory: rMainCat, subCategory: rCat, category: rCat })
      : { mainCategory: "수입", subCategory: rCat, category: rCat };

    const rule = {
      period: rPeriod,
      day: parseInt(rDay),
      weekday: parseInt(rWeekday),
      month: parseInt(rMonth),
      // Biweekly counts whole weeks from here, so a new one anchors today.
      anchor: rPeriod === "biweekly" ? (editRec?.anchor || today()) : null,
    };
    await saveRecurring({ ...(editRec || {}), type: rType, amount: amt, ...categoryFields, ...rule, memo: rMemo });

    // Bring this month's already-generated rows in line with the edit.
    if (editRec && syncCurrentMonthRecurring) {
      const ym = getYM(today());
      const affected = transactions.filter((t) => t.recurringId === editRec.id && getYM(t.date) === ym);
      const scheduled = datesInMonth(rule, ym);
      // Moving the date only has an unambiguous answer when the rule produces
      // a single occurrence and a single row exists for it. Remapping four
      // weekly rows onto five new dates does not, so those keep their dates
      // and only their details change.
      const canMove = affected.length === 1 && scheduled.length === 1;
      await Promise.all(affected.map((t) =>
        updateTransaction({
          ...t, type: rType, amount: amt, ...categoryFields, memo: rMemo,
          date: canMove ? scheduled[0] : t.date,
        })));
    }
    setShowRecModal(false);
  };
  const deleteRec = (id) => {
    // Rows already generated for this month keep pointing at the definition
    // being removed, so the user has to say what happens to them.
    const ym = getYM(today());
    const generated = transactions.filter((t) => t.recurringId === id && getYM(t.recurringDate || t.date) === ym);
    const removeGenerated = generated.length > 0 &&
      window.confirm(`이번 달에 생성된 내역 ${generated.length}건도 함께 삭제할까요?
취소를 누르면 내역은 남습니다.`);
    return deleteRecurring(id, { removeGenerated });
  };

  const submitCategory = async () => {
    const name = newCatName.trim();
    if (!name) return;
    const cats = newCatType === "expense" ? expCats : incCats;
    if (cats.includes(name)) {
      setToast({ message: "이미 있는 카테고리예요." });
      return;
    }
    await addCategory(newCatType, name, newCatColor);
    if (newCatType === "expense") {
      await updateSettings({
        customCategoryParents: { ...(settings.customCategoryParents || {}), [name]: newCatParent },
      });
    }
    setNewCatName("");
    setToast({ message: `'${name}' 카테고리를 추가했어요` });
  };
  const removeCategory = (type, name) => deleteCategory(type, name);

  const setBudgetForCat = async () => {
    const amt = parseInt(budgetAmt);
    if (!amt || amt <= 0 || !budgetCat) {
      setToast({ message: "카테고리를 선택하고 금액을 입력해주세요." });
      return;
    }
    await setBudget(month, budgetCat, amt);
    setBudgetAmt("");
    setToast({ message: "예산이 설정되었어요." });
  };

  const deleteBudgetCat = (cat) => deleteBudget(month, cat);

  const copyBudgetFromPrevMonth = async () => {
    const [y, m] = month.split("-").map(Number);
    const prev = new Date(y, m - 2, 1);
    const prevYM = `${prev.getFullYear()}-${String(prev.getMonth() + 1).padStart(2, "0")}`;
    const prevBudget = budgets[prevYM];
    if (!prevBudget || Object.keys(prevBudget).length === 0) {
      setToast({ message: "전월 예산 데이터가 없어요" });
      return;
    }
    await setMonthBudgets(month, prevBudget);
    setToast({ message: "전월 예산을 복사했어요" });
  };

  const resetAllData = async () => {
    if (!window.confirm("모든 거래 내역을 초기화할까요?\n고정비와 예산 설정은 유지됩니다.")) return;
    await clearTransactions();
    setToast({ message: "거래 내역이 초기화되었어요" });
  };

  const toggleSelected = (id) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };

  const exitSelectMode = () => {
    setSelectMode(false);
    setSelectedIds(new Set());
  };

  const applyBulkCategory = async (main, sub) => {
    if (!sub) return;
    setBulkBusy(true);
    try {
      const ids = [...selectedIds];
      await updateTransactions(ids, { mainCategory: main, subCategory: sub, category: sub });
      setToast({ message: `${ids.length}건을 '${sub}'로 옮겼어요` });
      exitSelectMode();
    } finally {
      setBulkBusy(false);
    }
  };

  const deleteBulk = async () => {
    const ids = [...selectedIds];
    if (!ids.length) return;
    if (!window.confirm(`선택한 ${ids.length}건을 삭제할까요?`)) return;
    setBulkBusy(true);
    try {
      await deleteTransactions(ids);
      setToast({ message: `${ids.length}건을 삭제했어요` });
      exitSelectMode();
    } finally {
      setBulkBusy(false);
    }
  };

  const openAddAccount = () => {
    setAccountDraft({ name: "", kind: "bank", isDefault: accounts.length === 0 });
    setShowAccountModal(true);
  };
  const openEditAccount = (account) => {
    setAccountDraft({ ...account });
    setShowAccountModal(true);
  };
  const submitAccount = async () => {
    if (!accountDraft.name.trim()) return;
    setAccountBusy(true);
    try {
      await saveAccount({ ...accountDraft, name: accountDraft.name.trim() });
      setShowAccountModal(false);
      setToast({ message: "계좌를 저장했어요" });
    } finally {
      setAccountBusy(false);
    }
  };
  const removeAccount = async (account) => {
    const used = transactions.filter((t) => t.accountId === account.id).length;
    const message = used
      ? `'${account.name}'을 삭제할까요?
연결된 내역 ${used}건은 지워지지 않고 '미지정'이 됩니다.`
      : `'${account.name}'을 삭제할까요?`;
    if (!window.confirm(message)) return;
    await deleteAccount(account.id);
    setToast({ message: "계좌를 삭제했어요" });
  };

  const openReconcile = (account) => {
    setReconcileTarget(account);
    setReconcileBalance(account.balance ? String(account.balance) : "");
    setReconcileDate(account.balanceAsOf || today());
    setShowReconcileModal(true);
  };
  const submitReconcile = async () => {
    if (!reconcileTarget || !reconcileBalance) return;
    setAccountBusy(true);
    try {
      await reconcileAccount(reconcileTarget.id, parseInt(reconcileBalance), reconcileDate);
      setShowReconcileModal(false);
      setToast({ message: `${reconcileTarget.name} 잔액을 맞췄어요` });
    } finally {
      setAccountBusy(false);
    }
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

  const openBudgetModal = () => {
    setTotalBudgetAmt(explicitTotal ? String(explicitTotal) : "");
    setShowBudgetModal(true);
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
    const { kept, skipped } = dedupeImport(
      importItems.map(item => ({ ...item, id: genId(), isRecurring: false })),
      transactions,
    );
    if (!kept.length) {
      setToast({ message: "이미 등록된 내역이에요." });
      return;
    }
    addTransactions(kept);
    setShowImportModal(false);
    setToast({
      message: skipped
        ? `${kept.length}건을 추가했어요. 중복 ${skipped}건은 건너뛰었어요.`
        : `${kept.length}건을 가계부에 추가했어요.`,
    });
  };

  const parseCsvImport = (text = csvText) => {
    const parsed = parseDelimitedText(text);
    setCsvText(text);
    setCsvRows(parsed.rows);
    setCsvFields(parsed.fields);
    setCsvMapping(guessCsvMapping(parsed.fields));
    setImportItems([]);
    setToast({ message: parsed.rows.length ? `CSV ${parsed.rows.length}행을 읽었어요.` : "CSV 행을 찾지 못했어요." });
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
    setToast({ message: preview.length ? `${preview.length}건을 미리보기로 만들었어요.` : "쓸 수 있는 CSV 항목이 없어요." });
  };

  const exportBackup = () => {
    const payload = buildBackupPayload({
      transactions,
      recurring,
      expenseCategories: expCats,
      incomeCategories: incCats,
      budgets,
      categoryColors: catColors,
      settings,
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
        setToast({ message: `백업 미리보기: 거래 ${parsed.transactions.length}건, 고정비 ${parsed.recurring.length}건` });
      } catch (error) {
        console.error("Backup parse error:", error);
        setToast({ message: "백업 JSON을 읽지 못했어요." });
      }
    };
    reader.readAsText(file, "utf-8");
    event.target.value = "";
  };

  const applyRestorePreview = async () => {
    if (!restorePreview) return;
    const merged = mergeBackupData({
      transactions,
      recurring,
      expenseCategories: expCats,
      incomeCategories: incCats,
      budgets,
      categoryColors: catColors,
      settings,
    }, restorePreview);
    await restoreBackup(merged);
    setRestorePreview(null);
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
    const rows = [["날짜", "유형", "대분류", "세부카테고리", "금액", "상호", "메모"]];
    exportTxs.forEach(t => rows.push([
      t.date,
      t.type === "income" ? "수입" : "지출",
      csvEscape(t.mainCategory || (t.type === "income" ? "수입" : findMainBySubCategory(t.category) || "")),
      csvEscape(t.subCategory || t.category),
      t.amount,
      csvEscape(t.merchant || ""),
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
    <div className={tablet ? "app-shell is-tablet" : "app-shell"} style={{ ...S.root, display: "flex", alignItems: "center", justifyContent: "center" }}>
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
    const dayExp = dayTxs.filter(isActualExpense).reduce((s, t) => s + t.amount, 0);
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
    const freeBudget = Math.max(0, totalBudget - summary.expense - summary.pending);
    const dailyBudget = remainingDays > 0 ? Math.floor(freeBudget / remainingDays) : 0;

    const alertsBlock = visibleAlerts.length > 0 && (
      <div style={{ margin: `12px ${GUTTER}px` }}>
        {visibleAlerts.map((alert) => {
          const tone = alert.severity === "high" ? "var(--expense)"
            : alert.severity === "medium" ? "var(--accent-strong)"
            : "var(--text-muted)";
          return (
            <div
              key={alert.id}
              style={{
                display: "flex", alignItems: "flex-start", gap: 10,
                background: "var(--bg-surface)", borderRadius: "var(--radius-card)",
                boxShadow: "var(--shadow-card)", padding: "14px 16px", marginBottom: 8,
                borderLeft: `3px solid ${tone}`,
              }}
            >
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 14, fontWeight: 700, color: tone }}>{alert.title}</div>
                <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 3 }}>{alert.detail}</div>
              </div>
              <button
                onClick={() => setDismissedAlerts((prev) => new Set(prev).add(alert.id))}
                style={{ ...S.btnGhost, padding: 2, flexShrink: 0 }}
                aria-label="닫기"
              >
                <Icon d={Icons.x} size={14} />
              </button>
            </div>
          );
        })}
      </div>
    );

    const accountsBlock = activeAccounts(accounts).length > 0 && (
      <div style={S.card}>
        <span style={S.cardTitle}>계좌</span>
        {activeAccounts(accounts).map((account) => {
          const est = estimatedBalance(account, transactions, today());
          return (
            <div key={account.id} style={{ ...S.row, marginBottom: 6 }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 14, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                  {account.name}
                </div>
                <div style={{ fontSize: 11, color: "var(--text-muted)", marginTop: 2 }}>
                  {est.confirmed
                    ? `${account.balanceAsOf.slice(5)} 확인${est.spent > 0 ? ` · 이후 −${won(est.spent)}` : ""}`
                    : "잔액 미확인"}
                </div>
              </div>
              {est.confirmed ? (
                <span style={{ fontSize: 16, fontWeight: 800, whiteSpace: "nowrap", color: est.balance < 0 ? "var(--expense)" : "var(--text)" }}>
                  {won(est.balance)}
                </span>
              ) : (
                <button onClick={() => openReconcile(account)} style={S.btnSm()}>맞추기</button>
              )}
            </div>
          );
        })}
      </div>
    );

    return (
      <>
        <div style={S.header}>
          <span style={S.title}>
            가계부
            {pendingWrites > 0 && (
              <span title="아직 서버에 못 보낸 변경" style={{ marginLeft: 8, fontSize: 12, fontWeight: 600, color: "var(--text-muted)", verticalAlign: "middle" }}>
                ↻ {pendingWrites}
              </span>
            )}
          </span>
          <MonthPicker value={month} onChange={(m) => { setMonth(m); setSelectedDate(null); }} />
        </div>

        <div className={wide ? "home-grid" : undefined}>
        <div>
        <div style={S.card}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: 14 }}>
            <span style={{ ...S.cardTitle, marginBottom: 0 }}>한눈에 보기</span>
            <span style={S.cardNote}>{month.slice(5)}월</span>
          </div>
          <div style={{ display: "flex", gap: 10 }}>
            <div style={S.tile("var(--expense)")}>
              <div style={S.tileLabel()}>지출</div>
              <div style={S.tileValue}>{won(summary.expense)}</div>
            </div>
            <div style={S.tile("var(--income)")}>
              <div style={S.tileLabel()}>수입</div>
              <div style={S.tileValue}>{won(summary.income)}</div>
            </div>
          </div>
          {summary.pending > 0 && (
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 12 }}>
              <span style={{ fontSize: 13, color: "var(--text-sub)" }}>나갈 예정</span>
              <span style={{ fontSize: 14, fontWeight: 700, color: "var(--text-sub)" }}>
                {won(summary.pending)}
              </span>
            </div>
          )}
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 12, paddingTop: 12, borderTop: "1px solid var(--border-soft)" }}>
            <span style={{ fontSize: 14, color: "var(--text-sub)", fontWeight: 600 }}>잔액</span>
            <span style={{
              fontSize: 19, fontWeight: 800, letterSpacing: -0.4,
              color: summary.balance >= 0 ? "var(--income)" : "var(--expense)",
            }}>
              {won(summary.balance)}
            </span>
          </div>
        </div>

        {!wide && alertsBlock}
        {!wide && accountsBlock}

        <Calendar month={month} transactions={monthTxs} selectedDate={selectedDate} onDateClick={(d) => setSelectedDate(selectedDate === d ? null : d)} />

        {totalBudget > 0 && (
          <div style={S.card}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <span style={S.cardTitle}>이달 예산</span>
              <button onClick={openBudgetModal} style={S.btnSm()}>설정</button>
            </div>
            <BudgetBar spent={summary.expense} budget={totalBudget} pending={summary.pending} />
            {remainingDays > 0 && freeBudget > 0 && (
              <div style={{ fontSize: 13, color: "var(--text-sub)", marginTop: 10 }}>
                남은 {remainingDays}일 동안 하루{" "}
                <span style={{ color: "var(--accent)", fontWeight: 700 }}>{won(dailyBudget)}</span>
                {" "}쓸 수 있어요
              </div>
            )}
          </div>
        )}
        </div>

        <div>
        {wide && alertsBlock}
        {wide && accountsBlock}

        <div style={S.card}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
            <span style={S.cardTitle}>
              {selectedDate ? dayLabel(selectedDate) : "사용내역"}
            </span>
            <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
              {selectedDate && (
                <div style={{ display: "flex", gap: 10, fontSize: 13 }}>
                  {dayInc > 0 && <span style={{ color: "var(--income)", fontWeight: 600 }}>+{won(dayInc)}</span>}
                  {dayExp > 0 && <span style={{ color: "var(--expense)", fontWeight: 600 }}>−{won(dayExp)}</span>}
                </div>
              )}
              {selectedDate
                ? <button onClick={() => setSelectedDate(null)} style={{ ...S.btnGhost, fontSize: 12, color: "var(--text-sub)" }}>전체보기</button>
                : <button onClick={() => setTab("list")} style={{ ...S.btnGhost, fontSize: 13, color: "var(--accent)" }}>전체보기</button>
              }
            </div>
          </div>
          {displayTxs.length === 0
            ? <div style={S.empty}>{selectedDate ? "이 날짜에 내역이 없어요" : "이번 달 내역이 없어요"}</div>
            : displayTxs.map(tx => <TxRow key={tx.id} tx={tx} colors={catColors} onEdit={openEditTx} onDelete={deleteTx} />)
          }
          {selectedDate && (
            <button onClick={() => openAddTx(selectedDate)}
              style={{ ...S.btnSm("var(--accent-soft)", "var(--accent)"), marginTop: 8, width: "100%", padding: "8px 0", textAlign: "center" }}>
              이 날짜에 추가
            </button>
          )}
        </div>

        {/* These rows exist but have not been charged yet, so they are kept out
            of 지출 above and reported here instead. Same money, stated once. */}
        <div style={S.card}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: 12 }}>
            <span style={{ ...S.cardTitle, marginBottom: 0 }}>나갈 예정</span>
            <span style={{ fontSize: 15, fontWeight: 800, color: "var(--text)" }}>
              {upcomingRecurringExpenses.length > 0 ? won(upcomingRecurringTotal) : ""}
            </span>
          </div>
          {upcomingRecurringExpenses.length === 0 ? (
            <div style={S.empty}>
              {month < getYM(today()) ? "지난 달이에요" : "이번 달 남은 예정 지출이 없어요"}
            </div>
          ) : (
            upcomingRecurringExpenses.slice(0, 5).map((item) => {
              const dueLabel = item.diffDays <= 0 ? "오늘" : `D-${item.diffDays}`;
              const tone = getCategoryColor(item.subCategory || item.category, catColors);
              return (
                <div key={item.id} style={S.row}>
                  <div style={S.rowIcon(tone + "24")}>
                    <span style={{ fontSize: 12, fontWeight: 800, color: tone }}>{dueLabel}</span>
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{
                      fontSize: 15, fontWeight: 600,
                      overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
                    }}>
                      {item.memo || item.subCategory || "고정비"}
                    </div>
                    <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 2 }}>
                      {[item.subCategory || item.category, item.scheduledDate.slice(5)]
                        .filter(Boolean).join(" · ")}
                    </div>
                  </div>
                  <div style={{ fontSize: 15, fontWeight: 700, color: "var(--text-sub)", flexShrink: 0, whiteSpace: "nowrap" }}>
                    −{won(item.amount)}
                  </div>
                </div>
              );
            })
          )}
          {upcomingRecurringExpenses.length > 5 && (
            <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 4 }}>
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

        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, margin: `0 ${GUTTER}px` }}>
          <button onClick={openAddTx} style={S.btn("var(--accent)")}>
            <span style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 6 }}>
              <Icon d={Icons.plus} size={18} /> 내역 추가
            </span>
          </button>
          <button onClick={openImportOrders} style={S.btn("var(--bg-tile)", "var(--accent-strong)")}>
            주문 붙여넣기
          </button>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr", gap: 10, margin: `10px ${GUTTER}px 0` }}>
          <button onClick={openAddRec} style={S.btn("var(--bg-tile)", "var(--accent-strong)")}>
            <span style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 6 }}>
              <Icon d={Icons.repeat} size={18} /> 고정비
            </span>
          </button>
        </div>
        </div>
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
      <div style={{ padding: `12px ${GUTTER}px 0`, display: "flex", gap: 8 }}>
        <div style={{ position: "relative", flex: 1 }}>
          <input style={{ ...S.input, paddingLeft: 36 }} placeholder="상호/메모/카테고리 검색" value={searchQ} onChange={e => setSearchQ(e.target.value)} />
          <Icon d={Icons.search} size={16} color="var(--text-muted)" style={{ position: "absolute", left: 12, top: 14 }} />
        </div>
        <select style={{ ...S.select, width: 90 }} value={filterType} onChange={e => setFilterType(e.target.value)}>
          <option value="all" style={{ color: "#000" }}>전체</option>
          <option value="income" style={{ color: "#000" }}>수입</option>
          <option value="expense" style={{ color: "#000" }}>지출</option>
        </select>
      </div>
      <div style={{ padding: `8px ${GUTTER}px 0`, display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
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
      <div style={{ padding: `8px ${GUTTER}px 0`, display: "grid", gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1fr) auto", gap: 8, alignItems: "center" }}>
        <input style={S.dateInput(true)} type="date" value={dateFrom} onChange={e => setDateFrom(e.target.value)} />
        <input style={S.dateInput(true)} type="date" value={dateTo} onChange={e => setDateTo(e.target.value)} />
        {(searchQ || filterType !== "all" || filterCategory !== "all" || filterRecurring !== "all" || dateFrom || dateTo || minAmt || maxAmt) && (
          <button onClick={clearListFilters} style={{ ...S.btnSm("var(--input-bg)", "var(--text-sub)"), padding: "12px 14px", whiteSpace: "nowrap" }}>
            초기화
          </button>
        )}
      </div>
      {/* [NEW] 금액 범위 필터 */}
      <div style={{ padding: `8px ${GUTTER}px 0`, display: "flex", gap: 6, alignItems: "center" }}>
        <AmountInput
          style={{ ...S.input, padding: "8px 10px" }}
          value={minAmt} onChange={setMinAmt}
        />
        <span style={{ color: "var(--text-muted)", flexShrink: 0, fontSize: 13 }}>~</span>
        <AmountInput
          style={{ ...S.input, padding: "8px 10px" }}
          value={maxAmt} onChange={setMaxAmt}
        />
        <span style={{ color: "var(--text-muted)", flexShrink: 0, fontSize: 13 }}>원</span>
        {(minAmt || maxAmt) && (
          <button onClick={() => { setMinAmt(""); setMaxAmt(""); }} style={{ ...S.btnGhost, flexShrink: 0 }}>
            <Icon d={Icons.x} size={14} />
          </button>
        )}
      </div>
      <div style={{ padding: `10px ${GUTTER}px 0`, display: "flex", gap: 6 }}>
        {[[false, "이번 달"], [true, "전체 기간"]].map(([value, label]) => (
          <button
            key={label}
            onClick={() => setAllMonths(value)}
            style={S.btnSm(
              allMonths === value ? "var(--accent-soft)" : "var(--input-bg)",
              allMonths === value ? "var(--accent-strong)" : "var(--text-sub)",
            )}
          >
            {label}
          </button>
        ))}
      </div>
      <div style={{ padding: `10px ${GUTTER}px 0`, display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, fontSize: 12, color: "var(--text-muted)" }}>
        <span>필터 결과 {filteredTxs.length}건</span>
        <div style={{ display: "flex", gap: 4, alignItems: "center" }}>
          {selectMode ? (
            <button
              onClick={() => setSelectedIds(new Set(filteredTxs.map((t) => t.id)))}
              style={{ ...S.btnGhost, fontSize: 12, color: "var(--accent)" }}
            >
              전체 선택
            </button>
          ) : filteredTxs.length > 0 && (
            <button onClick={() => setSelectMode(true)} style={{ ...S.btnGhost, fontSize: 12, color: "var(--accent)" }}>
              선택
            </button>
          )}
          {filteredTxs.length > 0 && !selectMode && (
            <button onClick={() => exportCSV(filteredTxs, allMonths ? "전체_필터" : `${month}_필터`)} style={{ ...S.btnGhost, fontSize: 12, color: "var(--accent)" }}>
              CSV
            </button>
          )}
        </div>
      </div>
      <div style={{ padding: `0 ${GUTTER}px` }}>
        {filteredTxs.length === 0
          ? (
            <div style={S.empty}>
              {filterCategoryMissing ? (
                <>
                  <div>{allMonths ? "‘" + filterCategory + "’ 내역이 없어요" : "이 달에는 ‘" + filterCategory + "’ 내역이 없어요"}</div>
                  <button
                    onClick={() => setFilterCategory("all")}
                    style={{ ...S.btnSm(), marginTop: 10 }}
                  >
                    카테고리 필터 해제
                  </button>
                </>
              ) : "내역이 없습니다"}
            </div>
          )
          : <DayGroupedList
              groups={groupByDate(filteredTxs)}
              colors={catColors}
              onEdit={openEditTx}
              onDelete={deleteTx}
              todayStr={today()}
              selectable={selectMode}
              selectedIds={selectedIds}
              onToggleSelect={toggleSelected}
            />
        }
      </div>
      <div style={{ padding: `16px ${GUTTER}px` }}>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
        <button onClick={openAddTx} style={S.btn()}>
          <span style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 6 }}>
            <Icon d={Icons.plus} size={18} /> 내역 추가
          </span>
        </button>
        <button onClick={openImportOrders} style={S.btn("var(--bg-tile)", "var(--accent-strong)")}>주문 붙여넣기</button>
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
          {statsView === "month" && <MonthPicker value={month} onChange={setMonth} />}
        </div>
        <div style={S.segment}>
          {[["month", "이번 달"], ["year", "연간"]].map(([id, label]) => (
            <button key={id} onClick={() => setStatsView(id)} style={S.segmentBtn(statsView === id)}>
              {label}
            </button>
          ))}
        </div>
        {statsView === "year" ? (
          <AnnualReport
            transactions={transactions}
            year={reportYear}
            onYearChange={setReportYear}
            asOf={today()}
          />
        ) : (
        <>
        {/* [NEW] 월별 추세 차트 */}
        <div style={S.card}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
            <span style={{ ...S.cardTitle, marginBottom: 0 }}>수입/지출 추세</span>
            <div style={{ display: "flex", gap: 4 }}>
              {[3, 6, 12].map((n) => (
                <button
                  key={n}
                  onClick={() => setTrendSpan(n)}
                  style={S.btnSm(
                    trendSpan === n ? "var(--accent-soft)" : "var(--input-bg)",
                    trendSpan === n ? "var(--accent-strong)" : "var(--text-sub)",
                  )}
                >
                  {n}개월
                </button>
              ))}
            </div>
          </div>
          <TrendChart transactions={transactions} months={trendSpan} endMonth={month} />
          <div style={{ marginTop: 14, paddingTop: 14, borderTop: "1px solid var(--border-soft)" }}>
            <MonthComparison transactions={transactions} month={month} />
          </div>
        </div>
        <div className={wide ? "stats-pair" : undefined}>
        <div style={S.card}>
          <span style={S.cardTitle}>대분류별 지출 비율</span>
          {expByMainCategory.length > 0 ? <DonutChart data={expByMainCategory} /> : <div style={S.empty}>지출 내역이 없어요</div>}
        </div>
        <div style={S.card}>
          <span style={S.cardTitle}>세부카테고리별 지출 비율</span>
          {expByCategory.length > 0 ? <DonutChart data={expByCategory} /> : <div style={S.empty}>지출 내역이 없어요</div>}
        </div>
        </div>
        <div style={S.card}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span style={S.cardTitle}>카테고리별 예산 현황</span>
            <button onClick={openBudgetModal} style={S.btnSm()}>설정</button>
          </div>
          {catBudgets.length === 0
            ? <div style={S.empty}>예산을 설정해보세요</div>
            : catBudgets.map(([cat, amt]) => {
              const inCat = monthTxs.filter(t => t.type === "expense" && (t.subCategory || t.category) === cat);
              const spent = inCat.filter(t => isSpent(t, today())).reduce((sum, t) => sum + t.amount, 0);
              const catPending = inCat.filter(t => isPending(t, today())).reduce((sum, t) => sum + t.amount, 0);
              return (
                <div key={cat} style={{ marginBottom: 16 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 2 }}>
                    <CatChip name={cat} colors={catColors} />
                  </div>
                  <BudgetBar spent={spent} budget={amt} pending={catPending} />
                </div>
              );
            })
          }
        </div>
        <div style={{ padding: `0 ${GUTTER}px` }}>
          <button onClick={exportCSV} style={S.btn("var(--accent-soft)", "var(--accent-strong)")}>
            <span style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 6, color: "var(--accent)" }}>
              <Icon d={Icons.download} size={18} color="var(--accent)" /> CSV 내보내기
            </span>
          </button>
        </div>
        </>
        )}
      </>
    );
  };

  // ── Tab: Settings ──
  const renderSettings = () => (
    <>
      <div style={S.header}>
        <span style={{ fontSize: 20, fontWeight: 700 }}>설정</span>
      </div>
      <div className={wide ? "settings-grid" : undefined}>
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
              background: themeMode === "dark" ? "var(--accent)" : "var(--accent-soft)",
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
                  <span style={{ fontSize: 12, color: "var(--text-sub)" }}>{describeRule(r)}</span>
                </div>
                {r.memo && <div style={{ fontSize: 12, color: "var(--text-sub)", marginTop: 4 }}>{r.memo}</div>}
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <span style={{ fontSize: 15, fontWeight: 600, color: r.type === "income" ? "var(--income)" : "var(--expense)" }}>
                  {r.type === "income" ? "+" : "-"}{won(r.amount)}
                </span>
                <button onClick={() => openEditRec(r)} style={S.btnGhost}><Icon d={Icons.edit} size={15} /></button>
                <button onClick={() => deleteRec(r.id)} style={S.btnGhost}><Icon d={Icons.trash} size={15} /></button>
              </div>
            </div>
          ))
        }
      </div>
      <div className="span-all" style={S.card}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
          <span style={{ ...S.cardTitle, marginBottom: 0 }}>카테고리 관리</span>
          <div style={{ display: "flex", gap: 8 }}>
            <button onClick={() => {
              if (window.confirm("기본 필수 카테고리를 복구/추가할까요?")) {
                Promise.all([
                  ...DEFAULT_EXPENSE_CATEGORIES.filter((c) => !expCats.includes(c))
                    .map((c) => addCategory("expense", c, CATEGORY_COLORS[c])),
                  ...DEFAULT_INCOME_CATEGORIES.filter((c) => !incCats.includes(c))
                    .map((c) => addCategory("income", c, CATEGORY_COLORS[c])),
                ]).then(() => setToast({ message: "필수 카테고리가 추가/복구되었어요" }));
              }
            }} style={S.btnSm("var(--input-bg)", "var(--text-sub)")}>기본 복구</button>
            <button onClick={() => setShowCatModal(true)} style={S.btnSm()}>추가</button>
          </div>
        </div>
        <CategoryManager
          expCats={expCats}
          incCats={incCats}
          colors={catColors}
          settings={settings}
          onDelete={removeCategory}
          onToggleHidden={(name) =>
            updateSettings({ hiddenCategories: toggleHidden(name, settings.hiddenCategories || []) })
          }
          onSetColor={(kind, name, color) => setCategoryColor(kind, name, color)}
          onReparent={(name, main) =>
            updateSettings({
              customCategoryParents: { ...(settings.customCategoryParents || {}), [name]: main },
            })
          }
        />
      </div>
      <div style={S.card}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <span style={S.cardTitle}>예산 설정 ({month})</span>
          <button onClick={openBudgetModal} style={S.btnSm()}>설정</button>
        </div>
        {categoryEntries(monthBudget).length === 0 && !explicitTotal
          ? <div style={S.empty}>설정된 예산이 없어요</div>
          : categoryEntries(monthBudget).map(([cat, amt]) => (
            <div key={cat} style={{ display: "flex", justifyContent: "space-between", padding: "8px 0", borderBottom: "1px solid var(--border-soft)" }}>
              <CatChip name={cat} colors={catColors} />
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <span style={{ fontSize: 14, fontWeight: 600 }}>{won(amt)}</span>
                {/* [BUG FIX] deleteBudgetCat으로 중복 로직 제거 */}
                <button onClick={() => deleteBudgetCat(cat)} style={S.btnGhost}><Icon d={Icons.x} size={14} /></button>
              </div>
            </div>
          ))
        }
      </div>
      <div style={S.card}>
        <AccountManager
          accounts={accounts}
          transactions={transactions}
          asOf={today()}
          onAdd={openAddAccount}
          onEdit={openEditAccount}
          onDelete={removeAccount}
          onReconcile={openReconcile}
        />
      </div>
      <div style={S.card}>
        <span style={S.cardTitle}>백업 / 복원</span>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
          <button onClick={exportBackup} style={S.btn("var(--accent-soft)", "var(--accent-strong)")}>JSON 백업</button>
          <button onClick={() => restoreInputRef.current?.click()} style={S.btn("var(--input-bg)", "var(--text)")}>JSON 복원</button>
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
        <span style={{ ...S.cardTitle, color: "var(--expense)" }}>위험 구역</span>
        <button onClick={resetAllData} style={{ ...S.btn("rgba(226,86,77,0.10)"), color: "var(--expense)" }}>
          <span style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 6 }}>
            <Icon d={Icons.trash} size={16} color="var(--expense)" /> 거래 내역 초기화
          </span>
        </button>
      </div>
      </div>
    </>
  );

  const customExpenseCats = expCats.filter(c => !DEFAULT_EXPENSE_CATEGORIES.includes(c));
  const getSelectableExpenseCats = (main) => {
    const subs = subCategoriesFor(main, { customCategories: customExpenseCats, settings });
    // Anything still unfiled remains reachable under the catch-all rather than
    // becoming impossible to pick.
    if (main !== "일회성·예비비") return subs;
    const unfiled = customExpenseCats.filter(
      (c) => !settings.customCategoryParents?.[c] && !subs.includes(c),
    );
    return visible([...subs, ...unfiled], settings.hiddenCategories || []);
  };
  const visibleIncCats = visible(incCats, settings.hiddenCategories || []);
  const cats = fType === "expense" ? getSelectableExpenseCats(fMainCat) : visibleIncCats;
  const rCats = rType === "expense" ? getSelectableExpenseCats(rMainCat) : visibleIncCats;
  const budgetCats = getSelectableExpenseCats(budgetMainCat);

  const tabs = [
    { id: "home", icon: Icons.home, label: "홈" },
    { id: "list", icon: Icons.list, label: "내역" },
    { id: "chart", icon: Icons.chart, label: "통계" },
    { id: "settings", icon: Icons.settings, label: "설정" },
  ];
  const shellClass = ["app-shell", tablet ? "is-tablet" : "", wide ? "is-wide" : ""].filter(Boolean).join(" ");

  return (
    <div className={shellClass} style={S.root}>
      {tablet && (
        <aside className="app-sidebar">
          <div className="app-sidebar-brand">가계부</div>
          <nav className="app-sidebar-nav" aria-label="주요 화면">
            {tabs.map((n) => (
              <button
                key={n.id}
                type="button"
                className={tab === n.id ? "app-sidebar-btn is-active" : "app-sidebar-btn"}
                onClick={() => { setTab(n.id); exitSelectMode(); }}
              >
                <Icon d={n.icon} size={22} color={tab === n.id ? "var(--accent)" : "var(--text-muted)"} />
                {n.label}
              </button>
            ))}
          </nav>
          <button
            type="button"
            className="app-sidebar-add"
            onClick={() => openAddTx(tab === "home" && selectedDate ? selectedDate : today())}
          >
            내역 추가
          </button>
        </aside>
      )}

      <div className="app-main">
      {tab === "home" && renderHome()}
      {tab === "list" && renderList()}
      {tab === "chart" && renderChart()}
      {tab === "settings" && renderSettings()}
      </div>

      <nav className="app-tabbar" aria-label="주요 화면">
        {tabs.map(n => (
          <button key={n.id} onClick={() => { setTab(n.id); exitSelectMode(); }} style={S.navBtn(tab === n.id)}>
            <Icon d={n.icon} size={22} color={tab === n.id ? "var(--accent)" : "var(--text-muted)"} />
            {n.label}
          </button>
        ))}
      </nav>

      {/* [NEW] 위플 가계부 스타일 플로팅 추가 버튼 (FAB) */}
      {(tab === "home" || (tab === "list" && !selectMode)) && (
        <button
          className="app-fab"
          onClick={() => openAddTx(tab === "home" && selectedDate ? selectedDate : today())}
          aria-label="내역 추가"
          style={{
            width: 56, height: 56,
            background: "var(--accent)", borderRadius: 18, border: "none", color: "#fff",
            boxShadow: "0 6px 20px var(--accent-soft)", cursor: "pointer",
          }}
        >
          <Icon d={Icons.plus} size={28} />
        </button>
      )}

      {selectMode && selectedIds.size > 0 && (
        <BulkActionBar
          count={selectedIds.size}
          subCategoriesFor={getSelectableExpenseCats}
          onApplyCategory={applyBulkCategory}
          onDelete={deleteBulk}
          onCancel={exitSelectMode}
          busy={bulkBusy}
        />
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
              style={{ ...S.btnSm(importMode === mode.id ? "var(--accent-soft)" : "var(--input-bg)", importMode === mode.id ? "var(--accent)" : "var(--text-sub)"), flex: 1, padding: "10px 0" }}>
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
              <label style={{ ...S.btn("var(--input-bg)", "var(--text)"), color: "var(--text)", textAlign: "center", cursor: "pointer" }}>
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
                  ["merchant", "상호"],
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
                {importMode === "csv" && <input aria-label="가져올 상호" placeholder="상호" maxLength={120} style={{ ...S.input, marginBottom: 8 }} value={item.merchant || ""} onChange={e => updateImportItem(item.id, { merchant: e.target.value })} />}
                <input style={{ ...S.input, marginBottom: 8 }} value={item.memo || item.store || ""} onChange={e => updateImportItem(item.id, { memo: e.target.value, store: e.target.value })} />
                {importMode === "orders" && <input style={{ ...S.input, marginBottom: 8 }} value={item.menu || ""} onChange={e => updateImportItem(item.id, { menu: e.target.value, memo: `${item.store || ""} / ${e.target.value}` })} />}
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginBottom: 8 }}>
                  <input style={S.dateInput()} type="date" value={item.date} onChange={e => updateImportItem(item.id, { date: e.target.value })} />
                  <AmountInput style={S.input} value={String(item.amount)} onChange={v => updateImportItem(item.id, { amount: Number(v) || 0 })} />
                </div>
                {item.type === "income" ? (
                  <select style={S.select} value={item.subCategory} onChange={e => updateImportItem(item.id, { mainCategory: "수입", subCategory: e.target.value, category: e.target.value })}>
                    {visibleIncCats.map(c => <option key={c} value={c} style={{ color: "#000" }}>{c}</option>)}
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
        {editTx?.recurringId && (
          <p style={{ margin: "0 0 14px", fontSize: 14, color: "var(--text-sub)" }}>
            {Number((editTx.recurringDate || editTx.date).slice(5, 7))}월의 이 내역만 수정해요. 이후 고정비는 기존 설정을 따릅니다.
          </p>
        )}
        {!editTx && (
          <div style={{ ...S.segment, margin: "0 0 18px", boxShadow: "none", background: "var(--input-bg)" }}>
            {[["quick", "빠른 입력"], ["manual", "직접 입력"]].map(([id, label]) => (
              <button key={id} onClick={() => setTxMode(id)} style={S.segmentBtn(txMode === id)}>
                {label}
              </button>
            ))}
          </div>
        )}

        {!editTx && txMode === "quick" ? (
          <>
            <div style={{ fontSize: 14, color: "var(--text-sub)", marginBottom: 10 }}>
              한 줄에 하나씩, 말하듯이 적으면 알아서 분류해요.
            </div>

            {/* Built from what has actually been recorded, so it is this
                person's habits rather than a guess at them. */}
            {frequent.length > 0 && (
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 12 }}>
                {frequent.map((entry) => (
                  <button
                    key={entry.key}
                    onClick={() => appendQuickLine(entry)}
                    style={{
                      ...S.btnSm("var(--bg-tile)", "var(--text)"),
                      display: "flex", alignItems: "center", gap: 6,
                      border: "1px solid var(--border-soft)",
                    }}
                  >
                    <span>{entry.memo}</span>
                    <span style={{ color: "var(--text-muted)", fontWeight: 500 }}>{won(entry.amount)}</span>
                  </button>
                ))}
              </div>
            )}
            <textarea
              style={{ ...S.input, minHeight: 110, resize: "vertical", lineHeight: 1.6 }}
              placeholder={"점심 12000\n스타벅스 4500원"}
              value={quickText}
              onChange={(e) => setQuickText(e.target.value)}
            />

            {quickItems.length > 0 && (
              <div style={{ marginTop: 14 }}>
                {quickItems.map((item) => {
                  if (!item.valid) {
                    return (
                      <div key={item.id} style={{ ...S.row, background: "rgba(226,86,77,0.08)" }}>
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ fontSize: 14, color: "var(--text)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                            {item.raw}
                          </div>
                          <div style={{ fontSize: 12, color: "var(--expense)", marginTop: 2 }}>{item.reason}</div>
                        </div>
                      </div>
                    );
                  }
                  const shown = applyQuickOverride(item);
                  const tone = getCategoryColor(shown.subCategory, catColors);
                  return (
                    <div key={item.id} style={{ ...S.row, flexWrap: "wrap" }}>
                      <div style={S.rowIcon(tone + "24")}>
                        <span style={{ fontSize: 14, fontWeight: 800, color: tone }}>
                          {String(shown.subCategory || "?").slice(0, 1)}
                        </span>
                      </div>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: 15, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                          {shown.memo}
                        </div>
                        <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 2 }}>
                          {shown.date.slice(5)} · {shown.subCategory}
                        </div>
                      </div>
                      <div style={{
                        fontSize: 15, fontWeight: 700, whiteSpace: "nowrap", flexShrink: 0,
                        color: shown.type === "income" ? "var(--income)" : "var(--text)",
                      }}>
                        {shown.type === "income" ? "+" : "−"}{won(shown.amount)}
                      </div>
                      {shown.type === "expense" && (
                        <div style={{ flexBasis: "100%" }}>
                        <select
                          style={{
                            ...S.select, marginTop: 8, fontSize: 13, padding: "8px 30px 8px 12px",
                            background: "var(--bg-surface)", border: "1px solid var(--border-soft)",
                            borderRadius: 999, width: "auto", maxWidth: "100%",
                            color: "var(--text-sub)", fontWeight: 600, cursor: "pointer",
                            backgroundImage:
                              "url(\"data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 24 24' fill='none' stroke='%236b7f86' stroke-width='3' stroke-linecap='round'><path d='M6 9l6 6 6-6'/></svg>\")",
                            backgroundRepeat: "no-repeat",
                            backgroundPosition: "right 11px center",
                          }}
                          value={shown.subCategory}
                          onChange={(e) => setQuickOverrides((prev) => ({ ...prev, [item.raw]: e.target.value }))}
                        >
                          {EXPENSE_MAIN_CATEGORIES.flatMap((main) => getExpenseSubCategories(main)).map((c) => (
                            <option key={c} value={c} style={{ color: "#000" }}>{c}</option>
                          ))}
                        </select>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            <button
              onClick={saveQuickEntries}
              disabled={!quickValidCount || isSavingQuick}
              style={{
                ...S.btn(), marginTop: 14,
                opacity: !quickValidCount || isSavingQuick ? 0.5 : 1,
                cursor: !quickValidCount ? "not-allowed" : "pointer",
              }}
            >
              {isSavingQuick ? "저장 중..." : quickValidCount ? `${quickValidCount}건 저장` : "저장"}
            </button>
          </>
        ) : (
        <>
        <div style={{ display: "flex", gap: 8, marginBottom: 16 }}>
          {["expense", "income"].map(t => (
            <button key={t} onClick={() => { setFType(t); setFMainCat(t === "expense" ? DEFAULT_EXPENSE_MAIN : DEFAULT_EXPENSE_MAIN); setFCat(""); }} disabled={isSubmittingTx}
              style={{ ...S.typeToggle(fType === t, t), opacity: isSubmittingTx ? 0.6 : 1, cursor: isSubmittingTx ? "not-allowed" : "pointer" }}>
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
        {activeAccounts(accounts).length > 0 && (
          <Field label="결제수단">
            <select style={S.select} value={fAccount} onChange={e => setFAccount(e.target.value)} disabled={isSubmittingTx}>
              <option value="" style={{ color: "#000" }}>미지정</option>
              {activeAccounts(accounts).map(a => (
                <option key={a.id} value={a.id} style={{ color: "#000" }}>{a.name}</option>
              ))}
            </select>
          </Field>
        )}
        <Field label="메모">
          <input style={S.input} maxLength={500} placeholder="콩나물, 두부, 계란 (선택)" value={fMemo} onChange={e => setFMemo(e.target.value)} disabled={isSubmittingTx} />
        </Field>
        <Field label="상호">
          <input style={S.input} aria-label="상호" maxLength={120} placeholder="GS더프레쉬 (선택)" value={fMerchant} onChange={e => setFMerchant(e.target.value)} disabled={isSubmittingTx} />
        </Field>
        {editTx && (
          <ReceiptField
            receiptPath={transactions.find(t => t.id === editTx.id)?.receiptPath || null}
            onAttach={(file) => attachReceipt(editTx.id, file)}
            onRemove={() => removeReceipt(editTx.id)}
            getUrl={receiptUrl}
          />
        )}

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
              style={{ ...S.btn("var(--input-bg)", "var(--text)"), color: "var(--text)", opacity: isSubmittingTx ? 0.7 : 1, cursor: isSubmittingTx ? "not-allowed" : "pointer" }}
            >
              {isSubmittingTx ? "저장 중..." : "계속입력"}
            </button>
          </div>
        )}
        </>
        )}
      </Modal>

      {/* ── Recurring Modal ── */}
      <Modal open={showRecModal} onClose={() => setShowRecModal(false)} title={editRec ? "고정비 수정" : "고정비 등록"}>
        <div style={{ display: "flex", gap: 8, marginBottom: 16 }}>
          {["expense", "income"].map(t => (
            <button key={t} onClick={() => { setRType(t); setRMainCat(t === "expense" ? DEFAULT_EXPENSE_MAIN : DEFAULT_EXPENSE_MAIN); setRCat(""); }}
              style={S.typeToggle(rType === t, t)}>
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
        <Field label="반복 주기">
          <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 6 }}>
            {PERIODS.map((p) => (
              <button
                key={p}
                onClick={() => setRPeriod(p)}
                style={S.btnSm(
                  rPeriod === p ? "var(--accent-soft)" : "var(--input-bg)",
                  rPeriod === p ? "var(--accent-strong)" : "var(--text-sub)",
                )}
              >
                {PERIOD_LABELS[p]}
              </button>
            ))}
          </div>
        </Field>

        {(rPeriod === "weekly" || rPeriod === "biweekly") && (
          <Field label="무슨 요일">
            <select style={S.select} value={rWeekday} onChange={e => setRWeekday(e.target.value)}>
              {WEEKDAY_LABELS.map((label, i) => (
                <option key={i} value={i} style={{ color: "#000" }}>{label}요일</option>
              ))}
            </select>
          </Field>
        )}

        {rPeriod === "yearly" && (
          <Field label="몇 월">
            <select style={S.select} value={rMonth} onChange={e => setRMonth(e.target.value)}>
              {Array.from({ length: 12 }, (_, i) => (
                <option key={i + 1} value={i + 1} style={{ color: "#000" }}>{i + 1}월</option>
              ))}
            </select>
          </Field>
        )}

        {(rPeriod === "monthly" || rPeriod === "yearly") && (
          <Field label="며칠">
            <select style={S.select} value={rDay} onChange={e => setRDay(e.target.value)}>
              {Array.from({ length: 31 }, (_, i) => (
                <option key={i + 1} value={i + 1} style={{ color: "#000" }}>{i + 1}일</option>
              ))}
            </select>
          </Field>
        )}

        <div style={{ fontSize: 13, color: "var(--text-sub)", marginBottom: 16, marginTop: -4 }}>
          {describeRule({
            period: rPeriod,
            day: parseInt(rDay),
            weekday: parseInt(rWeekday),
            month: parseInt(rMonth),
          })}
          {rPeriod === "monthly" && parseInt(rDay) > 28 && (
            <span style={{ color: "var(--text-muted)" }}> · 짧은 달에는 말일에 잡혀요</span>
          )}
        </div>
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
        <button onClick={submitRec} style={S.btn()}>{editRec ? "수정" : "등록"}</button>
      </Modal>

      <Modal open={showAccountModal} onClose={() => setShowAccountModal(false)} title={accountDraft.id ? "계좌 수정" : "계좌 추가"}>
        <AccountForm
          draft={accountDraft}
          onChange={setAccountDraft}
          onSubmit={submitAccount}
          submitting={accountBusy}
        />
      </Modal>

      <Modal open={showReconcileModal} onClose={() => setShowReconcileModal(false)} title="잔액 맞추기">
        <ReconcileForm
          account={reconcileTarget}
          balance={reconcileBalance}
          asOf={reconcileDate}
          onDateChange={setReconcileDate}
          onSubmit={submitReconcile}
          submitting={accountBusy}
        >
          <AmountInput style={S.input} value={reconcileBalance} onChange={setReconcileBalance} />
        </ReconcileForm>
      </Modal>

      {/* ── Category Modal ── */}
      <Modal open={showCatModal} onClose={() => setShowCatModal(false)} title="카테고리 추가">
        <div style={{ display: "flex", gap: 8, marginBottom: 16 }}>
          {["expense", "income"].map(t => (
            <button key={t} onClick={() => setNewCatType(t)}
              style={S.typeToggle(newCatType === t, t)}>
              {t === "expense" ? "지출" : "수입"}
            </button>
          ))}
        </div>
        <Field label="카테고리 이름">
          <input style={S.input} placeholder="새 카테고리" value={newCatName} onChange={e => setNewCatName(e.target.value)} />
        </Field>
        {newCatType === "expense" && (
          <Field label="어느 대분류에 넣을까요">
            <select style={S.select} value={newCatParent} onChange={e => setNewCatParent(e.target.value)}>
              {EXPENSE_MAIN_CATEGORIES.map(c => <option key={c} value={c} style={{ color: "#000" }}>{c}</option>)}
            </select>
          </Field>
        )}
        <Field label="색상">
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            {["#FF6B6B", "#4ECDC4", "#45B7D1", "#F7DC6F", "#BB8FCE", "#E59866", "#82E0AA", "#F1948A", "#6C9CFF", "#B47AFF"].map(c => (
              <button key={c} onClick={() => setNewCatColor(c)}
                style={{ width: 32, height: 32, borderRadius: 8, background: c, border: newCatColor === c ? "3px solid #fff" : "3px solid transparent", cursor: "pointer" }} />
            ))}
          </div>
        </Field>
        <button onClick={submitCategory} style={S.btn()}>추가</button>
      </Modal>

      {/* ── Budget Modal ── */}
      <Modal open={showBudgetModal} onClose={() => setShowBudgetModal(false)} title={`예산 설정 (${month})`}>
        {/* One number is enough to start. Category limits stay optional and
            only override the total once they exist. */}
        <div style={{ background: "var(--bg-tile)", borderRadius: "var(--radius-tile)", padding: 16, marginBottom: 18 }}>
          <Field label="이번 달 총 예산">
            <div style={{ display: "flex", gap: 8 }}>
              <AmountInput
                style={{ ...S.input, background: "var(--bg-surface)" }}
                value={totalBudgetAmt}
                onChange={setTotalBudgetAmt}
              />
              <button
                onClick={async () => {
                  await setTotalBudget(month, parseInt(totalBudgetAmt) || 0);
                  setToast({ message: parseInt(totalBudgetAmt) > 0 ? "총 예산을 설정했어요." : "총 예산을 지웠어요." });
                }}
                style={{ ...S.btn(), width: "auto", padding: "0 20px", flexShrink: 0 }}
              >
                저장
              </button>
            </div>
          </Field>
          {explicitTotal > 0 && (
            <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: -6, marginBottom: 12 }}>
              지금 총 예산 {won(explicitTotal)} · 아래 카테고리 예산은 참고용으로만 표시돼요
            </div>
          )}
          <label style={{ display: "flex", alignItems: "center", gap: 10, cursor: "pointer" }}>
            <input
              type="checkbox"
              checked={Boolean(settings.carryOverBudget)}
              onChange={(e) => updateSettings({ carryOverBudget: e.target.checked })}
            />
            <span style={{ fontSize: 14, color: "var(--text)" }}>
              매달 같은 예산 이어서 쓰기
              <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 2 }}>
                예산이 비어 있는 새 달에만 지난 예산을 복사해요
              </div>
            </span>
          </label>
        </div>

        <div style={{ ...S.cardTitle, fontSize: 14 }}>카테고리별 예산 (선택)</div>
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
        {categoryEntries(monthBudget).length > 0 && (
          <div style={{ marginTop: 20 }}>
            <div style={{ fontSize: 13, color: "var(--text-sub)", marginBottom: 8 }}>설정된 예산</div>
            {categoryEntries(monthBudget).map(([cat, amt]) => (
              <div key={cat} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "8px 0" }}>
                <CatChip name={cat} colors={catColors} />
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <span style={{ fontWeight: 600 }}>{won(amt)}</span>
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
