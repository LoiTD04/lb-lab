import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { Card, ModeBadge, PageHeader, Stat } from '../../components/ui'
import { api, labApi, sessionApi } from '../../services/api'
import { BUDGET, ms, num, pct } from '../benchmark/labels'
import { fmtTime } from '../simulation/SimulationPage'
import { SERVER_COLORS } from '../simulation/Topology'

/** Tổng quan: trạng thái bộ chia tải (phiên đang chạy hoặc gần nhất), tài nguyên và thí nghiệm gần đây. */
export function DashboardPage() {
  const latest = useQuery({ queryKey: ['session-latest'], queryFn: sessionApi.latest, refetchInterval: 1000 })
  const artifacts = useQuery({ queryKey: ['artifacts'], queryFn: api.artifacts })
  const workloads = useQuery({ queryKey: ['workloads'], queryFn: () => api.workloads() })
  const checkpoints = useQuery({ queryKey: ['checkpoints'], queryFn: api.checkpoints })
  const experiments = useQuery({ queryKey: ['experiments', 'recent'], queryFn: () => labApi.experiments(undefined, undefined, 6) })
  const l = latest.data?.latest
  const snap = l?.snapshot

  return (
    <div>
      <PageHeader
        title="Tổng quan"
        subtitle="Trạng thái bộ cân bằng tải, ba máy chủ mô phỏng và các thí nghiệm gần đây"
        right={snap ? <ModeBadge mode={snap.mode} /> : undefined}
      />
      <div className="flex flex-col gap-6 p-8">
        {!snap ? (
          <Card>
            <p className="text-sm text-muted">
              Chưa có phiên mô phỏng nào. Mở trang{' '}
              <Link to="/simulation" className="text-brand underline">
                Mô phỏng
              </Link>{' '}
              để bắt đầu.
            </p>
          </Card>
        ) : (
          <>
            <Card>
              <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                <span>
                  <b>{l.config.policy}</b> · quan sát {l.config.router}/{l.config.guard}
                  {l.config.family !== 'none' ? ` · ${l.config.family} seed ${l.config.seed}` : ''} · {l.config.workload_key}
                </span>
                <span className="text-xs text-muted">
                  {l.live ? '● Phiên đang mở' : 'Phiên đã đóng (trạng thái cuối)'} · t = {fmtTime(snap.t)} · đã định tuyến{' '}
                  {snap.dispatched.toLocaleString('vi-VN')} request · đang mở {latest.data?.active ?? 0} phiên
                </span>
              </div>
            </Card>
            <div className="grid grid-cols-3 gap-4">
              {snap.servers.map((s, j) => (
                <Card key={s.name}>
                  <div className="flex items-center justify-between">
                    <h3 className="flex items-center gap-2 text-sm font-semibold">
                      <span className="h-3 w-3 rounded-sm" style={{ background: SERVER_COLORS[j] }} />
                      Server {s.name}
                    </h3>
                    <span className="text-xs text-muted">Speed ×{num(s.speed, 1)}</span>
                  </div>
                  <div className="mt-3 flex gap-1.5">
                    {Array.from({ length: s.workers }, (_, k) => (
                      <span key={k} className="h-6 w-6 rounded" style={{ background: k < s.busy ? SERVER_COLORS[j] : '#f1f5f9' }} />
                    ))}
                  </div>
                  <dl className="mt-3 grid grid-cols-2 gap-y-1 text-xs tabular-nums">
                    <dt className="text-muted">Worker bận</dt>
                    <dd>
                      {s.busy}/{s.workers}
                    </dd>
                    <dt className="text-muted">Hàng đợi</dt>
                    <dd>{s.queue}</dd>
                    <dt className="text-muted">Việc còn lại</dt>
                    <dd>{num(s.remaining_s, 2)} s</dd>
                    <dt className="text-muted">Đã nhận</dt>
                    <dd>{s.received.toLocaleString('vi-VN')}</dd>
                  </dl>
                </Card>
              ))}
            </div>
            <div className="grid grid-cols-5 gap-4">
              <Stat label="Request đã hoàn tất" value={snap.completed.toLocaleString('vi-VN')} />
              <Stat label="Mean / P95" value={ms(snap.metrics.mean_ms)} hint={`P95 ${ms(snap.metrics.p95_ms)}`} />
              <Stat label="P99" value={ms(snap.metrics.p99_ms)} />
              <Stat
                label="Deadline miss"
                value={pct(snap.metrics.violation_rate)}
                hint={snap.metrics.violation_rate === null ? '' : snap.metrics.violation_rate <= BUDGET ? '✓ Trong ngưỡng 0,5%' : '✗ Vượt ngưỡng 0,5%'}
              />
              <Stat label="Guard override" value={pct(snap.metrics.override_rate, 2)} />
            </div>
          </>
        )}

        <div className="grid grid-cols-2 gap-6">
          <Card title="Tài nguyên thực nghiệm">
            <div className="grid grid-cols-3 gap-3">
              <Stat
                label="Artifact"
                value={artifacts.data ? `${artifacts.data.by_status.ok ?? 0}/${artifacts.data.total}` : '…'}
                hint={artifacts.data?.mismatches.length ? 'Có file sai checksum' : 'Khớp SHA256'}
              />
              <Stat label="Workload" value={workloads.data?.length ?? '…'} />
              <Stat label="Checkpoint" value={checkpoints.data?.length ?? '…'} />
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
              <ul className="flex flex-col gap-1 text-sm">
                {experiments.data.slice(0, 6).map((e) => {
                  const r = e.arms[0]?.result
                  return (
                    <li key={e.id} className="flex justify-between gap-2">
                      <Link to={`/history/${e.id}`} className="truncate text-brand hover:underline">
                        #{e.id} {e.title}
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
