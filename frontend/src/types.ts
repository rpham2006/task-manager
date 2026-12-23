export type Priority = 'low' | 'medium' | 'high'
export type Status = 'all' | 'open' | 'done'
export type SortKey = 'newest' | 'oldest' | 'due' | 'priority' | 'title'

export interface Task {
  id: number
  title: string
  done: boolean
  priority: Priority
  due_date: string | null
  created_at: string
}

export interface TaskPage {
  items: Task[]
  total: number
  limit: number
  offset: number
}

export interface Query {
  status: Status
  priority: Priority | ''
  q: string
  sort: SortKey
  page: number
}

/** Only the fields to change. due_date may be null to clear it. */
export type TaskChanges = Partial<Pick<Task, 'title' | 'done' | 'priority' | 'due_date'>>
