/** Kết nối WebSocket tới phiên mô phỏng (giao thức v1, xem backend/app/api/sessions.py).
 *  useSimSession: một phiên (/api/ws/session). useCompareSession: hai phiên cùng luồng vào (/api/ws/compare). */
import { useCallback, useEffect, useRef, useState } from 'react'

export interface SessionConfig {
  policy: string
  workload_key: string
  router: string
  guard: string
  family: string
  seed: number | null
  start_minute: number
  duration_minutes: number | null
  rng_seed?: number
}

export interface FunctionOption {
  func_id: string
  group: number
  complexity: 'light' | 'medium' | 'heavy'
  est_p50: number
  est_p99: number
  deadline: number
  share: number
}

export interface SessionInfo {
  config: SessionConfig
  group: string
  dataset: string
  level: 'V' | 'S'
  uses_model: boolean
  guard_enabled: boolean
  observers: { router: string; guard: string }
  slice: { start_index: number; end_index: number; workload_requests: number; duration_s: number }
  functions: FunctionOption[]
  load_scales: number[]
  deadline_factors: number[]
  burst_size: number
}

export interface ServerState {
  name: string
  speed: number
  workers: number
  busy: number
  queue: number
  received: number
  remaining_s: number
}

export interface Snapshot {
  t: number
  servers: ServerState[]
  dispatched: number
  completed: number
  metrics: {
    mean_ms: number | null
    p95_ms: number | null
    p99_ms: number | null
    violation_rate: number | null
    override_rate: number | null
  }
  progress: { trace_index: number; trace_total: number; pending_injected: number }
  mode: 'verified' | 'interactive'
  load_scale: number
}

export interface CompactDispatch {
  id: number
  t: number
  server: number
  proposed: number
  override: boolean
  start: number
  end: number
  worker: number
  source: 'trace' | 'injected'
  complexity: string | null
  func_id: string
  missed: boolean
}

export interface InspectRecord {
  req_id: number
  t: number
  func_id: string
  complexity: string | null
  source: string
  deadline: number
  policy: string
  observer_router: string
  observer_guard: string
  q: number[] | null
  risk: number[]
  wait: number[]
  delay: number[]
  obs: number[][]
  proposed: number
  chosen: number
  override: boolean
  override_reason: string | null
  worker: number
  start: number
  end: number
  latency: number
  missed: boolean
  completed: boolean
  service: number
  queue_wait: number
  trigger: number
  reduction: number
  guard_enabled: boolean
}

export interface SeriesPoint {
  t: number
  queue: number[]
  busy: number[]
  violation_rate: number | null
  p99_ms: number | null
}

export type Status = 'connecting' | 'ready' | 'closed' | 'error'

interface Batch {
  t: number
  dispatched: number
  sample: CompactDispatch[]
  snapshot: Snapshot
  finished: boolean
}

const SERIES_EVERY_MS = 250
const SERIES_MAX = 600
const LOG_MAX = 60

type Listener = (d: CompactDispatch[]) => void

/** Trạng thái hiển thị của một phiên (một bên). */
function useSide() {
  const [info, setInfo] = useState<SessionInfo | null>(null)
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null)
  const [finished, setFinished] = useState(false)
  const [series, setSeries] = useState<SeriesPoint[]>([])
  const [log, setLog] = useState<CompactDispatch[]>([])
  const [inspected, setInspected] = useState<InspectRecord | null>(null)
  const lastPoint = useRef(0)
  const listeners = useRef(new Set<Listener>())

  const hello = useCallback((i: SessionInfo, s: Snapshot) => {
    setInfo(i)
    setSnapshot(s)
    setFinished(false)
    setSeries([])
    setLog([])
    setInspected(null)
    lastPoint.current = 0
  }, [])

  const tick = useCallback((b: Batch) => {
    const snap = b.snapshot
    setSnapshot(snap)
    if (b.finished) setFinished(true)
    if (b.sample.length) {
      listeners.current.forEach((l) => l(b.sample))
      setLog((prev) => [...b.sample.slice().reverse(), ...prev].slice(0, LOG_MAX))
    }
    const now = performance.now()
    if (now - lastPoint.current >= SERIES_EVERY_MS || b.finished) {
      lastPoint.current = now
      setSeries((prev) => {
        const p: SeriesPoint = {
          t: snap.t,
          queue: snap.servers.map((s) => s.queue),
          busy: snap.servers.map((s) => s.busy),
          violation_rate: snap.metrics.violation_rate,
          p99_ms: snap.metrics.p99_ms,
        }
        const next = prev.length && prev[prev.length - 1].t === p.t ? prev : [...prev, p]
        return next.length > SERIES_MAX ? next.filter((_, i) => i % 2 === 0) : next
      })
    }
  }, [])

  /** Đăng ký nhận các request mẫu vừa định tuyến (cho animation). */
  const onDispatch = useCallback((l: Listener) => {
    listeners.current.add(l)
    return () => {
      listeners.current.delete(l)
    }
  }, [])

  return { info, snapshot, finished, series, log, inspected, setInspected, hello, tick, onDispatch }
}

