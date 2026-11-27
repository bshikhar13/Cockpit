import { expect, test } from 'vitest'
import {
  closeTab, closeWhere, initialTabs, moveFocus, openTab, retarget, restoreTabs, tabKey, tabTitle, type Tabs
} from '../../src/renderer/src/tabs'

const note = (rel: string) => ({ screen: 'note' as const, rel })
const keys = (s: Tabs) => s.tabs.map(tabKey)

test('starts on Today; each place gets one tab, focused again rather than duplicated', () => {
  let s = initialTabs()
  expect(keys(s)).toEqual(['today'])
  s = openTab(s, note('Inbox/A.md'))
  s = openTab(s, note('Inbox/B.md'))
  expect(keys(s)).toEqual(['today', 'note:Inbox/A.md', 'note:Inbox/B.md'])
  expect(s.active).toBe(2)
  s = openTab(s, note('Inbox/A.md'))
  expect(s.tabs).toHaveLength(3)
  expect(s.active).toBe(1)
})

test('a new tab opens right after the one in front', () => {
  let s = openTab(openTab(initialTabs(), note('A.md')), note('B.md'))
  s = { ...s, active: 0 }
  s = openTab(s, note('C.md'))
  expect(keys(s)).toEqual(['today', 'note:C.md', 'note:A.md', 'note:B.md'])
  expect(s.active).toBe(1)
})

test('Today, Tasks and Habits are one tab each; changing the date or tasks view stays in that tab', () => {
  let s = openTab(initialTabs(), { screen: 'tasks' })
  s = openTab(s, { screen: 'tasks', tab: 'inbox' })
  expect(keys(s)).toEqual(['today', 'tasks'])
  expect(s.tabs[1]).toEqual({ screen: 'tasks', tab: 'inbox' })
  s = openTab(s, { screen: 'today', date: '2026-11-20' })
  expect(s.tabs[0]).toEqual({ screen: 'today', date: '2026-11-20' })
  expect(s.active).toBe(0)
})

test('closing a tab moves to its neighbour; closing the last one leaves Today', () => {
  let s = openTab(openTab(initialTabs(), note('A.md')), note('B.md')) // active B (2)
  s = closeTab(s, 2)
  expect(keys(s)).toEqual(['today', 'note:A.md'])
  expect(s.active).toBe(1)
  s = closeTab(s, 0)
  expect(keys(s)).toEqual(['note:A.md'])
  expect(s.active).toBe(0)
  s = closeTab(s, 0)
  expect(keys(s)).toEqual(['today'])
  // closing a tab behind the one in front keeps the same tab in front
  s = openTab(openTab(openTab(initialTabs(), note('A.md')), note('B.md')), note('C.md')) // active C (3)
  s = closeTab(s, 1)
  expect(s.tabs[s.active]).toEqual(note('C.md'))
})

test('renaming or moving a note or a folder updates the tabs showing it', () => {
  let s = openTab(openTab(openTab(initialTabs(), note('Projects/Launch/Launch.md')), note('Projects/Launch/Ideas.md')), note('Inbox/Other.md'))
  s = retarget(s, 'Projects/Launch', 'Archive/Launch')
  expect(keys(s)).toEqual(['today', 'note:Archive/Launch/Launch.md', 'note:Archive/Launch/Ideas.md', 'note:Inbox/Other.md'])
  s = retarget(s, 'Inbox/Other.md', 'Inbox/Renamed.md')
  expect(s.tabs[3]).toEqual(note('Inbox/Renamed.md'))
  expect(retarget(s, 'Projects/Lau', 'X')).toEqual(s) // only whole path segments match
})

test('a renamed note that is already open elsewhere collapses into one tab', () => {
  let s = openTab(openTab(initialTabs(), note('Inbox/A.md')), note('Inbox/B.md'))
  s = retarget(s, 'Inbox/A.md', 'Inbox/B.md')
  expect(keys(s)).toEqual(['today', 'note:Inbox/B.md'])
})

test('deleted notes lose their tabs', () => {
  let s = openTab(openTab(initialTabs(), note('Inbox/A.md')), note('Inbox/B.md'))
  s = closeWhere(s, (r) => r.screen === 'note' && r.rel === 'Inbox/B.md')
  expect(keys(s)).toEqual(['today', 'note:Inbox/A.md'])
  expect(s.active).toBe(1)
})

test('next and previous wrap around', () => {
  let s = openTab(openTab(initialTabs(), note('A.md')), note('B.md'))
  s = moveFocus(s, 1)
  expect(s.active).toBe(0)
  s = moveFocus(s, -1)
  expect(s.active).toBe(2)
})

test('tabs saved last time come back, minus notes that no longer exist', () => {
  const saved = JSON.stringify({ tabs: [{ screen: 'today' }, note('Inbox/A.md'), note('Inbox/Gone.md'), { screen: 'bogus' }], active: 2 })
  const s = restoreTabs(saved, new Set(['Inbox/A.md']))
  expect(keys(s)).toEqual(['today', 'note:Inbox/A.md'])
  expect(s.active).toBe(1)
  expect(keys(restoreTabs('not json', new Set()))).toEqual(['today'])
  expect(keys(restoreTabs(null, new Set()))).toEqual(['today'])
})

test('tab titles', () => {
  expect(tabTitle({ screen: 'today' }, '2026-11-27')).toBe('Today')
  expect(tabTitle({ screen: 'today', date: '2026-11-27' }, '2026-11-27')).toBe('Today')
  expect(tabTitle({ screen: 'today', date: '2026-11-20' }, '2026-11-27')).toBe('20 Nov')
  expect(tabTitle({ screen: 'tasks', tab: 'inbox' }, '2026-11-27')).toBe('Tasks')
  expect(tabTitle(note('Projects/Launch/Launch.md'), '2026-11-27')).toBe('Launch')
})
