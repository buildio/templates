export interface ChecklistItem {
  id: string
  text: string
  completed: boolean
}

export interface Task {
  id: string
  title: string
  completed: boolean
  tags: string[]
  checklist: ChecklistItem[]
  createdAt: string
  updatedAt: string
}

export interface TaskInput {
  title: string
  completed?: boolean
  tags?: string[]
  checklist?: ChecklistItem[]
}

export type TaskPatch = Partial<TaskInput>

export interface TaskRepository {
  list(): Promise<Task[]>
  create(input: TaskInput): Promise<Task>
  update(id: string, patch: TaskPatch): Promise<Task | null>
  remove(id: string): Promise<boolean>
  migrate(): Promise<void>
  seed(): Promise<void>
  health(): Promise<void>
  close(): Promise<void>
}

export interface CatalogItem {
  id: string
  name: string
  category: string
  description: string
  price: number
}

export interface CacheResult {
  items: CatalogItem[]
  total: number
  cache: 'hit' | 'miss' | 'degraded'
  ttlSeconds: number | null
  generatedAt: string
  durationMs: number
}

export interface CacheAdapter {
  search(query: string): Promise<CacheResult>
  invalidate(): Promise<number>
  health(): Promise<void>
  close(): Promise<void>
}

export class InputError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'InputError'
  }
}

function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new InputError('Expected a JSON object.')
  return value as Record<string, unknown>
}

function text(value: unknown, label: string, limit: number): string {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > limit) {
    throw new InputError(`${label} must contain 1–${limit} characters.`)
  }
  return value.trim()
}

export function parseTaskPatch(value: unknown): TaskPatch {
  const input = object(value)
  const allowed = new Set(['title', 'completed', 'tags', 'checklist'])
  if (Object.keys(input).some(key => !allowed.has(key))) throw new InputError('Unknown task field.')
  const patch: TaskPatch = {}
  if ('title' in input) patch.title = text(input.title, 'Title', 160)
  if ('completed' in input) {
    if (typeof input.completed !== 'boolean') throw new InputError('Completed must be a boolean.')
    patch.completed = input.completed
  }
  if ('tags' in input) {
    if (!Array.isArray(input.tags) || input.tags.length > 10) throw new InputError('Provide at most 10 tags.')
    patch.tags = [...new Set(input.tags.map(tag => text(tag, 'Tag', 32)))]
  }
  if ('checklist' in input) {
    if (!Array.isArray(input.checklist) || input.checklist.length > 20) throw new InputError('Provide at most 20 checklist items.')
    patch.checklist = input.checklist.map(value => {
      const item = object(value)
      if (typeof item.completed !== 'boolean') throw new InputError('Checklist completion must be a boolean.')
      return { id: text(item.id, 'Checklist ID', 80), text: text(item.text, 'Checklist text', 160), completed: item.completed }
    })
    if (new Set(patch.checklist.map(item => item.id)).size !== patch.checklist.length) throw new InputError('Checklist IDs must be unique.')
  }
  if (!Object.keys(patch).length) throw new InputError('Provide at least one task field.')
  return patch
}

export function parseTaskInput(value: unknown): TaskInput {
  const patch = parseTaskPatch(value)
  if (patch.title === undefined) throw new InputError('Title is required.')
  return { ...patch, title: patch.title }
}

export function parseTaskId(value: string): string {
  if (!/^(?:[a-f\d]{24}|[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12})$/i.test(value)) {
    throw new InputError('Invalid task ID.')
  }
  return value
}

export function parseQuery(value: string): string {
  if (value.length > 120) throw new InputError('Search must contain at most 120 characters.')
  return value.trim().toLowerCase()
}

export function namespace(value: string): string {
  if (!/^[a-z][a-z0-9_]{0,47}$/.test(value)) throw new Error('Invalid configured application namespace.')
  return value
}
