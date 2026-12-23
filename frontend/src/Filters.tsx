import type { Priority, SortKey, Status } from './types.ts'

interface Props {
  status: Status
  priority: Priority | ''
  search: string
  sort: SortKey
  onStatus: (status: Status) => void
  onPriority: (priority: Priority | '') => void
  onSearch: (search: string) => void
  onSort: (sort: SortKey) => void
}

const STATUSES: { value: Status; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'open', label: 'Open' },
  { value: 'done', label: 'Done' },
]

export function Filters(props: Props) {
  return (
    <div className="filters">
      <div role="group" aria-label="Status" className="segmented">
        {STATUSES.map(({ value, label }) => (
          <button key={value} type="button" aria-pressed={props.status === value} onClick={() => props.onStatus(value)}>
            {label}
          </button>
        ))}
      </div>
      <input
        type="search"
        aria-label="Search tasks"
        placeholder="Search"
        value={props.search}
        maxLength={100}
        onChange={(event) => props.onSearch(event.target.value)}
      />
      <select
        aria-label="Filter by priority"
        value={props.priority}
        onChange={(event) => props.onPriority(event.target.value as Priority | '')}
      >
        <option value="">Any priority</option>
        <option value="high">High</option>
        <option value="medium">Medium</option>
        <option value="low">Low</option>
      </select>
      <select aria-label="Sort by" value={props.sort} onChange={(event) => props.onSort(event.target.value as SortKey)}>
        <option value="newest">Newest first</option>
        <option value="oldest">Oldest first</option>
        <option value="due">Due soonest</option>
        <option value="priority">Highest priority</option>
        <option value="title">Title A to Z</option>
      </select>
    </div>
  )
}
