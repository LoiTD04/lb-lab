import { checkpointLabel, observationLabel, workloadLabel } from '../i18n/experiment'

export function RunConfiguration({ policy, workloadKey, router, guard, family, seed }: {
  policy: string
  workloadKey: string | null
  router: string
  guard: string
  family: string
  seed: number | null
}) {
  return (
    <div className="text-sm">
      <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2 xl:grid-cols-3">
        <div><dt className="text-xs text-muted">Thuật toán</dt><dd className="font-semibold">{policy}</dd></div>
        <div><dt className="text-xs text-muted">Tải đầu vào</dt><dd>{workloadLabel(workloadKey) ?? 'Dữ liệu tùy chỉnh'}</dd></div>
        <div><dt className="text-xs text-muted">Quan sát</dt><dd>{observationLabel(router, guard)}</dd></div>
      </dl>
      <details className="mt-3 border-t border-line pt-2">
        <summary className="w-fit text-xs font-medium text-brand">Chi tiết cấu hình</summary>
        <dl className="mt-2 grid gap-x-6 gap-y-2 sm:grid-cols-2">
          <div><dt className="text-xs text-muted">Mã tải đầu vào</dt><dd className="break-all font-mono text-xs">{workloadKey ?? '—'}</dd></div>
          <div><dt className="text-xs text-muted">Checkpoint</dt><dd>{checkpointLabel(family, seed)}</dd></div>
        </dl>
      </details>
    </div>
  )
}
