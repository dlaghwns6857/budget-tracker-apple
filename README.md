<a id="readme-top"></a>

<div align="center">

# 가계부

React, Vite, Supabase로 만든 개인용 모바일 가계부입니다.

[![React][React.js]][React-url]
[![Vite][Vite]][Vite-url]
[![Supabase][Supabase]][Supabase-url]
[![Vercel][Vercel]][Vercel-url]

수입과 지출을 빠르게 기록하고, 월별 예산과 고정비를 한 화면에서 관리합니다.

</div>

## 목차

iPhone 토스 거래 스크린샷 자동 등록: [서버 설정·단축어 제작 안내](docs/ios-shortcut.md)

- [프로젝트 소개](#프로젝트-소개)
- [주요 기능](#주요-기능)
- [기술 스택](#기술-스택)
- [시작하기](#시작하기)
- [환경변수](#환경변수)
- [사용 방법](#사용-방법)
- [데이터 구조](#데이터-구조)
- [운영 방식](#운영-방식)
- [로드맵](#로드맵)

## 프로젝트 소개

이 저장소는 개인 지출 관리를 위해 만든 가계부 웹앱입니다. 모바일 화면에서 반복적으로 쓰기 편하도록 내역 추가, 달력 보기, 고정비 관리, 예산 관리, CSV 내보내기를 한 앱 안에 모았습니다.

최근 개선으로 다크모드 가독성, iOS 날짜 입력 크기, Supabase 저장 실패 시 로컬 백업 fallback도 보강했습니다.

<p align="right">(<a href="#readme-top">맨 위로</a>)</p>

## 주요 기능

- 수입/지출 내역 추가, 수정, 삭제
- 달력 기반 일별 내역 확인
- 선택 날짜 기준 빠른 내역 추가
- 월별 수입, 지출, 잔액 요약
- 고정비 등록 및 이번 달 자동 반영
- 카테고리별 지출 통계와 도넛 차트
- 월별 예산 설정 및 전월 예산 복사
- 검색, 카테고리, 반복 여부, 날짜, 금액 범위 필터
- 월 전체 또는 필터 결과 CSV 내보내기
- 라이트/다크 모드
- 아이폰·아이패드 홈 화면에 설치 가능한 PWA (오프라인 실행, 앱 아이콘, 기기별 레이아웃)
- 오프라인/네트워크 실패 시 변경분을 큐에 담아 두고 연결되면 자동 재전송
- 여러 기기 간 실시간 동기화 (Supabase Realtime)
- JSON 백업 / 병합 복원

<p align="right">(<a href="#readme-top">맨 위로</a>)</p>

## 기술 스택

- React 18
- Vite 5 + vite-plugin-pwa
- Supabase JS (PostgreSQL, Realtime, Auth)
- Vercel
- GitHub Actions
- Vitest + Testing Library, ESLint 9

<p align="right">(<a href="#readme-top">맨 위로</a>)</p>

## 시작하기

### 사전 준비

- Node.js 20 이상
- npm 10 이상 권장
- Supabase 프로젝트

### 설치

1. 저장소를 클론합니다.

```bash
git clone https://github.com/dlaghwns6857/budget-tracker.git
cd budget-tracker
```

2. 의존성을 설치합니다.

```bash
npm install
```

3. 환경변수 파일을 준비합니다.

```bash
cp .env.example .env.local
```

4. 개발 서버를 실행합니다.

```bash
npm run dev
```

<p align="right">(<a href="#readme-top">맨 위로</a>)</p>

## 환경변수

로컬 개발에는 `.env.local`이 필요합니다.

```bash
VITE_SUPABASE_URL=https://your-project-ref.supabase.co
VITE_SUPABASE_ANON_KEY=your-public-anon-or-publishable-key
```

> 보안 주의: `sb_secret_*` 형태의 secret key는 브라우저/Vite 환경변수에 넣지 마세요. 이미 노출된 secret key는 Supabase 대시보드에서 삭제하거나 rotate해야 합니다. 이 앱은 로그인/Auth를 넣지 않는 개인용 비공개 배포를 전제로 하므로, 공개 배포나 다중 사용자 서비스에는 적합하지 않습니다.

GitHub Actions에서 Supabase migration을 반영하려면 저장소 Secrets에 아래 값이 필요합니다.

```text
SUPABASE_PROJECT_ID
SUPABASE_DB_PASSWORD
SUPABASE_ACCESS_TOKEN
```

Vercel 배포 환경에는 아래 값을 등록합니다.

```text
VITE_SUPABASE_URL
VITE_SUPABASE_ANON_KEY
```

<p align="right">(<a href="#readme-top">맨 위로</a>)</p>

## 사용 방법

### 홈

- 현재 월의 수입, 지출, 잔액을 확인합니다.
- 달력에서 날짜를 누르면 해당 날짜의 내역만 볼 수 있습니다.
- `내역 추가` 또는 플로팅 버튼으로 새 거래를 입력합니다.

### 내역

- 검색어, 카테고리, 반복 여부, 날짜 범위, 금액 범위로 필터링합니다.
- 필터 결과가 있으면 `CSV` 버튼으로 해당 결과만 내보낼 수 있습니다.

### 통계

- 6개월 수입/지출 추세를 확인합니다.
- 카테고리별 지출 비율과 예산 사용 현황을 확인합니다.

### 설정

- 라이트/다크 모드를 전환합니다.
- 고정비, 카테고리, 월별 예산을 관리합니다.
- 거래 내역 초기화를 실행할 수 있습니다.

<p align="right">(<a href="#readme-top">맨 위로</a>)</p>

## 데이터 구조

```text
transactions
recurring_transactions
categories
budgets
app_metadata
```

쓰기는 **행 단위**입니다. 거래 한 건을 추가하면 한 행만 전송됩니다. 예전에는 변경이 있을 때마다 테이블 전체를 다시 보냈는데, 그러면 두 기기에서 같은 날을 편집할 때 서로가 방금 쓴 행을 지웠습니다.

읽기는 PostgREST의 1000행 응답 제한을 넘어 끝까지 페이지를 넘깁니다. 예전에는 첫 1000행만 읽고 그걸 전체로 취급해서, 그 이후 행이 앱에서도 백업에서도 보이지 않았습니다.

localStorage는 **캐시와 미전송 큐**로만 씁니다. 서버가 마지막으로 알려준 내용의 사본과, 아직 보내지 못한 쓰기를 담아둘 뿐이며, 캐시를 근거로 서버에 되쓰지 않습니다.

`budget_store`는 정규 테이블 이전의 key-value 저장소입니다. 코드는 더 이상 읽지도 쓰지도 않지만, 마지막 사본이라 테이블은 남겨두었습니다. 삭제 절차는 `supabase/pending/02_drop_legacy_budget_store.sql`에 있습니다.

## 보안 상태

> **이 앱의 데이터베이스는 아직 잠겨 있지 않습니다.**
>
> 현재 RLS 정책은 anon 역할에 전체 read/write/delete를 허용합니다. anon 키는 배포된 번들에 들어 있으므로, 배포 URL을 아는 사람은 누구나 가계부 전체를 조회·수정·삭제할 수 있습니다.
>
> 잠금에 필요한 SQL과 로그인 화면은 이미 이 저장소에 있지만, 적용은 수동입니다. 순서와 롤백 방법은 [`supabase/pending/README.md`](supabase/pending/README.md)를 보세요. 이 Supabase 프로젝트를 다른 앱들이 함께 쓰고 있어서 anon 키 rotate에 부작용이 있다는 점도 거기에 적혀 있습니다.

## 아이폰·아이패드에 설치하기

Safari로 배포 URL을 열고 공유 → **홈 화면에 추가**를 누르면 됩니다. 아이폰 16과 아이패드(M2) 모두 같은 방법으로 설치합니다. 앱 아이콘이 붙고 주소창 없이 전체화면으로 뜨며, 네트워크가 없어도 마지막으로 본 내역이 보입니다.

- 아이폰 16: 다이나믹 아일랜드와 홈 인디케이터를 피해 한 손 입력에 맞춘 하단 탭과 추가 버튼을 씁니다.
- 아이패드: 세로에서는 사이드바와 넓은 달력을, 가로와 13형에서는 요약·달력과 내역을 나란히 둡니다. 화면을 돌려도 레이아웃이 다시 맞춰집니다.

App Store 심사나 Apple 개발자 계정($99/년)은 필요 없습니다. 홈 위젯이나 Face ID 잠금이 필요해지면 그때 Capacitor로 감싸면 되고, 그건 Mac이 있어야 합니다.

<p align="right">(<a href="#readme-top">맨 위로</a>)</p>

## 운영 방식

### CI

`.github/workflows/ci.yml`

- PR 또는 `main` push 시 실행
- 클라이언트 환경변수 검사
- ESLint
- Vitest
- Vite 빌드 검증

### Supabase Migration Sync

`.github/workflows/deploy.yml`

- `main` push 또는 수동 실행 시 동작
- Supabase CLI로 `supabase/migrations/`의 migration 반영
- `supabase/pending/`은 **읽지 않습니다** — 사람이 순서를 지켜야 하는 변경이라 일부러 분리해 두었습니다

### 배포

- 프론트엔드는 Vercel Git integration으로 배포합니다.
- DB migration은 GitHub Actions에서 관리합니다.

<p align="right">(<a href="#readme-top">맨 위로</a>)</p>

## 로드맵

- [x] 다크모드 달력 가독성 개선
- [x] iOS 날짜 입력 크기 조정
- [x] Supabase 저장 실패 시 로컬 백업 fallback
- [x] 필터 결과 CSV 내보내기
- [x] 카드사 CSV 가져오기
- [x] 자동 카테고리 분류 규칙
- [x] 백업/복원 JSON
- [x] 데이터 테이블 정규화
- [x] 행 단위 저장으로 기기 간 덮어쓰기 방지
- [x] PWA (홈 화면 설치, 오프라인)
- [x] Realtime 동기화
- [ ] RLS 잠금 적용 (`supabase/pending/` 참고)
- [ ] 컴포넌트 단위 테스트 확대

<p align="right">(<a href="#readme-top">맨 위로</a>)</p>

## 참고

README 구성은 [Best-README-Template](https://github.com/othneildrew/Best-README-Template)의 섹션 흐름을 참고했습니다.

[React.js]: https://img.shields.io/badge/React-20232A?style=for-the-badge&logo=react&logoColor=61DAFB
[React-url]: https://reactjs.org/
[Vite]: https://img.shields.io/badge/Vite-646CFF?style=for-the-badge&logo=vite&logoColor=white
[Vite-url]: https://vitejs.dev/
[Supabase]: https://img.shields.io/badge/Supabase-3FCF8E?style=for-the-badge&logo=supabase&logoColor=white
[Supabase-url]: https://supabase.com/
[Vercel]: https://img.shields.io/badge/Vercel-000000?style=for-the-badge&logo=vercel&logoColor=white
[Vercel-url]: https://vercel.com/
