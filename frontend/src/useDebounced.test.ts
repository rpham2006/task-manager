import { act, renderHook } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { useDebounced } from './useDebounced.ts'

describe('useDebounced', () => {
  it('waits until the value stops changing', () => {
    vi.useFakeTimers()
    const { result, rerender } = renderHook(({ value }) => useDebounced(value, 100), { initialProps: { value: 'a' } })
    expect(result.current).toBe('a')
    rerender({ value: 'ab' })
    act(() => void vi.advanceTimersByTime(60))
    rerender({ value: 'abc' })
    act(() => void vi.advanceTimersByTime(60))
    expect(result.current).toBe('a')
    act(() => void vi.advanceTimersByTime(60))
    expect(result.current).toBe('abc')
  })
})
