import { useQuery } from '@tanstack/react-query'
import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { AXIS, Chart } from '../../components/Chart'
import { Card, ModeBadge, PageHeader, Stat } from '../../components/ui'
import { vi } from '../../i18n/vi'
import { api, labApi } from '../../services/api'
import { type SessionConfig, type SimSession, useSimSession } from '../../services/session'
import { BUDGET, ms, num, pct } from '../benchmark/labels'
import { ConfigPanel } from './ConfigPanel'
import { DecisionInspector } from './DecisionInspector'
import { SERVER_COLORS, Topology, TopologyLegend } from './Topology'

export const DEFAULT_CONFIG: SessionConfig = {
  policy: 'Fixed-DDQN+Guard',
  workload_key: '2019-d08-10675309',
  router: 'O',
  guard: 'O',
  family: 'oracle_l2',
  seed: 42,
  start_minute: 0,
  duration_minutes: 10,
}

const SPEEDS = [0.5, 1, 2, 5, 10, 25, 50, 100, 200, 500]

export function SimulationPage() {
  const compat = useQuery({ queryKey: ['compat'], queryFn: () => api.compat() })
  const workloads = useQuery({ queryKey: ['workloads'], queryFn: () => api.workloads() })
  const policies = useQuery({ queryKey: ['policies'], queryFn: labApi.policies })
  const [config, setConfig] = useState<SessionConfig>(DEFAULT_CONFIG)
  const session = useSimSession(config)
  const { info, snapshot } = session

  return (
    <div>
      <PageHeader
        title="Mô phỏng"
        subtitle="Quan sát trực tiếp quá trình định tuyến request: simulator và checkpoint DDQN thật của paper"
        right={<ModeBadge mode={snapshot?.mode === 'interactive' ? 'interactive' : 'verified'} />}
      />
      <div className="flex flex-col gap-5 p-6">
        <Card>
          {compat.data && workloads.data && policies.data ? (
            <ConfigPanel rules={compat.data} policies={policies.data} workloads={workloads.data} value={config} onApply={setConfig} />
          ) : (
            <span className="text-sm text-muted">{vi.loading}</span>
          )}
        </Card>

        {session.error && (
          <div className="flex items-center justify-between rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-700">
            {session.error}
            <button onClick={session.actions.clearError} className="ml-4 text-xs underline">
              Ẩn
            </button>
          </div>
        )}
        <ModeNotice session={session} />

        {!info || !snapshot ? (
          <Card>{session.status === 'error' || session.status === 'closed' ? 'Mất kết nối tới máy chủ mô phỏng.' : 'Đang mở phiên mô phỏng...'}</Card>
        ) : (
          <>
            <Controls session={session} extra={<SaveButton session={session} />} />
            <div className="grid grid-cols-[1fr_340px] gap-5">
              <Card>
                <Topology info={info} snapshot={snapshot} session={session} />
                <div className="mt-2">
                  <TopologyLegend />
                </div>
              </Card>
              <InjectPanel session={session} />
            </div>
            <Metrics session={session} />
            <div className="grid grid-cols-2 gap-5">
              <Card title="Hàng đợi từng server theo thời gian mô phỏng">
                <QueueChart session={session} />
              </Card>
              <Card title="Tỉ lệ trễ hạn tích lũy (vạch: ngưỡng 0,5%)">
                <ViolationChart session={session} />
              </Card>
            </div>
            <div className="grid grid-cols-[1fr_1.4fr] gap-5">
              <DecisionLog session={session} />
              {session.inspected ? (
                <DecisionInspector record={session.inspected} now={snapshot.t} onClose={session.actions.closeInspector} />
              ) : (
                <Card title="Decision Inspector">
                  <p className="text-sm text-muted">Chọn một request trong nhật ký để xem vì sao nó được gửi tới server đó.</p>
                </Card>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  )
}

function ModeNotice({ session }: { session: SimSession }) {
  const { info, snapshot } = session
  if (!info || !snapshot) return null
  const reasons: string[] = []
  if (info.config.start_minute > 0) reasons.push('đoạn trace không bắt đầu từ phút 0')
  if (snapshot.load_scale !== 1) reasons.push(`hệ số tải ×${num(snapshot.load_scale, 1)}`)
  if (session.injections > 0) reasons.push(`đã chèn ${session.injections} lần`)
  if (snapshot.mode === 'interactive') {
    return (
      <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-2.5 text-sm text-amber-800">
        <b>Interactive Simulation</b> ({reasons.join(', ') || 'đã thay đổi tải hoặc chèn request'}): cấu hình khác giao thức thực nghiệm;
        feature inter-arrival và mức tải khác điều kiện train (tải 0,6). Kết quả không đồng nghĩa với kết quả trong paper.
      </div>
    )
  }
  return (
    <div className="rounded-lg border border-green-200 bg-green-50 px-4 py-2 text-sm text-green-800">
      <b>Verified Simulation</b>: chạy đúng trace, đúng tải, quyết định trùng tuyệt đối kernel gốc (đã kiểm ở M2).
      {info.level === 'S' && ' Cấu hình mức S: paper không có số từng dòng cho cấu hình này.'}
    </div>
  )
}

export function Controls({ session, extra }: { session: SimSession; extra?: React.ReactNode }) {
  const { snapshot, info, playing, finished, actions } = session
  const [speedIdx, setSpeedIdx] = useState(3)
  // phiên mới bắt đầu với tốc độ ×1 ở server: gửi lại tốc độ đang chọn
  useEffect(() => {
    if (info) actions.speed(SPEEDS[speedIdx])
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [info])
  if (!snapshot || !info) return null
  const p = snapshot.progress
  const duration = info.slice.duration_s
  return (
    <Card>
      <div className="flex flex-wrap items-center gap-3">
        {playing ? (
          <Btn onClick={actions.pause} primary>
            ❚❚ Tạm dừng
          </Btn>
        ) : (
          <Btn onClick={actions.play} primary disabled={finished}>
            ▶ Chạy
          </Btn>
        )}
        <Btn onClick={actions.step} disabled={finished}>
          Từng bước
        </Btn>
        <Btn onClick={actions.reset}>Reset</Btn>
        <Btn onClick={actions.runToEnd} disabled={finished} title="Định tuyến hết đoạn trace ngay lập tức">
          Chạy đến hết
        </Btn>

        <label className="ml-2 flex items-center gap-2 text-xs text-muted">
          Tốc độ
          <input
            type="range"
            min={0}
            max={SPEEDS.length - 1}
            value={speedIdx}
            onChange={(e) => {
              const i = Number(e.target.value)
              setSpeedIdx(i)
              actions.speed(SPEEDS[i])
            }}
            aria-label="Tốc độ hiển thị"
          />
          <span className="w-12 tabular-nums text-ink">×{num(SPEEDS[speedIdx], SPEEDS[speedIdx] < 1 ? 1 : 0)}</span>
        </label>

        <div className="flex items-center gap-1 text-xs text-muted">
          Cường độ tải
          {info.load_scales.map((k) => (
            <button
              key={k}
              onClick={() => actions.loadScale(k)}
              className={`rounded px-2 py-1 ${snapshot.load_scale === k ? 'bg-brand text-white' : 'border border-line text-ink'}`}
            >
              ×{num(k, 1)}
            </button>
          ))}
        </div>

        {extra}
        <div className="ml-auto text-right text-xs text-muted tabular-nums">
          <div>
            t = {fmtTime(snapshot.t)} / {fmtTime(duration)}
            {finished && <span className="ml-2 font-semibold text-ok">Đã chạy hết đoạn</span>}
          </div>
          <div>
            Request {p.trace_index.toLocaleString('vi-VN')}/{p.trace_total.toLocaleString('vi-VN')} · đã hoàn tất{' '}
            {snapshot.completed.toLocaleString('vi-VN')}
          </div>
        </div>
      </div>
    </Card>
  )
}

export function InjectPanel({ session, note }: { session: SimSession; note?: string }) {
  const { info, actions } = session
  const [func, setFunc] = useState('')
  const [factor, setFactor] = useState(1)
  if (!info) return null
  const selected = info.functions.find((f) => f.func_id === func) ?? info.functions[0]
  return (
    <Card title="Gửi request">
      <div className="grid grid-cols-2 gap-2">
        {(
          [
            ['light', '+ Request nhẹ'],
            ['medium', '+ Request vừa'],
            ['heavy', '+ Request nặng'],
            ['burst', `+ Burst ${info.burst_size}`],
          ] as const
        ).map(([kind, label]) => (
          <Btn key={kind} onClick={() => actions.inject(kind, undefined, factor)}>
            {label}
          </Btn>
        ))}
      </div>
      <p className="mt-2 text-xs text-muted">
        {note ??
          'Chọn ngẫu nhiên một hàm trong nhóm theo tỉ trọng xuất hiện trong trace; service demand lấy mẫu từ phân phối thực nghiệm của hàm.'}
      </p>
      <details className="mt-3 text-sm">
        <summary className="cursor-pointer text-xs font-medium text-muted">Nâng cao</summary>
        <div className="mt-2 flex flex-col gap-2">
          <select value={selected?.func_id} onChange={(e) => setFunc(e.target.value)} className="rounded-md border border-line px-2 py-1.5 text-sm">
            {info.functions.map((f) => (
              <option key={f.func_id} value={f.func_id}>
                {f.func_id} · {f.complexity} · p50 {ms(f.est_p50 * 1000)} · deadline {num(f.deadline, 2)} s
              </option>
            ))}
          </select>
          <label className="flex items-center gap-2 text-xs text-muted">
            Deadline
            <select value={factor} onChange={(e) => setFactor(Number(e.target.value))} className="rounded border border-line px-1.5 py-1 text-ink">
              {info.deadline_factors.map((k) => (
                <option key={k} value={k}>
                  {k === 1 ? 'chuẩn (slo)' : `chặt: ${num(k, 2)} × slo`}
                </option>
              ))}
            </select>
          </label>
          <Btn onClick={() => selected && actions.inject('function', selected.func_id, factor)}>+ Gửi hàm đã chọn</Btn>
        </div>
      </details>
    </Card>
  )
}

function Metrics({ session }: { session: SimSession }) {
  const m = session.snapshot!.metrics
  const vr = m.violation_rate
  return (
    <div className="grid grid-cols-5 gap-4">
      <Stat label="Mean latency" value={ms(m.mean_ms)} />
      <Stat label="P95 latency" value={ms(m.p95_ms)} />
      <Stat label="P99 latency" value={ms(m.p99_ms)} />
      <Stat
        label="Deadline miss"
        value={pct(vr)}
        hint={vr === null ? 'Chưa có request hoàn tất' : vr <= BUDGET ? '✓ Trong ngưỡng 0,5%' : '✗ Vượt ngưỡng 0,5%'}
      />
      <Stat label="Guard override" value={pct(m.override_rate, 2)} hint="Tỉ lệ request bị guard đổi server" />
    </div>
  )
}

function QueueChart({ session }: { session: SimSession }) {
  const { series, snapshot } = session
  const option = useMemo(
    () => ({
      animation: false,
      grid: { left: 8, right: 28, top: 28, bottom: 24, containLabel: true },
      legend: { top: 0, right: 0, textStyle: { color: '#334155', fontSize: 11 }, itemWidth: 14, itemHeight: 2 },
      tooltip: { trigger: 'axis', valueFormatter: (v: number) => `${v} request` },
      xAxis: { type: 'value', ...AXIS, splitLine: { show: false }, axisLabel: { ...AXIS.axisLabel, formatter: (v: number) => fmtTime(v) }, min: 'dataMin', max: 'dataMax' },
      yAxis: { type: 'value', minInterval: 1, ...AXIS },
      series: (snapshot?.servers ?? []).map((s, j) => ({
        name: `Server ${s.name}`,
        type: 'line',
        showSymbol: false,
        lineStyle: { width: 2, color: SERVER_COLORS[j] },
        itemStyle: { color: SERVER_COLORS[j] },
        endLabel: { show: true, formatter: s.name, color: '#334155', fontSize: 11 },
        data: series.map((p) => [p.t, p.queue[j]]),
      })),
    }),
    [series, snapshot?.servers],
  )
  if (!series.length) return <Empty />
  return <Chart option={option} height={220} />
}

function ViolationChart({ session }: { session: SimSession }) {
  const { series } = session
  const option = useMemo(
    () => ({
      animation: false,
      grid: { left: 8, right: 40, top: 16, bottom: 24, containLabel: true },
      tooltip: { trigger: 'axis', valueFormatter: (v: number) => pct(v) },
      xAxis: { type: 'value', ...AXIS, splitLine: { show: false }, axisLabel: { ...AXIS.axisLabel, formatter: (v: number) => fmtTime(v) }, min: 'dataMin', max: 'dataMax' },
      yAxis: { type: 'value', ...AXIS, axisLabel: { ...AXIS.axisLabel, formatter: (v: number) => `${num(v * 100, 2)}%` } },
      series: [
        {
          name: 'Tỉ lệ trễ hạn',
          type: 'line',
          showSymbol: false,
          lineStyle: { width: 2, color: '#2563eb' },
          itemStyle: { color: '#2563eb' },
          data: series.filter((p) => p.violation_rate !== null).map((p) => [p.t, p.violation_rate]),
          markLine: {
            symbol: 'none',
            data: [{ yAxis: BUDGET }],
            lineStyle: { color: '#0f172a', type: 'dashed', width: 1 },
            label: { formatter: '0,5%', color: '#0f172a' },
          },
        },
      ],
    }),
    [series],
  )
  if (!series.some((p) => p.violation_rate !== null)) return <Empty />
  return <Chart option={option} height={220} />
}

export function DecisionLog({ session, title = 'Nhật ký quyết định (mẫu)' }: { session: SimSession; title?: string }) {
  const { log, snapshot, actions, inspected } = session
  const names = ['A', 'B', 'C']
  return (
    <Card title={title}>
      {!log.length ? (
        <p className="text-sm text-muted">Bấm Chạy hoặc Từng bước để bắt đầu.</p>
      ) : (
        <div className="max-h-80 overflow-y-auto">
          <table className="w-full text-xs tabular-nums">
            <thead className="sticky top-0 bg-panel text-left text-muted">
              <tr>
                <th className="py-1">#</th>
                <th>t</th>
                <th>Hàm</th>
                <th>Server</th>
                <th>Kết quả</th>
              </tr>
            </thead>
            <tbody>
              {log.map((d) => {
                const done = d.end <= snapshot!.t
                return (
                  <tr
                    key={`${d.id}`}
                    onClick={() => actions.inspect(d.id)}
                    className={`cursor-pointer border-t border-line hover:bg-slate-50 ${inspected?.req_id === d.id ? 'bg-blue-50' : ''}`}
                  >
                    <td className="py-1">
                      {d.source === 'injected' ? <span className="font-medium text-violet-700">+{d.id}</span> : d.id}
                    </td>
                    <td>{fmtTime(d.t)}</td>
                    <td>
                      {d.func_id}
                      {d.complexity ? <span className="text-muted"> · {d.complexity}</span> : null}
                    </td>
                    <td>
                      {d.override ? (
                        <span className="text-amber-700" title="Runtime Guard đổi server">
                          {names[d.proposed]} → {names[d.server]}
                        </span>
                      ) : (
                        names[d.server]
                      )}
                    </td>
                    <td>{done ? (d.missed ? <span className="text-bad">✗ trễ</span> : <span className="text-ok">✓</span>) : <span className="text-muted">…</span>}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
      <p className="mt-2 text-xs text-muted">Mỗi nhịp chỉ ghi vài request mẫu và mọi request chèn vào. Bấm một dòng để mở Decision Inspector.</p>
    </Card>
  )
}

export function Btn({ children, onClick, primary, disabled, title }: { children: React.ReactNode; onClick: () => void; primary?: boolean; disabled?: boolean; title?: string }) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      title={title}
      className={`rounded-md px-3 py-1.5 text-sm disabled:opacity-40 ${
        primary ? 'bg-brand font-medium text-white' : 'border border-line bg-panel hover:border-brand'
      }`}
    >
      {children}
    </button>
  )
}

function Empty() {
  return <div className="flex h-[220px] items-center justify-center text-sm text-muted">Chưa có dữ liệu</div>
}

/** Lưu trạng thái phiên hiện tại (cấu hình + lịch can thiệp + kết quả) vào Lịch sử. */
export function SaveButton({ session }: { session: SimSession }) {
  const done = session.snapshot ? session.snapshot.completed > 0 : false
  return (
    <span className="flex items-center gap-2">
      <Btn onClick={() => session.actions.save()} disabled={!done || session.saving} title={done ? 'Lưu cấu hình, lịch can thiệp và kết quả hiện tại' : 'Chưa có request nào hoàn tất'}>
        {session.saving ? 'Đang lưu...' : 'Lưu vào Lịch sử'}
      </Btn>
      {session.saved && (
        <Link to={`/history/${session.saved}`} className="text-xs text-brand hover:underline">
          Đã lưu #{session.saved}
        </Link>
      )}
    </span>
  )
}

export function fmtTime(s: number) {
  const m = Math.floor(s / 60)
  const sec = Math.floor(s % 60)
  return `${m}:${String(sec).padStart(2, '0')}`
}
