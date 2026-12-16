import { describe, expect, it } from 'vitest'

// 冒烟测试：确认 Vitest 测试环境可用
describe('smoke', () => {
  it('1 + 1 应等于 2', () => {
    expect(1 + 1).toBe(2)
  })
})
