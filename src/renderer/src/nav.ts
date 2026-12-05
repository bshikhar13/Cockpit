import { createContext, useContext } from 'react'

export type Route =
  | { screen: 'today'; date?: string }
  | { screen: 'tasks'; tab?: 'today' | 'upcoming' | 'inbox' | 'grouped' | 'board' }
  | { screen: 'habits' }
  | { screen: 'note'; rel: string }

export interface Nav {
  route: Route
  navigate(route: Route): void
  /** open a note by path, in its own tab; diary pages open on the Today screen */
  openNote(rel: string): void
  /** a note or folder was renamed, moved, or archived: tabs showing it (or anything in it) follow */
  retarget(from: string, to: string): void
  /** a note was deleted: its tab closes */
  closeNote(rel: string): void
  openPalette(): void
  today: string
  /** distraction-free writing: only the page remains */
  focus: boolean
  setFocus(on: boolean): void
}

export const NavContext = createContext<Nav>(null as unknown as Nav)
export const useNav = (): Nav => useContext(NavContext)
