import { useState } from 'react'
import { S, won } from '../lib/theme.js'
import {
  ACCOUNT_KINDS,
  KIND_LABELS,
  activeAccounts,
  estimatedBalance,
} from '../lib/accounts.js'

// Balances here are stated as estimates, and the last confirmation date is
// always on screen. The number is only as good as the last time it was read off
// the bank, and hiding that would make a guess look like a fact.

const STALE_AFTER_DAYS = 14

function AccountRow({ account, transactions, asOf, onReconcile, onEdit, onDelete }) {
  const { confirmed, balance, spent, staleDays } = estimatedBalance(account, transactions, asOf)

  return (
    <div style={{ ...S.row, flexWrap: 'wrap', alignItems: 'flex-start' }}>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <span style={{ fontSize: 15, fontWeight: 700 }}>{account.name}</span>
          <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>{KIND_LABELS[account.kind]}</span>
          {account.isDefault && (
            <span style={{ fontSize: 11, color: 'var(--accent-strong)', fontWeight: 600 }}>기본</span>
          )}
        </div>

        {confirmed ? (
          <>
            <div style={{ fontSize: 19, fontWeight: 800, marginTop: 4, color: balance < 0 ? 'var(--expense)' : 'var(--text)' }}>
              {won(balance)}
            </div>
            <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
              {account.balanceAsOf.slice(5)} 확인
              {spent > 0 && ` · 이후 −${won(spent)}`}
            </div>
            {staleDays > STALE_AFTER_DAYS && (
              <div style={{ fontSize: 12, color: 'var(--expense)', marginTop: 4 }}>
                {staleDays}일째 안 맞췄어요
              </div>
            )}
          </>
        ) : (
          <div style={{ fontSize: 13, color: 'var(--text-sub)', marginTop: 4 }}>
            잔액을 한 번 맞춰주세요
          </div>
        )}
      </div>

      <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
        <button onClick={() => onReconcile(account)} style={S.btnSm()}>잔액 맞추기</button>
        <button onClick={() => onEdit(account)} style={S.btnSm('var(--bg-surface)', 'var(--text-sub)')}>수정</button>
        <button onClick={() => onDelete(account)} style={S.btnSm('var(--bg-surface)', 'var(--expense)')}>삭제</button>
      </div>
    </div>
  )
}

export default function AccountManager({
  accounts, transactions, asOf, onReconcile, onEdit, onDelete, onAdd,
}) {
  const list = activeAccounts(accounts)

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
        <span style={{ ...S.cardTitle, marginBottom: 0 }}>계좌·결제수단</span>
        <button onClick={onAdd} style={S.btnSm()}>추가</button>
      </div>

      {list.length === 0 ? (
        <div style={S.empty}>
          계좌를 추가하면 어디서 얼마가 나갔는지, 얼마가 남았는지 볼 수 있어요.
        </div>
      ) : (
        <>
          <div style={{ fontSize: 12, color: 'var(--text-muted)', lineHeight: 1.5, marginBottom: 10 }}>
            은행 앱에서 본 잔액을 적어두면, 그 이후 지출만 빼서 보여줍니다. 수입을 따로 안 적어도 어긋나지 않아요.
          </div>
          {list.map((account) => (
            <AccountRow
              key={account.id}
              account={account}
              transactions={transactions}
              asOf={asOf}
              onReconcile={onReconcile}
              onEdit={onEdit}
              onDelete={onDelete}
            />
          ))}
        </>
      )}
    </div>
  )
}

export function AccountForm({ draft, onChange, onSubmit, submitting }) {
  return (
    <>
      <div style={{ display: 'flex', gap: 8, marginBottom: 18 }}>
        {ACCOUNT_KINDS.map((kind) => (
          <button
            key={kind}
            onClick={() => onChange({ ...draft, kind })}
            style={S.btnSm(
              draft.kind === kind ? 'var(--accent-soft)' : 'var(--input-bg)',
              draft.kind === kind ? 'var(--accent-strong)' : 'var(--text-sub)',
            )}
          >
            {KIND_LABELS[kind]}
          </button>
        ))}
      </div>

      <div style={{ marginBottom: 18 }}>
        <label style={S.label}>이름</label>
        <input
          style={S.input}
          placeholder="예: 국민은행, 신한카드, 현금"
          value={draft.name}
          onChange={(e) => onChange({ ...draft, name: e.target.value })}
        />
      </div>

      <label style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 20, cursor: 'pointer' }}>
        <input
          type="checkbox"
          checked={Boolean(draft.isDefault)}
          onChange={(e) => onChange({ ...draft, isDefault: e.target.checked })}
        />
        <span style={{ fontSize: 14 }}>
          기본 결제수단으로 쓰기
          <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
            새 내역을 적을 때 이 계좌가 먼저 선택돼요
          </div>
        </span>
      </label>

      <button
        onClick={onSubmit}
        disabled={!draft.name.trim() || submitting}
        style={{ ...S.btn(), opacity: !draft.name.trim() || submitting ? 0.5 : 1 }}
      >
        {submitting ? '저장 중...' : '저장'}
      </button>
    </>
  )
}

export function ReconcileForm({ account, balance, asOf, onDateChange, onSubmit, submitting, children }) {
  const [touched, setTouched] = useState(false)
  return (
    <>
      <div style={{ fontSize: 13, color: 'var(--text-sub)', lineHeight: 1.6, marginBottom: 18 }}>
        <strong style={{ color: 'var(--text)' }}>{account?.name}</strong>의 잔액을 은행 앱에서 확인한 그대로 적어주세요.
        적은 날짜 이후의 지출만 빼서 보여줍니다.
      </div>

      <div style={{ marginBottom: 18 }}>
        <label style={S.label}>확인한 잔액</label>
        {children}
      </div>

      <div style={{ marginBottom: 20 }}>
        <label style={S.label}>확인한 날짜</label>
        <input
          style={S.dateInput()}
          type="date"
          value={asOf}
          onChange={(e) => { setTouched(true); onDateChange(e.target.value) }}
        />
        {!touched && (
          <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 6 }}>
            보통은 오늘입니다. 며칠 전 화면을 보고 적는 거라면 그날로 바꿔주세요.
          </div>
        )}
      </div>

      <button
        onClick={onSubmit}
        disabled={submitting || !balance}
        style={{ ...S.btn(), opacity: submitting || !balance ? 0.5 : 1 }}
      >
        {submitting ? '저장 중...' : '이 금액으로 맞추기'}
      </button>
    </>
  )
}
