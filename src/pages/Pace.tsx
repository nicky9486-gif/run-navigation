import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext'
import { authErrorMessage } from '../auth/errors'
import { BackHeader } from '../components/BackHeader'
import { PaceCalculator } from '../components/PaceCalculator'
import { formatPace, pickLevelPace, validateBirthYear, validatePaces, type Gender, type Level } from '../lib/pace'
import { emptyFields, paceSecondsOf, withPace, type CalcFields } from '../lib/paceFields'
import { savePace, type PaceData } from '../pace/paceApi'
import { usePaceData } from '../pace/usePaceData'
import auth from '../styles/Auth.module.css'
import styles from '../styles/Pace.module.css'

const LEVELS: { value: Level; label: string }[] = [
  { value: 'beginner', label: '초급' },
  { value: 'intermediate', label: '중급' },
  { value: 'advanced', label: '상급' },
]

// 평소는 5km 기록, 전력은 1km 기준으로 보여준다
const NORMAL_DISTANCE = '5'
const SPRINT_DISTANCE = '1'

export function Pace() {
  const { status, isAnonymous, user } = useAuth()
  const { state, reload } = usePaceData(status === 'ready' && !isAnonymous ? user?.id ?? null : null)

  return (
    <div className={auth.page}>
      <BackHeader to="/me" />
      <main className={auth.main}>
        <h1 className={auth.title}>페이스 설정</h1>

        {(status === 'loading' || state.status === 'loading') && (
          <div aria-busy="true" aria-label="불러오는 중">
            <div className={`${auth.skeleton} ${auth.skeletonTall}`} />
          </div>
        )}

        {/* 익명이거나 로그인 연결 자체가 실패했으면(카카오·구글 로그인은 가능) 로그인 안내 */}
        {(status === 'error' || (status === 'ready' && isAnonymous)) && (
          <section className={auth.card} aria-labelledby="pace-guest">
            <h2 id="pace-guest" className={auth.cardTitle}>
              로그인하면 내 페이스를 저장할 수 있어요
            </h2>
            <p className={auth.cardText}>지금은 기본 페이스(연령·성별 평균)로 계산하고 있어요.</p>
            <div className={auth.links}>
              <Link to="/login">로그인</Link>
              <Link to="/signup">회원가입</Link>
            </div>
          </section>
        )}

        {state.status === 'error' && (
          <section className={auth.card} aria-labelledby="pace-error">
            <h2 id="pace-error" className={auth.cardTitle}>
              페이스를 불러오지 못했어요
            </h2>
            <p className={auth.cardText}>{state.message}</p>
            <button type="button" className={auth.secondary} onClick={reload}>
              다시 시도
            </button>
          </section>
        )}

        {state.status === 'ready' && user && <PaceForm userId={user.id} data={state.data} />}
      </main>
    </div>
  )
}

function fieldsFor(paceSec: number | null | undefined, distance: string): CalcFields {
  return paceSec ? withPace(emptyFields(distance), paceSec) : emptyFields(distance)
}

