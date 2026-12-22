/** Visual Comparison: hai phiên độc lập, cùng luồng request ngoại sinh, điều khiển và đồng hồ chung. */
import { useQuery } from '@tanstack/react-query'
import { useMemo, useRef, useState } from 'react'
import { AXIS, Chart } from '../../components/Chart'
import { Card, ModeBadge, TableScroll } from '../../components/ui'
import { checkpointLabel, observationLabel, workloadLabel } from '../../i18n/experiment'
import { vi } from '../../i18n/vi'
import { type CompatRule, type FastArmIn, type Workload, api } from '../../services/api'
import { type SessionConfig, type SimSession, useCompareSession } from '../../services/session'
import { BUDGET, ms, num, pct } from '../benchmark/labels'
import { DecisionInspector } from '../simulation/DecisionInspector'
import { Controls, DecisionLog, InjectPanel, SaveButton, fmtTime } from '../simulation/SimulationPage'
import { Topology, TopologyLegend } from '../simulation/Topology'
import { ARM_COLORS, ArmPicker, PRESETS, PresetButtons, type Slice, SlicePicker, armLabel, ruleOf } from './arms'

type Arm = Omit<FastArmIn, 'label'>
const SIDE_NAME = ['Trái', 'Phải']

function toConfig(a: Arm, s: Slice): SessionConfig {
  return { ...a, workload_key: s.workload_key, start_minute: s.start_minute, duration_minutes: s.duration_minutes }
}

export function VisualPanel() {
  const compat = useQuery({ queryKey: ['compat'], queryFn: () => api.compat() })
  const workloads = useQuery({ queryKey: ['workloads'], queryFn: () => api.workloads() })
  const [pair, setPair] = useState<{ left: SessionConfig; right: SessionConfig } | null>(null)
  if (compat.isError || workloads.isError) return <Card>{vi.error}</Card>
  if (!compat.data || !workloads.data) return <Card>{vi.loading}</Card>
  return (
    <div className="flex flex-col gap-5">
      <Setup rules={compat.data} workloads={workloads.data} onApply={setPair} />
      <Live pair={pair} />
    </div>
  )
}

