import type { ReactNode } from 'react'
import { recompute, type CalcFields, type Changed } from '../lib/paceFields'
import styles from '../styles/Pace.module.css'

interface Props {
  name: string
  legend: string
  fields: CalcFields
  onChange: (fields: CalcFields) => void
  children?: ReactNode
}

export function PaceCalculator({ name, legend, fields, onChange, children }: Props) {
  const set = (key: keyof CalcFields, changed: Changed) => (value: string) =>
    onChange(recompute({ ...fields, [key]: value.replace(/[^\d.]/g, '') }, changed))

  return (
    <fieldset className={styles.calc}>
      <legend className={styles.legend}>{legend}</legend>
      <div className={styles.row}>
        <label className={styles.rowLabel} htmlFor={`${name}-distance`}>
          거리
        </label>
        <span className={styles.inputs}>
          <input id={`${name}-distance`} className={styles.num} inputMode="decimal" value={fields.distance} onChange={(e) => set('distance', 'distance')(e.target.value)} />
          <span aria-hidden="true">km</span>
        </span>
      </div>
      <div className={styles.row}>
        <span className={styles.rowLabel} id={`${name}-time-label`}>
          시간
        </span>
        <span className={styles.inputs} role="group" aria-labelledby={`${name}-time-label`}>
          <input className={styles.num} inputMode="numeric" aria-label={`${legend} 시간 분`} value={fields.timeMin} onChange={(e) => set('timeMin', 'time')(e.target.value)} />
          <span aria-hidden="true">분</span>
          <input className={styles.num} inputMode="numeric" aria-label={`${legend} 시간 초`} maxLength={2} value={fields.timeSec} onChange={(e) => set('timeSec', 'time')(e.target.value)} />
          <span aria-hidden="true">초</span>
        </span>
      </div>
      <div className={styles.row}>
        <span className={styles.rowLabel} id={`${name}-pace-label`}>
          페이스
        </span>
        <span className={styles.inputs} role="group" aria-labelledby={`${name}-pace-label`}>
          <input className={`${styles.num} ${styles.strong}`} inputMode="numeric" aria-label={`${legend} 페이스 분`} value={fields.paceMin} onChange={(e) => set('paceMin', 'pace')(e.target.value)} />
          <span aria-hidden="true">'</span>
          <input className={`${styles.num} ${styles.strong}`} inputMode="numeric" aria-label={`${legend} 페이스 초`} maxLength={2} value={fields.paceSec} onChange={(e) => set('paceSec', 'pace')(e.target.value)} />
          <span aria-hidden="true">" /km</span>
        </span>
      </div>
      {children}
    </fieldset>
  )
}
