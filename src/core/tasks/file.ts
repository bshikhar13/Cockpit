import type { Task } from '../types'
import { formatTaskLine, newTaskId, parseTaskLine } from './line'
import { nextOccurrence, parseRepeat } from './repeat'

/** line is 0-based */
export type TaskRef = { id: string } | { line: number }
export interface TaskAt {
  task: Task
  line: number
}
/** a key present with value undefined clears that field */
export type TaskPatch = Partial<Pick<Task, 'title' | 'due' | 'priority' | 'repeat' | 'description'>>

interface Doc {
  lines: string[]
  eol: string
}

/**
 * A task as it sits in the file: its own line, then any description lines indented under it.
 * Description lines are kept verbatim unless the description itself is being changed.
 */
interface Span {
  task: Task
  line: number
  /** first line after the task and its description */
  end: number
  /** the task line's leading whitespace and bullet, e.g. "    -" */
  prefix: string
  indent: string
}

function open(text: string): Doc {
  const eol = text.includes('\r\n') ? '\r\n' : '\n'
  return { lines: text.split(eol), eol }
}

function close(doc: Doc): string {
  return doc.lines.join(doc.eol)
}

const width = (ws: string): number => ws.replace(/\t/g, '    ').length

function spanAt(doc: Doc, i: number): Span | null {
  const line = doc.lines[i]
  const task = parseTaskLine(line)
  if (!task) return null
  const m = /^(\s*)([-*+])/.exec(line)!
  const own = width(m[1])
  const notes: string[] = []
  let end = i + 1
  while (end < doc.lines.length) {
    const next = doc.lines[end]
    const lead = /^(\s*)/.exec(next)![1]
    if (next.trim() === '' || width(lead) <= own || parseTaskLine(next)) break
    notes.push(next.trim())
    end++
  }
  if (notes.length) task.description = notes.join('\n')
  return { task, line: i, end, prefix: `${m[1]}${m[2]}`, indent: m[1] }
}

function locate(doc: Doc, ref: TaskRef): Span {
  if ('id' in ref) {
    for (let i = 0; i < doc.lines.length; i++) {
      const task = parseTaskLine(doc.lines[i])
      if (task && task.id === ref.id) return spanAt(doc, i)!
    }
  } else if (ref.line >= 0 && ref.line < doc.lines.length) {
    const span = spanAt(doc, ref.line)
    if (span) return span
  }
  throw new Error('task not found')
}

function withId(task: Task): Task {
  return task.id ? task : { ...task, id: newTaskId() }
}

/** The task line, keeping the indentation and bullet character it already had. */
function taskLine(task: Task, prefix = '-'): string {
  return prefix + formatTaskLine(task).slice(1)
}

function descriptionLines(description: string | undefined, indent: string): string[] {
  if (!description || !description.trim()) return []
  return description
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l !== '')
    .map((l) => `${indent}  ${l}`)
}

function block(task: Task): string[] {
  return [taskLine(task), ...descriptionLines(task.description, '')]
}

/** Inserts lines after the last task (and its description), or at the end of the file if there are none. */
function insertBlock(doc: Doc, lines: string[]): void {
  let after = -1
  for (let i = 0; i < doc.lines.length; i++) {
    const span = spanAt(doc, i)
    if (span) after = span.end - 1
  }
  if (after >= 0) {
    doc.lines.splice(after + 1, 0, ...lines)
    return
  }
  // no tasks yet: append at the end, keeping exactly one trailing newline
  if (doc.lines[doc.lines.length - 1] === '') doc.lines.splice(doc.lines.length - 1, 0, ...lines)
  else doc.lines.push(...lines, '')
}

export function listTasks(text: string): TaskAt[] {
  const doc = open(text)
  const out: TaskAt[] = []
  for (let i = 0; i < doc.lines.length; i++) {
    const span = spanAt(doc, i)
    if (span) out.push({ task: span.task, line: span.line })
  }
  return out
}

export function addTask(text: string, input: Omit<Task, 'id' | 'done'>): { text: string; task: Task } {
  const task: Task = { ...input, id: newTaskId(), done: false }
  if (!task.description?.trim()) delete task.description
  const doc = open(text)
  insertBlock(doc, block(task))
  return { text: close(doc), task }
}

/** Writes a task (from another file) before the given task, or after the last task when none is given. */
export function insertTask(text: string, task: Task, before: TaskRef | null = null): string {
  const doc = open(text)
  if (before) {
    const at = locate(doc, before)
    doc.lines.splice(at.line, 0, ...block(withId(task)))
  } else insertBlock(doc, block(withId(task)))
  return close(doc)
}

/**
 * Moves a task, with its description lines, to just before another task in the same file, or to
 * the end of the task list when `before` is null. Every other line stays as it was.
 */
export function reorderTask(text: string, ref: TaskRef, before: TaskRef | null): string {
  const doc = open(text)
  const moving = locate(doc, ref)
  const target = before ? locate(doc, before) : null
  if (target && (target.line === moving.line || target.line === moving.end)) return text
  const lines = doc.lines.splice(moving.line, moving.end - moving.line)
  if (target) {
    const at = target.line > moving.line ? target.line - lines.length : target.line
    doc.lines.splice(at, 0, ...lines)
    return close(doc)
  }
  let lastEnd = -1
  for (let i = 0; i < doc.lines.length; i++) {
    const span = spanAt(doc, i)
    if (span) lastEnd = span.end
  }
  if (lastEnd < 0 || lastEnd <= moving.line) return text // it was already the last task
  doc.lines.splice(lastEnd, 0, ...lines)
  return close(doc)
}

export function updateTask(text: string, ref: TaskRef, patch: TaskPatch): string {
  const doc = open(text)
  const span = locate(doc, ref)
  const task: Task = withId({ ...span.task })
  for (const key of Object.keys(patch) as (keyof TaskPatch)[]) {
    const value = patch[key]
    if (value === undefined || value === '') {
      if (key !== 'title') delete task[key]
    } else (task as unknown as Record<string, unknown>)[key] = value
  }
  const notes =
    'description' in patch ? descriptionLines(task.description, span.indent) : doc.lines.slice(span.line + 1, span.end)
  doc.lines.splice(span.line, span.end - span.line, taskLine(task, span.prefix), ...notes)
  return close(doc)
}

export function completeTask(text: string, ref: TaskRef, today: string): string {
  const doc = open(text)
  const span = locate(doc, ref)
  if (span.task.done) return text
  const task = withId({ ...span.task, done: true, completed: today })
  doc.lines[span.line] = taskLine(task, span.prefix)
  const rule = task.repeat ? parseRepeat(task.repeat) : null
  if (rule) {
    const next: Task = {
      ...span.task,
      id: newTaskId(),
      done: false,
      due: nextOccurrence(rule, span.task.due ?? today, today)
    }
    delete next.completed
    // the next occurrence carries the same description, written the same way
    doc.lines.splice(span.end, 0, taskLine(next, span.prefix), ...doc.lines.slice(span.line + 1, span.end))
  }
  return close(doc)
}

export function uncompleteTask(text: string, ref: TaskRef): string {
  const doc = open(text)
  const span = locate(doc, ref)
  const task = withId({ ...span.task, done: false })
  delete task.completed
  doc.lines[span.line] = taskLine(task, span.prefix)
  return close(doc)
}

export function removeTask(text: string, ref: TaskRef): { text: string; removed: Task } {
  const doc = open(text)
  const span = locate(doc, ref)
  doc.lines.splice(span.line, span.end - span.line)
  return { text: close(doc), removed: span.task }
}
