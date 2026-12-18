import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { Card, ModeBadge, PageHeader, Stat } from '../../components/ui'
import { RunConfiguration } from '../../components/RunConfiguration'
import { experimentTitle } from '../../i18n/experiment'
import { vi } from '../../i18n/vi'
import { api, labApi, sessionApi } from '../../services/api'
import { BUDGET, ms, num, pct } from '../benchmark/labels'
import { fmtTime } from '../simulation/SimulationPage'
import { SERVER_COLORS } from '../simulation/Topology'

// Cấu hình cố định của SimCore. Chưa có phiên thì chưa có số đo.
const DEFAULT_SERVERS = [
  { name: 'A', speed: 1.5, workers: 4 },
  { name: 'B', speed: 1, workers: 3 },
  { name: 'C', speed: 0.7, workers: 2 },
]

/** Tổng quan: trạng thái bộ chia tải (phiên đang chạy hoặc gần nhất), tài nguyên và thí nghiệm gần đây. */
export function DashboardPage() {
  const latest = useQuery({ queryKey: ['session-latest'], queryFn: sessionApi.latest, staleTime: 0, refetchInterval: 1000 })
  const artifacts = useQuery({ queryKey: ['artifacts'], queryFn: api.artifacts })
  const workloads = useQuery({ queryKey: ['workloads'], queryFn: () => api.workloads() })
  const checkpoints = useQuery({ queryKey: ['checkpoints'], queryFn: api.checkpoints })
  const experiments = useQuery({ queryKey: ['experiments', 'recent'], queryFn: () => labApi.experiments(undefined, undefined, 6) })
  const l = latest.data?.latest
  const snap = l?.snapshot
  const resourceError = artifacts.isError || workloads.isError || checkpoints.isError
  const resources = artifacts.data
  const resourcesReady = Boolean(resources && resources.total > 0 && resources.by_status.ok === resources.total
    && workloads.data?.length && checkpoints.data?.length)

  return (
    <div>
      <PageHeader
        title="Tổng quan"
        subtitle="Trạng thái bộ cân bằng tải, ba máy chủ mô phỏng và các thí nghiệm gần đây"
        right={
          <div className="flex flex-wrap items-center gap-2">
            <Link to="/comparison" className="rounded-md border border-line px-3 py-2 text-sm font-medium text-brand hover:bg-canvas">So sánh thuật toán</Link>
            <Link to="/simulation" className="rounded-md bg-brand px-3 py-2 text-sm font-semibold text-white">Mở mô phỏng</Link>
          </div>
        }
      />
      <div className="page-body flex flex-col gap-5">
        {latest.isLoading ? (
          <Card>{vi.loading}</Card>
        ) : latest.isError ? (
          <Card><p className="text-sm text-bad">Không tải được trạng thái phiên mô phỏng.</p></Card>
        ) : !snap ? (
          <Card title="Phiên mô phỏng"><p className="text-sm text-muted">Chọn “Mở mô phỏng” để chạy thử với cấu hình mặc định.</p></Card>
        ) : (
          <Card title="Phiên mô phỏng gần nhất">
            <div className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-2 text-xs text-muted">
              <ModeBadge mode={snap.mode} />
              <span>{l.live ? 'Đang mở' : 'Đã đóng'}</span>
              <span>Thời gian mô phỏng {fmtTime(snap.t)}</span>
              <span>Đã định tuyến {snap.dispatched.toLocaleString('vi-VN')} yêu cầu</span>
              <span>{latest.data?.active ?? 0} phiên đang mở</span>
            </div>
            <RunConfiguration {...l.config} workloadKey={l.config.workload_key} />
          </Card>
        )}
        <div className="grid gap-4 sm:grid-cols-3">
          {(snap?.servers ?? DEFAULT_SERVERS).map((s, j) => {
            const reading = snap?.servers[j]
            return (
              <Card key={s.name}>
                <div className="flex items-center justify-between">
                  <h3 className="flex items-center gap-2 text-sm font-semibold">
                    <span className="h-3 w-3 rounded-sm" style={{ background: SERVER_COLORS[j] }} />
                    Máy chủ {s.name}
                  </h3>
                  <span className="text-xs text-muted">Tốc độ ×{num(s.speed, 1)}</span>
                </div>
                <div className="worker-strip" aria-hidden="true">
                  {Array.from({ length: s.workers }, (_, k) => (
                    <span key={k} style={{ background: reading && k < reading.busy ? SERVER_COLORS[j] : undefined }} />
                  ))}
                </div>
                <dl className="server-readings">
                  <dt className="text-muted">Worker bận</dt>
                  <dd>
                    {reading ? `${reading.busy}/${s.workers}` : '—'}
                  </dd>
                  <dt className="text-muted">Hàng đợi</dt>
                  <dd>{reading?.queue ?? '—'}</dd>
                  <dt className="text-muted">Việc còn lại</dt>
                  <dd>{reading ? `${num(reading.remaining_s, 2)} s` : '—'}</dd>
                  <dt className="text-muted">Đã nhận</dt>
                  <dd>{reading?.received.toLocaleString('vi-VN') ?? '—'}</dd>
                </dl>
              </Card>
            )
          })}
        </div>
        {snap && (
          <div className="metric-strip">
            <Stat label="Yêu cầu đã hoàn tất" value={snap.completed.toLocaleString('vi-VN')} />
            <Stat label="Độ trễ trung bình" value={ms(snap.metrics.mean_ms)} hint={`P95 ${ms(snap.metrics.p95_ms)}`} />
            <Stat label="P99" value={ms(snap.metrics.p99_ms)} />
            <Stat
              label="Tỷ lệ trễ hạn"
              value={pct(snap.metrics.violation_rate)}
              hint={snap.metrics.violation_rate === null ? '' : snap.metrics.violation_rate <= BUDGET ? 'Trong ngưỡng 0,5%' : 'Vượt ngưỡng 0,5%'}
            />
            <Stat label="Guard đổi tuyến" value={pct(snap.metrics.override_rate, 2)} />
          </div>
        )}

        <div className="grid items-start gap-5 xl:grid-cols-2">
          <Card title={<Link to="/benchmark?tab=resources" aria-label="Xem tài nguyên" className="hover:underline">Tài nguyên thực nghiệm</Link>}>
            <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
              {resourceError ? (
                <p className="text-bad">Không tải được trạng thái tài nguyên.</p>
              ) : artifacts.isPending || workloads.isPending || checkpoints.isPending ? (
                <p className="text-muted">Đang kiểm tra trạng thái tài nguyên…</p>
              ) : (
                <>
                  <div className="metric-strip w-full">
                    <Stat label="Artifact" value={`${resources?.by_status.ok ?? 0}/${resources?.total ?? 0}`}
                      hint={resources?.total && resources.by_status.ok === resources.total ? 'Khớp SHA256' : 'Cần kiểm tra'} />
                    <Stat label="Tải đầu vào" value={workloads.data?.length ?? '—'} />
                    <Stat label="Checkpoint" value={checkpoints.data?.length ?? '—'} />
                  </div>
                  {!resourcesReady && <p className="font-medium text-warn">Cần kiểm tra dữ liệu thực nghiệm.</p>}
                </>
              )}
            </div>
          </Card>
          <Card title="Lượt chạy gần đây">
            {experiments.isLoading ? (
              <p className="text-sm text-muted">Đang tải...</p>
            ) : experiments.isError ? (
              <p className="text-sm text-bad">Không tải được danh sách lượt chạy.</p>
            ) : !experiments.data?.length ? (
              <p className="text-sm text-muted">Chưa có lượt chạy.</p>
            ) : (
              <ul className="recent-runs text-sm">
                {experiments.data.slice(0, 6).map((e) => {
                  const r = e.arms[0]?.result
                  const { title, workload } = experimentTitle(e.title, e.arms[0]?.workload_key)
                  return (
                    <li key={e.id} className="flex flex-wrap justify-between gap-2">
                      <Link to={`/history/${e.id}`} className="min-w-0 text-brand hover:underline">
                        {title ?? `Lượt #${e.id}`}
                        {workload && <span className="block text-xs text-muted">{workload}</span>}
                      </Link>
                      <span className="shrink-0 text-xs text-muted tabular-nums">
                        {r ? `${pct(r.violation_rate)} · ${r.check.kernel?.status === 'identical' ? 'trùng kernel gốc' : r.live ? 'phiên tương tác' : e.kind === 'fast' ? `${e.arms.length} arm` : (r.check.kernel?.status ?? '')}` : e.status}
                      </span>
                    </li>
                  )
                })}
              </ul>
            )}
          </Card>
        </div>
      </div>
    </div>
  )
}
