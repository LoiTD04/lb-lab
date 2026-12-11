/** Gọi API backend (qua proxy /api khi chạy dev, qua nginx khi chạy Docker). */

export interface Workload {
  id: number
  key: string
  dataset: string
  day: string
  window: string
  group: string
  n_requests: number
  duration_s: number
  offered_load: number
  verified: boolean
}

export interface FunctionInfo {
  dataset: string
  func_id: string
  complexity: 'light' | 'medium' | 'heavy'
  est_p50: number
  est_p99: number
  slo: number | null
  share: number
}

export interface Checkpoint {
  id: number
  family: 'oracle_l2' | 'estimated_ft'
  seed: number
  sha256: string
  verified: boolean
  scales: Record<string, number>
}

export interface CompatRule {
  policy: string
  family: string
  observer_router: string
  observer_guard: string
  workload_group: string
  level: 'V' | 'S'
  ref_source: string | null
  note: string | null
}

export interface ArtifactSummary {
  release: string
  total: number
  by_status: Record<string, number>
  mismatches: string[]
}

async function get<T>(path: string, params?: Record<string, string>): Promise<T> {
  const query = params ? `?${new URLSearchParams(params)}` : ''
  const res = await fetch(`/api${path}${query}`)
  if (!res.ok) throw new Error(`${res.status} ${res.statusText}`)
  return res.json() as Promise<T>
}

export const api = {
  health: () => get<{ status: string }>('/health'),
  artifacts: () => get<ArtifactSummary>('/artifacts'),
  workloads: (group?: string) => get<Workload[]>('/workloads', group ? { group } : undefined),
  functions: (dataset = '2019') => get<FunctionInfo[]>('/functions', { dataset }),
  checkpoints: () => get<Checkpoint[]>('/checkpoints'),
  compat: (group?: string) => get<CompatRule[]>('/compat', group ? { group } : undefined),
}

// ---------- Benchmark Explorer ----------
export interface BenchmarkSource {
  family_group: string
  rows: number
  files: { path: string; title: string; rows: number }[]
}

export interface BenchmarkRow {
  id: number
  source_file: string
  source_row: number
  dataset: string
  day: string | null
  workload_key: string | null
  seed: number | null
  method: string | null
  checkpoint_family: string | null
  observer_router: string | null
  observer_guard: string | null
  guard: boolean | null
  metrics: Record<string, number | string | boolean | null>
}

export interface BenchmarkSummary {
  method: string
  checkpoint_family: string
  observer_router: string
  observer_guard: string
  rows: number
  violation_rate?: number
  mean_ms?: number
  p95_ms?: number
  p99_ms?: number
  override_rate?: number
  wait_MAE_ms?: number
  brier?: number
  met_budget?: number
}

export type BenchmarkFilter = {
  family_group: string
  day?: string
  seed?: string
  method?: string
  family?: string
  workload_key?: string
}

// ---------- Verified Simulation ----------
export interface PolicyInfo {
  name: string
  label: string
  uses_model: boolean
  oracle_only: boolean
  guard: boolean
}

export interface PaperMetric {
  ours: number
  paper: number
  abs: number
  rel: number
}

export interface OverrideAnalysis {
  total: number
  rate: number
  from_server: number[]
  to_server: number[]
  saves: number
  losses: number
  override_missed: number
  timeline: { t: number[]; override_rate: number[]; violation_rate: number[]; requests: number[] }
  proposal_risk_hist: { bins: number[]; override: number[]; keep: number[] }
}

export interface ArmAnalysis {
  cdf: { p: number[]; ms: number[] }
  overrides: OverrideAnalysis
}

export interface SavedSession {
  config: import('./session').SessionConfig & { rng_seed: number }
  commands: { t: number; type: 'inject' | 'load_scale'; kind?: string; value?: number; requests?: unknown[] }[]
  until_abs: number
  finished: boolean
  mode: string
}

