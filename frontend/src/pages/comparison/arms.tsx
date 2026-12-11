/** Chọn arm (thuật toán · checkpoint · quan sát) trong ma trận tương thích, chọn workload/đoạn trace, preset. */
import { configurationOptionLabel, workloadLabel } from '../../i18n/experiment'
import type { CompatRule, FastArmIn, Workload } from '../../services/api'
import { Select } from '../benchmark/ExplorerPanel'
import { GROUP_LABEL } from '../benchmark/labels'

/** Màu arm theo thứ tự cố định (bảng categorical đã kiểm bằng validator dataviz, nền trắng).
 *  Tương phản < 3:1 với 4 màu sau nên luôn kèm nhãn trực tiếp và bảng số. */
export const ARM_COLORS = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17']
export const MAX_ARMS = 6
export const SEEDS = [42, 43, 44, 45, 46]

export function armLabel(a: Omit<FastArmIn, 'label'>) {
  const parts = [a.policy]
  if (a.family !== 'none') parts.push(`${a.family === 'oracle_l2' ? 'oracle' : 'est-ft'} s${a.seed}`)
  if (a.router !== '-') parts.push(a.guard !== '-' ? `${a.router}${a.guard}` : a.router)
  return parts.join(' · ')
}

const key = (r: { policy: string; family: string; router: string; guard: string }) =>
  `${r.policy}|${r.family}|${r.router}|${r.guard}`

export function ruleOf(rules: CompatRule[], a: Omit<FastArmIn, 'label'>, group: string) {
  return rules.find(
    (r) => r.workload_group === group && key({ policy: r.policy, family: r.family, router: r.observer_router, guard: r.observer_guard }) === key(a),
  )
}

/** Một arm: chọn một dòng của ma trận tương thích (chỉ các cấu hình được hỗ trợ) và seed nếu dùng checkpoint. */
export function ArmPicker({ rules, group, value, onChange, label }: {
  rules: CompatRule[]
  group: string
  value: Omit<FastArmIn, 'label'>
  onChange: (a: Omit<FastArmIn, 'label'>) => void
  label: string
}) {
  const groupRules = rules.filter((r) => r.workload_group === group)
  const current = ruleOf(rules, value, group)
  return (
    <div className="flex flex-wrap items-end gap-2">
      <div className="min-w-0 flex-1">
        <Select
          label={label}
          value={current ? key({ policy: current.policy, family: current.family, router: current.observer_router, guard: current.observer_guard }) : ''}
          all={null}
          onChange={(k) => {
            const r = groupRules.find((x) => key({ policy: x.policy, family: x.family, router: x.observer_router, guard: x.observer_guard }) === k)
            if (r)
              onChange({
                policy: r.policy,
                family: r.family,
                seed: r.family === 'none' ? null : (value.seed ?? 42),
                router: r.observer_router,
                guard: r.observer_guard,
              })
          }}
          options={[
            ...(current ? [] : [{ value: '', label: 'Không hỗ trợ ở nhóm workload này, chọn lại' }]),
            ...groupRules.map((r) => ({
              value: key({ policy: r.policy, family: r.family, router: r.observer_router, guard: r.observer_guard }),
              label: configurationOptionLabel(r),
            })),
          ]}
        />
      </div>
      {value.family !== 'none' && (
        <div className="w-24">
          <Select
            label="Seed"
            value={String(value.seed ?? 42)}
            all={null}
            onChange={(s) => onChange({ ...value, seed: Number(s) })}
            options={SEEDS.map(String)}
          />
        </div>
      )}
    </div>
  )
}

export interface Slice {
  group: string
  workload_key: string
  start_minute: number
  duration_minutes: number | null
}

