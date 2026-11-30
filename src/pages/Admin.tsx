import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext'
import { isAdmin, kstDate, loadKpi, percent, TARGET, type Kpi } from '../admin/kpi'
import styles from '../styles/Admin.module.css'

const MODE_LABEL = { transfer: '러닝 환승 추천', run_eta: '러닝 ETA 길찾기', target_time: '목표 시간 역계산' } as const
const PROVIDER_LABEL: Record<string, string> = { kakao: '카카오', google: '구글', email: '이메일' }
// 표본이 이보다 적으면 비율은 참고용으로만 본다
const MIN_SAMPLE = 30

type Range = { from: string; to: string }
type Outcome = { key: string; kpi?: Kpi; failed?: boolean }

const lastDays = (days: number): Range => ({ from: kstDate(days - 1), to: kstDate(0) })

export function Admin() {
  const { status, isAnonymous } = useAuth()
  const [admin, setAdmin] = useState<boolean | null>(null)

  useEffect(() => {
    if (status !== 'ready') return
    let active = true
    // 익명은 관리자일 수 없다. 화면 숨김은 편의이고 실제 보호는 admin_kpi 안의 서버 검사다
    ;(isAnonymous ? Promise.resolve(false) : isAdmin().catch(() => false)).then((ok) => active && setAdmin(ok))
    return () => {
      active = false
    }
  }, [status, isAnonymous])

  // 로그인 연결 자체가 실패하면 확인할 수 없으니 관리자가 아닌 것으로 본다 (권한 확인 중에 멈추지 않게)
  const allowed = status === 'error' ? false : admin

  if (allowed === null) {
    return (
      <Shell>
        <div className={styles.skeleton} aria-busy="true" aria-label="권한 확인 중" />
      </Shell>
    )
  }
  if (!allowed) {
    return (
      <Shell>
        <p className={styles.notice}>관리자만 볼 수 있는 페이지예요.</p>
        <Link to="/">처음 화면으로</Link>
      </Shell>
    )
  }
  return (
    <Shell>
      <Dashboard />
    </Shell>
  )
}

function Shell({ children }: { children: ReactNode }) {
  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <Link to="/me" className={styles.back}>
          ← 내 정보
        </Link>
        <h1 className={styles.title}>KPI 대시보드</h1>
      </header>
      <main className={styles.main}>{children}</main>
    </div>
  )
}

function Dashboard() {
  const [draft, setDraft] = useState<Range>(() => lastDays(7))
  const [range, setRange] = useState<Range>(draft)
  const [retry, setRetry] = useState(0)
  const [outcome, setOutcome] = useState<Outcome | null>(null)
  const key = `${range.from}~${range.to}:${retry}`

  useEffect(() => {
    let active = true
    loadKpi(range.from, range.to)
      .then((kpi) => active && setOutcome({ key, kpi }))
      .catch(() => active && setOutcome({ key, failed: true }))
    return () => {
      active = false
    }
  }, [key, range])

  function apply(next: Range) {
    setDraft(next)
    setRange(next)
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (draft.from > draft.to) return
    setRange(draft)
  }

  const current = outcome?.key === key ? outcome : null
  const kpi = current?.kpi

  return (
    <>
      <form className={styles.filters} onSubmit={onSubmit} aria-label="기간 선택">
        <label className={styles.field}>
          <span>시작일</span>
          <input type="date" value={draft.from} max={draft.to} onChange={(e) => setDraft({ ...draft, from: e.target.value })} required />
        </label>
        <label className={styles.field}>
          <span>종료일</span>
          <input type="date" value={draft.to} min={draft.from} onChange={(e) => setDraft({ ...draft, to: e.target.value })} required />
        </label>
        <button type="submit" className={styles.primary}>
          조회
        </button>
        <div className={styles.presets}>
          <button type="button" onClick={() => apply(lastDays(1))}>
            오늘
          </button>
          <button type="button" onClick={() => apply(lastDays(7))}>
            최근 7일
          </button>
          <button type="button" onClick={() => apply(lastDays(30))}>
            최근 30일
          </button>
        </div>
      </form>
      <p className={styles.caption}>
        {range.from} ~ {range.to} (한국 시간, 종료일 포함)
      </p>

      {!current && <div className={styles.skeleton} aria-busy="true" aria-label="KPI 불러오는 중" />}
      {current?.failed && (
        <p role="alert" className={styles.notice}>
          KPI를 불러오지 못했어요.{' '}
          <button type="button" onClick={() => setRetry((n) => n + 1)}>
            다시 시도
          </button>
        </p>
      )}
      {kpi && <KpiView kpi={kpi} />}
    </>
  )
}

