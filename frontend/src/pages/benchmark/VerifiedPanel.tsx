import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { RunConfiguration } from '../../components/RunConfiguration'
import { Card, Stat, TableScroll } from '../../components/ui'
import { configurationOptionLabel, experimentLabel, workloadLabel } from '../../i18n/experiment'
import { vi } from '../../i18n/vi'
import { type ArmOut, type CompatRule, type ExperimentOut, api, labApi } from '../../services/api'
import { Select } from './ExplorerPanel'
import { GROUP_LABEL, ms, num as fmt, pct } from './labels'

const METRIC_LABEL: Record<string, string> = {
  violations: 'Số vi phạm',
  violation_rate: 'Tỉ lệ vi phạm',
  mean_ms: 'Mean (ms)',
  p95_ms: 'P95 (ms)',
  p99_ms: 'P99 (ms)',
  override_rate: 'Override rate',
  wait_bias_ms: 'Wait bias (ms)',
  wait_MAE_ms: 'Wait MAE (ms)',
  brier: 'Brier',
}

/** Verified Simulation: chọn cấu hình trong ma trận tương thích, chạy nguyên workload, đối chiếu. */
export function VerifiedPanel() {
  const compat = useQuery({ queryKey: ['compat'], queryFn: () => api.compat() })
  const workloads = useQuery({ queryKey: ['workloads'], queryFn: () => api.workloads() })
  const policies = useQuery({ queryKey: ['policies'], queryFn: labApi.policies })
  const [params, setParams] = useSearchParams()
  const selectedId = params.get('run') ? Number(params.get('run')) : null
  const setSelectedId = (id: number) => setParams({ tab: 'verified', run: String(id) })

  if (compat.isError || workloads.isError || policies.isError) return <Card>{vi.error}</Card>
  if (!compat.data || !workloads.data || !policies.data) return <Card>{vi.loading}</Card>

  return (
    <div className="grid gap-5 xl:grid-cols-[minmax(0,22rem)_minmax(0,1fr)]">
      <div className="flex flex-col gap-6">
        <RunForm rules={compat.data} workloads={workloads.data} onCreated={setSelectedId} />
        <History selectedId={selectedId} onSelect={setSelectedId} />
      </div>
      <div>{selectedId ? <ExperimentView id={selectedId} /> : <Card>Chọn cấu hình và bấm Chạy, hoặc chọn một lượt chạy cũ.</Card>}</div>
    </div>
  )
}

function RunForm({ rules, workloads, onCreated }: {
  rules: CompatRule[]
  workloads: { key: string; group: string; n_requests: number }[]
  onCreated: (id: number) => void
}) {
  const qc = useQueryClient()
  const [group, setGroup] = useState('guard2019')
  const [ruleIdx, setRuleIdx] = useState('0')
  const [seed, setSeed] = useState('42')
  const [workload, setWorkload] = useState('')

  const groupRules = useMemo(() => rules.filter((r) => r.workload_group === group), [rules, group])
  const groupWorkloads = useMemo(() => workloads.filter((w) => w.group === group), [workloads, group])
  const rule = groupRules[Number(ruleIdx)] ?? groupRules[0]
  const wkey = workload || groupWorkloads[0]?.key || ''

  const run = useMutation({
    mutationFn: () =>
      labApi.createVerified({
        policy: rule.policy,
        family: rule.family,
        seed: rule.family === 'none' ? null : Number(seed),
        router: rule.observer_router,
        guard: rule.observer_guard,
        workload_key: wkey,
      }),
    onSuccess: (r) => {
      qc.invalidateQueries({ queryKey: ['experiments'] })
      onCreated(r.id)
    },
  })

  return (
    <Card title="Cấu hình">
      <div className="flex flex-col gap-3">
        <Select
          label="Nhóm tải đầu vào"
          value={group}
          all={null}
          onChange={(g) => {
            setGroup(g)
            setRuleIdx('0')
            setWorkload('')
          }}
          options={Object.entries(GROUP_LABEL).map(([value, label]) => ({ value, label }))}
        />
        <Select
          label="Cấu hình thuật toán"
          value={ruleIdx}
          all={null}
          onChange={setRuleIdx}
          options={groupRules.map((r, i) => ({
            value: String(i),
            label: configurationOptionLabel(r),
          }))}
        />
        {rule?.family !== 'none' && (
          <Select label="Seed checkpoint" value={seed} all={null} onChange={setSeed} options={['42', '43', '44', '45', '46']} />
        )}
        <Select
          label="Tải đầu vào"
          value={wkey}
          all={null}
          onChange={setWorkload}
          options={groupWorkloads.map((w) => ({ value: w.key, label: `${workloadLabel(w.key, true) ?? w.key} · ${w.n_requests.toLocaleString('vi-VN')} yêu cầu` }))}
        />
        <p className="text-xs text-muted">
          {rule?.level === 'V'
            ? `Mức V: có số tham chiếu từng dòng (${rule.ref_source}), kết quả hiển thị kèm độ lệch.`
            : `Mức S: chạy được nhưng paper không có số từng dòng${rule?.note ? ` (${rule.note})` : ''}.`}
        </p>
        <button
          disabled={run.isPending || !rule || !wkey}
          onClick={() => run.mutate()}
          className="rounded-md bg-brand px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
        >
          {run.isPending ? 'Đang gửi...' : 'Chạy'}
        </button>
        {run.isError && <p className="text-sm text-bad">{(run.error as Error).message}</p>}
      </div>
    </Card>
  )
}

