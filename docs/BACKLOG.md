# 백로그

앞으로 할 일 목록. 세션마다 이 파일을 가리키면 컨텍스트를 다시 설명하지 않아도 됩니다.

작성 시점: 2026-08-02 (PR #13 머지 직전 기준)

---

## 작업 전에 반드시 알아야 할 것

이 세 가지를 모르면 사고가 납니다.

### 1. Supabase 프로젝트는 다른 앱들과 공유 중

프로젝트 `agswuqrreubaodrawntn` 하나를 최소 세 앱이 씁니다.

| 앱 | 테이블 |
|---|---|
| 가계부 | `transactions`, `recurring_transactions`, `categories`, `budgets`, `app_metadata`, `budget_store` |
| 뉴스 요약 | `news_summaries`, `news_crawl_runs`, `ai_usage_events` |
| 메이플 캠프 | `maple_camp_leaderboard` |

- **anon 키를 rotate하면 나머지 두 앱이 같이 멈춥니다.**
- 이 프로젝트는 **익명 로그인이 켜져 있습니다** (`auth.users`가 전부 `is_anonymous`). 그래서 RLS를 `to authenticated`로만 걸면 보호가 안 됩니다 — 누구나 익명 로그인으로 그 역할을 얻습니다.
- `supabase/migrations/`의 파일명은 **14자리 타임스탬프**여야 합니다. CLI가 파일명 순서와 원격 버전 순서를 대조하는데, 8자리와 14자리가 섞이면 정렬이 어긋나 배포가 멈춥니다 (실제로 한 번 발생).
- 마이그레이션은 **파일만 작성**합니다. DB에 직접 적용하지 마세요 — `main` 머지 시 GitHub Actions가 적용합니다.
- `supabase/pending/`은 RLS 잠금 대기용입니다. 적용 순서가 있으니 건드리지 마세요 → [`supabase/pending/README.md`](../supabase/pending/README.md)

### 2. 쓰기는 반드시 행 단위

모든 저장은 [`src/lib/repository.js`](../src/lib/repository.js)를 거칩니다. 테이블 전체를 다시 쓰는 코드로 되돌리지 마세요 — 두 기기가 서로의 행을 지우던 원인이었습니다. 읽기도 PostgREST의 1000행 제한을 넘어 페이지를 넘겨야 합니다.

### 3. 지출 합산은 `isSpent` / `isPending`

[`src/lib/categories.js`](../src/lib/categories.js)에 있습니다. 이번 달 고정비는 월초에 전부 행으로 생성되므로, `isActualExpense`만 쓰면 **아직 나가지도 않은 돈이 지출에 섞입니다.** 새로 합계를 계산하는 코드는 반드시 이 둘을 쓰세요.

---

## 기능 추가

### 1. 반복 주기 확장 (주간 · 연간 · 격주) — 우선순위 최상

지금은 **매월 N일**만 됩니다. 교통비(주간), 보험료·자동차세(연간)를 담을 수 없습니다.

- 스키마: `recurring_transactions`에 `period text default 'monthly'`, `schedule jsonb` 추가. 마이그레이션 파일 작성.
- 코드: [`useBudgetData.js`](../src/hooks/useBudgetData.js)의 materialization effect에서 주기별로 날짜를 전개, [`mappers.js`](../src/lib/mappers.js), 고정비 모달 폼.
- "나갈 예정" 카드는 이미 실제 행에서 읽으므로 자동으로 따라옵니다.
- 난이도: 중상.

### 2. 일괄 편집

여러 건 선택 → 카테고리 일괄 변경 / 삭제. CSV로 수십 건 가져온 뒤 오분류 정리에 사실상 필수.

- 훅에 `updateTransactions(list)` 추가 (`repository.transactions.saveMany`는 이미 있음).
- 내역 탭에 선택 모드 + 하단 액션 바.
- 난이도: 중.

### 3. 통계 탭 마감

- `3개월 / 6개월 / 12개월` 세그먼트 (지금 6개월 하드코딩, `TrendChart`)
- "지난달보다 ₩XX 덜 썼어요" 전월 대비 한 줄 — 데이터는 이미 있고 계산만 필요
- 추세 차트가 아직 옛 스타일. 새 디자인 언어로.
- 주의: 전월 대비는 `isSpent` 기준으로 계산해야 합니다. 예정 지출이 섞이면 비교가 왜곡됩니다.
- 난이도: 하~중.

### 4. 자주 쓰는 항목 칩

빠른 입력 위에 자주 쓴 항목("아메리카노 ₩4,500") 4~5개를 칩으로. 탭하면 그 줄이 textarea에 들어갑니다. `transactions`에서 memo+amount 빈도 집계.

난이도: 하. 체감 효과 큼.

### 5. PWA 홈 화면 바로가기

[`vite.config.js`](../vite.config.js)의 VitePWA manifest에 `shortcuts` 추가 → 아이폰 홈 아이콘 길게 눌러 "지출 추가" 바로 진입. 앱에서 `?action=add`를 읽어 빠른 입력 모달을 자동으로 엽니다.

난이도: 하 (30분).

### 6. 카테고리 색 변경 UI

`setCategoryColor`는 훅에 있고 **색 자동 채움 effect에서 이미 쓰이고 있습니다**. 없는 것은 *사용자가 나중에 색을 바꾸는 UI*입니다. [`CategoryManager.jsx`](../src/components/CategoryManager.jsx)의 색 점을 눌러 팔레트 팝오버를 띄우면 됩니다.

난이도: 하.

### 7. 알림 (예산 80% 초과, 고정비 D-1)

iOS 16.4+ PWA는 웹 푸시가 됩니다. 다만 **Supabase Edge Function + cron + 구독 저장 테이블**이 필요합니다 — 이 목록에서 유일하게 서버 작업이 있습니다.

난이도: 상.

### 8. 대형 (별도 설계 필요)

프롬프트 한 줄로 시키지 말 것:

- 계좌·자산별 잔액 추적 (스키마 대변경)
- 영수증 사진 첨부 (Supabase Storage)
- 연간 리포트

---

## 수정해야 할 것

| # | 내용 | 위치 · 방향 |
|---|---|---|
| 1 | 검색이 대소문자를 구분해 "Netflix"로 "netflix"를 못 찾음 | `BudgetTracker.jsx` `filteredTxs` — 양쪽 `toLowerCase()` |
| 2 | 검색·필터가 현재 월에만 적용 | "전체 기간" 토글. `monthTxs` 대신 `transactions` 기준으로 분기 |
| 3 | 카테고리 필터가 달을 바꾸면 사라짐 — 결과 0건인데 이유가 안 보임 | 필터를 유지하고 "필터: X · 0건" + 해제 버튼 표시 |
| 4 | CSV/주문 중복 감지가 `날짜\|금액\|메모` 완전 일치 — 메모 한 글자만 달라도 중복 등록 | `saveImportedOrders` — 메모 정규화(공백 압축) 후 날짜+금액 우선 비교 |
| 5 | **백업 JSON에 설정이 빠짐** — 숨긴 카테고리·커스텀 대분류·이월 토글이 백업/복원되지 않음 | [`backup.js`](../src/backup.js) payload에 `settings` 추가 + 복원 경로. 설정 기능을 새로 만들면서 생긴 구멍 |
| 6 | 빠른 입력의 수입이 존재하지 않는 카테고리를 만듦 — "보너스 50만" → `보너스`라는 없는 수입 카테고리 | [`quickEntry.js`](../src/lib/quickEntry.js) — `incCats`에 없으면 `기타수입`으로 |
| 7 | 달력·일별 합계만 `12,345` 표기 (나머지는 `₩12,345`), 토요일 색 `#4A90E2` 하드코딩 | Calendar 컴포넌트 — `won()`과 CSS 변수로 |
| 8 | 모달 폼이 옛 스타일 — 직접 입력·고정비·카테고리 추가·가져오기 | [`theme.js`](../src/lib/theme.js) 토큰으로 통일 |
| 9 | **훅 테스트 0개** — 78개가 전부 순수 함수. 고정비 재생성·오프라인 큐 같은 버그는 훅 테스트라야 잡힘 | Testing Library는 이미 설치됨. `useBudgetData`의 materialization과 롤백 경로부터 |

---

## 아직 적용되지 않은 것

**RLS 잠금.** 현재 정책은 anon에 전체 read/write/delete를 허용하고, anon 키는 배포 번들에 들어 있습니다. SQL과 로그인 화면은 준비돼 있지만 적용은 수동입니다 — 계정 생성 → uid 백필 → 정책 교체 → `VITE_REQUIRE_AUTH=true` 순서를 지켜야 하고, 중간에 멈추면 앱이 빈 화면이 됩니다.

→ [`supabase/pending/README.md`](../supabase/pending/README.md)
