import { vi } from 'vitest'
import type { Task, TaskPage } from '../types.ts'

type Reply = { status?: number; body: unknown }
type Handler = (body: unknown, url: string) => Reply | Promise<Reply>

/** Replaces fetch with a fake backend. Keys look like "POST /api/tasks" (query strings are ignored for matching). */
export function mockApi(routes: Record<string, Handler>) {
  const calls: { key: string; url: string; body: unknown }[] = []
  const fake = vi.fn(async (url: string, init?: { method?: string; body?: string }) => {
    const key = `${init?.method ?? 'GET'} ${url.split('?')[0]}`
    const body = init?.body ? JSON.parse(init.body) : undefined
    calls.push({ key, url, body })
    const handler = routes[key]
    const reply = handler ? await handler(body, url) : { status: 404, body: { detail: 'Not found' } }
    const status = reply.status ?? 200
    return { ok: status < 400, status, json: async () => reply.body } as Response
  })
  vi.stubGlobal('fetch', fake)
  return { calls, fake, urls: (key: string) => calls.filter((c) => c.key === key).map((c) => c.url) }
}

export const task = (id: number, title: string, extra: Partial<Task> = {}): Task => ({
  id, title, done: false, priority: 'medium', due_date: null, created_at: '2026-01-01T00:00:00', ...extra,
})

export const page = (items: Task[], total = items.length, offset = 0): TaskPage => ({ items, total, limit: 10, offset })