function History({ selectedId, onSelect }: { selectedId: number | null; onSelect: (id: number) => void }) {
  const list = useQuery({
    queryKey: ['experiments', 'verified'],
    queryFn: () => labApi.experiments('verified', 'session'),
    refetchInterval: (q) => (q.state.data?.some((e) => e.status === 'pending' || e.status === 'running') ? 1000 : false),
  })
  // chỉ các lượt Verified chạy batch (phiên tương tác lưu lại không có đối chiếu kernel, xem ở Lịch sử)
  const runs = list.data?.filter((e) => e.arms.every((a) => !a.result || a.result.check.kernel))
  if (!runs?.length) return null
  return (
    <Card title="Các lượt chạy">
      <ul className="flex max-h-80 flex-col gap-1 overflow-y-auto text-sm">
        {runs.map((e) => (
          <li key={e.id}>
            <button
              onClick={() => onSelect(e.id)}
              className={`flex w-full items-center justify-between rounded px-2 py-1.5 text-left ${
                selectedId === e.id ? 'bg-blue-50' : 'hover:bg-slate-50'
              }`}
            >
              <span className="truncate">#{e.id} {experimentLabel(e.title, e.arms[0]?.workload_key)}</span>
              <StatusBadge e={e} />
            </button>
          </li>
        ))}
      </ul>
    </Card>
  )
}

export function StatusBadge({ e, className = 'ml-2' }: { e: ExperimentOut; className?: string }) {
  const map = { pending: ['Chờ', 'text-muted'], running: ['Đang chạy', 'text-warn'], done: ['Xong', 'text-ok'], failed: ['Lỗi', 'text-bad'] } as const
  const [label, cls] = map[e.status]
  return <span className={`shrink-0 text-xs ${cls} ${className}`}>{label}</span>
}

function ExperimentView({ id }: { id: number }) {
  const q = useQuery({
    queryKey: ['experiment', id],
    queryFn: () => labApi.experiment(id),
    refetchInterval: (s) => (s.state.data && ['pending', 'running'].includes(s.state.data.status) ? 800 : false),
  })
  const e = q.data
  if (!e) return <Card>{vi.loading}</Card>
  if (e.status === 'failed') return <Card title={experimentLabel(e.title, e.arms[0]?.workload_key)}><p className="text-sm text-bad">{e.error}</p></Card>
  if (e.status !== 'done') return <Card title={experimentLabel(e.title, e.arms[0]?.workload_key)}>Đang chạy simulator và kernel gốc để đối chiếu...</Card>
  return (
    <div className="flex flex-col gap-6">
      {e.arms.map((a) => (
        <ArmView key={a.id} expId={e.id} arm={a} />
      ))}
    </div>
  )
}

