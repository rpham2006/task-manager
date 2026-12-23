import { describe, expect, it } from 'vitest'
import { formatDue, isOverdue, todayISO } from './dates.ts'

describe('dates', () => {
  it('todayISO pads month and day and uses the local date', () => {
    expect(todayISO(new Date(2026, 0, 5))).toBe('2026-01-05')
    expect(todayISO(new Date(2026, 11, 25))).toBe('2026-12-25')
  })

  it('todayISO defaults to now', () => {
    expect(todayISO()).toMatch(/^\d{4}-\d{2}-\d{2}$/)
  })

  it('a task is overdue only when it has a past due date and is not done', () => {
    expect(isOverdue('2026-01-01', false, '2026-01-02')).toBe(true)
    expect(isOverdue('2026-01-02', false, '2026-01-02')).toBe(false)
    expect(isOverdue('2026-01-03', false, '2026-01-02')).toBe(false)
    expect(isOverdue('2026-01-01', true, '2026-01-02')).toBe(false)
    expect(isOverdue(null, false, '2026-01-02')).toBe(false)
  })

  it('formatDue does not shift the day across time zones', () => {
    expect(formatDue('2026-03-09')).toContain('9')
    expect(formatDue('2026-03-09')).toContain('2026')
  })
})
