import { useEffect, useRef, useState } from 'react'
import type { CompactDispatch, SessionInfo, SimSession, Snapshot } from '../../services/session'

export const SERVER_COLORS = ['#2563eb', '#0d9488', '#ea580c']
const INJECTED = '#7c3aed'
const TRACE = '#475569'
const FLIGHT_MS = 900
const MAX_TRACE_DOTS_PER_S = 30
const MAX_QUEUE_DOTS = 14
const RESULT_MS = 1400

const WIDE = {
  w: 960, h: 440,
  source: { x: 80, y: 220 },
  router: { x: 232, y: 155, w: 222, h: 130 },
  servers: { x: 640, w: 310, h: 124, ys: [10, 158, 306] },
}
const COMPACT = {
  w: 568, h: 410,
  source: { x: 120, y: 75 },
  router: { x: 8, y: 155, w: 224, h: 130 },
  servers: { x: 268, w: 292, h: 124, ys: [8, 143, 278] },
}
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

function route(geometry: typeof WIDE, j: number) {
  const { router, servers } = geometry
  const a = { x: router.x + router.w, y: router.y + router.h / 2 }
  const b = { x: servers.x, y: servers.ys[j] + servers.h / 2 }
  return { a, b, mx: (a.x + b.x) / 2 }
}

function curve(geometry: typeof WIDE, j: number) {
  const { a, b, mx } = route(geometry, j)
  return `M${a.x},${a.y} C${mx},${a.y} ${mx},${b.y} ${b.x},${b.y}`
}

function pointOnCurve(geometry: typeof WIDE, j: number, t: number) {
  const { a, b, mx } = route(geometry, j)
  const u = 1 - t
  const x = u * u * u * a.x + 3 * u * u * t * mx + 3 * u * t * t * mx + t * t * t * b.x
  const y = u * u * u * a.y + 3 * u * u * t * a.y + 3 * u * t * t * b.y + t * t * t * b.y
  return { x, y }
}

