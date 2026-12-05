import { useEffect, useState } from 'react'
import type { TaskItem, TaskView } from '../../../core/types'
import { api } from '../api'
import { useContainers } from '../components/containers'
import { TaskAdd } from '../components/TaskAdd'
import { TaskBoard } from '../components/TaskBoard'
import { TaskEditor } from '../components/TaskEditor'
import { TaskRow } from '../components/TaskRow'
import { useNav } from '../nav'
import { useVault } from '../useVault'

type Tab = 'today' | 'upcoming' | 'inbox' | 'grouped' | 'board'
const TABS: { id: Tab; label: string }[] = [
  { id: 'today', label: 'Today' },
  { id: 'upcoming', label: 'Upcoming' },
  { id: 'inbox', label: 'Inbox' },
  { id: 'grouped', label: 'By project or area' },
  { id: 'board', label: 'Board' }
]
const EMPTY: Record<Tab, string> = {
  today: 'Nothing due today.',
  upcoming: 'Nothing due in the next seven days.',
  inbox: 'Inbox is empty.',
  grouped: '',
  board: ''
}
const keyOf = (t: TaskItem): string => `${t.file}:${t.id ?? t.line}`

export function TasksScreen({ initialTab }: { initialTab?: Tab }): JSX.Element {
  const nav = useNav()
  const containers = useContainers()
  // the last view chosen is remembered on this Mac
  const [tab, setTab] = useState<Tab>(() => {
    if (initialTab) return initialTab
    try {
      const saved = localStorage.getItem('tasks-tab') as Tab | null
      return saved && TABS.some((t) => t.id === saved) ? saved : 'today'
    } catch {
      return 'today'
    }
  })
  useEffect(() => {
    try {
      localStorage.setItem('tasks-tab', tab)
    } catch {
      // a convenience only
    }
  }, [tab])
  const [showDone, setShowDone] = useState(false)
  const [editing, setEditing] = useState<TaskItem | null>(null)
  const view: TaskView = tab === 'grouped' || tab === 'board' ? { view: 'all' } : { view: tab }
  const tasks = useVault(() => api.tasks.list(view, showDone), [tab, showDone])
  const items = tasks.data ?? []
  const row = (t: TaskItem, showContainer: boolean): JSX.Element => (
    <TaskRow key={keyOf(t)} task={t} today={nav.today} showContainer={showContainer} onOpen={() => setEditing(t)} />
  )

  return (
    <>
      <header className="page-header">
        <h1>Tasks</h1>
      </header>
      <div className="page-body">
        <div className="page-scroll">
          <div className="column">
            <div className="tabs">
              {TABS.map((t) => (
                <button key={t.id} className={tab === t.id ? 'active' : ''} onClick={() => setTab(t.id)} data-testid={`tab-${t.id}`}>
                  {t.label}
                </button>
              ))}
              <span className="spacer" />
              <label>
                <input type="checkbox" checked={showDone} onChange={(e) => setShowDone(e.target.checked)} /> Show completed
              </label>
            </div>

            {tab !== 'grouped' && tab !== 'board' && (
              <>
                {items.length > 0 && <div className="task-panel">{items.map((t) => row(t, tab !== 'inbox'))}</div>}
                {tasks.data && items.length === 0 && <div className="empty task-empty">{EMPTY[tab]}</div>}
                <TaskAdd
                  key={tab}
                  compact
                  defaultDue={tab === 'today' ? nav.today : undefined}
                  defaultContainer="Inbox"
                  pickContainer={tab !== 'inbox'}
                />
              </>
            )}

            {tab === 'grouped' &&
              (() => {
                const withTasks = containers.filter((c) => items.some((t) => t.container === c.rel))
                // projects and areas with nothing open are listed together at the end, not as empty boxes
                const quiet = containers.filter((c) => !c.done && !items.some((t) => t.container === c.rel))
                return (
                  <>
                    {withTasks.map((c) => {
                      const mine = items.filter((t) => t.container === c.rel)
                      return (
                        <div key={c.rel} className="group" data-testid={`group-${c.rel}`}>
                          <h3 onClick={() => c.kind !== 'inbox' && nav.openNote(`${c.rel}/${c.name}.md`)}>
                            {c.name}
                            <small>
                              {c.kind} · {mine.filter((t) => !t.done).length} open
                            </small>
                          </h3>
                          <div className="task-panel">{mine.map((t) => row(t, false))}</div>
                          <TaskAdd compact defaultContainer={c.rel} />
                        </div>
                      )
                    })}
                    {quiet.length > 0 && (
                      <div className="quiet-groups">
                        <span className="quiet-label">Nothing open</span>
                        {quiet.map((c) => (
                          <button key={c.rel} onClick={() => c.kind !== 'inbox' && nav.openNote(`${c.rel}/${c.name}.md`)}>
                            {c.name}
                          </button>
                        ))}
                      </div>
                    )}
                  </>
                )
              })()}
          </div>
          {tab === 'board' && <TaskBoard tasks={items} containers={containers} onOpen={setEditing} />}
        </div>
      </div>
      {editing && <TaskEditor task={editing} onClose={() => setEditing(null)} />}
    </>
  )
}
