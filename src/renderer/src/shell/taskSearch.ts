import type { TaskItem } from '../../../core/types'

/**
 * Tasks matching a search, best first: a word in the title starting with the query, then the
 * query anywhere in the title, then in the description. Open tasks come before finished ones of
 * the same kind of match.
 */
export function searchTasks(query: string, tasks: TaskItem[], limit = 8): TaskItem[] {
  const q = query.trim().toLowerCase()
  if (!q) return []
  const score = (t: TaskItem): number => {
    const title = t.title.toLowerCase()
    if (title.startsWith(q) || title.includes(` ${q}`)) return 0
    if (title.includes(q)) return 1
    if (t.description?.toLowerCase().includes(q)) return 2
    return -1
  }
  return tasks
    .map((t) => ({ t, s: score(t) }))
    .filter(({ s }) => s >= 0)
    .sort((a, b) => a.s - b.s || Number(a.t.done) - Number(b.t.done) || a.t.title.localeCompare(b.t.title))
    .slice(0, limit)
    .map(({ t }) => t)
}
