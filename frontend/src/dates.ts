/** Today as YYYY-MM-DD in the browser's own time zone (due dates have no time of day). */
export function todayISO(now: Date = new Date()): string {
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  return `${now.getFullYear()}-${month}-${day}`
}

/** YYYY-MM-DD strings sort the same way as dates, so plain comparison works. */
export const isOverdue = (due: string | null, done: boolean, today: string) => due !== null && !done && due < today

export function formatDue(due: string): string {
  const [year, month, day] = due.split('-').map(Number)
  return new Date(year, month - 1, day).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })
}