function Setup({ rules, workloads, onApply }: {
  rules: CompatRule[]
  workloads: Workload[]
  onApply: (p: { left: SessionConfig; right: SessionConfig }) => void
}) {
  const setupRef = useRef<HTMLDetailsElement>(null)
  const p0 = PRESETS[0]
  const [slice, setSlice] = useState<Slice>({
    group: p0.group,
    workload_key: workloads.find((w) => w.group === p0.group)?.key ?? '',
    start_minute: 0,
    duration_minutes: 10,
  })
  const [arms, setArms] = useState<[Arm, Arm]>(p0.visual)
  const [preset, setPreset] = useState<string | undefined>(p0.id)
  const ok = arms.every((a) => ruleOf(rules, a, slice.group)) && armLabel(arms[0]) !== armLabel(arms[1])
  const apply = (a: [Arm, Arm], s: Slice) => {
    onApply({ left: toConfig(a[0], s), right: toConfig(a[1], s) })
    if (setupRef.current) {
      setupRef.current.open = false
      setupRef.current.querySelector('summary')?.focus()
    }
  }

  return (
    <Card>
      <details ref={setupRef} open>
        <summary className="text-sm font-semibold">Cấu hình so sánh trực quan</summary>
        <div className="mt-4 flex min-w-0 flex-col gap-4 border-t border-line pt-4">
          <PresetButtons
            active={preset}
            onPick={(p) => {
              const s = { ...slice, group: p.group, workload_key: workloads.find((w) => w.group === p.group)?.key ?? '', start_minute: 0 }
              setPreset(p.id)
              setArms(p.visual)
              setSlice(s)
              apply(p.visual, s)
            }}
          />
          <SlicePicker
            workloads={workloads}
            value={slice}
            fullAllowed={false}
            onChange={(s) => {
              setSlice(s)
              setPreset(undefined)
            }}
          />
          <div className="grid gap-4 xl:grid-cols-2">
            {arms.map((a, i) => (
              <div key={i} className="flex min-w-0 items-end gap-2">
                <span className="mb-2 h-3 w-3 shrink-0 rounded-sm" style={{ background: ARM_COLORS[i] }} />
                <div className="min-w-0 flex-1">
                  <ArmPicker
                    label={`Bên ${SIDE_NAME[i].toLowerCase()}`}
                    rules={rules}
                    group={slice.group}
                    value={a}
                    onChange={(v) => {
                      setArms((i === 0 ? [v, arms[1]] : [arms[0], v]) as [Arm, Arm])
                      setPreset(undefined)
                    }}
                  />
                </div>
              </div>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <button
              onClick={() => apply(arms, slice)}
              disabled={!ok}
              className="shrink-0 whitespace-nowrap rounded-md bg-brand px-4 py-1.5 text-sm font-medium text-white disabled:opacity-50"
            >
              Mở hai phiên
            </button>
            <span className="text-xs text-muted">
              Hai bên nhận cùng chuỗi yêu cầu, gồm cả yêu cầu chèn. Mỗi bên điều phối trên máy chủ và hàng đợi mô phỏng riêng.
            </span>
          </div>
          {!ok && <p className="text-sm text-bad">Hai bên phải là hai cấu hình khác nhau và đều thuộc ma trận tương thích của nhóm workload.</p>}
        </div>
      </details>
    </Card>
  )
}

function Live({ pair }: { pair: { left: SessionConfig; right: SessionConfig } | null }) {
  const configs = useMemo(() => (pair ? { left: pair.left, right: pair.right } : null), [pair])
  const cmp = useCompareSession(configs)
  const [L, R] = cmp.sides
  if (!pair) return <Card>Chọn một kịch bản dựng sẵn hoặc cấu hình hai bên rồi bấm “Mở hai phiên”.</Card>
  if (!L.info || !R.info || !L.snapshot || !R.snapshot)
    return <Card>{cmp.status === 'error' || cmp.status === 'closed' ? 'Mất kết nối tới máy chủ mô phỏng.' : 'Đang mở hai phiên...'}</Card>
  return (
    <>
      {cmp.error && (
        <div className="flex items-center justify-between rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-700">
          {cmp.error}
          <button onClick={cmp.actions.clearError} className="ml-4 text-xs underline">
            Ẩn
          </button>
        </div>
      )}
      <div className={`rounded-lg border px-4 py-2 text-sm ${cmp.mode === 'verified' ? 'border-green-200 bg-green-50 text-green-800' : 'border-amber-200 bg-amber-50 text-amber-800'}`}>
        <span className="mr-2 align-middle">
          <ModeBadge mode={cmp.mode} />
        </span>
        {cmp.mode === 'verified'
          ? 'Hai bên dùng cùng chuỗi yêu cầu và mức tải theo cấu hình kiểm chứng.'
          : 'Đã đổi tải, chèn yêu cầu hoặc không bắt đầu từ phút 0: khác giao thức thực nghiệm, kết quả không đồng nghĩa với paper.'}
      </div>
      <p className="text-sm text-muted">Tải dùng chung: {workloadLabel(L.info.config.workload_key) ?? 'Dữ liệu tùy chỉnh'}</p>
      <div className="simulation-tools grid min-w-0 gap-4 xl:grid-cols-2">
        <Controls session={L} extra={<SaveButton session={L} />} />
        <InjectPanel session={L} note="Cả hai bên nhận cùng yêu cầu chèn tại cùng thời điểm mô phỏng." />
      </div>
      <div className="grid gap-4 xl:grid-cols-2">
        {[L, R].map((s, i) => (
          <Card key={i}>
            <SideHeader i={i} s={s} />
            <Topology info={s.info!} snapshot={s.snapshot!} session={s} />
          </Card>
        ))}
      </div>
      <TopologyLegend />
      <MetricsTable sides={[L, R]} />
      <div className="grid gap-4 xl:grid-cols-2">
        <Card title="Tỷ lệ trễ hạn tích lũy (vạch: ngưỡng 0,5%)">
          <Overlay sides={[L, R]} pick={(p) => p.violation_rate} fmt={(v) => pct(v)} axis={(v) => `${num(v * 100, 2)}%`} budget />
        </Card>
        <Card title="Độ trễ P99 theo thời gian">
          <Overlay sides={[L, R]} pick={(p) => p.p99_ms} fmt={(v) => ms(v)} axis={(v) => num(v, 0)} />
        </Card>
      </div>
      <div className="grid gap-4 xl:grid-cols-2">
        {[L, R].map((s, i) => (
          <div key={i} className="flex min-w-0 flex-col gap-4">
            <DecisionLog session={s} title={`Nhật ký quyết định · bên ${SIDE_NAME[i].toLowerCase()}`} />
            {s.inspected && <DecisionInspector record={s.inspected} now={s.snapshot!.t} onClose={s.actions.closeInspector} />}
          </div>
        ))}
      </div>
    </>
  )
}

function SideHeader({ i, s }: { i: number; s: SimSession }) {
  const m = s.snapshot!.metrics
  const config = s.info!.config
  return (
    <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-sm">
      <span className="font-medium">
        <span className="mr-2 inline-block h-2.5 w-2.5 rounded-sm align-middle" style={{ background: ARM_COLORS[i] }} />
        Bên {SIDE_NAME[i].toLowerCase()} · {config.policy}
      </span>
      <span className="text-xs tabular-nums text-muted">
        Trễ hạn {pct(m.violation_rate, 2)} · P99 {ms(m.p99_ms)}
      </span>
      <div className="basis-full text-xs text-muted">
        <p>{observationLabel(config.router, config.guard)}</p>
        {config.family !== 'none' && <p>{checkpointLabel(config.family, config.seed)}</p>}
      </div>
    </div>
  )
}

const ROWS: { label: string; get: (s: SimSession) => number | null; fmt: (v: number | null) => string; lowerBetter: boolean }[] = [
  { label: 'Đã hoàn tất', get: (s) => s.snapshot!.completed, fmt: (v) => (v === null ? '—' : v.toLocaleString('vi-VN')), lowerBetter: false },
  { label: 'Tỷ lệ trễ hạn', get: (s) => s.snapshot!.metrics.violation_rate, fmt: (v) => pct(v), lowerBetter: true },
  { label: 'Độ trễ trung bình', get: (s) => s.snapshot!.metrics.mean_ms, fmt: ms, lowerBetter: true },
  { label: 'Độ trễ P95', get: (s) => s.snapshot!.metrics.p95_ms, fmt: ms, lowerBetter: true },
  { label: 'Độ trễ P99', get: (s) => s.snapshot!.metrics.p99_ms, fmt: ms, lowerBetter: true },
  { label: 'Guard đổi tuyến', get: (s) => s.snapshot!.metrics.override_rate, fmt: (v) => pct(v, 2), lowerBetter: false },
]

function MetricsTable({ sides }: { sides: SimSession[] }) {
  return (
    <Card title="Chỉ số hai bên (trên các yêu cầu đã hoàn tất)">
      <TableScroll label="Chỉ số so sánh hai bên">
        <table className="w-full text-sm tabular-nums">
          <thead className="text-left text-xs text-muted">
            <tr>
              <th className="py-1.5">Chỉ số</th>
              {SIDE_NAME.map((side, i) => (
                <th key={i}>
                  <span className="mr-2 inline-block h-2.5 w-2.5 rounded-sm align-middle" style={{ background: ARM_COLORS[i] }} />
                  Bên {side.toLowerCase()}
                </th>
              ))}
              <th>Phải − Trái</th>
            </tr>
          </thead>
          <tbody>
            {ROWS.map((r) => {
              const [a, b] = sides.map(r.get)
              const d = a !== null && b !== null ? b - a : null
              const better = d === null || d === 0 || r.label === 'Đã hoàn tất' || r.label === 'Guard đổi tuyến' ? '' : (d < 0) === r.lowerBetter ? 'text-ok' : 'text-bad'
              return (
                <tr key={r.label} className="border-t border-line">
                  <td className="py-1.5">{r.label}</td>
                  <td>{r.fmt(a)}</td>
                  <td>{r.fmt(b)}</td>
                  <td className={better}>{d === null ? '—' : `${d > 0 ? '+' : d < 0 ? '−' : ''}${r.fmt(Math.abs(d))}`}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </TableScroll>
      <p className="mt-2 text-xs text-muted">Xanh: bên phải tốt hơn; đỏ: bên phải kém hơn (với các chỉ số càng thấp càng tốt).</p>
    </Card>
  )
}

function Overlay({ sides, pick, fmt, axis, budget }: {
  sides: SimSession[]
  pick: (p: SimSession['series'][number]) => number | null
  fmt: (v: number) => string
  axis: (v: number) => string
  budget?: boolean
}) {
  const option = useMemo(
    () => ({
      animation: false,
      grid: { left: 8, right: 48, top: 28, bottom: 24, containLabel: true },
      legend: { top: 0, left: 0, textStyle: { color: '#334155', fontSize: 11 }, itemWidth: 14, itemHeight: 2 },
      tooltip: { trigger: 'axis', valueFormatter: (v: number) => fmt(v) },
      xAxis: { type: 'value', ...AXIS, splitLine: { show: false }, axisLabel: { ...AXIS.axisLabel, formatter: (v: number) => fmtTime(v) }, min: 'dataMin', max: 'dataMax' },
      yAxis: {
        type: 'value',
        ...AXIS,
        axisLabel: { ...AXIS.axisLabel, formatter: axis },
        max: budget ? ({ max }: { max: number }) => Math.max(max, BUDGET * 1.2) : undefined,
      },
      series: sides.map((s, i) => ({
        name: `Bên ${SIDE_NAME[i].toLowerCase()}`,
        type: 'line',
        showSymbol: false,
        lineStyle: { width: 2, color: ARM_COLORS[i] },
        itemStyle: { color: ARM_COLORS[i] },
        data: s.series.filter((p) => pick(p) !== null).map((p) => [p.t, pick(p)]),
        markLine:
          budget && i === 0
            ? { symbol: 'none', precision: 3, data: [{ yAxis: BUDGET }], lineStyle: { color: '#0f172a', type: 'dashed', width: 1 }, label: { formatter: '0,5%', color: '#0f172a' } }
            : undefined,
      })),
    }),
    [sides, pick, fmt, axis, budget],
  )
  if (!sides.some((s) => s.series.some((p) => pick(p) !== null)))
    return <div className="flex h-[220px] items-center justify-center text-sm text-muted">Chưa có dữ liệu</div>
  return <Chart option={option} height={220} />
}
