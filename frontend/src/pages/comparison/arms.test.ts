import { describe, expect, it } from 'vitest'
import { MAX_ARMS, PRESETS, armLabel } from './arms'

describe('preset so sánh', () => {
  it('mỗi preset có arm khác nhau, không quá 6 arm, hai bên trực quan khác nhau', () => {
    for (const p of PRESETS) {
      const labels = p.fast.map(armLabel)
      expect(new Set(labels).size).toBe(labels.length)
      expect(p.fast.length).toBeLessThanOrEqual(MAX_ARMS)
      expect(armLabel(p.visual[0])).not.toBe(armLabel(p.visual[1]))
    }
  })

  it('arm không dùng checkpoint thì không có seed', () => {
    for (const p of PRESETS) for (const a of [...p.fast, ...p.visual]) expect(a.family === 'none').toBe(a.seed === null)
  })

  it('nhãn arm gọn', () => {
    expect(armLabel({ policy: 'Fixed-DDQN+Guard', family: 'oracle_l2', seed: 42, router: 'O', guard: 'E' })).toBe('Fixed-DDQN+Guard · oracle s42 · OE')
    expect(armLabel({ policy: 'SED-P99', family: 'none', seed: null, router: 'E', guard: '-' })).toBe('SED-P99 · E')
  })
})
