import { useState } from 'react'
import type { Priority } from './types.ts'

interface Props {
  onCreate: (title: string, priority: Priority, dueDate: string) => Promise<void>
}

export function TaskForm({ onCreate }: Props) {
  const [title, setTitle] = useState('')
  const [priority, setPriority] = useState<Priority>('medium')
  const [dueDate, setDueDate] = useState('')
  const [busy, setBusy] = useState(false)

  async function handleSubmit(event: React.SubmitEvent<HTMLFormElement>) {
    // Without this the browser reloads the whole page on submit.
    event.preventDefault()
    const trimmed = title.trim()
    if (!trimmed || busy) return
    setBusy(true)
    try {
      await onCreate(trimmed, priority, dueDate)
      setTitle('')
      setDueDate('')
    } catch {
      // App already shows the message; keep what was typed so you can retry.
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} className="task-form">
      <input
        aria-label="New task"
        value={title}
        onChange={(event) => setTitle(event.target.value)}
        placeholder="What needs doing?"
        maxLength={200}
        autoFocus
      />
      <select aria-label="Priority" value={priority} onChange={(event) => setPriority(event.target.value as Priority)}>
        <option value="low">Low</option>
        <option value="medium">Medium</option>
        <option value="high">High</option>
      </select>
      <input aria-label="Due date" type="date" value={dueDate} onChange={(event) => setDueDate(event.target.value)} />
      <button type="submit" disabled={!title.trim() || busy}>
        {busy ? 'Adding...' : 'Add'}
      </button>
    </form>
  )
}