function KpiView({ kpi }: { kpi: Kpi }) {
  const reportRate = kpi.runs_started ? kpi.runs_reported / kpi.runs_started : null
  const boardingMet = kpi.boarding_success_rate === null ? null : kpi.boarding_success_rate >= TARGET.boardingSuccess
  const etaMet = kpi.mean_abs_eta_error_ratio === null ? null : kpi.mean_abs_eta_error_ratio <= TARGET.etaError

  return (
    <>
      <section aria-labelledby="core-title">
        <h2 id="core-title" className={styles.sectionTitle}>
          핵심 지표
        </h2>
        {kpi.runs_reported < MIN_SAMPLE && <p className={styles.caption}>탑승 결과가 {kpi.runs_reported}건이라 비율은 참고용이에요 ({MIN_SAMPLE}건 이상 권장).</p>}
        <dl className={styles.tiles}>
          <Tile label="탑승 성공률" value={percent(kpi.boarding_success_rate)} note={`목표 80% 이상 · 결과 ${kpi.runs_reported}건`} met={boardingMet} />
          <Tile label="ETA 평균 오차" value={percent(kpi.mean_abs_eta_error_ratio)} note={`목표 ±10% 이내 · ${kpi.eta_included}건 기준 · 이상치 ${kpi.eta_excluded}건 제외`} met={etaMet} />
          <Tile label="결과 보고율" value={percent(reportRate)} note={`보고 ${kpi.runs_reported} / 러닝 시작 ${kpi.runs_started}`} />
          <Tile label="활성 사용자" value={`${kpi.active_users}명`} note="기간 안에 검색한 사용자" />
          <Tile label="재방문율" value={percent(kpi.revisit_rate)} note="서로 다른 날 2일 이상 검색" />
        </dl>
      </section>

      <section aria-labelledby="breakdown-title">
        <h2 id="breakdown-title" className={styles.sectionTitle}>
          조건별 탑승 성공률
        </h2>
        <div className={styles.tables}>
          <Breakdown caption="판단 페이스" rows={kpi.by_judge_mode.map((r) => [r.judge_mode === 'sprint' ? '전력' : '평소', r.reported, r.boarding_success_rate])} />
          <Breakdown caption="페이스 출처" rows={kpi.by_pace_source.map((r) => [r.pace_source === 'user' ? '내 페이스' : '기본 페이스', r.reported, r.boarding_success_rate])} />
          <Breakdown caption="횡단보도 개수" rows={kpi.by_crosswalk_count.map((r) => [`${r.crosswalk_count}개`, r.reported, r.boarding_success_rate])} />
        </div>
      </section>

      <div className={styles.columns}>
        <section aria-labelledby="usage-title">
          <h2 id="usage-title" className={styles.sectionTitle}>
            기능별 검색 수
          </h2>
          <dl className={styles.pairs}>
            {(Object.keys(MODE_LABEL) as (keyof typeof MODE_LABEL)[]).map((mode) => (
              <div key={mode}>
                <dt>{MODE_LABEL[mode]}</dt>
                <dd>{kpi.searches_by_mode[mode] ?? 0}건</dd>
              </div>
            ))}
          </dl>
        </section>
        <section aria-labelledby="users-title">
          <h2 id="users-title" className={styles.sectionTitle}>
            가입 수단별 사용자 (전체 기간)
          </h2>
          <dl className={styles.pairs}>
            <div>
              <dt>전체 계정</dt>
              <dd>{kpi.users_total}명</dd>
            </div>
            <div>
              <dt>익명 (로그인 전)</dt>
              <dd>{kpi.users_anonymous}명</dd>
            </div>
            {Object.entries(kpi.users_by_provider).map(([provider, n]) => (
              <div key={provider}>
                <dt>{PROVIDER_LABEL[provider] ?? provider}</dt>
                <dd>{n}명</dd>
              </div>
            ))}
          </dl>
          <p className={styles.caption}>한 계정이 카카오·구글을 함께 연결하면 양쪽에 모두 세요.</p>
        </section>
      </div>
    </>
  )
}

function Tile({ label, value, note, met }: { label: string; value: string; note: string; met?: boolean | null }) {
  return (
    <div className={styles.tile} data-met={met === undefined || met === null ? undefined : String(met)}>
      <dt>{label}</dt>
      <dd className={styles.tileValue}>
        {value}
        {met !== undefined && met !== null && <span className={styles.badge}>{met ? '목표 달성' : '목표 미달'}</span>}
      </dd>
      <dd className={styles.tileNote}>{note}</dd>
    </div>
  )
}

function Breakdown({ caption, rows }: { caption: string; rows: [string, number, number | null][] }) {
  return (
    <table className={styles.table}>
      <caption>{caption}</caption>
      <thead>
        <tr>
          <th scope="col">조건</th>
          <th scope="col">결과 수</th>
          <th scope="col">성공률</th>
        </tr>
      </thead>
      <tbody>
        {rows.length === 0 ? (
          <tr>
            <td colSpan={3}>데이터 없음</td>
          </tr>
        ) : (
          rows.map(([label, reported, rate]) => (
            <tr key={label}>
              <th scope="row">{label}</th>
              <td>{reported}</td>
              <td>{percent(rate)}</td>
            </tr>
          ))
        )}
      </tbody>
    </table>
  )
}
