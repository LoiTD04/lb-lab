import type { CSSProperties, ReactNode } from 'react'
import { vi } from '../i18n/vi'

export type Mode = keyof typeof vi.modes

const MODE_STYLE: Record<Mode, string> = {
  benchmark: 'bg-[#edf0f7] text-[#455372] ring-[#d9e1ef]',
  verified: 'bg-[#e9f2ff] text-[#26539c] ring-[#ccdef9]',
  interactive: 'bg-[#f2ebff] text-[#5a3b92] ring-[#dfd3f7]',
}

/** Huy hiệu chế độ: giao diện luôn cho biết đang ở Benchmark Replay, Verified hay Interactive. */
export function ModeBadge({ mode }: { mode: Mode }) {
  return (
    <span
      title={vi.modeHint[mode]}
      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ${MODE_STYLE[mode]}`}
    >
      {vi.modes[mode]}
    </span>
  )
}

export function PageHeader({ title, subtitle, right }: { title: string; subtitle?: string; right?: ReactNode }) {
  return (
    <header className="page-header">
      <div className="min-w-0">
        <h1>{title}</h1>
        {subtitle && <p className="mt-1 max-w-3xl text-sm leading-relaxed text-muted">{subtitle}</p>}
      </div>
      {right}
    </header>
  )
}

export function Card({ title, children, className = '' }: { title?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`lab-card ${className}`}>
      {title && <h2 className="mb-3 text-base font-semibold tracking-tight text-ink">{title}</h2>}
      {children}
    </section>
  )
}

export function Stat({ label, value, hint }: { label: string; value: ReactNode; hint?: string }) {
  return (
    <div className="stat-cell">
      <div className="text-xs font-medium text-muted">{label}</div>
      <div className="mt-1 text-[1.35rem] font-semibold leading-tight tabular-nums tracking-tight">{value}</div>
      {hint && <div className="mt-0.5 text-xs text-muted">{hint}</div>}
    </div>
  )
}

export function TableScroll({ label, min = '30rem', children }: { label: string; min?: string; children: ReactNode }) {
  return (
    <div className="table-scroll" role="region" aria-label={label} tabIndex={0} style={{ '--table-min': min } as CSSProperties}>
      {children}
    </div>
  )
}