/** Kết nối dùng chung: mở socket, gửi configure, phân phối thông điệp. */
function useSocket(path: string, configure: object | null, onMessage: (msg: any) => void) {
  const ws = useRef<WebSocket | null>(null)
  const [status, setStatus] = useState<Status>('connecting')
  const handler = useRef(onMessage)
  handler.current = onMessage

  const send = useCallback((msg: object) => {
    if (ws.current?.readyState === WebSocket.OPEN) ws.current.send(JSON.stringify(msg))
  }, [])

  useEffect(() => {
    if (!configure) return
    const proto = location.protocol === 'https:' ? 'wss' : 'ws'
    const sock = new WebSocket(`${proto}://${location.host}${path}`)
    ws.current = sock
    setStatus('connecting')
    sock.onopen = () => sock.send(JSON.stringify({ type: 'configure', ...configure }))
    sock.onerror = () => setStatus('error')
    sock.onclose = () => setStatus((s) => (s === 'error' ? s : 'closed'))
    sock.onmessage = (ev) => {
      const msg = JSON.parse(ev.data)
      if (msg.type === 'hello') setStatus('ready')
      handler.current(msg)
    }
    return () => {
      sock.onclose = null
      sock.close()
    }
  }, [path, configure])

  return { status, send }
}

function useControls(send: (m: object) => void) {
  const [playing, setPlaying] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [injectionMarks, setInjectionMarks] = useState<{ t: number; count: number }[]>([])
  const [injections, setInjections] = useState(0)
  const [saved, setSaved] = useState<number | null>(null)
  const [saving, setSaving] = useState(false)
  const actions = {
    play: () => {
      send({ type: 'play' })
      setPlaying(true)
    },
    pause: () => {
      send({ type: 'pause' })
      setPlaying(false)
    },
    step: () => {
      send({ type: 'step' })
      setPlaying(false)
    },
    reset: () => send({ type: 'reset' }),
    runToEnd: () => {
      send({ type: 'run_to_end' })
      setPlaying(false)
    },
    speed: (value: number) => send({ type: 'speed', value }),
    loadScale: (value: number) => send({ type: 'load_scale', value }),
    inject: (kind: string, func_id?: string, deadline_factor = 1) => send({ type: 'inject', kind, func_id, deadline_factor }),
    save: (title?: string) => {
      setSaving(true)
      setSaved(null)
      setPlaying(false)
      send({ type: 'save', title })
    },
    clearError: () => setError(null),
  }
  /** Xử lý các thông điệp chung; trả true nếu đã xử lý. */
  const common = (msg: any) => {
    switch (msg.type) {
      case 'hello':
        setPlaying(false)
        setInjections(0)
        setInjectionMarks([])
        setSaved(null)
        return false
      case 'injected':
        setInjectionMarks(prev => {
          const { t, req_ids } = msg.injection
          const last = prev.at(-1)
          if (last && last.t === t) return [...prev.slice(0, -1), { t, count: last.count + req_ids.length }]
          return [...prev, { t, count: req_ids.length }].slice(-100)
        })
        setInjections((n) => n + 1)
        return true
      case 'saved':
        setSaving(false)
        setSaved(msg.experiment_id)
        return true
      case 'error':
        setSaving(false)
        setError(msg.message)
        return true
    }
    return false
  }
  return { playing, setPlaying, error, injections, injectionMarks, saved, saving, actions, common }
}