/** Sơ đồ nguồn → Load Balancer → 3 server. Worker bận và hàng đợi lấy từ snapshot thật của server. */
export function Topology({ info, snapshot, session }: { info: SessionInfo; snapshot: Snapshot; session: SimSession }) {
  const frame = useRef<HTMLDivElement>(null)
  const [compact, setCompact] = useState(false)
  const [reduceMotion, setReduceMotion] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches)
  const geometry = compact ? COMPACT : WIDE
  const { w: W, h: H, source: SRC, router: LB, servers: SV } = geometry
  const sourceStart = compact ? { x: SRC.x, y: SRC.y + 34 } : { x: SRC.x + 34, y: SRC.y }
  const sourceEnd = compact ? { x: LB.x + LB.w / 2, y: LB.y } : { x: LB.x, y: SRC.y }
  const [dots, setDots] = useState<Dot[]>([])
  const [results, setResults] = useState<Result[]>([])
  const [override, setOverride] = useState<{ from: number; to: number; at: number } | null>(null)
  const [arrivals, setArrivals] = useState<{ at: number; server: number }[]>([])
  const previous = useRef(snapshot.servers)
  const [queueUntil, setQueueUntil] = useState<number[]>([])
  const [now, setNow] = useState(() => performance.now())
  const bucket = useRef({ tokens: MAX_TRACE_DOTS_PER_S, last: performance.now() })
  const pendingResults = useRef<CompactDispatch[]>([])
  const simT = useRef(snapshot.t)
  simT.current = snapshot.t

  useEffect(() => {
    const el = frame.current
    if (!el) return
    const observer = new ResizeObserver(([entry]) => setCompact(entry.contentRect.width < 720))
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)')
    const onChange = (event: MediaQueryListEvent) => setReduceMotion(event.matches)
    preference.addEventListener('change', onChange)
    return () => preference.removeEventListener('change', onChange)
  }, [])

  // nhận request mẫu mới; request chèn vào luôn được vẽ, request trace bị giới hạn số chấm mỗi giây
  useEffect(
    () =>
      session.onDispatch((items) => {
        const t = performance.now()
        const added = items.filter(d => d.source === 'injected').map(d => ({ at: t, server: d.server }))
        if (added.length) setArrivals(prev => [...prev.filter(a => t - a.at < 3000), ...added])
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
    [session.onDispatch],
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
    setArrivals([])
    setQueueUntil([])
    setDots([])
    setResults([])
    setOverride(null)
    pendingResults.current = []
  }, [info])

  useEffect(() => {
    const before = previous.current
    previous.current = snapshot.servers
    if (snapshot.servers.some((s, i) => s.queue > before[i].queue)) {
      const until = performance.now() + 900
      setQueueUntil(prev => snapshot.servers.map((s, i) => s.queue > before[i].queue ? until : prev[i] ?? 0))
    }
  }, [snapshot.servers])

  const activePaths = new Set(dots.filter((d) => reduceMotion || now - d.born > FLIGHT_MS / 2).map((d) => d.server))
  const ovActive = override && now - override.at < 1200
  const policy = info.config.policy
  const obsLabel = (o: string) => (o === 'O' ? 'Oracle' : o === 'E' ? 'Estimated' : '—')

  return (
    <div ref={frame} className="topology-frame mx-auto max-w-5xl overflow-x-auto rounded-lg border border-line bg-canvas p-2 sm:p-3">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full min-w-[460px]" role="img" aria-label="Sơ đồ định tuyến yêu cầu">
        {/* nguồn */}
        <g>
          <circle cx={SRC.x} cy={SRC.y} r={34} fill="#ffffff" stroke="#cbd5e1" />
          <text x={SRC.x} y={SRC.y - 4} textAnchor="middle" fontSize={14} fill="#0f172a" fontWeight={600}>
            Yêu cầu
          </text>
          <text x={SRC.x} y={SRC.y + 12} textAnchor="middle" fontSize={12} fill="#64748b">
            {info.dataset === '2019' ? 'Azure 2019' : 'Azure 2021'}
          </text>
        </g>
        <line x1={sourceStart.x} y1={sourceStart.y} x2={sourceEnd.x} y2={sourceEnd.y} stroke="#cbd5e1" strokeWidth={2} />

        {/* đường tới server */}
        {[0, 1, 2].map((j) => (
          <path
            key={j}
            d={curve(geometry, j)}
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
            Bộ cân bằng tải
          </text>
          <text x={LB.x + LB.w / 2} y={LB.y + 44} textAnchor="middle" fontSize={13} fill="#334155">
            {policy}
          </text>
          <text x={LB.x + LB.w / 2} y={LB.y + 64} textAnchor="middle" fontSize={12.5} fill={info.guard_enabled ? '#15803d' : '#64748b'}>
            Runtime Guard: {info.guard_enabled ? 'Bật' : 'Tắt'}
          </text>
          <text x={LB.x + LB.w / 2} y={LB.y + 82} textAnchor="middle" fontSize={12} fill="#64748b">
            Router: {obsLabel(info.observers.router)}
            {info.guard_enabled ? ` · Guard: ${obsLabel(info.observers.guard)}` : ''}
          </text>
          {ovActive && (
            <text x={LB.x + LB.w / 2} y={LB.y + 104} textAnchor="middle" fontSize={13} fontWeight={600} fill="#b45309">
              Guard đổi tuyến {snapshot.servers[override.from].name} → {snapshot.servers[override.to].name}
            </text>
          )}
        </g>

        {/* server */}
        {snapshot.servers.map((s, j) => {
          const y = SV.ys[j]
          const slot = 26
          const added = arrivals.filter(a => a.server === j && now - a.at < 3000).length
          const rising = s.queue > 0 && now < queueUntil[j]
          const res = results.filter((r) => r.server === j).slice(-1)[0]
          return (
            <g key={s.name}>
              {added > 0 && (
                <rect x={SV.x - 4} y={y - 4} width={SV.w + 8} height={SV.h + 8} rx={16}
                  fill="#ede9fe" stroke={INJECTED} strokeWidth={2} />
              )}
              <rect x={SV.x} y={y} width={SV.w} height={SV.h} rx={12} fill="#ffffff" stroke={SERVER_COLORS[j]} strokeWidth={2} />
              <text x={SV.x + 14} y={y + 22} fontSize={15} fontWeight={600} fill="#0f172a">
                Máy chủ {s.name}
              </text>
              <text x={SV.x + 91} y={y + 22} fontSize={13} fill="#64748b">
                Tốc độ ×{s.speed.toLocaleString('vi-VN')}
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
              {added > 0 && (
                <g>
                  <title>Số yêu cầu chèn được định tuyến tới máy này trong 3 giây hiển thị gần nhất</title>
                  <rect x={SV.x + SV.w - 110} y={y + 35} width={96} height={24} rx={6} fill="#ede9fe" />
                  <text x={SV.x + SV.w - 62} y={y + 51} fontSize={13} fontWeight={700} textAnchor="middle" fill="#5b21b6">
                    Chèn +{added}
                  </text>
                </g>
              )}
              {/* hàng đợi */}
              {Array.from({ length: Math.min(s.queue, MAX_QUEUE_DOTS) }, (_, k) => (
                <circle key={k} cx={SV.x + 20 + k * 13} cy={y + 80} r={4.5} fill={SERVER_COLORS[j]} opacity={rising ? 1 : 0.45} />
              ))}
              {s.queue > MAX_QUEUE_DOTS && (
                <text x={SV.x + 20 + MAX_QUEUE_DOTS * 13} y={y + 84} fontSize={13} fill="#334155">
                  +{s.queue - MAX_QUEUE_DOTS}
                </text>
              )}
              <text x={SV.x + 14} y={y + 106} fontSize={13} fill="#334155">
                Worker {s.busy}/{s.workers} · <tspan fill={rising ? '#b45309' : '#334155'} fontWeight={rising ? 700 : 400}>Chờ {s.queue}</tspan> · Đã nhận {s.received.toLocaleString('vi-VN')}
              </text>
              {res && (
                <text x={SV.x + SV.w - 14} y={y + 24} textAnchor="end" fontSize={14} fontWeight={600} fill={res.missed ? '#dc2626' : '#16a34a'}>
                  {res.missed ? 'Trễ hạn' : 'Đúng hạn'}
                </text>
              )}
            </g>
          )
        })}

        {/* request đang bay */}
        {!reduceMotion && dots.map((d) => {
          const p = Math.max(0, (now - d.born) / FLIGHT_MS)
          const pos =
            p < 0.5
              ? { x: sourceStart.x + (sourceEnd.x - sourceStart.x) * (p / 0.5), y: sourceStart.y + (sourceEnd.y - sourceStart.y) * (p / 0.5) }
              : p < 0.6
                ? { x: LB.x + LB.w / 2, y: LB.y + LB.h / 2 }
                : pointOnCurve(geometry, d.server, (p - 0.6) / 0.4)
          const r = RADIUS[d.complexity ?? 'medium'] ?? 5
          const injected = d.source === 'injected'
          return (
            <g key={`${d.id}-${d.born}`} opacity={p < 0.5 || p >= 0.6 ? 1 : 0}>
              {injected && <circle cx={pos.x} cy={pos.y} r={r + 5} fill="#ede9fe" stroke={INJECTED} strokeWidth={2} />}
              <circle
                cx={pos.x}
                cy={pos.y}
                r={injected ? r + 1.5 : r}
                fill={injected ? INJECTED : TRACE}
                stroke="#ffffff"
                strokeWidth={injected ? 2.5 : 1.5}
              />
            </g>
          )
        })}
      </svg>
    </div>
  )
}

export function TopologyLegend() {
  return (
    <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-muted">
      <span className="flex items-center gap-1.5">
        <svg width="34" height="14">
          <circle cx="5" cy="7" r="4" fill={TRACE} />
          <circle cx="16" cy="7" r="5.5" fill={TRACE} />
          <circle cx="29" cy="7" r="7" fill={TRACE} />
        </svg>
        Yêu cầu từ dữ liệu, nhẹ / vừa / nặng
      </span>
      <span className="flex items-center gap-1.5">
        <svg width="16" height="16">
          <circle cx="8" cy="8" r="6" fill={INJECTED} stroke="#fff" strokeWidth="2" />
        </svg>
        Yêu cầu chèn
      </span>
      <span>Ô đậm biểu thị worker đang bận. Chấm nhạt biểu thị yêu cầu đang chờ.</span>
      <span title={`Sơ đồ vẽ tối đa ${MAX_TRACE_DOTS_PER_S} yêu cầu từ dữ liệu mỗi giây.`}>Sơ đồ vẽ mẫu. Chỉ số tính trên toàn bộ yêu cầu.</span>
    </div>
  )
}
