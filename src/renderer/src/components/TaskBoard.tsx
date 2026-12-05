import { useRef, useState } from 'react'
import type { TaskItem, TaskRef } from '../../../core/types'
import { api, errorMessage } from '../api'
import { useNav } from '../nav'
import { buildBoard } from './board'
import type { Container } from './containers'
import { TaskAdd } from './TaskAdd'
import { dueLabel, handleOf } from './TaskRow'

const DRAG = 'application/x-cockpit-task'
const PRIORITY_MARK = { high: '!!!', medium: '!!', low: '!' } as const
const KIND_LABEL = { inbox: 'Inbox', project: 'Project', area: 'Area' } as const

/** Tasks as cards, one column per project and area. Drag a card to another column to move the task there. */
export function TaskBoard(props: { tasks: TaskItem[]; containers: Container[]; onOpen(task: TaskItem): void }): JSX.Element {
  const nav = useNav()
  // where a dragged card would land: which column, and in front of which open card (its index)
  const [over, setOver] = useState<{ col: string; index: number } | null>(null)
  const dragging = useRef<string | null>(null)
  const [error, setError] = useState('')
  const columns = buildBoard(props.containers, props.tasks)
  const keyOf = (t: TaskItem): string => `${t.file}:${t.id ?? t.line}`

  const move = (task: TaskItem, to: string, before: TaskRef | null): void => {
    api.tasks.move(handleOf(task), to, before).then(
      () => setError(''),
      (err) => setError(errorMessage(err))
    )
  }

  /** The insertion point under the pointer: before the first open card whose middle is below it. */
  const indexAt = (section: HTMLElement, y: number): number => {
    const cards = [...section.querySelectorAll<HTMLElement>('.board-card.open')]
    const i = cards.findIndex((card) => {
      const r = card.getBoundingClientRect()
      return y < r.top + r.height / 2
    })
    return i < 0 ? cards.length : i
  }

  const drop = (e: React.DragEvent, colRel: string, open: TaskItem[]): void => {
    e.preventDefault()
    const at = over?.col === colRel ? over.index : open.length
    setOver(null)
    dragging.current = null
    const raw = e.dataTransfer.getData(DRAG)
    if (!raw) return
    const { key } = JSON.parse(raw) as { key: string }
    const task = props.tasks.find((t) => keyOf(t) === key)
    if (!task) return
    const target = open[at]
    if (target && keyOf(target) === key) return // dropped onto itself
    if (task.container === colRel && open[at - 1] && keyOf(open[at - 1]) === key) return // already there
    move(task, colRel, target ? handleOf(target).ref : null)
  }

  /** Option+Up and Option+Down move a card within its column from the keyboard. */
  const nudge = (task: TaskItem, open: TaskItem[], step: -1 | 1): void => {
    const i = open.findIndex((t) => keyOf(t) === keyOf(task))
    if (i < 0) return
    if (step === -1 && i > 0) move(task, task.container, handleOf(open[i - 1]).ref)
    if (step === 1 && i < open.length - 1) move(task, task.container, open[i + 2] ? handleOf(open[i + 2]).ref : null)
  }

  return (
    <>
      {error && <p className="error board-error">{error}</p>}
      <div className="board" data-testid="board">
        {columns.map((col) => {
          const open = col.tasks.filter((t) => !t.done)
          const marker = over?.col === col.rel ? over.index : -1
          return (
          <section
            key={col.rel}
            className={`board-col ${marker >= 0 ? 'drop-target' : ''} col-${col.kind} status-${col.status}`}
            onDragOver={(e) => {
              if (!e.dataTransfer.types.includes(DRAG)) return
              e.preventDefault()
              e.dataTransfer.dropEffect = 'move'
              const index = indexAt(e.currentTarget, e.clientY)
              if (over?.col !== col.rel || over.index !== index) setOver({ col: col.rel, index })
            }}
            onDragLeave={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(null)
            }}
            onDrop={(e) => drop(e, col.rel, open)}
            data-testid={`board-col-${col.rel}`}
          >
            <header
              className="board-col-head"
              onClick={() => col.kind !== 'inbox' && nav.openNote(`${col.rel}/${col.name}.md`)}
              title={col.kind === 'inbox' ? undefined : `Open ${col.name}`}
            >
              <span className="board-col-name">{col.name}</span>
              <span className="board-col-count">{col.open}</span>
              <span className="board-col-kind">{col.status === 'to-pick-up' ? 'To pick up' : KIND_LABEL[col.kind]}</span>
            </header>
            <div className="board-cards">
              {col.tasks.map((t) => {
                const overdue = !t.done && t.due !== undefined && t.due < nav.today
                const openIndex = t.done ? -1 : open.indexOf(t)
                return (
                  <article
                    key={keyOf(t)}
                    className={`board-card ${t.done ? 'done' : 'open'} ${t.priority === 'high' && !t.done ? 'prio-high' : ''} ${openIndex >= 0 && openIndex === marker ? 'drop-before' : ''} ${
                      dragging.current === keyOf(t) ? 'dragging' : ''
                    }`}
                    draggable={!t.done}
                    tabIndex={0}
                    onDragStart={(e) => {
                      dragging.current = keyOf(t)
                      e.dataTransfer.setData(DRAG, JSON.stringify({ key: keyOf(t) }))
                      e.dataTransfer.effectAllowed = 'move'
                    }}
                    onDragEnd={() => {
                      dragging.current = null
                      setOver(null)
                    }}
                    onClick={() => props.onOpen(t)}
                    onKeyDown={(e) => {
                      if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown') && !t.done) {
                        e.preventDefault()
                        nudge(t, open, e.key === 'ArrowUp' ? -1 : 1)
                      } else if (e.key === 'Enter') props.onOpen(t)
                    }}
                    title="Drag to move, or Option+↑/↓"
                    data-testid="board-card"
                  >
                    <div className="board-card-top">
                      <input
                        type="checkbox"
                        checked={t.done}
                        onClick={(e) => e.stopPropagation()}
                        onChange={() => void (t.done ? api.tasks.uncomplete(handleOf(t)) : api.tasks.complete(handleOf(t)))}
                        aria-label={`Complete ${t.title}`}
                      />
                      <span className="board-card-title">{t.title}</span>
                    </div>
                    {t.description && <div className="task-desc">{t.description}</div>}
                    {(t.due || t.priority || t.repeat) && (
                      <div className="task-meta">
                        {t.priority && <span className={`prio ${t.priority}`}>{PRIORITY_MARK[t.priority]}</span>}
                        {t.due && <span className={`due ${overdue ? 'overdue' : ''}`}>{dueLabel(t.due, nav.today)}</span>}
                        {t.repeat && <span>↻ {t.repeat.replace(/^every /i, '')}</span>}
                      </div>
                    )}
                  </article>
                )
              })}
              {marker >= 0 && marker === open.length && open.length > 0 && <div className="board-drop-end" />}
              {col.tasks.length === 0 && <div className="board-empty">Nothing here</div>}
            </div>
            <TaskAdd compact defaultContainer={col.rel} />
          </section>
          )
        })}
      </div>
    </>
  )
}
