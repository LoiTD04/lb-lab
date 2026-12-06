import { useEffect, useRef, useState } from 'react'
import type { CompactDispatch, SessionInfo, SimSession, Snapshot } from '../../services/session'

export const SERVER_COLORS = ['#2563eb', '#0d9488', '#ea580c']
const INJECTED = '#7c3aed'
const TRACE = '#475569'
const FLIGHT_MS = 900
const MAX_TRACE_DOTS_PER_S = 30
const MAX_QUEUE_DOTS = 14
const RESULT_MS = 1400

const W = 960
const H = 440
const SRC = { x: 70, y: 220 }
const LB = { x: 232, y: 155, w: 222, h: 130 }
const SV = { x: 640, w: 310, h: 124, ys: [10, 158, 306] }
const RADIUS: Record<string, number> = { light: 4, medium: 5.5, heavy: 7 }

interface Dot extends CompactDispatch {
  born: number
}
interface Result {
  id: number
  server: number
  missed: boolean
  shown: number
}

function lbOut() {
  return { x: LB.x + LB.w, y: LB.y + LB.h / 2 }
}
function serverIn(j: number) {
  return { x: SV.x, y: SV.ys[j] + SV.h / 2 }
}
function curve(j: number) {
  const a = lbOut()
  const b = serverIn(j)
  const mx = (a.x + b.x) / 2
  return `M${a.x},${a.y} C${mx},${a.y} ${mx},${b.y} ${b.x},${b.y}`
}
function pointOnCurve(j: number, t: number) {
  const a = lbOut()
  const b = serverIn(j)
  const mx = (a.x + b.x) / 2
  const u = 1 - t
  const x = u * u * u * a.x + 3 * u * u * t * mx + 3 * u * t * t * mx + t * t * t * b.x
  const y = u * u * u * a.y + 3 * u * u * t * a.y + 3 * u * t * t * b.y + t * t * t * b.y
  return { x, y }
}

