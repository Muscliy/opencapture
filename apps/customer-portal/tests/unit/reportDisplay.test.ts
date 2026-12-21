import { describe, expect, it } from 'vitest'

import { buildProgressSteps, formatDateTime, parseReportId } from '@/domain/reportDisplay'

describe('buildProgressSteps', () => {
  it('按当前状态标记已完成、当前与后续步骤', () => {
    const steps = buildProgressSteps('in_progress', 'not_ready')
    expect(steps.map((step) => step.key)).toEqual(['todo', 'in_progress', 'pending_acceptance', 'closed'])
    expect(steps.map((step) => step.state)).toEqual(['done', 'current', 'upcoming', 'upcoming'])
  })

  it('验收未通过时将待验收步骤标记为失败', () => {
    const steps = buildProgressSteps('todo', 'failed')
    expect(steps.find((step) => step.key === 'pending_acceptance')?.state).toBe('failed')
    expect(steps.find((step) => step.key === 'todo')?.state).toBe('current')
  })

  it('已关闭时最后一步为当前步骤', () => {
    const steps = buildProgressSteps('closed', 'passed')
    expect(steps.map((step) => step.state)).toEqual(['done', 'done', 'done', 'current'])
  })
})

describe('parseReportId', () => {
  it('接受正整数编号', () => {
    expect(parseReportId('103')).toBe(103)
    expect(parseReportId(' 201 ')).toBe(201)
  })

  it('拒绝空值、零、负数、小数与非数字', () => {
    for (const value of ['', '0', '-1', '1.5', 'abc', '12abc', '999999999999999999999999']) {
      expect(parseReportId(value)).toBeNull()
    }
  })
})

describe('formatDateTime', () => {
  it('空值与非法时间显示占位符', () => {
    expect(formatDateTime(null)).toBe('—')
    expect(formatDateTime(undefined)).toBe('—')
    expect(formatDateTime('not-a-date')).toBe('—')
  })

  it('格式化有效时间为中文日期时间', () => {
    const text = formatDateTime('2026-12-21T06:30:00Z')
    expect(text).toBe('2026年12月21日 14:30')
  })
})
