import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { dateFromDiaryPath } from '../../core/diary'
import { api } from './api'
import { NavContext, type Nav, type Route } from './nav'
import { TabBar } from './shell/TabBar'
import { closeTab, closeWhere, initialTabs, moveFocus, openTab, restoreTabs, retarget, type Tabs } from './tabs'
import { HabitsScreen } from './screens/HabitsScreen'
import { NotePage } from './screens/NotePage'
import { TasksScreen } from './screens/TasksScreen'
import { Today } from './screens/Today'
import { CommandPalette, noteOpened } from './shell/CommandPalette'
import { TaskEditor } from './components/TaskEditor'
import type { TaskItem } from '../../core/types'
import { EncryptDialog } from './shell/EncryptDialog'
import { Sidebar } from './shell/Sidebar'
import { UnlockScreen } from './shell/UnlockScreen'
import { VaultPicker } from './shell/VaultPicker'
import { useVault } from './useVault'

export function App(): JSX.Element | null {
  const { data: state, reload } = useVault(() => api.app.state())
  const [tabState, setTabs] = useState<Tabs>(initialTabs)
  const route = tabState.tabs[tabState.active]
  const navigate = useCallback((r: Route) => setTabs((s) => openTab(s, r)), [])
  const [restoredFor, setRestoredFor] = useState<string | null>(null)
  const [paletteOpen, setPaletteOpen] = useState(false)
  // a task picked in search opens for editing over whatever screen is showing
  const [editingTask, setEditingTask] = useState<TaskItem | null>(null)
  const [focus, setFocusState] = useState(false)
  const setFocus = useCallback((on: boolean) => {
    setFocusState(on)
    void api.app.setFocusMode(on)
  }, [])
  // Held here, above the switch between screens: setting up encryption changes which screen is
  // showing, and the recovery key must stay up until the owner confirms they have saved it.
  const [encrypting, setEncrypting] = useState<{ copyCurrent: boolean; path: string | null } | null>(null)

  // focus mode is for writing; going to Tasks or Habits leaves it
  useEffect(() => {
    if (focus && (route.screen === 'tasks' || route.screen === 'habits')) setFocus(false)
  }, [route, focus, setFocus])

  const openNote = useCallback((rel: string) => {
    const date = dateFromDiaryPath(rel)
    noteOpened(rel)
    setTabs((s) => openTab(s, date ? { screen: 'today', date } : { screen: 'note', rel }))
  }, [])

  // The open tabs come back next launch, for this notes folder. Not for an encrypted folder: the
  // saved list would leave note names readable in the app's own data. Nothing is saved until the
  // saved list has been read back, so the starting Today tab can never overwrite it.
  const vaultKey = state?.vaultUsable ? `${state.vaultPath}|${state.encrypted}` : null
  const restoring = useRef<string | null>(null)
  useEffect(() => {
    if (!vaultKey || !state || restoring.current === vaultKey) return
    restoring.current = vaultKey
    const path = state.vaultPath ?? ''
    if (state.encrypted) {
      localStorage.removeItem('tabs')
      setTabs(initialTabs())
      setRestoredFor(vaultKey)
      return
    }
    let saved: string | null = null
    try {
      const all = JSON.parse(localStorage.getItem('tabs') ?? '{}') as Record<string, unknown>
      saved = all[path] ? JSON.stringify(all[path]) : null
    } catch {
      saved = null
    }
    void api.notes.all().then(
      (notes) => setTabs(restoreTabs(saved, new Set(notes.map((n) => n.rel)))),
      () => setTabs(initialTabs())
    ).finally(() => setRestoredFor(vaultKey))
  }, [vaultKey, state])
  useEffect(() => {
    if (!state?.vaultUsable || state.encrypted || restoredFor !== vaultKey) return
    try {
      const all = JSON.parse(localStorage.getItem('tabs') ?? '{}') as Record<string, unknown>
      all[state.vaultPath ?? ''] = tabState
      localStorage.setItem('tabs', JSON.stringify(all))
    } catch {
      // remembering tabs is a convenience; nothing breaks without it
    }
  }, [tabState, state?.vaultUsable, state?.encrypted, state?.vaultPath, restoredFor, vaultKey])

  useEffect(() => api.on('close-tab', () => setTabs((s) => closeTab(s, s.active))), [])

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      const mod = e.metaKey || e.ctrlKey
      const screens = { '1': 'today', '2': 'tasks', '3': 'habits' } as const
      if (mod && !e.shiftKey && !e.altKey && e.key in screens) {
        // Cmd+1, Cmd+2, Cmd+3: Today, Tasks, Habits, from anywhere
        e.preventDefault()
        setFocus(false)
        setPaletteOpen(false)
        setTabs((s) => openTab(s, { screen: screens[e.key as keyof typeof screens] }))
      } else if (mod && !e.shiftKey && e.key.toLowerCase() === 'w') {
        // reached only when the app menu does not take Cmd+W first
        e.preventDefault()
        setTabs((s) => closeTab(s, s.active))
      } else if ((e.ctrlKey && e.key === 'Tab') || (e.metaKey && e.shiftKey && (e.key === ']' || e.key === '}' || e.key === '[' || e.key === '{'))) {
        // next and previous tab: Ctrl+Tab and Ctrl+Shift+Tab, or Cmd+Shift+] and Cmd+Shift+[
        e.preventDefault()
        const back = e.key === 'Tab' ? e.shiftKey : e.key === '[' || e.key === '{'
        setTabs((s) => moveFocus(s, back ? -1 : 1))
      } else if (mod && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setPaletteOpen((o) => !o)
      } else if (mod && e.shiftKey && e.key.toLowerCase() === 'f') {
        e.preventDefault()
        setFocusState((on) => {
          void api.app.setFocusMode(!on)
          return !on
        })
      } else if (e.key === 'Escape' && !e.defaultPrevented) {
        setFocusState((on) => {
          if (on) void api.app.setFocusMode(false)
          return false
        })
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [setFocus])

  const nav = useMemo<Nav>(
    () => ({
      route,
      navigate,
      openNote,
      retarget: (from, to) => setTabs((s) => retarget(s, from, to)),
      closeNote: (rel) => setTabs((s) => closeWhere(s, (r) => r.screen === 'note' && (r.rel === rel || r.rel.startsWith(rel + '/')))),
      openPalette: () => setPaletteOpen(true),
      today: state?.today ?? '',
      focus,
      setFocus
    }),
    [route, navigate, openNote, state?.today, focus, setFocus]
  )

  if (!state) return null

  const screen = state.locked ? (
    <UnlockScreen path={state.vaultPath} onUnlocked={reload} />
  ) : !state.vaultUsable ? (
    <VaultPicker missingPath={state.vaultPath} onChosen={reload} onEncrypt={() => setEncrypting({ copyCurrent: false, path: null })} />
  ) : (
    <NavContext.Provider value={nav}>
      <div className={`app ${focus ? 'focus-mode' : ''}`} data-testid="app">
        <Sidebar state={state} onStateChange={reload} onEncrypt={() => setEncrypting({ copyCurrent: true, path: state.vaultPath })} />
        <main className="main">
          <TabBar
            tabs={tabState}
            today={state.today}
            onSelect={(i) => setTabs((s) => ({ ...s, active: i }))}
            onClose={(i) => setTabs((s) => closeTab(s, i))}
          />
          {route.screen === 'today' && <Today date={route.date} />}
          {route.screen === 'tasks' && <TasksScreen key={route.tab ?? 'today'} initialTab={route.tab} />}
          {route.screen === 'habits' && <HabitsScreen />}
          {route.screen === 'note' && <NotePage key={route.rel} rel={route.rel} />}
        </main>
        {focus && (
          <button className="focus-exit" onClick={() => setFocus(false)} data-testid="focus-exit">
            Esc to leave focus
          </button>
        )}
        <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} onOpenTask={setEditingTask} />
        {editingTask && <TaskEditor task={editingTask} onClose={() => setEditingTask(null)} />}
      </div>
    </NavContext.Provider>
  )

  return (
    <>
      {screen}
      {encrypting && (
        <EncryptDialog
          copyCurrent={encrypting.copyCurrent}
          currentPath={encrypting.path}
          onDone={reload}
          onClose={() => {
            setEncrypting(null)
            reload()
          }}
        />
      )}
    </>
  )
}
