/** Kết nối WebSocket tới phiên Interactive Simulation (giao thức v1, xem backend/app/api/sessions.py). */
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

const SERIES_EVERY_MS = 250
const SERIES_MAX = 600
const LOG_MAX = 60

type Listener = (d: CompactDispatch[]) => void

export function useSimSession(config: SessionConfig | null) {
  const ws = useRef<WebSocket | null>(null)
  const [status, setStatus] = useState<Status>('connecting')
  const [error, setError] = useState<string | null>(null)
  const [info, setInfo] = useState<SessionInfo | null>(null)
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null)
  const [playing, setPlaying] = useState(false)
  const [finished, setFinished] = useState(false)
  const [series, setSeries] = useState<SeriesPoint[]>([])
  const [log, setLog] = useState<CompactDispatch[]>([])
  const [inspected, setInspected] = useState<InspectRecord | null>(null)
  const [injections, setInjections] = useState(0)
  const lastPoint = useRef(0)
  const listeners = useRef(new Set<Listener>())

  const send = useCallback((msg: object) => {
    if (ws.current?.readyState === WebSocket.OPEN) ws.current.send(JSON.stringify(msg))
  }, [])

  useEffect(() => {
    if (!config) return
    const proto = location.protocol === 'https:' ? 'wss' : 'ws'
    const sock = new WebSocket(`${proto}://${location.host}/api/ws/session`)
    ws.current = sock
    setStatus('connecting')
    setError(null)
    sock.onopen = () => sock.send(JSON.stringify({ type: 'configure', config }))
    sock.onerror = () => setStatus('error')
    sock.onclose = () => setStatus((s) => (s === 'error' ? s : 'closed'))
    sock.onmessage = (ev) => {
      const msg = JSON.parse(ev.data)
      switch (msg.type) {
        case 'hello':
          setStatus('ready')
          setInfo(msg.info)
          setSnapshot(msg.snapshot)
          setPlaying(false)
          setFinished(false)
          setSeries([])
          setLog([])
          setInspected(null)
          setInjections(0)
          lastPoint.current = 0
          break
        case 'tick': {
          const snap: Snapshot = msg.snapshot
          setSnapshot(snap)
          if (msg.finished) {
            setFinished(true)
            setPlaying(false)
          }
          if (msg.sample.length) {
            listeners.current.forEach((l) => l(msg.sample))
            setLog((prev) => [...msg.sample.slice().reverse(), ...prev].slice(0, LOG_MAX))
          }
          const now = performance.now()
          if (now - lastPoint.current >= SERIES_EVERY_MS || msg.finished) {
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
          break
        }
        case 'injected':
          setInjections((n) => n + 1)
          break
        case 'inspect':
          setInspected(msg.record)
          break
        case 'error':
          setError(msg.message)
          break
      }
    }
    return () => {
      sock.onclose = null
      sock.close()
    }
  }, [config])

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
    inject: (kind: string, func_id?: string, deadline_factor = 1) =>
      send({ type: 'inject', kind, func_id, deadline_factor }),
    inspect: (req_id: number) => send({ type: 'inspect', req_id }),
    closeInspector: () => setInspected(null),
    clearError: () => setError(null),
  }

  /** Đăng ký nhận các request mẫu vừa định tuyến (cho animation). */
  const onDispatch = useCallback((l: Listener) => {
    listeners.current.add(l)
    return () => {
      listeners.current.delete(l)
    }
  }, [])

  return { status, error, info, snapshot, playing, finished, series, log, inspected, injections, actions, onDispatch }
}

export type SimSession = ReturnType<typeof useSimSession>