export interface ArmCheck {
  level: 'V' | 'S'
  kernel?: { status: 'identical' | 'mismatch' | 'no_kernel'; mismatched_requests: number | null }
  paper?: { metrics: Record<string, PaperMetric>; exact: boolean; within_tolerance: boolean; note: string | null } | null
  paper_source?: string | null
  full?: boolean
  analysis?: ArmAnalysis
  session?: SavedSession
  summary?: Record<string, number | null>
  rerun_of?: number
  rerun_of_experiment?: number
  identical?: boolean
}

export interface ArmOut {
  id: number
  label: string
  policy: string
  family: string
  seed: number | null
  observer_router: string
  observer_guard: string
  workload_key: string | null
  workload_group: string | null
  slice_start: number
  slice_end: number | null
  load_scale: number
  result: {
    n: number
    violations: number
    violation_rate: number
    met_budget: boolean
    mean_ms: number
    p95_ms: number
    p99_ms: number
    overrides: number
    override_rate: number
    wait_bias_ms: number | null
    wait_mae_ms: number | null
    runtime_s: number
    has_log: boolean
    live: boolean
    check: ArmCheck
  } | null
}

export interface ExperimentOut {
  id: number
  mode: string
  kind: string
  title: string | null
  status: 'pending' | 'running' | 'done' | 'failed'
  error: string | null
  created_at: string
  finished_at: string | null
  arms: ArmOut[]
  injections: number
  logs?: { ts: string; level: string; message: string }[]
}

export interface VerifiedRunIn {
  policy: string
  family: string
  seed: number | null
  router: string
  guard: string
  workload_key: string
}

export interface FastArmIn {
  label: string
  policy: string
  family: string
  seed: number | null
  router: string
  guard: string
}

export interface FastRunIn {
  workload_key: string
  arms: FastArmIn[]
  start_minute: number
  duration_minutes: number | null
  title?: string
}

async function post<T>(path: string, body: unknown): Promise<T> {
  const res = await fetch(`/api${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  if (!res.ok) {
    const detail = await res.json().catch(() => null)
    throw new Error(detail?.detail ?? `${res.status} ${res.statusText}`)
  }
  return res.json() as Promise<T>
}

function clean(params: Record<string, string | undefined>): Record<string, string> {
  return Object.fromEntries(Object.entries(params).filter(([, v]) => v !== undefined && v !== '')) as Record<
    string,
    string
  >
}

export const labApi = {
  benchmarkSources: () => get<BenchmarkSource[]>('/benchmark/sources'),
  benchmarkSummary: (f: BenchmarkFilter) => get<BenchmarkSummary[]>('/benchmark/summary', clean(f)),
  benchmarkRows: (f: BenchmarkFilter) => get<BenchmarkRow[]>('/benchmark/rows', clean(f)),
  benchmarkExportUrl: (f: BenchmarkFilter) => `/api/benchmark/export.csv?${new URLSearchParams(clean(f))}`,
  policies: () => get<PolicyInfo[]>('/policies'),
  createVerified: (body: VerifiedRunIn) => post<{ id: number; status: string }>('/verified/runs', body),
  experiments: (mode?: string, kind?: string, limit?: number) =>
    get<ExperimentOut[]>('/experiments', clean({ mode, kind, limit: limit?.toString() })),
  experiment: (id: number) => get<ExperimentOut>(`/experiments/${id}`),
  requestsCsvUrl: (expId: number, armId: number) => `/api/experiments/${expId}/arms/${armId}/requests.csv`,
  summaryCsvUrl: (expId: number) => `/api/experiments/${expId}/summary.csv`,
  createFast: (body: FastRunIn) => post<{ id: number; status: string }>('/compare/fast', body),
  rerun: (expId: number) => post<{ id: number; status: string }>(`/experiments/${expId}/rerun`, {}),
  syncArtifacts: () => post<Record<string, unknown>>('/artifacts/sync', {}),
}

// ---------- Phiên tương tác (cho trang Tổng quan) ----------
export interface LatestSession {
  active: number
  latest: {
    session_id: number
    config: { policy: string; workload_key: string; router: string; guard: string; family: string; seed: number | null }
    group: string
    snapshot: import('./session').Snapshot
    updated_at: number
    live: boolean
  } | null
}

export const sessionApi = {
  latest: () => get<LatestSession>('/sessions/latest'),
}
