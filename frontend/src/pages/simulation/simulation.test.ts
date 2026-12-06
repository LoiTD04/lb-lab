import { describe, expect, it } from 'vitest'
import type { InspectRecord } from '../../services/session'
import { normalize } from './ConfigPanel'
import { explain } from './DecisionInspector'

const base: InspectRecord = {
  req_id: 1, t: 0, func_id: 'f', complexity: 'heavy', source: 'trace', deadline: 1, policy: 'Fixed-DDQN+Guard',
  observer_router: 'O', observer_guard: 'O', q: [1, 2, 0], risk: [0.001, 0.4, 0.02], wait: [0, 0, 0], delay: [0, 0, 0],
  obs: [[0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]], proposed: 1, chosen: 0, override: true,
  override_reason: 'risk_above_trigger', worker: 0, start: 0, end: 1, latency: 1, missed: false, completed: true,
  service: 1, queue_wait: 0, trigger: 0.005, reduction: 0.005, guard_enabled: true,
}

describe('Decision Inspector', () => {
  it('giải thích override theo nhánh logic của guard', () => {
    expect(explain(base)).toContain('server đề xuất B')
    expect(explain(base)).toContain('Guard chuyển sang A')
    expect(explain({ ...base, override: false, chosen: 1, override_reason: 'insufficient_reduction' })).toContain('Guard giữ B')
    expect(explain({ ...base, override: false, chosen: 1, override_reason: null, risk: [0, 0.001, 0] })).toContain('không can thiệp')
    expect(explain({ ...base, guard_enabled: false, override_reason: null })).toContain('Runtime Guard tắt')
    expect(explain({ ...base, override_reason: 'riskonly_policy', q: null })).toContain('RiskOnly')
  })
})

describe('ConfigPanel', () => {
  const p = (name: string, guard: boolean, oracle_only = false) => ({ name, label: name, uses_model: false, oracle_only, guard })
  it('chuẩn hóa quan sát giống backend', () => {
    expect(normalize(p('SED-P50', false), 'E', 'E')).toEqual({ router: 'E', guard: '-' })
    expect(normalize(p('LeastWork', false, true), 'E', 'E')).toEqual({ router: 'O', guard: '-' })
    expect(normalize(p('RoundRobin', false, true), 'O', 'O')).toEqual({ router: '-', guard: '-' })
    expect(normalize(p('Fixed-DDQN+Guard', true), 'E', 'O')).toEqual({ router: 'E', guard: 'O' })
  })
})