function PaceForm({ userId, data }: { userId: string; data: PaceData }) {
  const [level, setLevel] = useState<Level | null>(data.pace?.level ?? null)
  const [gender, setGender] = useState<Gender | null>(data.gender)
  const [birthYear, setBirthYear] = useState(data.birthYear ? String(data.birthYear) : '')
  const [normal, setNormal] = useState(() => fieldsFor(data.pace?.normal_sec_per_km, NORMAL_DISTANCE))
  const [sprint, setSprint] = useState(() => fieldsFor(data.pace?.sprint_sec_per_km, SPRINT_DISTANCE))
  // 수준 값을 그대로 쓰는지(level), 사용자가 고쳤는지(manual)
  const [normalEdited, setNormalEdited] = useState(data.pace ? data.pace.source === 'manual' : false)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)

  function prefill(nextLevel: Level, nextGender: Gender | null) {
    const sec = pickLevelPace(data.levels, nextLevel, nextGender)
    if (sec) setNormal((f) => withPace(f, sec))
  }

  function chooseLevel(next: Level) {
    setLevel(next)
    setNormalEdited(false)
    setSaved(false)
    prefill(next, gender)
  }

  function chooseGender(next: Gender | null) {
    setGender(next)
    setSaved(false)
    if (level && !normalEdited) prefill(level, next)
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    const normalSec = paceSecondsOf(normal)
    const sprintSec = paceSecondsOf(sprint)
    const problem = validatePaces(normalSec, sprintSec) ?? validateBirthYear(birthYear)
    if (problem || normalSec === null) {
      setError(problem)
      setSaved(false)
      return
    }
    setPending(true)
    setError(null)
    try {
      await savePace(userId, {
        level,
        normalSec,
        sprintSec,
        source: level && !normalEdited ? 'level' : 'manual',
        birthYear: birthYear.trim() ? Number(birthYear) : null,
        gender,
      })
      setSaved(true)
    } catch (e) {
      setError(authErrorMessage(e))
    } finally {
      setPending(false)
    }
  }

  return (
    <form className={auth.form} onSubmit={onSubmit} noValidate>
      {error && (
        <p role="alert" className={auth.error}>
          {error}
        </p>
      )}

      <fieldset className={styles.section}>
        <legend className={styles.legend}>1. 수준 고르기</legend>
        <div className={styles.levels}>
          {LEVELS.map((item) => {
            const sec = pickLevelPace(data.levels, item.value, gender)
            return (
              <label key={item.value} className={styles.level}>
                <input type="radio" name="level" value={item.value} checked={level === item.value} onChange={() => chooseLevel(item.value)} />
                <span>{item.label}</span>
                {sec && <span>{formatPace(sec)}</span>}
              </label>
            )
          })}
        </div>
        <p className={styles.hint}>고르면 평소 페이스가 채워지고, 아래에서 고칠 수 있어요. (미국 5K 대회 기록 기준{gender ? '' : ', 성별을 고르기 전에는 여성 기준'})</p>
      </fieldset>

      <PaceCalculator
        name="normal"
        legend="2. 평소 페이스 (필수)"
        fields={normal}
        onChange={(f) => {
          setNormal(f)
          setNormalEdited(true)
          setSaved(false)
        }}
      >
        <p className={styles.hint}>거리와 시간을 넣으면 페이스가, 페이스를 넣으면 시간이 계산돼요.</p>
      </PaceCalculator>

      <PaceCalculator
        name="sprint"
        legend="3. 전력 페이스 (선택)"
        fields={sprint}
        onChange={(f) => {
          setSprint(f)
          setSaved(false)
        }}
      >
        <p className={styles.warn}>
          평소 옷차림과 가방으로 1km를 숨차게 뛸 때의 페이스예요. 가장 잘 나온 기록보다 조금 느리게 적으면 버스를 놓칠 확률이 줄어요. 비워 두면 추천 카드에서 전력 판단을 쓸 수 없어요.
        </p>
      </PaceCalculator>

      <fieldset className={styles.section}>
        <legend className={styles.legend}>4. 연령·성별 (선택)</legend>
        <label className={auth.field}>
          출생 연도
          <input
            className={`${auth.input} ${styles.yearInput}`}
            inputMode="numeric"
            maxLength={4}
            value={birthYear}
            onChange={(e) => {
              setBirthYear(e.target.value.replace(/\D/g, ''))
              setSaved(false)
            }}
          />
        </label>
        <div className={styles.choices} role="radiogroup" aria-label="성별">
          {(
            [
              ['male', '남성'],
              ['female', '여성'],
              [null, '선택 안 함'],
            ] as const
          ).map(([value, label]) => (
            <label key={label} className={styles.choice}>
              <input type="radio" name="gender" checked={gender === value} onChange={() => chooseGender(value)} />
              {label}
            </label>
          ))}
        </div>
        <p className={styles.hint}>페이스를 입력하지 않았을 때 쓰는 기본 페이스에만 쓰여요.</p>
      </fieldset>

      {saved && (
        <p role="status" className={styles.success}>
          저장했어요. 다음 추천부터 이 페이스로 계산해요.
        </p>
      )}

      <button type="submit" className={auth.primary} disabled={pending}>
        {pending ? '저장 중…' : '저장'}
      </button>
    </form>
  )
}
