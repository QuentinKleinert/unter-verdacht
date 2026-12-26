import { Check, ChevronRight, Info, Minus, Plus, TriangleAlert } from 'lucide-react'
import { use, useId, type ButtonHTMLAttributes, type ReactNode, type Ref } from 'react'
import { cx } from '../cx.ts'
import { ActionLock } from './action-lock.ts'
import styles from './ui.module.css'

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'secondary' | 'quiet' | 'danger'
  /** Zusätzliche kurze Sperre. Sieht nicht wie „deaktiviert“ aus. */
  locked?: boolean
  icon?: ReactNode
  wide?: boolean
  ref?: Ref<HTMLButtonElement>
}

export function Button({
  variant = 'secondary',
  locked = false,
  icon,
  wide = false,
  className,
  children,
  disabled,
  ...rest
}: ButtonProps) {
  const waiting = use(ActionLock) || locked
  return (
    <button
      type="button"
      {...rest}
      disabled={disabled || waiting}
      data-locked={(waiting && !disabled) || undefined}
      className={cx(styles.button, styles[variant], wide && styles.wide, className)}
    >
      {icon}
      <span>{children}</span>
    </button>
  )
}

export function IconButton({
  label,
  children,
  className,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <button
      type="button"
      {...rest}
      aria-label={label}
      title={label}
      className={cx(styles.iconButton, className)}
    >
      {children}
    </button>
  )
}

export function Notice({
  tone = 'info',
  children,
  action,
}: {
  tone?: 'info' | 'warning'
  children: ReactNode
  action?: ReactNode
}) {
  const Icon = tone === 'warning' ? TriangleAlert : Info
  return (
    <div className={styles.notice} data-tone={tone}>
      <Icon size={20} aria-hidden="true" />
      <div>{children}</div>
      {action}
    </div>
  )
}

export function SettingRow({
  label,
  value,
  onClick,
}: {
  label: string
  value: ReactNode
  onClick: () => void
}) {
  return (
    <button type="button" className={cx(styles.row, styles.rowButton)} onClick={onClick}>
      <span className={styles.rowLabel}>{label}</span>
      <span className={styles.rowValue}>{value}</span>
      <ChevronRight size={20} aria-hidden="true" />
    </button>
  )
}

export function Switch({
  label,
  detail,
  checked,
  onChange,
}: {
  label: string
  detail?: string
  checked: boolean
  onChange: (checked: boolean) => void
}) {
  const id = useId()
  return (
    <label className={cx(styles.row, styles.switchRow)}>
      <span className={styles.rowLabel}>
        {label}
        {detail && (
          <span id={id} className={styles.detail}>
            {detail}
          </span>
        )}
      </span>
      <input
        type="checkbox"
        role="switch"
        className={styles.switch}
        checked={checked}
        aria-describedby={detail ? id : undefined}
        onChange={(event) => onChange(event.target.checked)}
      />
    </label>
  )
}

export function Stepper({
  label,
  value,
  min,
  max,
  onChange,
  detail,
}: {
  label: string
  value: number
  min: number
  max: number
  onChange: (value: number) => void
  detail?: ReactNode
}) {
  return (
    <div className={cx(styles.row, styles.stepperRow)} role="group" aria-label={label}>
      <span className={styles.rowLabel}>
        {label}
        {detail && <span className={styles.detail}>{detail}</span>}
      </span>
      <span className={styles.stepper}>
        <IconButton label={`${label} verringern`} disabled={value <= min} onClick={() => onChange(value - 1)}>
          <Minus size={20} aria-hidden="true" />
        </IconButton>
        <output className="tabular" aria-live="polite">
          {value}
        </output>
        <IconButton label={`${label} erhöhen`} disabled={value >= max} onClick={() => onChange(value + 1)}>
          <Plus size={20} aria-hidden="true" />
        </IconButton>
      </span>
    </div>
  )
}

export type Choice<T extends string> = { value: T; label: string; detail?: string }

export function ChoiceList<T extends string>({
  legend,
  choices,
  value,
  onChange,
  renderExtra,
}: {
  legend: string
  choices: Choice<T>[]
  value: T
  onChange: (value: T) => void
  /** Zusätzliche Felder direkt unter der gewählten Option. */
  renderExtra?: (value: T) => ReactNode
}) {
  const name = useId()
  return (
    <fieldset className={styles.choices}>
      <legend className="visually-hidden">{legend}</legend>
      {choices.map((choice) => {
        const selected = choice.value === value
        const extra = selected ? renderExtra?.(choice.value) : null
        return (
          <div key={choice.value} className={styles.choice} data-selected={selected || undefined}>
            <label>
              <input
                type="radio"
                name={name}
                checked={selected}
                onChange={() => onChange(choice.value)}
              />
              <span className={styles.choiceMark} aria-hidden="true">
                {selected && <Check size={18} strokeWidth={3.5} />}
              </span>
              <span>
                <span className={styles.choiceLabel}>{choice.label}</span>
                {choice.detail && <span className={styles.detail}>{choice.detail}</span>}
              </span>
            </label>
            {extra && <div className={styles.choiceExtra}>{extra}</div>}
          </div>
        )
      })}
    </fieldset>
  )
}
