import type { Priority, Query, SortKey, Task, TaskChanges, TaskPage } from './types.ts'

export const PAGE_SIZE = 10

const SORTS: Record<SortKey, { sort: string; order: 'asc' | 'desc' }> = {
  newest: { sort: 'created', order: 'desc' },
  oldest: { sort: 'created', order: 'asc' },
  due: { sort: 'due', order: 'asc' },
  priority: { sort: 'priority', order: 'desc' },
  title: { sort: 'title', order: 'asc' },
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, init)
  if (!response.ok) {
    let detail = `Request failed (${response.status})`
    try {
      const body = await response.json()
      if (typeof body?.detail === 'string') detail = body.detail
    } catch {
      // No readable message from the server; keep the generic one.
    }
    throw new Error(detail)
  }
  return (response.status === 204 ? null : await response.json()) as T
}

const send = (method: string, path: string, body: unknown) =>
  request<Task>(path, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })

export function buildQuery(query: Query): string {
  const params = new URLSearchParams({ ...SORTS[query.sort], limit: String(PAGE_SIZE), offset: String(query.page * PAGE_SIZE) })
  if (query.status !== 'all') params.set('status', query.status)
  if (query.priority) params.set('priority', query.priority)
  if (query.q.trim()) params.set('q', query.q.trim())
  return params.toString()
}

export const getTasks = (query: Query) => request<TaskPage>(`/api/tasks?${buildQuery(query)}`)

export const createTask = (title: string, priority: Priority, dueDate: string) =>
  send('POST', '/api/tasks', { title, priority, due_date: dueDate || null })

export const updateTask = (id: number, changes: TaskChanges) => send('PATCH', `/api/tasks/${id}`, changes)

export const deleteTask = (id: number) => request<null>(`/api/tasks/${id}`, { method: 'DELETE' })
