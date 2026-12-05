import { expect, test } from 'vitest'
import type { TaskItem } from '../../src/core/types'
import { buildBoard } from '../../src/renderer/src/components/board'
import type { Container } from '../../src/renderer/src/components/containers'
import { searchTasks } from '../../src/renderer/src/shell/taskSearch'

const c = (rel: string, kind: Container['kind'], status: Container['status'] = 'active'): Container => ({
  rel, name: rel.split('/').pop()!, kind, done: status === 'done', status
})
const containers = [
  c('Inbox', 'inbox'), c('Areas/Health', 'area'), c('Areas/Work', 'area'),
  c('Projects/Newsletter', 'project'), c('Projects/Kitchen', 'project', 'to-pick-up'), c('Projects/Old site', 'project', 'done')
]
let n = 0
const t = (title: string, container: string, extra: Partial<TaskItem> = {}): TaskItem => ({
  id: `t${n++}`, title, done: false, file: `${container}/Tasks.md`, line: n, container,
  containerName: container.split('/').pop()!, containerKind: container === 'Inbox' ? 'inbox' : container.startsWith('Areas') ? 'area' : 'project', ...extra
})

test('columns: Inbox, then active projects, projects to pick up, and areas; done projects only if they hold a shown task', () => {
  const board = buildBoard(containers, [t('Draft', 'Projects/Newsletter')])
  expect(board.map((col) => col.name)).toEqual(['Inbox', 'Newsletter', 'Kitchen', 'Health', 'Work'])
  const withDone = buildBoard(containers, [t('Old', 'Projects/Old site', { done: true })])
  expect(withDone.map((col) => col.name)).toContain('Old site')
})

test('each column holds its own tasks, in the order they are written (the order you arrange); finished ones last', () => {
  const board = buildBoard(containers, [
    t('Undated', 'Areas/Work'),
    t('Later', 'Areas/Work', { due: '2026-12-20' }),
    t('Done one', 'Areas/Work', { done: true, completed: '2026-12-04' }),
    t('Sooner low', 'Areas/Work', { due: '2026-12-06', priority: 'low' }),
    t('Sooner high', 'Areas/Work', { due: '2026-12-06', priority: 'high' }),
    t('Elsewhere', 'Areas/Health')
  ])
  const work = board.find((col) => col.rel === 'Areas/Work')!
  expect(work.tasks.map((x) => x.title)).toEqual(['Undated', 'Later', 'Sooner low', 'Sooner high', 'Done one'])
  expect(work.open).toBe(4)
  expect(board.find((col) => col.rel === 'Areas/Health')!.tasks.map((x) => x.title)).toEqual(['Elsewhere'])
})

test('a task in a folder the board does not know about still gets a column', () => {
  const board = buildBoard(containers, [t('Stray', 'Projects/New thing')])
  expect(board.find((col) => col.rel === 'Projects/New thing')!.tasks).toHaveLength(1)
})

const tasks = [
  t('Call the bank about the card', 'Inbox', { due: '2026-12-05' }),
  t('Bank holiday plans', 'Areas/Health'),
  t('Review budget', 'Areas/Work', { description: 'Check the bank statements first' }),
  t('Bankruptcy reading', 'Areas/Work', { done: true }),
  t('Draft issue', 'Projects/Newsletter')
]

test('task search: words starting with the query first, then anywhere in the title, then in the description', () => {
  expect(searchTasks('bank', tasks).map((x) => x.title)).toEqual([
    'Bank holiday plans', 'Call the bank about the card', 'Bankruptcy reading', 'Review budget'
  ])
})

test('task search: open tasks rank above finished ones of the same kind; empty or unmatched queries find nothing; capped', () => {
  const ranked = searchTasks('bank', tasks).map((x) => x.title)
  expect(ranked.indexOf('Bank holiday plans')).toBeLessThan(ranked.indexOf('Bankruptcy reading'))
  expect(searchTasks('', tasks)).toEqual([])
  expect(searchTasks('zebra', tasks)).toEqual([])
  const many = Array.from({ length: 20 }, (_, i) => t(`Task ${i}`, 'Inbox'))
  expect(searchTasks('task', many)).toHaveLength(8)
  expect(searchTasks('CALL the', tasks).map((x) => x.title)).toEqual(['Call the bank about the card'])
})
