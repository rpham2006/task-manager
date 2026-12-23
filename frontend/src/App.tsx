import { useCallback, useEffect, useState } from 'react'
import { createTask, deleteTask, getTasks, PAGE_SIZE, updateTask } from './api.ts'
import { todayISO } from './dates.ts'
import { Filters } from './Filters.tsx'
import { Pager } from './Pager.tsx'
import { TaskForm } from './TaskForm.tsx'
import { TaskItem } from './TaskItem.tsx'
import type { Priority, Query, Task, TaskChanges, TaskPage } from './types.ts'
import { useDebounced } from './useDebounced.ts'

const SEARCH_DELAY = 250

export function App() {
  const [filters, setFilters] = useState<Omit<Query, 'q' | 'page'>>({ status: 'all', priority: '', sort: 'newest' })
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(0)
  const [reloads, setReloads] = useState(0)
  const [data, setData] = useState<TaskPage | null>(null)
  const [error, setError] = useState<string | null>(null)
  const q = useDebounced(search, SEARCH_DELAY)
  const today = todayISO()

  useEffect(() => {
    // Answers can arrive out of order; only the latest request may update the screen.
    let current = true
    getTasks({ ...filters, q, page })
      .then((result) => {
        if (!current) return
        if (result.items.length === 0 && page > 0) setPage(Math.max(0, Math.ceil(result.total / PAGE_SIZE) - 1))
        else {
          setData(result)
          setError(null)
        }
      })
      .catch((err: Error) => current && setError(err.message))
    return () => {
      current = false
    }
  }, [filters, q, page, reloads])

  const reload = useCallback(() => setReloads((n) => n + 1), [])

  // Filters and sorting always go back to the first page, so the list never lands on an empty page.
  function changeFilter(change: Partial<typeof filters>) {
    setFilters((current) => ({ ...current, ...change }))
    setPage(0)
  }

  function changeSearch(value: string) {
    setSearch(value)
    setPage(0)
  }

  async function change(action: () => Promise<unknown>) {
    try {
      await action()
      reload()
    } catch (err) {
      setError((err as Error).message)
      throw err
    }
  }

  const handleCreate = (title: string, priority: Priority, dueDate: string) =>
    change(() => createTask(title, priority, dueDate))
  const handleEdit = (task: Task, changes: TaskChanges) => change(() => updateTask(task.id, changes))
  const handleToggle = (task: Task) => handleEdit(task, { done: !task.done }).catch(() => undefined)
  const handleDelete = (task: Task) => change(() => deleteTask(task.id)).catch(() => undefined)
  const handleRename = (task: Task, title: string) => handleEdit(task, { title })

  const items = data?.items ?? []
  return (
    <main>
      <h1>Tasks</h1>
      <TaskForm onCreate={handleCreate} />
      <Filters
        status={filters.status}
        priority={filters.priority}
        search={search}
        sort={filters.sort}
        onStatus={(status) => changeFilter({ status })}
        onPriority={(priority) => changeFilter({ priority })}
        onSearch={changeSearch}
        onSort={(sort) => changeFilter({ sort })}
      />
      {error && <p role="alert" className="error">{error}</p>}
      <ul>
        {items.map((task) => (
          <TaskItem key={task.id} task={task} today={today} onToggle={handleToggle} onDelete={handleDelete} onRename={handleRename} />
        ))}
      </ul>
      {data && data.total === 0 && <p className="empty">No tasks match.</p>}
      {data && data.total > PAGE_SIZE && <Pager page={page} total={data.total} onPage={setPage} />}
    </main>
  )
}
