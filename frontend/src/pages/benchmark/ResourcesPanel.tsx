import { useQuery } from '@tanstack/react-query'
import { Card, Stat } from '../../components/ui'
import { vi } from '../../i18n/vi'
import { api } from '../../services/api'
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
      <div className="grid grid-cols-4 gap-4">
        <Stat
          label={`Artifact release ${artifacts.data.release}`}
          value={`${ok}/${artifacts.data.total}`}
          hint={artifacts.data.mismatches.length ? 'Có file sai checksum' : 'Khớp SHA256'}
        />
        <Stat label="Workload" value={workloads.data.length} hint="Azure 2019 và 2021" />
        <Stat label="Checkpoint DDQN" value={checkpoints.data.length} hint="2 loại × 5 seed" />
        <Stat
          label="Cấu hình đã kiểm định (V)"
          value={compat.data.filter((r) => r.level === 'V').length}
          hint={`trên ${compat.data.length} cấu hình hỗ trợ`}
        />
      </div>

      <Card title="Workload">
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
                <td>{items.every((w) => w.verified) ? '✓' : '✗'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>

      <Card title="Checkpoint">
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
                <td>{c.verified ? '✓' : '✗'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>

      <Card title="Ma trận tương thích">
        <p className="mb-3 text-xs text-muted">
          V: có số tham chiếu từng dòng, đã tái lập. S: chạy được, không có số tham chiếu từng dòng. Quan sát
          ghi dạng router/guard (O = Oracle, E = Estimated, − = tắt guard).
        </p>
        <table className="w-full text-sm">
          <thead className="text-left text-xs text-muted">
            <tr>
              <th className="py-1.5">Thuật toán</th>
              <th>Checkpoint</th>
              <th>Quan sát</th>
              <th>Workload</th>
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
      </Card>
    </div>
  )
}
