import { expect, test } from 'vitest'
import {
  addTask, completeTask, insertTask, listTasks, removeTask, uncompleteTask, updateTask
} from '../../src/core/tasks/file'

const file = [
  '# Tasks',
  '',
  '- [ ] Draft issue 📅 2026-11-27 🆔 aaaaaa',
  '  Keep it under 500 words.',
  '  Link the launch post.',
  '- [ ] No notes here 🆔 bbbbbb',
  '- [ ] Has a subtask 🆔 cccccc',
  '    - [ ] Subtask 🆔 dddddd',
  '',
  'Closing prose.',
  ''
].join('\n')

test('indented lines under a task are its description; subtasks and prose are not', () => {
  const tasks = listTasks(file)
  expect(tasks.map((t) => [t.task.title, t.task.description])).toEqual([
    ['Draft issue', 'Keep it under 500 words.\nLink the launch post.'],
    ['No notes here', undefined],
    ['Has a subtask', undefined],
    ['Subtask', undefined]
  ])
  expect(tasks.map((t) => t.line)).toEqual([2, 5, 6, 7])
})

test('adding a task with a description writes it indented under the task', () => {
  const { text, task } = addTask('', { title: 'Call the bank', description: 'Ask about the fee.\nCard ends 1234.' })
  expect(text).toBe(`- [ ] Call the bank 🆔 ${task.id}\n  Ask about the fee.\n  Card ends 1234.\n`)
  // a new task goes after the last task's description, not between a task and its description
  const after = addTask(file, { title: 'New' })
  expect(after.text.split('\n')[8]).toBe(`- [ ] New 🆔 ${after.task.id}`)
  expect(after.text.split('\n').slice(2, 8)).toEqual(file.split('\n').slice(2, 8))
})

test('editing the description replaces only those lines; other edits leave it exactly as written', () => {
  const withDesc = updateTask(file, { id: 'bbbbbb' }, { description: 'First line\nSecond line' })
  expect(withDesc.split('\n').slice(5, 8)).toEqual(['- [ ] No notes here 🆔 bbbbbb', '  First line', '  Second line'])
  const changed = updateTask(file, { id: 'aaaaaa' }, { description: 'Just one line now' })
  expect(changed.split('\n').slice(2, 5)).toEqual(['- [ ] Draft issue 📅 2026-11-27 🆔 aaaaaa', '  Just one line now', '- [ ] No notes here 🆔 bbbbbb'])
  const cleared = updateTask(file, { id: 'aaaaaa' }, { description: undefined })
  expect(cleared.split('\n').slice(2, 4)).toEqual(['- [ ] Draft issue 📅 2026-11-27 🆔 aaaaaa', '- [ ] No notes here 🆔 bbbbbb'])
  // a hand-written description with its own indentation survives an unrelated edit untouched
  const hand = '- [ ] A 🆔 aaaaaa\n      deeply indented note\n'
  expect(updateTask(hand, { id: 'aaaaaa' }, { title: 'B' })).toBe('- [ ] B 🆔 aaaaaa\n      deeply indented note\n')
})

test('removing a task removes its description with it', () => {
  const r = removeTask(file, { id: 'aaaaaa' })
  expect(r.removed.description).toBe('Keep it under 500 words.\nLink the launch post.')
  expect(r.text.split('\n').slice(2, 4)).toEqual(['- [ ] No notes here 🆔 bbbbbb', '- [ ] Has a subtask 🆔 cccccc'])
})

test('moving a task elsewhere carries its description', () => {
  const { removed } = removeTask(file, { id: 'aaaaaa' })
  expect(insertTask('', removed)).toBe('- [ ] Draft issue 📅 2026-11-27 🆔 aaaaaa\n  Keep it under 500 words.\n  Link the launch post.\n')
})

test('completing keeps the description; the next occurrence of a repeating task gets a copy', () => {
  const done = completeTask(file, { id: 'aaaaaa' }, '2026-11-27').split('\n')
  expect(done.slice(2, 6)).toEqual([
    '- [x] Draft issue 📅 2026-11-27 ✅ 2026-11-27 🆔 aaaaaa', '  Keep it under 500 words.', '  Link the launch post.', '- [ ] No notes here 🆔 bbbbbb'
  ])
  const rep = '- [ ] Stretch 🔁 every day 📅 2026-11-27 🆔 rrrrrr\n  Ten minutes, hips first.\n- [ ] Other 🆔 oooooo\n'
  const next = completeTask(rep, { id: 'rrrrrr' }, '2026-11-27').split('\n')
  expect(next[0]).toBe('- [x] Stretch 🔁 every day 📅 2026-11-27 ✅ 2026-11-27 🆔 rrrrrr')
  expect(next[1]).toBe('  Ten minutes, hips first.')
  expect(next[2]).toMatch(/^- \[ \] Stretch 🔁 every day 📅 2026-11-28 🆔 [a-z0-9]{6}$/)
  expect(next[3]).toBe('  Ten minutes, hips first.')
  expect(next[4]).toBe('- [ ] Other 🆔 oooooo')
  expect(uncompleteTask(done.join('\n'), { id: 'aaaaaa' }).split('\n').slice(2, 5)).toEqual(file.split('\n').slice(2, 5))
})

test('CRLF files keep CRLF in descriptions; a description inside an indented task is indented further', () => {
  const crlf = addTask('- [ ] A 🆔 aaaaaa\r\n', { title: 'B', description: 'note' })
  expect(crlf.text).toBe(`- [ ] A 🆔 aaaaaa\r\n- [ ] B 🆔 ${crlf.task.id}\r\n  note\r\n`)
  const nested = updateTask('- [ ] Parent 🆔 pppppp\n    - [ ] Child 🆔 dddddd\n', { id: 'dddddd' }, { description: 'inner' })
  expect(nested).toBe('- [ ] Parent 🆔 pppppp\n    - [ ] Child 🆔 dddddd\n      inner\n')
  expect(listTasks(nested).map((t) => t.task.description)).toEqual([undefined, 'inner'])
})
