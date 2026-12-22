/** Kết quả So sánh nhanh: bảng tổng hợp (kèm cột Paper), vi phạm, CDF latency, phân tích Guard override. */
import { useMemo, useState } from 'react'
import { AXIS, Chart } from '../../components/Chart'
import { Card, TableScroll } from '../../components/ui'
import { checkpointLabel, observationLabel } from '../../i18n/experiment'
import type { ArmOut, ExperimentOut, OverrideAnalysis as O } from '../../services/api'
import { BUDGET, ms, num, pct } from '../benchmark/labels'
import { ARM_COLORS } from './arms'

const SERVER = ['A', 'B', 'C']
const configName = (i: number) => `Cấu hình ${i + 1}`

export function FastResults({ exp }: { exp: ExperimentOut }) {
  const arms = exp.arms.filter((a) => a.result)
  if (!arms.some((a) => a.result!.check.analysis))
    // phiên tương tác lưu lại: chỉ có số tổng hợp tại thời điểm lưu
    return (
      <div className="flex flex-col gap-5">
        <SummaryTable arms={arms} />
        <Card title="Tỉ lệ trễ hạn theo arm (vạch: ngưỡng 0,5%)">
          <ViolationBars arms={arms} />
        </Card>
      </div>
    )
  return (
    <div className="flex flex-col gap-5">
      <SummaryTable arms={arms} />
      <div className="grid gap-5 xl:grid-cols-2">
        <Card title="Tỉ lệ trễ hạn theo arm (vạch: ngưỡng 0,5%)">
          <ViolationBars arms={arms} />
        </Card>
        <Card title="CDF latency (trục ngang log)">
          <LatencyCdf arms={arms} />
        </Card>
      </div>
      <OverrideAnalysis arms={arms} />
    </div>
  )
}

function Swatch({ i }: { i: number }) {
  return <span className="mr-2 inline-block h-2.5 w-2.5 rounded-sm align-middle" style={{ background: ARM_COLORS[i % ARM_COLORS.length] }} />
}

