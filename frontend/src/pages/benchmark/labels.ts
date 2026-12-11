/** Nhãn hiển thị dùng chung cho trang Thực nghiệm. */
export const GROUP_LABEL: Record<string, string> = {
  guard2019: 'Azure 2019 · Ngày 08–09',
  temporal2019: 'Azure 2019 · Ngày 12–14',
  reserved2021: 'Azure 2021 · Cửa sổ dự trữ',
}

export const FAMILY_LABEL: Record<string, string> = {
  oracle_l2: 'Oracle-trained (λ=2)',
  estimated_ft: 'Estimated fine-tune',
  none: '—',
  '-': '—',
}

export const SOURCE_LABEL: Record<string, string> = {
  guard2019: 'Runtime Guard 2019',
  finetune: 'Estimated fine-tuning',
  temporal: 'Temporal d12–14',
  crossed: 'Crossed OO/OE/EO/EE',
  transfer2021: 'Transfer Azure 2021',
  heuristics: 'Heuristics',
  feasibility: 'Feasibility',
}

export const BUDGET = 0.005

export const pct = (v: number | null | undefined, digits = 3) =>
  v === null || v === undefined ? '—' : `${num(v * 100, digits)}%`

/** Số kiểu Việt Nam: dấu phẩy thập phân, dấu chấm hàng nghìn. */
export const num = (v: number, digits: number) =>
  v.toLocaleString('vi-VN', { minimumFractionDigits: digits, maximumFractionDigits: digits })

export const ms = (v: number | null | undefined) =>
  v === null || v === undefined ? '—' : `${v.toLocaleString('vi-VN', { maximumFractionDigits: 1 })} ms`

/** Tên cấu hình gọn: thuật toán · checkpoint · router/guard */
export function configLabel(c: { method: string | null; checkpoint_family: string | null; observer_router: string | null; observer_guard: string | null }) {
  const parts = [c.method ?? '—']
  if (c.checkpoint_family && c.checkpoint_family !== 'none' && c.checkpoint_family !== '-')
    parts.push(c.checkpoint_family === 'oracle_l2' ? 'oracle' : 'est-ft')
  if (c.observer_router && c.observer_router !== '-') parts.push(`${c.observer_router}/${c.observer_guard ?? '-'}`)
  return parts.join(' · ')
}
