import { expect, test } from 'vitest'
import { insertTask, listTasks, reorderTask } from '../../src/core/tasks/file'

const file = [
  '# Work',
  '',
  '- [ ] A 🆔 aaaaaa',
  '  note for A',
  '- [ ] B 🆔 bbbbbb',
  '- [ ] C 🆔 cccccc',
  '  note for C',
  '  second note for C',
  '- [ ] D 🆔 dddddd',
  '',
  'Prose stays put.',
  ''
].join('\n')
const order = (text: string): string[] => listTasks(text).map((t) => t.task.title)

test('a task moves before another, taking its description with it', () => {
  const moved = reorderTask(file, { id: 'cccccc' }, { id: 'aaaaaa' })
  expect(order(moved)).toEqual(['C', 'A', 'B', 'D'])
  expect(moved.split('\n').slice(2, 6)).toEqual(['- [ ] C 🆔 cccccc', '  note for C', '  second note for C', '- [ ] A 🆔 aaaaaa'])
  expect(listTasks(moved).find((t) => t.task.title === 'A')!.task.description).toBe('note for A')
})

test('moving down, and to the end when no task follows', () => {
  expect(order(reorderTask(file, { id: 'aaaaaa' }, { id: 'dddddd' }))).toEqual(['B', 'C', 'A', 'D'])
  const last = reorderTask(file, { id: 'aaaaaa' }, null)
  expect(order(last)).toEqual(['B', 'C', 'D', 'A'])
  // the end of the task list, not the end of the file: prose after it stays where it was
  expect(last.endsWith('  note for A\n\nProse stays put.\n')).toBe(true)
})

test('only the moved lines change; nothing is lost or duplicated', () => {
  const moved = reorderTask(file, { id: 'bbbbbb' }, { id: 'dddddd' })
  expect(moved.split('\n').sort()).toEqual(file.split('\n').sort())
  expect(reorderTask(file, { id: 'bbbbbb' }, { id: 'bbbbbb' })).toBe(file)
  expect(reorderTask(file, { id: 'bbbbbb' }, { id: 'cccccc' })).toBe(file) // already right before C
  expect(() => reorderTask(file, { id: 'zzzzzz' }, null)).toThrow('task not found')
})

test('hand-written tasks without an id can be moved by line number', () => {
  const hand = '- [ ] One\n- [ ] Two\n- [ ] Three\n'
  expect(reorderTask(hand, { line: 2 }, { line: 0 })).toBe('- [ ] Three\n- [ ] One\n- [ ] Two\n')
})

test('a task arriving from another file can land before a chosen task', () => {
  const into = insertTask(file, { id: 'nnnnnn', title: 'New', done: false, description: 'came from Inbox' }, { id: 'cccccc' })
  expect(order(into)).toEqual(['A', 'B', 'New', 'C', 'D'])
  expect(into.split('\n').slice(5, 7)).toEqual(['- [ ] New 🆔 nnnnnn', '  came from Inbox'])
  expect(order(insertTask(file, { id: 'nnnnnn', title: 'New', done: false }, null))).toEqual(['A', 'B', 'C', 'D', 'New'])
})

test('CRLF files keep CRLF', () => {
  const crlf = '- [ ] A 🆔 aaaaaa\r\n- [ ] B 🆔 bbbbbb\r\n'
  expect(reorderTask(crlf, { id: 'bbbbbb' }, { id: 'aaaaaa' })).toBe('- [ ] B 🆔 bbbbbb\r\n- [ ] A 🆔 aaaaaa\r\n')
})
