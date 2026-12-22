
import { useQuery } from '@tanstack/react-query'
import { createContext, useContext, useEffect, useMemo, useState } from 'react'
import { Link, useMatch } from 'react-router-dom'
import { AXIS, Chart } from '../../components/Chart'
import { Card, ModeBadge, PageHeader, Stat, TableScroll } from '../../components/ui'
import { workloadLabel } from '../../i18n/experiment'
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

const SPEEDS = [0.5, 1, 2, 5, 10, 25, 50]
const ADVANCED_SPEEDS = [100, 200, 500]

const SimulationContext = createContext<{
  config: SessionConfig
  setConfig: (value: SessionConfig) => void
  session: SimSession
  speed: number
  setSpeed: (speed: number) => void
} | null>(null)

// Mở kết nối khi vào Mô phỏng lần đầu. Chuyển trang chỉ tháo phần hiển thị.
export function SimulationProvider({ children }: { children: React.ReactNode }) {
  const visible = !!useMatch('/simulation')
  const [started, setStarted] = useState(false)
  const [config, setConfig] = useState<SessionConfig>(DEFAULT_CONFIG)
  const [speed, setSpeed] = useState(5)
  useEffect(() => {
    if (visible) setStarted(true)
  }, [visible])
  const session = useSimSession(started ? config : null)
  return (
    <SimulationContext.Provider value={{ config, setConfig, session, speed, setSpeed }}>
      {children}
    </SimulationContext.Provider>
  )
}

