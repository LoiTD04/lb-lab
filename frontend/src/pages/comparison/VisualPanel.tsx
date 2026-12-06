/** Visual Comparison: hai phiên độc lập, cùng luồng request ngoại sinh, điều khiển và đồng hồ chung. */
import { useQuery } from '@tanstack/react-query'
import { useMemo, useState } from 'react'
import { AXIS, Chart } from '../../components/Chart'
import { Card, ModeBadge } from '../../components/ui'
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
  const [pair, setPair] = useState<{ left: SessionConfig; right: SessionConfig; labels: [string, string] } | null>(null)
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
  onApply: (p: { left: SessionConfig; right: SessionConfig; labels: [string, string] }) => void
}) {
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
  const apply = (a: [Arm, Arm], s: Slice) => onApply({ left: toConfig(a[0], s), right: toConfig(a[1], s), labels: [armLabel(a[0]), armLabel(a[1])] })

  return (
    <Card title="Cấu hình so sánh trực quan">
      <div className="flex flex-col gap-4">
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
        <div className="grid grid-cols-2 gap-4">
          {arms.map((a, i) => (
            <div key={i} className="flex items-end gap-2">
              <span className="mb-2 h-3 w-3 shrink-0 rounded-sm" style={{ background: ARM_COLORS[i] }} />
              <div className="flex-1">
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
        <div className="flex items-center gap-3">
          <button
            onClick={() => apply(arms, slice)}
            disabled={!ok}
            className="shrink-0 whitespace-nowrap rounded-md bg-brand px-4 py-1.5 text-sm font-medium text-white disabled:opacity-50"
          >
            Mở hai phiên
          </button>
          <span className="text-xs text-muted">
            Hai bên đọc cùng đoạn trace (arrival, hàm, service demand, deadline giống hệt); request chèn vào được lấy mẫu một lần và đưa vào cả
            hai bên. Chỉ khác thuật toán, checkpoint và cách quan sát.
          </span>
        </div>
        {!ok && <p className="text-sm text-bad">Hai bên phải là hai cấu hình khác nhau và đều thuộc ma trận tương thích của nhóm workload.</p>}
      </div>
    </Card>
  )
}

function Live({ pair }: { pair: { left: SessionConfig; right: SessionConfig; labels: [string, string] } | null }) {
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
          ? 'Cả hai bên chạy đúng trace, đúng tải; mỗi bên trùng tuyệt đối một lần chạy batch riêng (kiểm bằng test M4).'
          : 'Đã đổi tải, chèn request hoặc không bắt đầu từ phút 0: khác giao thức thực nghiệm, kết quả không đồng nghĩa với paper.'}
      </div>
      <Controls session={L} extra={<SaveButton session={L} />} />
      <div className="grid grid-cols-[1fr_1fr_300px] gap-4">
        {[L, R].map((s, i) => (
          <Card key={i}>
            <SideHeader i={i} label={pair.labels[i]} s={s} />
            <Topology info={s.info!} snapshot={s.snapshot!} session={s} />
          </Card>
        ))}
        <InjectPanel session={L} note="Request chèn vào được lấy mẫu một lần, đưa đúng bản đó vào cả hai bên cùng thời điểm." />
      </div>
      <TopologyLegend />
      <MetricsTable sides={[L, R]} labels={pair.labels} />
      <div className="grid grid-cols-2 gap-5">
        <Card title="Tỉ lệ trễ hạn tích lũy (vạch: ngưỡng 0,5%)">
          <Overlay sides={[L, R]} labels={pair.labels} pick={(p) => p.violation_rate} fmt={(v) => pct(v)} axis={(v) => `${num(v * 100, 2)}%`} budget />
        </Card>
        <Card title="P99 latency theo thời gian">
          <Overlay sides={[L, R]} labels={pair.labels} pick={(p) => p.p99_ms} fmt={(v) => ms(v)} axis={(v) => num(v, 0)} />
        </Card>
      </div>
      <div className="grid grid-cols-2 gap-5">
        {[L, R].map((s, i) => (
          <div key={i} className="flex flex-col gap-4">
            <DecisionLog session={s} title={`Nhật ký quyết định · bên ${SIDE_NAME[i].toLowerCase()}`} />
            {s.inspected && <DecisionInspector record={s.inspected} now={s.snapshot!.t} onClose={s.actions.closeInspector} />}
          </div>
        ))}
      </div>
    </>
  )
}

function SideHeader({ i, label, s }: { i: number; label: string; s: SimSession }) {
  const m = s.snapshot!.metrics
  return (
    <div className="mb-2 flex items-center justify-between text-sm">
      <span className="font-medium">
        <span className="mr-2 inline-block h-2.5 w-2.5 rounded-sm align-middle" style={{ background: ARM_COLORS[i] }} />
        {SIDE_NAME[i]}: {label}
      </span>
      <span className="text-xs tabular-nums text-muted">
        trễ hạn {pct(m.violation_rate, 2)} · P99 {ms(m.p99_ms)}
      </span>
    </div>
  )
}

const ROWS: { label: string; get: (s: SimSession) => number | null; fmt: (v: number | null) => string; lowerBetter: boolean }[] = [
  { label: 'Đã hoàn tất', get: (s) => s.snapshot!.completed, fmt: (v) => (v === null ? '—' : v.toLocaleString('vi-VN')), lowerBetter: false },
  { label: 'Tỉ lệ trễ hạn', get: (s) => s.snapshot!.metrics.violation_rate, fmt: (v) => pct(v), lowerBetter: true },
  { label: 'Mean latency', get: (s) => s.snapshot!.metrics.mean_ms, fmt: ms, lowerBetter: true },
  { label: 'P95 latency', get: (s) => s.snapshot!.metrics.p95_ms, fmt: ms, lowerBetter: true },
  { label: 'P99 latency', get: (s) => s.snapshot!.metrics.p99_ms, fmt: ms, lowerBetter: true },
  { label: 'Guard override', get: (s) => s.snapshot!.metrics.override_rate, fmt: (v) => pct(v, 2), lowerBetter: false },
]

function MetricsTable({ sides, labels }: { sides: SimSession[]; labels: [string, string] }) {
  return (
    <Card title="Chỉ số hai bên (trên các request đã hoàn tất)">
      <table className="w-full text-sm tabular-nums">
        <thead className="text-left text-xs text-muted">
          <tr>
            <th className="py-1.5">Chỉ số</th>
            {labels.map((l, i) => (
              <th key={i}>
                <span className="mr-2 inline-block h-2.5 w-2.5 rounded-sm align-middle" style={{ background: ARM_COLORS[i] }} />
                {SIDE_NAME[i]}: {l}
              </th>
            ))}
            <th>Phải − Trái</th>
          </tr>
        </thead>
        <tbody>
          {ROWS.map((r) => {
            const [a, b] = sides.map(r.get)
            const d = a !== null && b !== null ? b - a : null
            const better = d === null || d === 0 || r.label === 'Đã hoàn tất' || r.label === 'Guard override' ? '' : (d < 0) === r.lowerBetter ? 'text-ok' : 'text-bad'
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
      <p className="mt-2 text-xs text-muted">Xanh: bên phải tốt hơn; đỏ: bên phải kém hơn (với các chỉ số càng thấp càng tốt).</p>
    </Card>
  )
}

function Overlay({ sides, labels, pick, fmt, axis, budget }: {
  sides: SimSession[]
  labels: [string, string]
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
      yAxis: { type: 'value', ...AXIS, axisLabel: { ...AXIS.axisLabel, formatter: axis } },
      series: sides.map((s, i) => ({
        name: `${SIDE_NAME[i]}: ${labels[i]}`,
        type: 'line',
        showSymbol: false,
        lineStyle: { width: 2, color: ARM_COLORS[i] },
        itemStyle: { color: ARM_COLORS[i] },
        endLabel: { show: true, formatter: SIDE_NAME[i], color: '#334155', fontSize: 11 },
        data: s.series.filter((p) => pick(p) !== null).map((p) => [p.t, pick(p)]),
        markLine:
          budget && i === 0
            ? { symbol: 'none', data: [{ yAxis: BUDGET }], lineStyle: { color: '#0f172a', type: 'dashed', width: 1 }, label: { formatter: '0,5%', color: '#0f172a' } }
            : undefined,
      })),
    }),
    [sides, labels, pick, fmt, axis, budget],
  )
  if (!sides.some((s) => s.series.some((p) => pick(p) !== null)))
    return <div className="flex h-[220px] items-center justify-center text-sm text-muted">Chưa có dữ liệu</div>
  return <Chart option={option} height={220} />
}