function SummaryTable({ arms }: { arms: ArmOut[] }) {
  return (
    <Card title="Bảng tổng hợp">
      <div className="overflow-x-auto">
        <TableScroll label="Kết quả so sánh nhanh" min="66rem">
          <table className="w-full whitespace-nowrap text-sm tabular-nums [&_td]:pr-4 [&_th]:pr-4">
            <thead className="text-left text-xs text-muted">
              <tr>
                <th className="py-1.5">Cấu hình</th>
                <th>Request</th>
                <th>Trễ hạn</th>
                <th>Ngưỡng 0,5%</th>
                <th>Mean</th>
                <th>P95</th>
                <th>P99</th>
                <th>Override</th>
                <th title="V: có số tham chiếu từng dòng; S: chạy được, không có số từng dòng">Mức</th>
                <th>Kernel gốc</th>
                <th>Paper</th>
              </tr>
            </thead>
            <tbody>
              {arms.map((a, i) => {
                const r = a.result!
                const c = r.check
                return (
                  <tr key={a.id} className="border-t border-line">
                    <td className="py-2 font-sans whitespace-normal">
                      <span className="font-semibold"><Swatch i={i} />{configName(i)} · {a.policy}</span>
                      <div className="mt-1 text-xs text-muted">
                        <p>{observationLabel(a.observer_router, a.observer_guard)}</p>
                        {a.family !== 'none' && <p>{checkpointLabel(a.family, a.seed)}</p>}
                      </div>
                    </td>
                    <td>{r.n.toLocaleString('vi-VN')}</td>
                    <td>{pct(r.violation_rate)}</td>
                    <td>{r.met_budget ? <span className="text-ok">Đạt</span> : <span className="text-bad">Vượt</span>}</td>
                    <td>{ms(r.mean_ms)}</td>
                    <td>{ms(r.p95_ms)}</td>
                    <td>{ms(r.p99_ms)}</td>
                    <td>{pct(r.override_rate, 2)}</td>
                    <td>{c.level}</td>
                    <td>
                      {c.kernel?.status === 'identical' ? (
                        <span className="text-ok">Trùng</span>
                      ) : c.kernel?.status === 'mismatch' ? (
                        <span className="text-bad">Lệch {c.kernel.mismatched_requests}</span>
                      ) : (
                        <span className="text-muted">—</span>
                      )}
                    </td>
                    <td title={c.paper ? `Paper P99 ${num(c.paper.metrics.p99_ms?.paper ?? 0, 3)} ms` : undefined}>
                      {c.paper ? (
                        c.paper.exact ? (
                          <span className="text-ok">Trùng</span>
                        ) : c.paper.within_tolerance ? (
                          <span className="text-warn">≈ trong dung sai</span>
                        ) : (
                          <span className="text-bad">Lệch</span>
                        )
                      ) : (
                        <span className="text-muted">{c.session ? 'phiên tương tác' : c.full === false ? 'một đoạn' : 'không có'}</span>
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </TableScroll>
      </div>
      <p className="mt-2 text-xs text-muted">
        Mọi arm chạy trên cùng đoạn trace (paired). Cột Paper chỉ so khi chạy nguyên workload và cấu hình mức V; “trùng” nghĩa là sai số
        tương đối ≤ 1e-9 (làm tròn khi ghi CSV).
      </p>
    </Card>
  )
}

function ViolationBars({ arms }: { arms: ArmOut[] }) {
  const option = useMemo(
    () => ({
      animation: false,
      grid: { left: 8, right: 64, top: 8, bottom: 24, containLabel: true },
      tooltip: { trigger: 'item', formatter: (p: { name: string; value: number }) => `${p.name}<br/>${pct(p.value)}` },
      xAxis: { type: 'value', ...AXIS, axisLabel: { show: false } },
      yAxis: { type: 'category', inverse: true, ...AXIS, data: arms.map((_, i) => configName(i)) },
      series: [
        {
          type: 'bar',
          barMaxWidth: 18,
          itemStyle: { borderRadius: [0, 4, 4, 0] },
          data: arms.map((a, i) => ({ value: a.result!.violation_rate, itemStyle: { color: ARM_COLORS[i % ARM_COLORS.length] } })),
          label: { show: true, position: 'right', color: '#334155', fontSize: 11, formatter: (p: { value: number }) => pct(p.value, 2) },
          markLine: {
            symbol: 'none',
            precision: 3,
            data: [{ xAxis: BUDGET }],
            lineStyle: { color: '#0f172a', type: 'dashed', width: 1 },
            label: { formatter: '0,5%', color: '#0f172a' },
          },
        },
      ],
    }),
    [arms],
  )
  return <Chart option={option} height={Math.max(160, 44 * arms.length + 40)} />
}

function LatencyCdf({ arms }: { arms: ArmOut[] }) {
  const withCdf = arms.map((a, i) => ({ a, i })).filter(({ a }) => a.result!.check.analysis)
  const option = useMemo(
    () => ({
      animation: false,
      grid: { left: 8, right: 36, top: 16 + 18 * Math.ceil(withCdf.length / 2), bottom: 24, containLabel: true },
      legend: { top: 0, left: 0, width: '100%', textStyle: { color: '#334155', fontSize: 11 }, itemWidth: 14, itemHeight: 2 },
      tooltip: {
        trigger: 'axis',
        axisPointer: { type: 'line' },
        valueFormatter: (v: number) => pct(v, 1),
      },
      xAxis: { type: 'log', min: 1, ...AXIS, name: 'ms', nameTextStyle: { color: '#64748b' }, axisLabel: { ...AXIS.axisLabel, formatter: (v: number) => num(v, 0) } },
      yAxis: { type: 'value', max: 1, ...AXIS, axisLabel: { ...AXIS.axisLabel, formatter: (v: number) => `${num(v * 100, 0)}%` } },
      series: withCdf.map(({ a, i }) => {
        const c = a.result!.check.analysis!.cdf
        return {
          name: configName(i),
          type: 'line',
          showSymbol: false,
          lineStyle: { width: 2, color: ARM_COLORS[i % ARM_COLORS.length] },
          itemStyle: { color: ARM_COLORS[i % ARM_COLORS.length] },
          data: c.ms.map((m, k) => [Math.max(m, 1), c.p[k]]),
        }
      }),
    }),
    [withCdf],
  )
  if (!withCdf.length) return <p className="text-sm text-muted">Không có dữ liệu phân phối latency.</p>
  return (
    <>
      <Chart option={option} height={260} />
      <p className="text-xs text-muted">Các đường trùng khít nghĩa là phân phối latency gần như giống nhau; khác biệt nằm ở phần đuôi (xem P99 trong bảng).</p>
    </>
  )
}

/** Phân tích Guard đổi tuyến của một arm có bật guard. */
function OverrideAnalysis({ arms }: { arms: ArmOut[] }) {
  const guarded = arms.map((a, i) => ({ a, i })).filter(({ a }) => a.observer_guard !== '-' && a.result!.check.analysis)
  const [sel, setSel] = useState(0)
  if (!guarded.length)
    return (
      <Card title="Phân tích Guard đổi tuyến">
        <p className="text-sm text-muted">Không có arm nào bật Runtime Guard.</p>
      </Card>
    )
  const { a, i } = guarded[Math.min(sel, guarded.length - 1)]
  const o = a.result!.check.analysis!.overrides
  return (
    <Card title="Phân tích Guard đổi tuyến">
      <div className="mb-4 flex flex-wrap items-center gap-2">
        {guarded.map((g, k) => (
          <button
            key={g.a.id}
            onClick={() => setSel(k)}
            className={`rounded-full px-3 py-1 text-xs ${k === sel ? 'bg-ink text-white' : 'border border-line hover:border-brand'}`}
          >
            <Swatch i={g.i} />
            {configName(arms.indexOf(g.a))} · {g.a.policy}
          </button>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 text-sm">
        <Fact label="Override" value={`${o.total.toLocaleString('vi-VN')} (${pct(o.rate, 2)})`} />
        <Fact label="Cứu được" value={o.saves.toLocaleString('vi-VN')} hint="Server đề xuất sẽ trễ hạn, server guard chọn thì đúng hạn" />
        <Fact label="Làm hỏng" value={o.losses.toLocaleString('vi-VN')} hint="Server đề xuất kịp hạn, server guard chọn lại trễ" />
        <Fact label="Override vẫn trễ" value={o.override_missed.toLocaleString('vi-VN')} hint="Request bị đổi server nhưng vẫn trễ hạn" />
      </div>
      <div className="mt-4 grid gap-5 xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <div>
          <h3 className="mb-1 text-xs font-medium text-muted">Override và trễ hạn theo thời gian (60 khoảng của đoạn trace)</h3>
          <Timeline o={o} color={ARM_COLORS[i % ARM_COLORS.length]} />
        </div>
        <div>
          <h3 className="mb-1 text-xs font-medium text-muted">Guard đổi từ server nào sang server nào</h3>
          <ByServer o={o} />
        </div>
      </div>
      <div className="mt-4">
        <h3 className="mb-1 text-xs font-medium text-muted">Tỉ lệ bị override theo rủi ro trễ hạn của server đề xuất (ngưỡng θ = 0,5%)</h3>
        <RiskHist o={o} color={ARM_COLORS[i % ARM_COLORS.length]} />
      </div>
    </Card>
  )
}

function Fact({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-lg border border-line px-3 py-2" title={hint}>
      <div className="text-xs text-muted">{label}</div>
      <div className="font-semibold tabular-nums">{value}</div>
      {hint && <div className="text-[11px] leading-tight text-muted">{hint}</div>}
    </div>
  )
}

function Timeline({ o, color }: { o: O; color: string }) {
  const option = useMemo(() => {
    const t = o.timeline.t.map((x) => x / 60)
    return {
      animation: false,
      grid: { left: 8, right: 70, top: 28, bottom: 24, containLabel: true },
      legend: { top: 0, left: 0, textStyle: { color: '#334155', fontSize: 11 }, itemWidth: 14, itemHeight: 2 },
      tooltip: { trigger: 'axis', valueFormatter: (v: number) => pct(v, 2) },
      xAxis: { type: 'value', ...AXIS, name: 'phút', nameTextStyle: { color: '#64748b' }, splitLine: { show: false }, min: 0, max: 'dataMax', axisLabel: { ...AXIS.axisLabel, formatter: (v: number) => num(v, 0) } },
      yAxis: { type: 'value', ...AXIS, axisLabel: { ...AXIS.axisLabel, formatter: (v: number) => `${num(v * 100, 1)}%` } },
      series: [
        {
          name: 'Tỉ lệ override',
          type: 'line',
          showSymbol: false,
          lineStyle: { width: 2, color },
          itemStyle: { color },
          data: t.map((x, k) => [x, o.timeline.override_rate[k]]),
        },
        {
          name: 'Tỉ lệ trễ hạn',
          type: 'line',
          showSymbol: false,
          lineStyle: { width: 2, color: '#0f172a', type: 'dashed' },
          itemStyle: { color: '#0f172a' },
          data: t.map((x, k) => [x, o.timeline.violation_rate[k]]),
        },
      ],
    }
  }, [o, color])
  return <Chart option={option} height={220} />
}

function ByServer({ o }: { o: O }) {
  const option = useMemo(
    () => ({
      animation: false,
      grid: { left: 8, right: 16, top: 28, bottom: 24, containLabel: true },
      legend: { top: 0, left: 0, textStyle: { color: '#334155', fontSize: 11 }, itemWidth: 10, itemHeight: 10 },
      tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
      xAxis: { type: 'category', ...AXIS, data: SERVER.map((s) => `Server ${s}`) },
      yAxis: { type: 'value', minInterval: 1, ...AXIS },
      series: [
        {
          name: 'Bị đổi khỏi (đề xuất)',
          type: 'bar',
          barGap: '10%',
          barMaxWidth: 22,
          itemStyle: { color: '#94a3b8', borderRadius: [4, 4, 0, 0] },
          data: o.from_server,
        },
        {
          name: 'Được chuyển tới',
          type: 'bar',
          barMaxWidth: 22,
          itemStyle: { color: '#334155', borderRadius: [4, 4, 0, 0] },
          data: o.to_server,
        },
      ],
    }),
    [o],
  )
  return <Chart option={option} height={220} />
}

function RiskHist({ o, color }: { o: O; color: string }) {
  const h = o.proposal_risk_hist
  const option = useMemo(() => {
    const labels = h.bins.slice(0, -1).map((b, k) => `${fmtRisk(b)}–${fmtRisk(h.bins[k + 1])}`)
    const rate = h.override.map((v, k) => {
      const n = v + h.keep[k]
      return n ? v / n : null
    })
    return {
      animation: false,
      grid: { left: 8, right: 16, top: 12, bottom: 24, containLabel: true },
      tooltip: {
        trigger: 'axis',
        axisPointer: { type: 'shadow' },
        formatter: (ps: { dataIndex: number }[]) => {
          const k = ps[0].dataIndex
          return `Rủi ro đề xuất ${labels[k]}<br/>Override ${h.override[k].toLocaleString('vi-VN')} / ${(h.override[k] + h.keep[k]).toLocaleString('vi-VN')} request<br/>${rate[k] === null ? '—' : pct(rate[k], 1)}`
        },
      },
      xAxis: { type: 'category', ...AXIS, data: labels },
      yAxis: { type: 'value', max: 1, ...AXIS, axisLabel: { ...AXIS.axisLabel, formatter: (v: number) => `${num(v * 100, 0)}%` } },
      series: [{ type: 'bar', barMaxWidth: 28, itemStyle: { color, borderRadius: [4, 4, 0, 0] }, data: rate }],
    }
  }, [h, color])
  return <Chart option={option} height={200} />
}

function fmtRisk(v: number) {
  if (v === 0) return '0'
  if (v >= 1) return '100%'
  return `${num(v * 100, v < 0.001 ? 2 : v < 0.01 ? 1 : 0)}%`
}
