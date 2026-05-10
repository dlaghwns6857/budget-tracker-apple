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
- Supabase 저장 실패 시 localStorage 백업 저장

<p align="right">(<a href="#readme-top">맨 위로</a>)</p>

## 기술 스택

- React 18
- Vite 5
- Supabase JS
- Supabase PostgreSQL
- Vercel
- GitHub Actions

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

현재 앱은 Supabase의 정규 테이블을 우선 사용하고, 기존 `budget_store` key-value 데이터는 1회 마이그레이션 source 및 fallback 저장소로 남깁니다.

```text
transactions
recurring_transactions
categories
budgets
app_metadata

legacy fallback:
budget_store
├─ transactions
├─ recurring
├─ expense-cats
├─ income-cats
├─ budgets
└─ cat-colors
```

첫 실행 시 기존 `budget_store`의 JSON 데이터를 새 테이블로 복사합니다. 새 테이블이 아직 없거나 원격 저장에 실패하면 `budget_store`와 localStorage를 fallback 저장소로 사용합니다. 원격 저장이 성공해도 최신 데이터를 localStorage에 함께 백업합니다.

<p align="right">(<a href="#readme-top">맨 위로</a>)</p>

## 운영 방식

### CI

`.github/workflows/ci.yml`

- PR 또는 `main` push 시 실행
- 클라이언트 환경변수 검사
- Vite 빌드 검증

### Supabase Migration Sync

`.github/workflows/deploy.yml`

- `main` push 또는 수동 실행 시 동작
- Supabase CLI로 migration 반영

### 배포

- 프론트엔드는 Vercel Git integration으로 배포합니다.
- DB migration은 GitHub Actions에서 관리합니다.

<p align="right">(<a href="#readme-top">맨 위로</a>)</p>

## 로드맵

- [x] 다크모드 달력 가독성 개선
- [x] iOS 날짜 입력 크기 조정
- [x] Supabase 저장 실패 시 로컬 백업 fallback
- [x] 필터 결과 CSV 내보내기
- [ ] 카드사 CSV 가져오기
- [ ] 자동 카테고리 분류 규칙
- [ ] 백업/복원 JSON
- [ ] 데이터 테이블 정규화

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