/** Workload và đoạn trace dùng chung cho mọi arm (paired). duration null = đến hết workload. */
export function SlicePicker({ workloads, value, onChange, fullAllowed = true }: {
  workloads: Workload[]
  value: Slice
  onChange: (s: Slice) => void
  fullAllowed?: boolean
}) {
  const groupWorkloads = workloads.filter((w) => w.group === value.group)
  const wl = workloads.find((w) => w.key === value.workload_key)
  const maxMin = wl ? Math.floor(wl.duration_s / 60) : 0
  return (
    <div className="grid items-end gap-3 sm:grid-cols-2 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)_110px_130px]">
      <Select
        label="Nhóm tải đầu vào"
        value={value.group}
        all={null}
        onChange={(g) => {
          const first = workloads.find((w) => w.group === g)
          onChange({ ...value, group: g, workload_key: first?.key ?? '', start_minute: 0 })
        }}
        options={Object.entries(GROUP_LABEL).map(([v, l]) => ({ value: v, label: l }))}
      />
      <Select
        label="Tải đầu vào"
        value={value.workload_key}
        all={null}
        onChange={(k) => onChange({ ...value, workload_key: k, start_minute: 0 })}
        options={groupWorkloads.map((w) => ({
          value: w.key,
          label: `${workloadLabel(w.key, true) ?? w.key} · ${w.n_requests.toLocaleString('vi-VN')} yêu cầu · ${Math.round(w.duration_s / 60)} phút`,
        }))}
      />
      <label className="flex flex-col gap-1 text-xs text-muted">
        Bắt đầu (phút)
        <input
          type="number"
          min={0}
          max={Math.max(0, maxMin - 1)}
          value={value.start_minute}
          onChange={(e) => onChange({ ...value, start_minute: Math.max(0, Math.min(Number(e.target.value), maxMin - 1)) })}
          className="rounded-md border border-line px-2 py-1.5 text-sm text-ink"
        />
      </label>
      <label className="flex flex-col gap-1 text-xs text-muted">
        Độ dài (phút)
        <select
          value={value.duration_minutes ?? 'full'}
          onChange={(e) => onChange({ ...value, duration_minutes: e.target.value === 'full' ? null : Number(e.target.value) })}
          className="rounded-md border border-line px-2 py-1.5 text-sm text-ink"
        >
          {fullAllowed && <option value="full">Đến hết</option>}
          {[1, 3, 5, 10, 20, 30, 60].map((m) => (
            <option key={m} value={m}>
              {m}
            </option>
          ))}
        </select>
      </label>
    </div>
  )
}

type ArmSpec = Omit<FastArmIn, 'label'>
const ddqn = (family: string, router: string, guard = '-', policy = guard === '-' ? 'Fixed-DDQN' : 'Fixed-DDQN+Guard'): ArmSpec => ({
  policy,
  family,
  seed: 42,
  router,
  guard,
})

export interface Preset {
  id: string
  title: string
  group: string
  note: string
  fast: ArmSpec[]
  visual: [ArmSpec, ArmSpec]
}

/** 4 kịch bản dựng sẵn bám theo các thí nghiệm của paper (chỉ dùng cấu hình có trong ma trận tương thích). */
export const PRESETS: Preset[] = [
  {
    id: 'oracle-estimated',
    title: 'Oracle ↔ Estimated',
    group: 'guard2019',
    note: 'Cùng checkpoint oracle-trained, đổi nguồn quan sát hàng đợi từ oracle sang estimated.',
    fast: [ddqn('oracle_l2', 'O'), ddqn('oracle_l2', 'E'), ddqn('oracle_l2', 'O', 'O'), ddqn('oracle_l2', 'E', 'E')],
    visual: [ddqn('oracle_l2', 'O', 'O'), ddqn('oracle_l2', 'E', 'E')],
  },
  {
    id: 'finetune',
    title: 'Trước / sau fine-tune',
    group: 'guard2019',
    note: 'Quan sát estimated: checkpoint oracle-trained so với checkpoint đã fine-tune trên quan sát estimated.',
    fast: [ddqn('oracle_l2', 'E'), ddqn('estimated_ft', 'E'), ddqn('oracle_l2', 'E', 'E'), ddqn('estimated_ft', 'E', 'E')],
    visual: [ddqn('oracle_l2', 'E', 'E'), ddqn('estimated_ft', 'E', 'E')],
  },
  {
    id: 'crossed',
    title: 'Crossed OO/OE/EO/EE',
    group: 'temporal2019',
    note: 'Tách quan sát của router và của guard (Azure 2019 d12–d14).',
    fast: [ddqn('oracle_l2', 'O', 'O'), ddqn('oracle_l2', 'O', 'E'), ddqn('oracle_l2', 'E', 'O'), ddqn('oracle_l2', 'E', 'E')],
    visual: [ddqn('oracle_l2', 'O', 'O'), ddqn('oracle_l2', 'E', 'E')],
  },
  {
    id: 'guard',
    title: 'Guard đổi tuyến',
    group: 'guard2019',
    note: 'Cùng router, bật/tắt Runtime Guard: guard đổi server khi nào, có cứu được request khỏi trễ hạn không.',
    fast: [
      ddqn('oracle_l2', 'E'),
      ddqn('oracle_l2', 'E', 'E'),
      { policy: 'SED-P99', family: 'none', seed: null, router: 'E', guard: '-' },
      { policy: 'SED-P99+Guard', family: 'none', seed: null, router: 'E', guard: 'E' },
    ],
    visual: [ddqn('oracle_l2', 'E'), ddqn('oracle_l2', 'E', 'E')],
  },
]

export function PresetButtons({ onPick, active }: { onPick: (p: Preset) => void; active?: string }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="text-xs text-muted">Kịch bản dựng sẵn:</span>
      {PRESETS.map((p) => (
        <button
          key={p.id}
          onClick={() => onPick(p)}
          title={p.note}
          className={`rounded-full px-3 py-1 text-xs ${active === p.id ? 'bg-brand text-white' : 'border border-line bg-panel hover:border-brand'}`}
        >
          {p.title}
        </button>
      ))}
    </div>
  )
}
