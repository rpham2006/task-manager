import { useState } from 'react'
import { formatDue, isOverdue } from './dates.ts'
import type { Task } from './types.ts'

interface Props {
  task: Task
  today: string
  onToggle: (task: Task) => void
  onDelete: (task: Task) => void
  onRename: (task: Task, title: string) => Promise<void>
}

export function TaskItem({ task, today, onToggle, onDelete, onRename }: Props) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(task.title)
  const overdue = isOverdue(task.due_date, task.done, today)
  const checkboxId = `task-${task.id}`

  async function save() {
    const trimmed = draft.trim()
    if (!trimmed || trimmed === task.title) {
      cancel()
      return
    }
    try {
      await onRename(task, trimmed)
      setEditing(false)
    } catch {
      // App shows the message; stay in edit mode so nothing typed is lost.
    }
  }

  function cancel() {
    setDraft(task.title)
    setEditing(false)
  }

  return (
    <li className="task">
      <input type="checkbox" id={checkboxId} checked={task.done} onChange={() => onToggle(task)} />
      {editing ? (
        <input
          className="edit"
          aria-label={`Edit "${task.title}"`}
          value={draft}
          maxLength={200}
          autoFocus
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') void save()
            if (event.key === 'Escape') cancel()
          }}
        />
      ) : (
        <label htmlFor={checkboxId} className={task.done ? 'done' : ''}>
          {task.title}
        </label>
      )}
      <span className={`badge ${task.priority}`}>{task.priority}</span>
      {task.due_date && (
        <span className={overdue ? 'due overdue' : 'due'}>
          {overdue ? 'Overdue: ' : 'Due '}
          {formatDue(task.due_date)}
        </span>
      )}
      {editing ? (
        <>
          <button type="button" onClick={() => void save()}>Save</button>
          <button type="button" onClick={cancel}>Cancel</button>
        </>
      ) : (
        <button type="button" onClick={() => setEditing(true)} aria-label={`Rename "${task.title}"`}>
          Edit
        </button>
      )}
      <button type="button" className="delete" onClick={() => onDelete(task)} aria-label={`Delete "${task.title}"`}>
        ×
      </button>
    </li>
  )
}
