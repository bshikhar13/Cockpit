import { useState } from 'react'
import type { TaskItem } from '../../../core/types'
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
  const [over, setOver] = useState<string | null>(null)
  const [error, setError] = useState('')
  const columns = buildBoard(props.containers, props.tasks)

  const drop = (e: React.DragEvent, to: string): void => {
    e.preventDefault()
    setOver(null)
    const raw = e.dataTransfer.getData(DRAG)
    if (!raw) return
    const { handle, from } = JSON.parse(raw) as { handle: ReturnType<typeof handleOf>; from: string }
    if (from === to) return
    api.tasks.move(handle, to).then(
      () => setError(''),
      (err) => setError(errorMessage(err))
    )
  }

  return (
    <>
      {error && <p className="error board-error">{error}</p>}
      <div className="board" data-testid="board">
        {columns.map((col) => (
          <section
            key={col.rel}
            className={`board-col ${over === col.rel ? 'drop-target' : ''} col-${col.kind} status-${col.status}`}
            onDragOver={(e) => {
              if (!e.dataTransfer.types.includes(DRAG)) return
              e.preventDefault()
              e.dataTransfer.dropEffect = 'move'
              if (over !== col.rel) setOver(col.rel)
            }}
            onDragLeave={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(null)
            }}
            onDrop={(e) => drop(e, col.rel)}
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
                return (
                  <article
                    key={`${t.file}:${t.id ?? t.line}`}
                    className={`board-card ${t.done ? 'done' : ''}`}
                    draggable={!t.done}
                    onDragStart={(e) => {
                      e.dataTransfer.setData(DRAG, JSON.stringify({ handle: handleOf(t), from: t.container }))
                      e.dataTransfer.effectAllowed = 'move'
                    }}
                    onClick={() => props.onOpen(t)}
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
              {col.tasks.length === 0 && <div className="board-empty">Nothing here</div>}
            </div>
            <TaskAdd compact defaultContainer={col.rel} />
          </section>
        ))}
      </div>
    </>
  )
}
