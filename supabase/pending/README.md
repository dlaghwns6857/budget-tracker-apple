# 적용 대기 중인 마이그레이션

이 폴더의 SQL은 **자동으로 적용되지 않습니다.** `supabase/migrations/`가 아니라 여기에 있는 이유가 그것입니다 — `deploy.yml`의 `supabase db push`는 `migrations/`만 읽습니다.

여기 있는 것들은 되돌리기 어렵거나, 적용 순서를 사람이 지켜야 합니다.

---

## 지금 데이터베이스 상태 (2026-08-01 기준)

이 Supabase 프로젝트(`agswuqrreubaodrawntn`)는 가계부 전용이 아닙니다. 최소 세 개의 앱이 같이 씁니다.

| 앱 | 테이블 |
|---|---|
| 가계부 | `transactions`, `recurring_transactions`, `categories`, `budgets`, `app_metadata`, `budget_store` |
| 뉴스 요약 | `news_summaries`, `news_crawl_runs`, `ai_usage_events` |
| 메이플 캠프 | `maple_camp_leaderboard` |

**따라서 anon 키를 rotate하면 뉴스 앱과 메이플 캠프도 같이 멈춥니다.** 아래 잠금을 끝내면 키가 노출돼도 가계부 데이터는 안전해지므로, rotate는 선택 사항입니다. 하더라도 다른 두 앱의 키를 먼저 교체할 준비를 하고 하세요.

또 하나: 이 프로젝트는 **익명 로그인이 켜져 있습니다.** `auth.users`가 전부 `is_anonymous = true`입니다(메이플 캠프용). 그래서 `to authenticated`만으로는 아무 보호가 안 됩니다 — 누구나 익명 로그인으로 그 역할을 얻습니다. `01_auth_and_rls.sql`이 소유자 검사와 익명 사용자 배제를 함께 거는 이유입니다.

---

## ✅ 01_auth_and_rls.sql — 2026-08-02 적용 완료

아래는 실제로 밟은 순서입니다. 기록으로 남깁니다.

**남은 단계 하나:** Vercel 환경변수에 `VITE_REQUIRE_AUTH=true`를 넣고 재배포해야 로그인 화면이 켜집니다. 그전까지 앱은 로그인 없이 열리지만, DB가 이미 잠겨 있어서 **데이터는 안 보입니다.**

### 적용된 순서

**중간에 멈추면 앱이 빈 화면이 됩니다.** 한 번에 끝까지 가세요. 시간은 10분쯤 걸립니다.

1. **백업부터.** 앱 → 설정 → `JSON 백업`을 눌러 파일을 받아두세요. 무슨 일이 생겨도 복원됩니다.

2. **본인 계정을 만듭니다.** Supabase 대시보드 → Authentication → Users → Add user → 이메일/비밀번호. *(이 단계는 제가 대신 못 합니다 — 계정 생성과 비밀번호 입력은 사용자 본인만 해야 합니다.)*

3. **uid를 확인합니다.**
   ```sql
   select id, email from auth.users where email = 'your@email.com';
   ```

4. **`01_auth_and_rls.sql`의 Step 1**을 실행합니다 (컬럼 추가). 여기까지는 앱이 계속 정상 동작합니다.

5. **Step 2의 주석을 풀고** `PASTE-YOUR-UUID`를 3번의 uid로 바꿔 실행합니다. 그리고 확인:
   ```sql
   select count(*) from public.transactions where user_id is null;  -- 0이어야 함
   ```

6. **Step 3, 4, 5**를 순서대로 실행합니다. 이 시점부터 앱은 로그인 없이는 데이터를 못 봅니다.

7. **Vercel 환경변수에 `VITE_REQUIRE_AUTH=true`를 추가**하고 재배포합니다. 그래야 로그인 화면이 켜집니다.

8. 앱을 열어 2번에서 만든 계정으로 로그인하고, 내역이 그대로 보이는지 확인합니다.

9. 확인이 끝나면 이 파일을 `supabase/migrations/`로 옮겨 커밋하세요. 그래야 스키마 이력이 한 곳에 남습니다.

### 되돌리려면

```sql
-- 모든 소유자 정책을 지우고 예전처럼 전면 공개로 되돌립니다.
do $$
declare t text;
begin
  foreach t in array array['transactions','recurring_transactions','categories','budgets','app_metadata']
  loop
    execute format('drop policy if exists "Owner can read %1$s" on public.%1$I', t);
    execute format('drop policy if exists "Owner can insert %1$s" on public.%1$I', t);
    execute format('drop policy if exists "Owner can update %1$s" on public.%1$I', t);
    execute format('drop policy if exists "Owner can delete %1$s" on public.%1$I', t);
    execute format('create policy "Public can read %1$s" on public.%1$I for select to anon, authenticated using (true)', t);
    execute format('create policy "Public can write %1$s" on public.%1$I for insert to anon, authenticated with check (true)', t);
    execute format('create policy "Public can update %1$s" on public.%1$I for update to anon, authenticated using (true) with check (true)', t);
  end loop;
end;
$$;
```
그리고 Vercel에서 `VITE_REQUIRE_AUTH`를 지우고 재배포하세요.

---

## 02_drop_legacy_budget_store.sql — 데이터가 사라집니다

앱 코드는 더 이상 `budget_store`를 읽지도 쓰지도 않습니다. 테이블에는 옛 JSON 6행이 남아 있고, 그게 정규 테이블로 옮겨지기 전의 마지막 사본입니다.

**정규 테이블이 옳다고 확신하기 전에는 지우지 마세요.** 최소 몇 주는 그냥 두시길 권합니다. 지울 준비가 되면 그 파일의 지침을 따르세요.
