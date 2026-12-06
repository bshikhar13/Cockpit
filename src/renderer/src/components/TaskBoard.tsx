import { useEffect, useRef, useState } from 'react'
import { addDays } from '../../../core/day'
import type { TaskItem, TaskRef } from '../../../core/types'
import { api, errorMessage } from '../api'
import { useNav } from '../nav'
import { buildBoard } from './board'
import type { Container } from './containers'
import { TaskAdd } from './TaskAdd'
import { dueLabel, handleOf, longDate } from './TaskRow'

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

  // Cmd+click selects cards; Enter then offers to schedule them all for today or tomorrow
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [scheduling, setScheduling] = useState(false)
  const [notice, setNotice] = useState('')
  const picked = props.tasks.filter((t) => !t.done && selected.has(keyOf(t)))
  const toggle = (t: TaskItem): void =>
    setSelected((old) => {
      const next = new Set(old)
      if (next.has(keyOf(t))) next.delete(keyOf(t))
      else next.add(keyOf(t))
      return next
    })
  // a selected task that is finished, moved away, or deleted drops out of the selection
  useEffect(() => {
    const live = new Set(props.tasks.filter((t) => !t.done).map(keyOf))
    setSelected((old) => (Array.from(old).every((k) => live.has(k)) ? old : new Set(Array.from(old).filter((k) => live.has(k)))))
  }, [props.tasks])
  useEffect(() => {
    if (!picked.length || scheduling) return
    const onKey = (e: KeyboardEvent): void => {
      const target = e.target as HTMLElement
      if (target.closest('input, textarea, select, [contenteditable="true"], .overlay')) return
      if (e.key === 'Enter') {
        e.preventDefault()
        setScheduling(true)
      } else if (e.key === 'Escape') {
        e.preventDefault()
        setSelected(new Set())
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [picked.length, scheduling])

  const schedule = async (due: string, label: string): Promise<void> => {
    const tasks = picked
    setScheduling(false)
    try {
      for (const t of tasks) await api.tasks.update(handleOf(t), { due })
      setSelected(new Set())
      setError('')
      setNotice(`${tasks.length} task${tasks.length === 1 ? '' : 's'} scheduled for ${label.toLowerCase()}.`)
      setTimeout(() => setNotice(''), 3000)
    } catch (err) {
      setError(errorMessage(err))
    }
  }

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
      <div className="board-hint" data-testid="board-selection">
        {picked.length > 0 ? (
          <>
            <b>{picked.length} selected</b> · Enter to schedule · Esc to clear
          </>
        ) : notice ? (
          <span className="board-notice">{notice}</span>
        ) : (
          <>Cmd+click cards to select several, then press Enter to schedule them.</>
        )}
      </div>
      {scheduling && picked.length > 0 && (
        <ScheduleDialog
          count={picked.length}
          today={nav.today}
          onPick={(due, label) => void schedule(due, label)}
          onClose={() => setScheduling(false)}
        />
      )}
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
                    className={`board-card ${t.done ? 'done' : 'open'} ${t.priority === 'high' && !t.done ? 'prio-high' : ''} ${openIndex >= 0 && openIndex === marker ? 'drop-before' : ''} ${selected.has(keyOf(t)) && !t.done ? 'selected' : ''} ${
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
                    onClick={(e) => {
                      if (e.metaKey || e.ctrlKey) {
                        if (!t.done) toggle(t)
                      } else props.onOpen(t)
                    }}
                    onKeyDown={(e) => {
                      if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown') && !t.done) {
                        e.preventDefault()
                        nudge(t, open, e.key === 'ArrowUp' ? -1 : 1)
                      } else if (e.key === 'Enter' && picked.length === 0) props.onOpen(t)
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

/** Asks where the selected tasks should go. Arrow keys or Tab to choose, Enter to confirm. */
function ScheduleDialog(props: {
  count: number
  today: string
  onPick(due: string, label: string): void
  onClose(): void
}): JSX.Element {
  const options = [
    { label: 'Today', due: props.today },
    { label: 'Tomorrow', due: addDays(props.today, 1) }
  ]
  const [choice, setChoice] = useState(0)
  return (
    <div className="overlay" onMouseDown={props.onClose}>
      <div
        className="dialog schedule-dialog"
        onMouseDown={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') setChoice(0)
          else if (e.key === 'ArrowRight' || e.key === 'ArrowDown') setChoice(1)
          else if (e.key === 'Escape') props.onClose()
          else if (e.key === 'Enter') {
            e.preventDefault()
            props.onPick(options[choice].due, options[choice].label)
          } else return
          e.stopPropagation()
        }}
        data-testid="schedule-dialog"
      >
        <h3>
          Schedule {props.count} task{props.count === 1 ? '' : 's'}
        </h3>
        <div className="schedule-options">
          {options.map((o, i) => (
            <button
              key={o.label}
              autoFocus={i === 0}
              className={`schedule-option ${i === choice ? 'chosen' : ''}`}
              onFocus={() => setChoice(i)}
              onMouseEnter={() => setChoice(i)}
              onClick={() => props.onPick(o.due, o.label)}
              data-testid={`schedule-${o.label.toLowerCase()}`}
            >
              <span className="schedule-label">{o.label}</span>
              <span className="schedule-date">{longDate(o.due)}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}
