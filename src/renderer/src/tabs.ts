import { classify } from '../../core/para'
import type { Route } from './nav'

export interface Tabs {
  tabs: Route[]
  active: number
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** Two routes with the same key are the same place, and share one tab. */
export function tabKey(route: Route): string {
  return route.screen === 'note' ? `note:${route.rel}` : route.screen
}

export function initialTabs(): Tabs {
  return { tabs: [{ screen: 'today' }], active: 0 }
}

/** Focuses the tab already showing this place (updating it, e.g. a new date), or opens one after the current tab. */
export function openTab(state: Tabs, route: Route): Tabs {
  const key = tabKey(route)
  const at = state.tabs.findIndex((t) => tabKey(t) === key)
  if (at >= 0) {
    const tabs = [...state.tabs]
    tabs[at] = route
    return { tabs, active: at }
  }
  const tabs = [...state.tabs]
  tabs.splice(state.active + 1, 0, route)
  return { tabs, active: state.active + 1 }
}

export function closeTab(state: Tabs, index: number): Tabs {
  if (index < 0 || index >= state.tabs.length) return state
  const tabs = state.tabs.filter((_, i) => i !== index)
  if (tabs.length === 0) return initialTabs()
  let active = state.active
  if (index < active) active--
  else if (index === active) active = Math.min(index, tabs.length - 1)
  return { tabs, active }
}

export function closeWhere(state: Tabs, match: (route: Route) => boolean): Tabs {
  let s = state
  for (let i = s.tabs.length - 1; i >= 0; i--) if (match(s.tabs[i])) s = closeTab(s, i)
  return s
}

/** After a note or folder is renamed, moved, or archived, tabs showing it (or anything inside it) follow. */
export function retarget(state: Tabs, from: string, to: string): Tabs {
  let changed = false
  const tabs = state.tabs.map((t) => {
    if (t.screen !== 'note') return t
    if (t.rel === from || t.rel.startsWith(from + '/')) {
      changed = true
      return { screen: 'note' as const, rel: to + t.rel.slice(from.length) }
    }
    return t
  })
  if (!changed) return state
  // if the new path was already open in another tab, keep a single tab for it
  const front = tabKey(tabs[state.active])
  const seen = new Set<string>()
  const unique = tabs.filter((t) => {
    const k = tabKey(t)
    if (seen.has(k)) return false
    seen.add(k)
    return true
  })
  return { tabs: unique, active: Math.max(0, unique.findIndex((t) => tabKey(t) === front)) }
}

export function moveFocus(state: Tabs, step: number): Tabs {
  const n = state.tabs.length
  return { ...state, active: (((state.active + step) % n) + n) % n }
}

function isRoute(r: unknown): r is Route {
  const x = r as Record<string, unknown>
  if (!x || typeof x !== 'object') return false
  if (x.screen === 'note') return typeof x.rel === 'string'
  return x.screen === 'today' || x.screen === 'tasks' || x.screen === 'habits'
}

/** Tabs saved at the end of the last session, keeping only places that still exist. */
export function restoreTabs(saved: string | null, notes: Set<string>): Tabs {
  try {
    const parsed = JSON.parse(saved ?? '') as { tabs?: unknown[]; active?: number }
    const wanted = (parsed.tabs ?? []).map((t, i) => ({ t, i })).filter(({ t }) => isRoute(t) && (t.screen !== 'note' || notes.has(t.rel)))
    if (!wanted.length) return initialTabs()
    const active = Math.max(0, wanted.findIndex(({ i }) => i === parsed.active))
    return { tabs: wanted.map(({ t }) => t as Route), active: wanted.some(({ i }) => i === parsed.active) ? active : wanted.length - 1 }
  } catch {
    return initialTabs()
  }
}

export function tabTitle(route: Route, today: string): string {
  if (route.screen === 'note') return classify(route.rel).name
  if (route.screen === 'today') {
    if (!route.date || route.date === today) return 'Today'
    return `${Number(route.date.slice(8))} ${MONTHS[Number(route.date.slice(5, 7)) - 1]}`
  }
  return route.screen === 'tasks' ? 'Tasks' : 'Habits'
}