export function SimulationPage() {
  const compat = useQuery({ queryKey: ['compat'], queryFn: () => api.compat() })
  const workloads = useQuery({ queryKey: ['workloads'], queryFn: () => api.workloads() })
  const policies = useQuery({ queryKey: ['policies'], queryFn: labApi.policies })
  const { config, setConfig, session, speed, setSpeed } = useContext(SimulationContext)!
  const { info, snapshot } = session
  const activeConfig = info?.config ?? config

  return (
    <div className="sim-preview">
      <PageHeader
        title="Mô phỏng"
        subtitle="Theo dõi định tuyến và hàng đợi trên ba máy chủ."
        right={snapshot && <div className="session-line"><span data-live={session.playing}>{session.status !== 'ready' ? 'Mất kết nối' : session.finished ? 'Đã hoàn tất' : session.playing ? 'Đang chạy' : snapshot.dispatched ? 'Tạm dừng' : 'Sẵn sàng'}</span><ModeBadge mode={snapshot.mode} /></div>}
      />
      <div className="page-body flex flex-col gap-4">
        <Card className="sim-config">
          <div className="mb-3 flex flex-wrap gap-x-6 gap-y-2 text-sm">
            <div><span className="block text-xs text-muted">Thuật toán</span><b>{activeConfig.policy}</b></div>
            <div><span className="block text-xs text-muted">Tải đầu vào</span>{workloadLabel(activeConfig.workload_key) ?? 'Dữ liệu tùy chỉnh'}</div>
          </div>
          <details>
            <summary className="text-sm font-semibold text-brand">Cấu hình mô phỏng</summary>
            <div className="mt-4 border-t border-line pt-4">
              {compat.isError || workloads.isError || policies.isError ? (
                <p className="text-sm text-bad">{vi.error}</p>
              ) : compat.data && workloads.data && policies.data ? (
                <ConfigPanel rules={compat.data} policies={policies.data} workloads={workloads.data} value={config} onApply={setConfig} />
              ) : (
                <p className="text-sm text-muted">{vi.loading}</p>
              )}
            </div>
          </details>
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
            <div className="sim-workspace">
              <div className="simulation-tools grid min-w-0 gap-4">
                <Controls session={session} playback={{ speed, setSpeed }} extra={<SaveButton session={session} />} />
                <InjectPanel session={session} />
              </div>
              <Card title="Sơ đồ định tuyến" className="sim-graph">
                <Topology info={info} snapshot={snapshot} session={session} />
                <TopologyLegend />
              </Card>
            </div>
            <Metrics session={session} />
            <div className="grid gap-4 xl:grid-cols-2">
              <Card title="Hàng đợi từng máy chủ theo thời gian mô phỏng">
                <QueueChart session={session} />
              </Card>
              <Card title="Tỷ lệ trễ hạn tích lũy (vạch: ngưỡng 0,5%)">
                <ViolationChart session={session} />
              </Card>
            </div>
            <div className="grid gap-4 2xl:grid-cols-[minmax(0,1fr)_minmax(0,1.35fr)]">
              <DecisionLog session={session} />
              {session.inspected ? (
                <DecisionInspector record={session.inspected} now={snapshot.t} onClose={session.actions.closeInspector} />
              ) : (
                <Card title="Chi tiết định tuyến">
                  <p className="text-sm text-muted">Chọn “Xem quyết định” trong nhật ký để xem lý do chọn máy chủ.</p>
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
        <b>{vi.modes.interactive}</b> ({reasons.join(', ') || 'đã thay đổi tải hoặc chèn yêu cầu'}): kết quả theo tải tùy chỉnh, có thể khác điều kiện huấn luyện và kiểm chứng.
      </div>
    )
  }
  return (
    <div className="rounded-lg border border-green-200 bg-green-50 px-4 py-2 text-sm text-green-800">
      <b>{vi.modes.verified}</b>: Giữ nguyên chuỗi yêu cầu và mức tải gốc.
      {info.level === 'S' && ' Cấu hình mức S: Bài báo không có số tham chiếu cho cấu hình này.'}
    </div>
  )
}

export function Controls({ session, extra, playback }: {
  session: SimSession
  extra?: React.ReactNode
  playback?: { speed: number; setSpeed: (speed: number) => void }
}) {
  const { snapshot, info, playing, finished, actions } = session
  const [localSpeed, setLocalSpeed] = useState(5)
  const { speed, setSpeed } = playback ?? { speed: localSpeed, setSpeed: setLocalSpeed }
  // phiên mới bắt đầu với tốc độ ×1 ở server: gửi lại tốc độ đang chọn
  useEffect(() => {
    if (info) actions.speed(speed)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [info])
  if (!snapshot || !info) return null
  const p = snapshot.progress
  const duration = info.slice.duration_s
  const isAdvancedSpeed = ADVANCED_SPEEDS.includes(speed)
  function changeSpeed(value: number) {
    setSpeed(value)
    actions.speed(value)
  }
  return (
    <Card title="Điều khiển mô phỏng" className="sim-controls">
      <div className="flex flex-wrap items-center gap-3">
        {playing ? (
          <Btn onClick={actions.pause} primary>
            Tạm dừng
          </Btn>
        ) : (
          <Btn onClick={actions.play} primary disabled={finished}>
            Chạy
          </Btn>
        )}
        <Btn onClick={actions.step} disabled={finished}>
          Từng bước
        </Btn>
        <Btn onClick={actions.reset}>Đặt lại</Btn>
        <Btn onClick={actions.runToEnd} disabled={finished} title="Định tuyến hết đoạn trace ngay lập tức">
          Chạy đến hết
        </Btn>

        <label className="flex items-center gap-2 text-xs text-muted">
          Tốc độ
          <select
            aria-label="Tốc độ hiển thị"
            className="rounded-md border border-line px-2 py-1 text-ink tabular-nums"
            value={speed}
            onChange={(e) => changeSpeed(Number(e.target.value))}
          >
            {SPEEDS.map((value) => (
              <option key={value} value={value}>×{num(value, value < 1 ? 1 : 0)}</option>
            ))}
            {isAdvancedSpeed && <option value={speed} disabled>×{speed} (nâng cao)</option>}
          </select>
        </label>

        {extra}
        <details className="w-full">
          <summary className="text-xs font-medium text-muted">Tốc độ nâng cao</summary>
          <div className="mt-2 flex flex-wrap gap-2" role="group" aria-label="Tốc độ nâng cao">
            {ADVANCED_SPEEDS.map((value) => (
              <button key={value} type="button" aria-pressed={speed === value} onClick={() => changeSpeed(value)}
                className={`rounded-md px-2 py-1 text-xs tabular-nums ${speed === value ? 'bg-brand text-white' : 'border border-line text-ink'}`}
              >
                ×{value}
              </button>
            ))}
          </div>
        </details>
        <div className="w-full border-t border-line pt-2 text-xs leading-relaxed text-muted tabular-nums">
          <progress aria-label="Tiến độ theo thời gian" value={Math.min(snapshot.t, duration)} max={duration || 1} />
          {finished ? (
            <div className="flex flex-wrap gap-x-1">
              <span className="font-semibold text-ok">Đã hoàn tất</span>
              <span>· Thời lượng đầu vào <strong>{fmtTime(duration)}</strong></span>
              <span>· Thời gian mô phỏng <strong>{fmtTime(snapshot.t)}</strong></span>
            </div>
          ) : (
            <div>Thời gian <strong>{fmtTime(snapshot.t)}</strong> / {fmtTime(duration)}</div>
          )}
          <div>
            Yêu cầu {p.trace_index.toLocaleString('vi-VN')}/{p.trace_total.toLocaleString('vi-VN')} · đã hoàn tất{' '}
            {snapshot.completed.toLocaleString('vi-VN')}
          </div>
        </div>
      </div>
    </Card>
  )
}

export function InjectPanel({ session, note }: { session: SimSession; note?: string }) {
  const { info, snapshot, actions } = session
  const [func, setFunc] = useState('')
  const [factor, setFactor] = useState(1)
  if (!info || !snapshot) return null
  const selected = info.functions.find((f) => f.func_id === func) ?? info.functions[0]
  return (
    <Card title="Can thiệp tải" className="sim-inject">
      <div className="flex flex-wrap items-center gap-2">
        {(
          [
            ['light', 'Gửi yêu cầu nhẹ'],
            ['medium', 'Gửi yêu cầu vừa'],
            ['heavy', 'Gửi yêu cầu nặng'],
            ['burst', `Tạo tải đột biến (${info.burst_size})`],
          ] as const
        ).map(([kind, label]) => (
          <Btn key={kind} onClick={() => actions.inject(kind, undefined, factor)}>
            {label}
          </Btn>
        ))}
      </div>
      <details className="mt-3 text-sm">
        <summary className="text-xs font-medium text-muted">Tùy chọn tải, hàm và hạn xử lý</summary>
        <p className="mt-2 text-xs text-muted">
          {note ?? 'Yêu cầu chèn được lấy mẫu từ các hàm và phân phối thời gian xử lý trong dữ liệu thực nghiệm.'}
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-muted">
          Hệ số tải
          {info.load_scales.map((k) => (
            <button
              key={k}
              onClick={() => actions.loadScale(k)}
              aria-pressed={snapshot.load_scale === k}
              className={`rounded px-2 py-1 ${snapshot.load_scale === k ? 'bg-brand text-white' : 'border border-line text-ink'}`}
            >
              ×{num(k, 1)}
            </button>
          ))}
        </div>
        <div className="mt-2 flex flex-col gap-2">
          <select aria-label="Hàm cần gửi" value={selected?.func_id} onChange={(e) => setFunc(e.target.value)} className="rounded-md border border-line px-2 py-1.5 text-sm">
            {info.functions.map((f) => (
              <option key={f.func_id} value={f.func_id}>
                {f.func_id} · {f.complexity} · p50 {ms(f.est_p50 * 1000)} · deadline {num(f.deadline, 2)} s
              </option>
            ))}
          </select>
          <label className="flex items-center gap-2 text-xs text-muted">
            Hạn xử lý
            <select value={factor} onChange={(e) => setFactor(Number(e.target.value))} className="rounded border border-line px-1.5 py-1 text-ink">
              {info.deadline_factors.map((k) => (
                <option key={k} value={k}>
                  {k === 1 ? 'chuẩn (slo)' : `chặt: ${num(k, 2)} × slo`}
                </option>
              ))}
            </select>
          </label>
          <Btn onClick={() => selected && actions.inject('function', selected.func_id, factor)}>Gửi hàm đã chọn</Btn>
        </div>
      </details>
    </Card>
  )
}

function Metrics({ session }: { session: SimSession }) {
  const m = session.snapshot!.metrics
  const vr = m.violation_rate
  return (
    <div className="metric-strip" data-slo={vr === null ? undefined : vr <= BUDGET ? "ok" : "bad"}>
      <Stat label="Độ trễ trung bình" value={ms(m.mean_ms)} />
      <Stat label="Độ trễ P95" value={ms(m.p95_ms)} />
      <Stat label="Độ trễ P99" value={ms(m.p99_ms)} />
      <Stat
        label="Tỷ lệ trễ hạn"
        value={pct(vr)}
        hint={vr === null ? 'Chưa có yêu cầu hoàn tất' : vr <= BUDGET ? 'Trong ngưỡng 0,5%' : 'Vượt ngưỡng 0,5%'}
      />
      <Stat label="Guard đổi tuyến" value={pct(m.override_rate, 2)} hint="Tỷ lệ yêu cầu bị đổi máy chủ" />
    </div>
  )
}

function QueueChart({ session }: { session: SimSession }) {
  const { series, snapshot, injectionMarks } = session
  const latest = injectionMarks.at(-1)
  const option = useMemo(
    () => ({
      animation: false,
      grid: { left: 8, right: 28, top: latest ? 46 : 28, bottom: 24, containLabel: true },
      legend: { top: 0, right: 0, textStyle: { color: '#334155', fontSize: 11 }, itemWidth: 14, itemHeight: 2 },
      tooltip: { trigger: 'axis', valueFormatter: (v: number) => `${v} yêu cầu` },
      xAxis: { type: 'value', ...AXIS, splitLine: { show: false }, axisLabel: { ...AXIS.axisLabel, formatter: (v: number) => fmtTime(v) }, min: Math.min(series[0]?.t ?? 0, injectionMarks[0]?.t ?? Infinity), max: Math.max(series.at(-1)?.t ?? 0, latest?.t ?? 0, 0.1) },
      yAxis: { type: 'value', minInterval: 1, ...AXIS },
      series: (snapshot?.servers ?? []).map((s, j) => ({
        name: `Máy chủ ${s.name}`,
        type: 'line',
        showSymbol: false,
        lineStyle: { width: 2, color: SERVER_COLORS[j] },
        itemStyle: { color: SERVER_COLORS[j] },
        endLabel: { show: true, formatter: s.name, color: '#334155', fontSize: 11 },
        data: series.map((p) => [p.t, p.queue[j]]),
        markLine: j === 0 && latest ? {
          symbol: 'none',
          lineStyle: { color: '#7c3aed', type: 'dashed', width: 1.5 },
          data: injectionMarks.map(mark => ({
            xAxis: mark.t,
            name: `Chèn ${mark.count} · ${fmtTime(mark.t)}`,
            label: {
              show: mark === latest, formatter: '{b}', position: 'end',
              align: mark.t < (series.at(-1)?.t ?? 0) / 2 ? 'left' : 'right',
              color: '#6d28d9', fontSize: 11, fontWeight: 600,
            },
          })),
        } : undefined,
      })),
    }),
    [series, snapshot?.servers, injectionMarks, latest],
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
          name: 'Tỷ lệ trễ hạn',
          type: 'line',
          showSymbol: false,
          lineStyle: { width: 2, color: '#2563eb' },
          itemStyle: { color: '#2563eb' },
          data: series.filter((p) => p.violation_rate !== null).map((p) => [p.t, p.violation_rate]),
          markLine: {
            symbol: 'none',
            precision: 3,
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
          <TableScroll label="Nhật ký định tuyến" min="33rem">
            <table className="w-full text-xs tabular-nums">
              <thead className="sticky top-0 bg-panel text-left text-muted">
                <tr>
                  <th className="py-1">Yêu cầu</th>
                  <th>Thời gian</th>
                  <th>Hàm</th>
                  <th>Máy chủ</th>
                  <th>Kết quả</th>
                </tr>
              </thead>
              <tbody>
                {log.map((d) => {
                  const done = d.end <= snapshot!.t
                  return (
                    <tr
                      key={`${d.id}`}
                      className={`border-t border-line hover:bg-slate-50 ${inspected?.req_id === d.id ? 'bg-blue-50' : d.source === 'injected' ? 'bg-violet-50 shadow-[inset_3px_0_#7c3aed]' : ''}`}
                    >
                      <td className="py-1">
                        <button
                          aria-label={`Xem quyết định cho yêu cầu ${d.id}`}
                          aria-pressed={inspected?.req_id === d.id}
                          data-inspect-request={d.id}
                          onClick={() => actions.inspect(d.id)}
                          className="flex flex-wrap gap-x-1 rounded py-1.5 text-left font-medium text-brand underline-offset-2 hover:underline"
                        >
                          <span className={d.source === 'injected' ? 'rounded bg-violet-100 px-1 font-semibold text-violet-900' : 'text-ink'}>
                            {d.source === 'injected' ? `Chèn +${d.id}` : `#${d.id}`}
                          </span>
                          <span>Xem quyết định</span>
                        </button>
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
                      <td>{done ? (d.missed ? <span className="text-bad">Trễ hạn</span> : <span className="text-ok">Đúng hạn</span>) : <span className="text-muted">Đang xử lý</span>}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </TableScroll>
        </div>
      )}
      <p className="mt-2 text-xs text-muted">Nhật ký hiển thị một số yêu cầu mẫu và tất cả yêu cầu chèn.</p>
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
