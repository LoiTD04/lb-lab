export function workloadLabel(key?: string | null, distinguish = false) {
  const trace = key?.match(/^2019-d(\d{2})-(r?\d+)$/)
  if (trace) {
    const [, day, variant] = trace
    const detail = variant.startsWith('r') ? `bản ${variant.slice(1)}` : `seed tái dựng ${variant}`
    return `Azure 2019 · Ngày ${day}${distinguish ? ` (${detail})` : ''}`
  }
  const window = key?.match(/^2021-elapsed(\d+)$/)?.[1]
  return window ? `Azure 2021 · Cửa sổ ${window}` : null
}

export function experimentTitle(title: string | null, workloadKey?: string | null) {
  const workload = workloadLabel(workloadKey)
  const suffix = ` · ${workloadKey}`
  if (!workload || !title?.endsWith(suffix)) return { title, workload }
  const name = title.slice(0, -suffix.length)
  return {
    title: name
      .replace(/^(Chạy lại #\d+: )?So sánh (\d+) arm$/, '$1So sánh $2 cấu hình')
      .replace(/^(Chạy lại #\d+: )?([\w+-]+) vs \2$/, '$1So sánh $2'),
    workload,
  }
}

export function experimentLabel(title: string | null, key?: string | null) {
  const parts = experimentTitle(title, key)
  return [parts.title, parts.workload].filter(Boolean).join(' · ')
}

export function observationLabel(router: string, guard: string) {
  const name = (value: string) => value === 'O' ? 'Oracle State' : value === 'E' ? 'Estimated State' : value
  if (router === '-') return 'Không dùng trạng thái hàng đợi'
  if (guard === '-' || guard === router) return name(router)
  return `Định tuyến: ${name(router)} · Guard: ${name(guard)}`
}

export function checkpointLabel(family: string, seed?: number | null) {
  const label = family === 'oracle_l2' ? 'Huấn luyện với Oracle State'
    : family === 'estimated_ft' ? 'Fine-tuning với Estimated State'
    : family === 'none' || family === '-' ? 'Không dùng checkpoint' : family
  return seed == null ? label : `${label} · Seed ${seed}`
}

export function configurationOptionLabel(rule: {
  policy: string
  observer_router: string
  observer_guard: string
  family: string
  level: string
}) {
  return [
    rule.policy,
    observationLabel(rule.observer_router, rule.observer_guard),
    rule.family !== 'none' ? checkpointLabel(rule.family) : null,
    `Mức ${rule.level}`,
  ].filter(Boolean).join(' · ')
}
