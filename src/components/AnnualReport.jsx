import { S, rampColor, won, wonPlain } from '../lib/theme.js'
import { annualSummary, yearsWithData } from '../lib/annual.js'

// A year in one screen. Everything is derived from transactions that already
// exist, so this costs nothing to keep and nothing to migrate.

function MonthBars({ months }) {
  const max = Math.max(...months.map((m) => m.expense), 1)
  return (
    <div style={{ display: 'flex', alignItems: 'flex-end', gap: 3, height: 96 }}>
      {months.map((m) => (
        <div key={m.ym} style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', height: '100%' }}>
          <div style={{ flex: 1, display: 'flex', alignItems: 'flex-end', width: '100%' }}>
            <div
              title={`${m.month}월 ${won(m.expense)}`}
              style={{
                width: '100%',
                background: m.expense > 0 ? 'var(--expense)' : 'var(--bg-tile)',
                opacity: m.expense > 0 ? 0.85 : 1,
                borderRadius: '3px 3px 0 0',
                height: m.expense > 0 ? `${(m.expense / max) * 100}%` : 3,
                minHeight: 3,
                transition: 'height .4s',
              }}
            />
          </div>
          <span style={{ fontSize: 9, color: 'var(--text-muted)', marginTop: 4 }}>{m.month}</span>
        </div>
      ))}
    </div>
  )
}

function Stat({ label, value, tone }) {
  return (
    <div style={S.tile()}>
      <div style={S.tileLabel()}>{label}</div>
      <div style={{ ...S.tileValue, color: tone || 'var(--text)', fontSize: 17 }}>{value}</div>
    </div>
  )
}

export default function AnnualReport({ transactions, year, onYearChange, asOf }) {
  const years = yearsWithData(transactions)
  const summary = annualSummary(transactions, year, asOf)
  const hasData = summary.totalExpense > 0 || summary.totalIncome > 0

  return (
    <>
      {years.length > 1 && (
        <div style={S.segment}>
          {years.slice(0, 4).map((y) => (
            <button key={y} onClick={() => onYearChange(y)} style={S.segmentBtn(y === year)}>
              {y}
            </button>
          ))}
        </div>
      )}

      {!hasData ? (
        <div style={S.card}>
          <div style={S.empty}>{year}년 기록이 없어요</div>
        </div>
      ) : (
        <>
          <div style={S.card}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 14 }}>
              <span style={{ ...S.cardTitle, marginBottom: 0 }}>{year}년 한 해</span>
              <span style={S.cardNote}>{summary.activeMonths}개월 기록</span>
            </div>
            <div style={{ display: 'flex', gap: 10 }}>
              <Stat label="지출" value={won(summary.totalExpense)} />
              <Stat label="수입" value={won(summary.totalIncome)} />
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 14, paddingTop: 14, borderTop: '1px solid var(--border-soft)' }}>
              <span style={{ fontSize: 14, color: 'var(--text-sub)', fontWeight: 600 }}>남은 돈</span>
              <span style={{ fontSize: 19, fontWeight: 800, color: summary.net >= 0 ? 'var(--income)' : 'var(--expense)' }}>
                {won(summary.net)}
              </span>
            </div>
          </div>

          <div style={S.card}>
            <span style={S.cardTitle}>월별 지출</span>
            <MonthBars months={summary.months} />
            <div style={{ display: 'flex', gap: 10, marginTop: 14 }}>
              <Stat label="월 평균" value={won(summary.monthlyAverage)} />
              {summary.busiest && (
                <Stat label={`가장 많이 쓴 달 · ${summary.busiest.month}월`} value={won(summary.busiest.expense)} />
              )}
            </div>
          </div>

          <div style={S.card}>
            <span style={S.cardTitle}>많이 쓴 카테고리</span>
            {summary.byCategory.slice(0, 8).map((entry, i) => {
              const pct = Math.round((entry.value / summary.totalExpense) * 100)
              return (
                <div key={entry.name} style={{ marginBottom: 12 }}>
                  <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, marginBottom: 5 }}>
                    <span style={{ fontSize: 14, fontWeight: 600, flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {entry.name}
                    </span>
                    <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>{pct}%</span>
                    <span style={{ fontSize: 14, fontWeight: 700, whiteSpace: 'nowrap' }}>{wonPlain(entry.value)}</span>
                  </div>
                  <div style={{ height: 6, background: 'var(--bg-tile)', borderRadius: 3, overflow: 'hidden' }}>
                    <div style={{ height: '100%', width: `${pct}%`, background: rampColor(i), borderRadius: 3, transition: 'width .4s' }} />
                  </div>
                </div>
              )
            })}
          </div>
        </>
      )}
    </>
  )
}
