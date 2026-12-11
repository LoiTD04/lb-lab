import { useMemo, useState } from 'react'
import { checkpointLabel, workloadLabel } from '../../i18n/experiment'
import type { CompatRule, PolicyInfo, Workload } from '../../services/api'
import type { SessionConfig } from '../../services/session'
import { GROUP_LABEL } from '../benchmark/labels'

const NOT_SUPPORTED = 'Không có trong ma trận tương thích'
const OBS_LABEL: Record<string, string> = { O: 'Oracle', E: 'Estimated' }

/** Chuẩn hóa quan sát theo thuật toán, giống backend (policies.observers_for). */
export function normalize(policy: PolicyInfo, router: string, guard: string) {
  if (policy.name === 'RoundRobin') return { router: '-', guard: '-' }
  if (policy.oracle_only) return { router: 'O', guard: '-' }
  return { router, guard: policy.guard ? guard : '-' }
}

export function ConfigPanel({ rules, policies, workloads, value, onApply }: {
  rules: CompatRule[]
  policies: PolicyInfo[]
  workloads: Workload[]
  value: SessionConfig
  onApply: (c: SessionConfig) => void
}) {
  const [draft, setDraft] = useState(value)
  const [group, setGroup] = useState(() => workloads.find((w) => w.key === value.workload_key)?.group ?? 'guard2019')
  const policy = policies.find((p) => p.name === draft.policy) ?? policies[0]

  const supported = (c: Partial<SessionConfig> & { group?: string }) => {
    const p = policies.find((x) => x.name === (c.policy ?? draft.policy))!
    const o = normalize(p, c.router ?? draft.router, c.guard ?? draft.guard)
    const family = p.uses_model ? (c.family ?? (draft.family === 'none' ? 'oracle_l2' : draft.family)) : 'none'
    return rules.some(
      (r) =>
        r.policy === p.name &&
        r.family === family &&
        r.observer_router === o.router &&
        r.observer_guard === o.guard &&
        r.workload_group === (c.group ?? group),
    )
  }

  const set = (patch: Partial<SessionConfig>) => {
    const next = { ...draft, ...patch }
    const p = policies.find((x) => x.name === next.policy)!
    const o = normalize(p, next.router === '-' ? 'O' : next.router, next.guard === '-' ? next.router : next.guard)
    next.router = o.router
    next.guard = o.guard
    if (p.uses_model) {
      if (next.family === 'none') next.family = 'oracle_l2'
      if (next.seed === null) next.seed = 42
    } else {
      next.family = 'none'
      next.seed = null
    }
    setDraft(next)
  }

  const groupWorkloads = useMemo(() => workloads.filter((w) => w.group === group), [workloads, group])
  const wl = workloads.find((w) => w.key === draft.workload_key)
  const ok = supported({})
  const maxMinutes = wl ? Math.floor(wl.duration_s / 60) : 0

  return (
    <div className="grid items-end gap-3 sm:grid-cols-2 xl:grid-cols-4">
      <Field label="Thuật toán">
        <select value={draft.policy} onChange={(e) => set({ policy: e.target.value })} className={SEL}>
          {policies.map((p) => {
            const can = supported({ policy: p.name })
            return (
              <option key={p.name} value={p.name} disabled={!can} title={can ? p.label : NOT_SUPPORTED}>
                {p.label}
              </option>
            )
          })}
        </select>
      </Field>

      <Field label={policy.guard ? 'Quan sát router / guard' : 'Quan sát hàng đợi'}>
        <div className="flex gap-1.5">
          <select
            value={draft.router}
            disabled={policy.oracle_only}
            aria-label="Quan sát của bộ định tuyến"
            title={policy.oracle_only ? `${policy.label} chỉ chạy với trạng thái thật (đúng như source)` : 'Quan sát của router'}
            onChange={(e) => set({ router: e.target.value, guard: policy.guard ? draft.guard : '-' })}
            className={SEL}
          >
            {policy.name === 'RoundRobin' && <option value="-">Không cần</option>}
            {['O', 'E'].map((o) => {
              const can = supported({ router: o, guard: draft.guard === '-' ? o : draft.guard })
              return (
                <option key={o} value={o} disabled={!can && !supported({ router: o, guard: o })} title={can ? '' : NOT_SUPPORTED}>
                  {OBS_LABEL[o]}
                </option>
              )
            })}
          </select>
          {policy.guard && (
            <select aria-label="Quan sát của Runtime Guard" value={draft.guard} onChange={(e) => set({ guard: e.target.value })} className={SEL} title="Quan sát của Runtime Guard (nâng cao: tạo OO/OE/EO/EE)">
              {['O', 'E'].map((o) => {
                const can = supported({ guard: o })
                return (
                  <option key={o} value={o} disabled={!can} title={can ? '' : NOT_SUPPORTED}>
                    {OBS_LABEL[o]}
                  </option>
                )
              })}
            </select>
          )}
        </div>
      </Field>

      <Field label="Tải đầu vào">
        <div className="flex gap-1.5">
          <select
            aria-label="Nhóm tải đầu vào"
            value={group}
            onChange={(e) => {
              setGroup(e.target.value)
              const first = workloads.find((w) => w.group === e.target.value)
              if (first) set({ workload_key: first.key })
            }}
            className={SEL}
          >
            {Object.entries(GROUP_LABEL).map(([g, label]) => (
              <option key={g} value={g} disabled={!supported({ group: g })} title={supported({ group: g }) ? '' : NOT_SUPPORTED}>
                {label}
              </option>
            ))}
          </select>
          <select aria-label="Tải đầu vào" value={draft.workload_key} onChange={(e) => set({ workload_key: e.target.value })} className={SEL}>
            {groupWorkloads.map((w) => (
              <option key={w.key} value={w.key}>
                {workloadLabel(w.key, true) ?? w.key}
              </option>
            ))}
          </select>
        </div>
      </Field>

      <Field label="Checkpoint mô hình">
        <div className="flex gap-1.5">
          <select
            aria-label="Checkpoint mô hình"
            value={draft.family}
            disabled={!policy.uses_model}
            title={policy.uses_model ? '' : 'Thuật toán này không dùng mạng DDQN'}
            onChange={(e) => set({ family: e.target.value })}
            className={SEL}
          >
            {!policy.uses_model && <option value="none">Không dùng</option>}
            {policy.uses_model &&
              ['oracle_l2', 'estimated_ft'].map((f) => (
                <option key={f} value={f} disabled={!supported({ family: f })} title={supported({ family: f }) ? '' : NOT_SUPPORTED}>
                  {checkpointLabel(f)}
                </option>
              ))}
          </select>
          {policy.uses_model && (
            <select aria-label="Seed" value={String(draft.seed)} onChange={(e) => set({ seed: Number(e.target.value) })} className={SEL} title="Seed">
              {[42, 43, 44, 45, 46].map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          )}
        </div>
      </Field>

      <button
        disabled={!ok}
        onClick={() => onApply(draft)}
        title={ok ? 'Tạo phiên mới với cấu hình này' : NOT_SUPPORTED}
        className="h-[34px] rounded-md bg-brand px-4 text-sm font-medium text-white disabled:opacity-50"
      >
        Áp dụng
      </button>

      <div className="sm:col-span-full flex flex-wrap items-center gap-3 text-xs text-muted">
        <span>Đoạn mô phỏng</span>
        <label className="flex items-center gap-1">
          từ phút
          <input
            type="number"
            min={0}
            max={maxMinutes}
            value={draft.start_minute}
            onChange={(e) => set({ start_minute: Math.max(0, Number(e.target.value)) })}
            className="w-16 rounded border border-line px-1.5 py-0.5 text-ink"
          />
        </label>
        <label className="flex items-center gap-1">
          dài
          <select
            value={draft.duration_minutes ?? ''}
            onChange={(e) => set({ duration_minutes: e.target.value ? Number(e.target.value) : null })}
            className="rounded border border-line px-1.5 py-0.5 text-ink"
          >
            {[5, 10, 30, 60].map((m) => (
              <option key={m} value={m}>
                {m} phút
              </option>
            ))}
            <option value="">đến hết</option>
          </select>
        </label>
        {wl && (
          <span>
            Mã tải đầu vào <code className="break-all">{wl.key}</code>. Dữ liệu dài {Math.round(wl.duration_s / 60)} phút mô phỏng, {wl.n_requests.toLocaleString('vi-VN')} yêu cầu.
            Đoạn không bắt đầu từ phút 0 sẽ thuộc chế độ Mô phỏng tương tác.
          </span>
        )}
      </div>
    </div>
  )
}

const SEL = 'min-w-0 w-full rounded-md border border-line bg-panel px-2 py-1.5 text-sm text-ink disabled:bg-slate-50 disabled:text-muted'

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="flex min-w-0 flex-col gap-1 text-xs text-muted">
      {label}
      {children}
    </label>
  )
}
