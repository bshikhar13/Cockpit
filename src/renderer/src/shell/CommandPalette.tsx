import { useEffect, useRef, useState } from 'react'
import type { NoteRef, SearchHit, TaskItem } from '../../../core/types'
import { dueLabel } from '../components/TaskRow'
import { searchTasks } from './taskSearch'
import { api } from '../api'
import { useNav } from '../nav'

export interface PaletteResult {
  rel: string
  name: string
  snippet?: string
}

/** Title matches first (prefix before substring), then full-text hits; no repeats; at most 20. */
export function mergeResults(query: string, notes: NoteRef[], hits: SearchHit[]): PaletteResult[] {
  const q = query.trim().toLowerCase()
  if (!q) return []
  const out: PaletteResult[] = []
  const seen = new Set<string>()
  const add = (r: PaletteResult): void => {
    if (!seen.has(r.rel)) {
      seen.add(r.rel)
      out.push(r)
    }
  }
  const byName = [...notes].sort((a, b) => a.name.localeCompare(b.name))
  byName.filter((n) => n.name.toLowerCase().startsWith(q)).forEach((n) => add({ rel: n.rel, name: n.name }))
  byName.filter((n) => n.name.toLowerCase().includes(q)).forEach((n) => add({ rel: n.rel, name: n.name }))
  hits.forEach((h) => add({ rel: h.rel, name: h.name, snippet: h.snippet }))
  return out.slice(0, 20)
}

const recent: string[] = []
/** Remembers the notes opened this session, newest first, for the empty palette. */
export function noteOpened(rel: string): void {
  const at = recent.indexOf(rel)
  if (at >= 0) recent.splice(at, 1)
  recent.unshift(rel)
  recent.length = Math.min(recent.length, 8)
}

const where = (rel: string): string => rel.split('/').slice(0, -1).join(' / ')

type Item = { kind: 'note'; note: PaletteResult } | { kind: 'task'; task: TaskItem }

export function CommandPalette({
  open,
  onClose,
  onOpenTask
}: {
  open: boolean
  onClose: () => void
  /** a task was chosen: open it for editing */
  onOpenTask: (task: TaskItem) => void
}): JSX.Element | null {
  const nav = useNav()
  const [query, setQuery] = useState('')
  const [notes, setNotes] = useState<NoteRef[]>([])
  const [tasks, setTasks] = useState<TaskItem[]>([])
  const [results, setResults] = useState<PaletteResult[]>([])
  const [selected, setSelected] = useState(0)
  const latest = useRef(0)

  useEffect(() => {
    if (!open) return
    setQuery('')
    setSelected(0)
    void api.notes.all().then(setNotes, () => undefined)
    void api.tasks.list({ view: 'all' }, true).then(setTasks, () => undefined)
  }, [open])

  useEffect(() => {
    if (!open) return
    const q = query.trim()
    if (!q) {
      const byRel = new Map(notes.map((n) => [n.rel, n]))
      setResults(recent.filter((r) => byRel.has(r)).map((r) => ({ rel: r, name: byRel.get(r)!.name })))
      return
    }
    const ticket = ++latest.current
    void api.notes.search(q).then(
      (hits) => ticket === latest.current && setResults(mergeResults(q, notes, hits)),
      () => undefined
    )
  }, [query, notes, open])

  // notes first, then matching tasks, as one list for the arrow keys
  const taskHits = searchTasks(query, tasks)
  const items: Item[] = [
    ...results.map((note) => ({ kind: 'note' as const, note })),
    ...taskHits.map((task) => ({ kind: 'task' as const, task }))
  ]
  const firstTask = results.length

  useEffect(() => setSelected(0), [results, query])
  if (!open) return null

  const choose = (item: Item | undefined): void => {
    if (!item) return
    onClose()
    if (item.kind === 'note') nav.openNote(item.note.rel)
    else onOpenTask(item.task)
  }
  const onKey = (e: React.KeyboardEvent): void => {
    if (e.key === 'Escape') onClose()
    else if (e.key === 'ArrowDown') {
      e.preventDefault()
      setSelected((s) => Math.min(s + 1, items.length - 1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setSelected((s) => Math.max(s - 1, 0))
    } else if (e.key === 'Enter') {
      e.preventDefault()
      choose(items[selected])
    }
  }

  return (
    <div className="overlay" onMouseDown={onClose}>
      <div className="palette" onMouseDown={(e) => e.stopPropagation()} data-testid="palette">
        <input autoFocus value={query} onChange={(e) => setQuery(e.target.value)} onKeyDown={onKey} placeholder="Search notes and tasks…" />
        <div className="palette-results">
          {items.map((item, i) => (
            <div key={item.kind === 'note' ? `n:${item.note.rel}` : `t:${item.task.file}:${item.task.id ?? item.task.line}`}>
              {i === 0 && results.length > 0 && taskHits.length > 0 && <div className="palette-section">Notes</div>}
              {i === firstTask && taskHits.length > 0 && <div className="palette-section">Tasks</div>}
              {item.kind === 'note' ? (
                <div
                  className={`palette-item ${i === selected ? 'selected' : ''}`}
                  onMouseEnter={() => setSelected(i)}
                  onClick={() => choose(item)}
                >
                  <div>
                    {item.note.name}
                    <span className="path">{where(item.note.rel)}</span>
                  </div>
                  {item.note.snippet && <div className="snippet">{item.note.snippet}</div>}
                </div>
              ) : (
                <div
                  className={`palette-item palette-task ${item.task.done ? 'done' : ''} ${i === selected ? 'selected' : ''}`}
                  onMouseEnter={() => setSelected(i)}
                  onClick={() => choose(item)}
                  data-testid="palette-task"
                >
                  <div>
                    <span className="palette-check">{item.task.done ? '☑' : '☐'}</span>
                    <span className="palette-task-title">{item.task.title}</span>
                    <span className="path">
                      {item.task.containerName}
                      {item.task.due ? ` · ${dueLabel(item.task.due, nav.today)}` : ''}
                    </span>
                  </div>
                  {item.task.description && <div className="snippet">{item.task.description.split('\n')[0]}</div>}
                </div>
              )}
            </div>
          ))}
          {items.length === 0 && (
            <div className="palette-empty">{query.trim() ? 'No notes or tasks match.' : 'Type to search notes and tasks.'}</div>
          )}
        </div>
      </div>
    </div>
  )
}
