import type { Priority, TaskItem } from '../../../core/types'
import type { Container } from './containers'

export interface BoardColumn {
  rel: string
  name: string
  kind: 'inbox' | 'area' | 'project'
  status: Container['status']
  tasks: TaskItem[]
  /** how many of its tasks are still open */
  open: number
}

const RANK: Record<Priority, number> = { high: 0, medium: 1, low: 2 }

/** Within a column: dated tasks by date and then priority, undated tasks after, finished ones last. */
function order(a: TaskItem, b: TaskItem): number {
  if (a.done !== b.done) return a.done ? 1 : -1
  if (a.due !== b.due) {
    if (!a.due) return 1
    if (!b.due) return -1
    return a.due < b.due ? -1 : 1
  }
  return (a.priority ? RANK[a.priority] : 3) - (b.priority ? RANK[b.priority] : 3) || a.title.localeCompare(b.title)
}

const PLACE = (c: { kind: string; status: string }): number =>
  c.kind === 'inbox' ? 0 : c.kind === 'project' ? (c.status === 'active' ? 1 : c.status === 'to-pick-up' ? 2 : 3) : 4

/**
 * One column per place a task can live: Inbox, active projects, projects to pick up, then areas.
 * Done projects appear only while they hold a task being shown.
 */
export function buildBoard(containers: Container[], tasks: TaskItem[]): BoardColumn[] {
  const columns = new Map<string, BoardColumn>()
  for (const c of containers) {
    columns.set(c.rel, { rel: c.rel, name: c.name, kind: c.kind, status: c.status, tasks: [], open: 0 })
  }
  for (const t of tasks) {
    if (!columns.has(t.container)) {
      const kind = t.containerKind === 'area' ? 'area' : t.containerKind === 'inbox' ? 'inbox' : 'project'
      columns.set(t.container, { rel: t.container, name: t.containerName, kind, status: 'active', tasks: [], open: 0 })
    }
    const col = columns.get(t.container)!
    col.tasks.push(t)
    if (!t.done) col.open++
  }
  return [...columns.values()]
    .filter((col) => col.status !== 'done' || col.tasks.length > 0)
    .map((col) => ({ ...col, tasks: col.tasks.sort(order) }))
    .sort((a, b) => PLACE(a) - PLACE(b))
}
