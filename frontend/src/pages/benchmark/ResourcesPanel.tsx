import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { experimentLabel } from '../../i18n/experiment'
import { Link } from 'react-router-dom'
import { Card, Stat, TableScroll } from '../../components/ui'
import { vi } from '../../i18n/vi'
import { api, labApi } from '../../services/api'
import { FAMILY_LABEL, GROUP_LABEL } from './labels'

export function ResourcesPanel() {
  const artifacts = useQuery({ queryKey: ['artifacts'], queryFn: api.artifacts })
  const workloads = useQuery({ queryKey: ['workloads'], queryFn: () => api.workloads() })
  const checkpoints = useQuery({ queryKey: ['checkpoints'], queryFn: api.checkpoints })
  const compat = useQuery({ queryKey: ['compat'], queryFn: () => api.compat() })

  if (artifacts.isError || workloads.isError) return <Card>{vi.error}</Card>
  if (!artifacts.data || !workloads.data || !checkpoints.data || !compat.data) return <Card>{vi.loading}</Card>

  const groups = Object.entries(
    workloads.data.reduce<Record<string, typeof workloads.data>>((acc, w) => {
      ;(acc[w.group] ??= []).push(w)
      return acc
    }, {}),
  )
  const ok = artifacts.data.by_status.ok ?? 0

  return (
    <div className="flex flex-col gap-6">
      <div className="metric-strip">
        <Stat
          label={`Artifact release ${artifacts.data.release}`}
          value={`${ok}/${artifacts.data.total}`}
          hint={artifacts.data.mismatches.length ? 'Có file sai checksum' : 'Khớp SHA256'}
        />
        <Stat label="Tải đầu vào" value={workloads.data.length} hint="Azure 2019 và 2021" />
        <Stat label="Checkpoint DDQN" value={checkpoints.data.length} hint="2 loại × 5 seed" />
        <Stat
          label="Cấu hình đã kiểm định (V)"
          value={compat.data.filter((r) => r.level === 'V').length}
          hint={`trên ${compat.data.length} cấu hình hỗ trợ`}
        />
      </div>

      <ResourceTools />

      <Card title="Tải đầu vào">
        <TableScroll label="Danh mục tải đầu vào" min="32rem">
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-muted">
              <tr>
                <th className="py-1.5">Nhóm</th>
                <th>Số workload</th>
                <th>Request trung bình</th>
                <th>Thời lượng</th>
                <th>Tải danh nghĩa</th>
                <th>Checksum</th>
              </tr>
            </thead>
            <tbody>
              {groups.map(([group, items]) => (
                <tr key={group} className="border-t border-line">
                  <td className="py-2">{GROUP_LABEL[group] ?? group}</td>
                  <td className="tabular-nums">{items.length}</td>
                  <td className="tabular-nums">
                    {Math.round(items.reduce((s, w) => s + w.n_requests, 0) / items.length).toLocaleString('vi-VN')}
                  </td>
                  <td className="tabular-nums">
                    {Math.round(items.reduce((s, w) => s + w.duration_s, 0) / items.length / 60)} phút
                  </td>
                  <td className="tabular-nums">{(items[0].offered_load * 100).toFixed(0)}%</td>
                  <td>{items.every((w) => w.verified) ? 'Khớp' : 'Sai mã kiểm tra'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </TableScroll>
      </Card>

      <Card title="Checkpoint">
        <TableScroll label="Danh mục checkpoint" min="40rem">
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-muted">
              <tr>
                <th className="py-1.5">Loại</th>
                <th>Seed</th>
                <th>SHA256</th>
                <th>Checksum</th>
              </tr>
            </thead>
            <tbody>
              {checkpoints.data.map((c) => (
                <tr key={c.id} className="border-t border-line">
                  <td className="py-2">{FAMILY_LABEL[c.family]}</td>
                  <td className="tabular-nums">{c.seed}</td>
                  <td className="font-mono text-xs text-muted">{c.sha256.slice(0, 16)}…</td>
                  <td>{c.verified ? 'Khớp' : 'Sai mã kiểm tra'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </TableScroll>
      </Card>

      <Card title="Ma trận tương thích">
        <p className="mb-3 text-xs text-muted">
          V: có số tham chiếu từng dòng, đã tái lập. S: chạy được, không có số tham chiếu từng dòng. Quan sát
          ghi dạng router/guard (O = Oracle, E = Estimated, − = tắt guard).
        </p>
        <TableScroll label="Ma trận tương thích" min="48rem">
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-muted">
              <tr>
                <th className="py-1.5">Thuật toán</th>
                <th>Checkpoint</th>
                <th>Quan sát</th>
                <th>Tải đầu vào</th>
                <th>Mức</th>
                <th>Ghi chú</th>
              </tr>
            </thead>
            <tbody>
              {compat.data.map((r, i) => (
                <tr key={i} className="border-t border-line">
                  <td className="py-1.5">{r.policy}</td>
                  <td>{FAMILY_LABEL[r.family]}</td>
                  <td className="font-mono text-xs">
                    {r.observer_router}/{r.observer_guard}
                  </td>
                  <td>{GROUP_LABEL[r.workload_group]}</td>
                  <td>
                    <span
                      className={`rounded px-1.5 py-0.5 text-xs font-medium ${
                        r.level === 'V' ? 'bg-green-50 text-green-700' : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {r.level}
                    </span>
                  </td>
                  <td className="text-xs text-muted">{r.note ?? r.ref_source ?? ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </TableScroll>
      </Card>
    </div>
  )
}

function ResourceTools() {
  const qc = useQueryClient()
  const [isOpen, setIsOpen] = useState(false)
  const sync = useMutation({
    mutationFn: labApi.syncArtifacts,
    onSuccess: () => qc.invalidateQueries(),
  })
  const tasks = useQuery({
    queryKey: ['experiments', 'tasks'],
    queryFn: () => labApi.experiments(undefined, undefined, 50),
    enabled: isOpen,
    refetchInterval: 2000,
    select: (list) => list.filter((e) => e.status === 'pending' || e.status === 'running'),
  })
  return (
    <details className="lab-card" onToggle={(e) => setIsOpen(e.currentTarget.open)}>
      <summary className="text-sm font-semibold text-brand">Công cụ nâng cao</summary>
      <div className="mt-4 flex flex-wrap items-start gap-6 border-t border-line pt-4">
        <div className="flex flex-col gap-2">
          <button
            onClick={() => {
              // Kiểm lại mất khoảng 1 phút và nạp lại danh mục: hỏi trước để tránh bấm nhầm khi đang trình bày
              if (window.confirm('Kiểm lại toàn bộ artifact và nạp lại danh mục? Việc này mất khoảng 1 phút.')) sync.mutate()
            }}
            disabled={sync.isPending}
            className="w-fit rounded-md border border-line px-3 py-1.5 text-sm hover:border-brand disabled:opacity-50"
          >
            {sync.isPending ? 'Đang kiểm (khoảng 1 phút)...' : 'Kiểm lại artifact'}
          </button>
          <p className="max-w-sm text-xs text-muted">Tính lại SHA256 của mọi file trong release, nạp lại workload, checkpoint, ma trận tương thích và bảng benchmark.</p>
          {sync.isSuccess && <p className="text-xs text-ok">Đã kiểm xong.</p>}
          {sync.isError && <p className="text-xs text-bad">{(sync.error as Error).message}</p>}
        </div>
        <div className="min-w-64 flex-1">
          <div className="mb-1 text-xs font-medium text-muted">Tác vụ đang chạy</div>
          {tasks.isError ? (
            <p className="text-sm text-bad">Không tải được danh sách tác vụ.</p>
          ) : tasks.isPending ? (
            <p className="text-sm text-muted">{vi.loading}</p>
          ) : !tasks.data?.length ? (
            <p className="text-sm text-muted">Không có.</p>
          ) : (
            <ul className="text-sm">
              {tasks.data.map((e) => (
                <li key={e.id}>
                  <Link to={`/history/${e.id}`} className="text-brand hover:underline">
                    #{e.id} {experimentLabel(e.title, e.arms[0]?.workload_key)}
                  </Link>{' '}
                  <span className="text-xs text-warn">{e.status === 'running' ? 'đang chạy' : 'đang chờ'}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </details>
  )
}
