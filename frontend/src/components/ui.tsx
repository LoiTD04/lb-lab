import type { ReactNode } from 'react'
import { vi } from '../i18n/vi'

export type Mode = keyof typeof vi.modes

const MODE_STYLE: Record<Mode, string> = {
  benchmark: 'bg-slate-100 text-slate-700 ring-slate-300',
  verified: 'bg-green-50 text-green-700 ring-green-300',
  interactive: 'bg-amber-50 text-amber-700 ring-amber-300',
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
    <header className="flex items-start justify-between gap-4 border-b border-line bg-panel px-8 py-5">
      <div>
        <h1 className="text-xl font-semibold">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-muted">{subtitle}</p>}
      </div>
      {right}
    </header>
  )
}

export function Card({ title, children, className = '' }: { title?: string; children: ReactNode; className?: string }) {
  return (
    <section className={`rounded-xl border border-line bg-panel p-5 ${className}`}>
      {title && <h2 className="mb-3 text-sm font-semibold text-ink">{title}</h2>}
      {children}
    </section>
  )
}

export function Stat({ label, value, hint }: { label: string; value: ReactNode; hint?: string }) {
  return (
    <div className="rounded-xl border border-line bg-panel px-4 py-3">
      <div className="text-xs text-muted">{label}</div>
      <div className="mt-1 text-lg font-semibold tabular-nums">{value}</div>
      {hint && <div className="mt-0.5 text-xs text-muted">{hint}</div>}
    </div>
  )
}

export function ComingSoon({ milestone, items }: { milestone: string; items: string[] }) {
  return (
    <Card>
      <p className="text-sm text-muted">
        {vi.comingSoon} ({milestone}):
      </p>
      <ul className="mt-2 list-disc pl-5 text-sm">
        {items.map((i) => (
          <li key={i}>{i}</li>
        ))}
      </ul>
    </Card>
  )
}
