import { describe, expect, it, vi } from 'vitest'
import { buildQuery, createTask, deleteTask, getTasks, updateTask } from './api.ts'
import { mockApi, page, task } from './test/mockApi.ts'
import type { Query } from './types.ts'

const base: Query = { status: 'all', priority: '', q: '', sort: 'newest', page: 0 }

describe('buildQuery', () => {
  it('sends only what is set', () => {
    expect(buildQuery(base)).toBe('sort=created&order=desc&limit=10&offset=0')
  })

  it('includes status, priority and a trimmed search', () => {
    const query = buildQuery({ ...base, status: 'open', priority: 'high', q: '  milk ' })
    expect(query).toContain('status=open')
    expect(query).toContain('priority=high')
    expect(query).toContain('q=milk')
  })

  it('ignores a blank search', () => {
    expect(buildQuery({ ...base, q: '   ' })).not.toContain('q=')
  })

  it.each([
    ['newest', 'sort=created&order=desc'],
    ['oldest', 'sort=created&order=asc'],
    ['due', 'sort=due&order=asc'],
    ['priority', 'sort=priority&order=desc'],
    ['title', 'sort=title&order=asc'],
  ] as const)('maps the %s sort choice', (sort, expected) => {
    expect(buildQuery({ ...base, sort })).toContain(expected)
  })

  it('turns the page number into an offset', () => {
    expect(buildQuery({ ...base, page: 3 })).toContain('offset=30')
  })
})

describe('requests', () => {
  it('getTasks reads the page', async () => {
    const { urls } = mockApi({ 'GET /api/tasks': () => ({ body: page([task(1, 'a')]) }) })
    expect((await getTasks(base)).items[0].title).toBe('a')
    expect(urls('GET /api/tasks')[0]).toContain('/api/tasks?sort=created')
  })

  it('createTask sends the fields, and null when no due date is chosen', async () => {
    const { calls } = mockApi({ 'POST /api/tasks': () => ({ status: 201, body: task(1, 'a') }) })
    await createTask('a', 'high', '')
    await createTask('b', 'low', '2026-05-01')
    expect(calls.map((c) => c.body)).toEqual([
      { title: 'a', priority: 'high', due_date: null },
      { title: 'b', priority: 'low', due_date: '2026-05-01' },
    ])
  })

  it('updateTask sends only the changes and deleteTask handles 204', async () => {
    const { calls } = mockApi({
      'PATCH /api/tasks/4': () => ({ body: task(4, 'a', { done: true }) }),
      'DELETE /api/tasks/4': () => ({ status: 204, body: null }),
    })
    expect((await updateTask(4, { done: true })).done).toBe(true)
    expect(await deleteTask(4)).toBeNull()
    expect(calls[0].body).toEqual({ done: true })
  })

  it('uses the server message when there is one', async () => {
    mockApi({ 'GET /api/tasks': () => ({ status: 422, body: { detail: 'title: too long' } }) })
    await expect(getTasks(base)).rejects.toThrow('title: too long')
  })

  it('falls back to a generic message when the error has no text detail', async () => {
    mockApi({ 'GET /api/tasks': () => ({ status: 500, body: { detail: [1, 2] } }) })
    await expect(getTasks(base)).rejects.toThrow('Request failed (500)')
  })

  it('falls back to a generic message when the error is not JSON', async () => {
    const response = { ok: false, status: 502, json: async () => { throw new Error('not json') } }
    vi.stubGlobal('fetch', async () => response)
    await expect(getTasks(base)).rejects.toThrow('Request failed (502)')
  })
})