export function ArmView({ expId, arm }: { expId: number; arm: ArmOut }) {
  const r = arm.result
  if (!r) return null
  const c = r.check
  const kernel = c.kernel ?? { status: 'no_kernel' as const, mismatched_requests: null }
  return (
    <>
      <Card title="Kết quả mô phỏng">
        <RunConfiguration
          policy={arm.policy}
          workloadKey={arm.workload_key}
          router={arm.observer_router}
          guard={arm.observer_guard}
          family={arm.family}
          seed={arm.seed}
        />
        <div className="metric-strip mt-4">
          <Stat label="Tỉ lệ vi phạm" value={pct(r.violation_rate)} hint={r.met_budget ? 'Đạt ngưỡng 0,5%' : 'Không đạt ngưỡng 0,5%'} />
          <Stat label="P99" value={ms(r.p99_ms)} hint={`P95 ${ms(r.p95_ms)} · mean ${ms(r.mean_ms)}`} />
          <Stat label="Override" value={pct(r.override_rate, 2)} hint={`${r.overrides.toLocaleString('vi-VN')} lần`} />
          <Stat label="Request" value={r.n.toLocaleString('vi-VN')} hint={c.session ? 'Phiên tương tác lưu lại' : `SimCore chạy ${fmt(r.runtime_s, 2)} s`} />
        </div>
        {r.has_log && (
          <a href={labApi.requestsCsvUrl(expId, arm.id)} className="mt-3 inline-block text-sm text-brand hover:underline">
            Tải kết quả từng request (CSV)
          </a>
        )}
      </Card>

      <Card title="Đối chiếu">
        <div className="flex flex-col gap-2 text-sm">
          <CheckLine
            ok={kernel.status === 'identical'}
            na={kernel.status === 'no_kernel'}
            text={
              kernel.status === 'identical'
                ? `Trùng tuyệt đối với kernel gốc chạy trên cùng máy (${r.n.toLocaleString('vi-VN')}/${r.n.toLocaleString('vi-VN')} request).`
                : c.session
                  ? 'Phiên tương tác lưu lại: tái lập bằng cách phát lại đúng lịch can thiệp (nút Chạy lại ở Lịch sử).'
                  : kernel.status === 'no_kernel'
                    ? 'Source không có kernel cho thuật toán này (Round Robin là baseline bổ sung của demo).'
                    : `Lệch với kernel gốc ở ${kernel.mismatched_requests} request.`
            }
          />
          <CheckLine
            ok={!!c.paper?.exact}
            na={!c.paper}
            warn={c.paper?.within_tolerance}
            failureLabel="Ngoài dung sai"
            text={
              !c.paper
                ? c.level === 'V' && c.full === false
                  ? 'Chỉ chạy một đoạn của workload: số paper tính trên nguyên workload nên không so từng dòng.'
                  : c.session
                    ? 'Phiên tương tác: không đối chiếu với số paper.'
                    : 'Cấu hình mức S: paper không có số từng dòng để so.'
                : c.paper.exact
                  ? `Trùng số tham chiếu của paper (${c.paper_source}). Chênh lệch còn lại ≤ 1e-9 là do làm tròn khi ghi CSV.`
                  : c.paper.within_tolerance
                    ? `Chênh lệch so với số liệu bài báo (${c.paper_source}). Sai số tương đối của Mean, P95 và P99 đều dưới 0,1%.`
                    : `So với số liệu bài báo (${c.paper_source}), ít nhất một chỉ số Mean, P95 hoặc P99 có sai số tương đối từ 0,1% trở lên.`
            }
          />
        </div>
        {c.paper && (
          <TableScroll label="Đối chiếu với số liệu nghiên cứu" min="35rem">
            <table className="mt-4 w-full text-sm">
              <thead className="text-left text-xs text-muted">
                <tr>
                  <th className="py-1.5">Chỉ số</th>
                  <th>Demo</th>
                  <th>Paper</th>
                  <th>Chênh lệch</th>
                  <th>Tương đối</th>
                </tr>
              </thead>
              <tbody className="tabular-nums">
                {Object.entries(c.paper.metrics).map(([k, m]) => (
                  <tr key={k} className="border-t border-line">
                    <td className="py-1.5">{METRIC_LABEL[k] ?? k}</td>
                    <td>{num(m.ours)}</td>
                    <td>{num(m.paper)}</td>
                    <td>{m.abs === 0 ? '0' : m.abs.toExponential(2)}</td>
                    <td>{m.rel === 0 ? '0' : m.rel.toExponential(1)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableScroll>
        )}
      </Card>
    </>
  )
}

function CheckLine({ ok, na, warn, failureLabel = 'Có chênh lệch', text }: {
  ok: boolean
  na?: boolean
  warn?: boolean
  failureLabel?: string
  text: string
}) {
  const [status, cls] = na ? ['Không áp dụng', 'text-muted'] : ok ? ['Khớp', 'text-ok'] : warn ? ['Trong dung sai', 'text-warn'] : [failureLabel, 'text-bad']
  return (
    <div className="flex flex-wrap gap-x-2 gap-y-1">
      <span className={`font-semibold ${cls}`}>{status}</span>
      <span>{text}</span>
    </div>
  )
}

function num(v: number) {
  return Number.isInteger(v) ? v.toLocaleString('vi-VN') : v.toLocaleString('vi-VN', { maximumSignificantDigits: 10 })
}