export function useSimSession(config: SessionConfig | null) {
  const side = useSide()
  const configure = useConfigure(config ? { config } : null)
  const ctl = useControls((m) => sendRef.current(m))
  const { status, send } = useSocket('/api/ws/session', configure, (msg) => {
    if (ctl.common(msg)) return
    if (msg.type === 'hello') side.hello(msg.info, msg.snapshot)
    else if (msg.type === 'tick') {
      side.tick(msg)
      if (msg.finished) ctl.setPlaying(false)
    } else if (msg.type === 'inspect') side.setInspected(msg.record)
  })
  const sendRef = useRef(send)
  sendRef.current = send

  return {
    status,
    error: ctl.error,
    info: side.info,
    snapshot: side.snapshot,
    playing: ctl.playing,
    finished: side.finished,
    series: side.series,
    log: side.log,
    inspected: side.inspected,
    injections: ctl.injections,
    injectionMarks: ctl.injectionMarks,
    saved: ctl.saved,
    saving: ctl.saving,
    actions: {
      ...ctl.actions,
      inspect: (req_id: number) => send({ type: 'inspect', req_id }),
      closeInspector: () => side.setInspected(null),
    },
    onDispatch: side.onDispatch,
  }
}

export type SimSession = ReturnType<typeof useSimSession>

/** Giữ nguyên tham chiếu object configure khi nội dung không đổi (tránh mở lại socket). */
function useConfigure(c: object | null) {
  const key = JSON.stringify(c)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemoStable(c, key)
}

function useMemoStable<T>(value: T, key: string): T {
  const ref = useRef<{ key: string; value: T }>({ key, value })
  if (ref.current.key !== key) ref.current = { key, value }
  return ref.current.value
}

export type Side = 'left' | 'right'

/** So sánh trực quan: một socket, hai bên. Mỗi bên có hình dạng giống SimSession để dùng lại Topology/biểu đồ. */
export function useCompareSession(pair: { left: SessionConfig; right: SessionConfig } | null) {
  const left = useSide()
  const right = useSide()
  const [mode, setMode] = useState<'verified' | 'interactive'>('verified')
  const configure = useConfigure(pair)
  const ctl = useControls((m) => sendRef.current(m))
  const { status, send } = useSocket('/api/ws/compare', configure, (msg) => {
    if (ctl.common(msg)) return
    if (msg.type === 'hello') {
      left.hello(msg.info.left, msg.snapshot.left)
      right.hello(msg.info.right, msg.snapshot.right)
      setMode(msg.snapshot.mode)
    } else if (msg.type === 'tick') {
      left.tick(msg.left)
      right.tick(msg.right)
      setMode(msg.mode)
      if (msg.finished) ctl.setPlaying(false)
    } else if (msg.type === 'inspect') {
      ;(msg.side === 'right' ? right : left).setInspected(msg.record)
    }
  })
  const sendRef = useRef(send)
  sendRef.current = send

  const view = (s: ReturnType<typeof useSide>, name: Side): SimSession => ({
    status,
    error: ctl.error,
    info: s.info,
    snapshot: s.snapshot,
    playing: ctl.playing,
    finished: left.finished && right.finished,
    series: s.series,
    log: s.log,
    inspected: s.inspected,
    injections: ctl.injections,
    injectionMarks: ctl.injectionMarks,
    saved: ctl.saved,
    saving: ctl.saving,
    actions: {
      ...ctl.actions,
      inspect: (req_id: number) => send({ type: 'inspect', req_id, side: name }),
      closeInspector: () => s.setInspected(null),
    },
    onDispatch: s.onDispatch,
  })

  return { status, mode, sides: [view(left, 'left'), view(right, 'right')] as const, ...ctl }
}

export type CompareSession = ReturnType<typeof useCompareSession>