/** Sơ đồ nguồn → Load Balancer → 3 server. Worker bận và hàng đợi lấy từ snapshot thật của server. */
export function Topology({ info, snapshot, session }: { info: SessionInfo; snapshot: Snapshot; session: SimSession }) {
  const [dots, setDots] = useState<Dot[]>([])
  const [results, setResults] = useState<Result[]>([])
  const [override, setOverride] = useState<{ from: number; to: number; at: number } | null>(null)
  const [now, setNow] = useState(() => performance.now())
  const bucket = useRef({ tokens: MAX_TRACE_DOTS_PER_S, last: performance.now() })
  const pendingResults = useRef<CompactDispatch[]>([])
  const simT = useRef(snapshot.t)
  simT.current = snapshot.t

  // nhận request mẫu mới; request chèn vào luôn được vẽ, request trace bị giới hạn số chấm mỗi giây
  useEffect(
    () =>
      session.onDispatch((items) => {
        const t = performance.now()
        const b = bucket.current
        b.tokens = Math.min(MAX_TRACE_DOTS_PER_S, b.tokens + ((t - b.last) / 1000) * MAX_TRACE_DOTS_PER_S)
        b.last = t
        const accepted = items.filter((d) => {
          if (d.source === 'injected') return true
          if (b.tokens >= 1) {
            b.tokens -= 1
            return true
          }
          return false
        })
        if (!accepted.length) return
        setDots((prev) => [...prev, ...accepted.map((d) => ({ ...d, born: t }))].slice(-60))
        pendingResults.current.push(...accepted)
        const ov = accepted.findLast((d) => d.override)
        if (ov) setOverride({ from: ov.proposed, to: ov.server, at: t })
      }),
    [session],
  )

  // vòng animation
  useEffect(() => {
    let raf = 0
    const loop = () => {
      const t = performance.now()
      setNow(t)
      setDots((prev) => (prev.some((d) => t - d.born >= FLIGHT_MS) ? prev.filter((d) => t - d.born < FLIGHT_MS) : prev))
      // request mẫu đã hoàn tất theo đồng hồ mô phỏng: hiện dấu đúng hạn / trễ hạn
      const done = pendingResults.current.filter((d) => d.end <= simT.current)
      if (done.length) {
        pendingResults.current = pendingResults.current.filter((d) => d.end > simT.current)
        setResults((prev) => [...prev, ...done.map((d) => ({ id: d.id, server: d.server, missed: d.missed, shown: t }))].slice(-30))
      }
      setResults((prev) => (prev.some((r) => t - r.shown > RESULT_MS) ? prev.filter((r) => t - r.shown <= RESULT_MS) : prev))
      raf = requestAnimationFrame(loop)
    }
    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [])

  // phiên mới: xóa hình cũ
  useEffect(() => {
    setDots([])
    setResults([])
    setOverride(null)
    pendingResults.current = []
  }, [info])

  const activePaths = new Set(dots.filter((d) => now - d.born > FLIGHT_MS / 2).map((d) => d.server))
  const ovActive = override && now - override.at < 1200
  const policy = info.config.policy
  const obsLabel = (o: string) => (o === 'O' ? 'Oracle' : o === 'E' ? 'Estimated' : '—')

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Sơ đồ định tuyến request">
      {/* nguồn */}
      <g>
        <circle cx={SRC.x} cy={SRC.y} r={34} fill="#f1f5f9" stroke="#cbd5e1" />
        <text x={SRC.x} y={SRC.y - 4} textAnchor="middle" fontSize={14} fill="#0f172a" fontWeight={600}>
          Request
        </text>
        <text x={SRC.x} y={SRC.y + 12} textAnchor="middle" fontSize={12} fill="#64748b">
          {info.dataset === '2019' ? 'Azure 2019' : 'Azure 2021'}
        </text>
      </g>
      <line x1={SRC.x + 34} y1={SRC.y} x2={LB.x} y2={SRC.y} stroke="#cbd5e1" strokeWidth={2} />

      {/* đường tới server */}
      {[0, 1, 2].map((j) => (
        <path
          key={j}
          d={curve(j)}
          fill="none"
          stroke={activePaths.has(j) ? SERVER_COLORS[j] : '#cbd5e1'}
          strokeWidth={activePaths.has(j) ? 3 : 2}
          opacity={activePaths.has(j) ? 0.9 : 1}
        />
      ))}

      {/* Load Balancer */}
      <g>
        <rect
          x={LB.x}
          y={LB.y}
          width={LB.w}
          height={LB.h}
          rx={12}
          fill="#ffffff"
          stroke={ovActive ? '#d97706' : '#2563eb'}
          strokeWidth={ovActive ? 3 : 2}
        />
        <text x={LB.x + LB.w / 2} y={LB.y + 24} textAnchor="middle" fontSize={15} fontWeight={600} fill="#0f172a">
          Load Balancer
        </text>
        <text x={LB.x + LB.w / 2} y={LB.y + 44} textAnchor="middle" fontSize={13} fill="#334155">
          {policy}
        </text>
        <text x={LB.x + LB.w / 2} y={LB.y + 64} textAnchor="middle" fontSize={12.5} fill={info.guard_enabled ? '#15803d' : '#64748b'}>
          Runtime Deadline Guard: {info.guard_enabled ? 'ON' : 'OFF'}
        </text>
        <text x={LB.x + LB.w / 2} y={LB.y + 82} textAnchor="middle" fontSize={12} fill="#64748b">
          Router: {obsLabel(info.observers.router)}
          {info.guard_enabled ? ` · Guard: ${obsLabel(info.observers.guard)}` : ''}
        </text>
        {ovActive && (
          <text x={LB.x + LB.w / 2} y={LB.y + 104} textAnchor="middle" fontSize={13} fontWeight={600} fill="#b45309">
            Guard override: {snapshot.servers[override.from].name} → {snapshot.servers[override.to].name}
          </text>
        )}
      </g>

      {/* server */}
      {snapshot.servers.map((s, j) => {
        const y = SV.ys[j]
        const slot = 26
        const res = results.filter((r) => r.server === j).slice(-1)[0]
        return (
          <g key={s.name}>
            <rect x={SV.x} y={y} width={SV.w} height={SV.h} rx={12} fill="#ffffff" stroke={SERVER_COLORS[j]} strokeWidth={2} />
            <text x={SV.x + 14} y={y + 22} fontSize={15} fontWeight={600} fill="#0f172a">
              Server {s.name}
            </text>
            <text x={SV.x + 96} y={y + 22} fontSize={13} fill="#64748b">
              Speed ×{s.speed.toLocaleString('vi-VN')}
            </text>
            {/* worker */}
            {Array.from({ length: s.workers }, (_, k) => (
              <rect
                key={k}
                x={SV.x + 14 + k * (slot + 6)}
                y={y + 34}
                width={slot}
                height={slot}
                rx={4}
                fill={k < s.busy ? SERVER_COLORS[j] : '#f1f5f9'}
                stroke={k < s.busy ? SERVER_COLORS[j] : '#cbd5e1'}
              />
            ))}
            {/* hàng đợi */}
            {Array.from({ length: Math.min(s.queue, MAX_QUEUE_DOTS) }, (_, k) => (
              <circle key={k} cx={SV.x + 20 + k * 13} cy={y + 80} r={4.5} fill={SERVER_COLORS[j]} opacity={0.45} />
            ))}
            {s.queue > MAX_QUEUE_DOTS && (
              <text x={SV.x + 20 + MAX_QUEUE_DOTS * 13} y={y + 84} fontSize={13} fill="#334155">
                +{s.queue - MAX_QUEUE_DOTS}
              </text>
            )}
            <text x={SV.x + 14} y={y + 106} fontSize={13} fill="#334155">
              Workers {s.busy}/{s.workers} · Queue {s.queue} · Đã nhận {s.received.toLocaleString('vi-VN')}
            </text>
            {res && (
              <text x={SV.x + SV.w - 14} y={y + 24} textAnchor="end" fontSize={14} fontWeight={600} fill={res.missed ? '#dc2626' : '#16a34a'}>
                {res.missed ? '✗ trễ hạn' : '✓ đúng hạn'}
              </text>
            )}
          </g>
        )
      })}

      {/* request đang bay */}
      {dots.map((d) => {
        const p = (now - d.born) / FLIGHT_MS
        const pos =
          p < 0.5
            ? { x: SRC.x + 34 + (LB.x - SRC.x - 34) * (p / 0.5), y: SRC.y }
            : p < 0.6
              ? { x: LB.x + LB.w / 2, y: LB.y + LB.h / 2 }
              : pointOnCurve(d.server, (p - 0.6) / 0.4)
        const r = RADIUS[d.complexity ?? 'medium'] ?? 5
        const injected = d.source === 'injected'
        return (
          <circle
            key={`${d.id}-${d.born}`}
            cx={pos.x}
            cy={pos.y}
            r={injected ? r + 1.5 : r}
            fill={injected ? INJECTED : TRACE}
            stroke="#ffffff"
            strokeWidth={injected ? 2.5 : 1.5}
            opacity={p < 0.5 || p >= 0.6 ? 1 : 0}
          />
        )
      })}
    </svg>
  )
}

export function TopologyLegend() {
  return (
    <div className="flex flex-wrap items-center gap-4 text-xs text-muted">
      <span className="flex items-center gap-1.5">
        <svg width="34" height="14">
          <circle cx="5" cy="7" r="4" fill={TRACE} />
          <circle cx="16" cy="7" r="5.5" fill={TRACE} />
          <circle cx="29" cy="7" r="7" fill={TRACE} />
        </svg>
        Request trace nhẹ / vừa / nặng
      </span>
      <span className="flex items-center gap-1.5">
        <svg width="16" height="16">
          <circle cx="8" cy="8" r="6" fill={INJECTED} stroke="#fff" strokeWidth="2" />
        </svg>
        Request chèn vào
      </span>
      <span>Ô đậm: worker đang bận · Chấm nhạt: request đang chờ</span>
      <span>Animation chỉ vẽ tối đa {MAX_TRACE_DOTS_PER_S} request trace mỗi giây; chỉ số luôn tính đủ</span>
    </div>
  )
}
