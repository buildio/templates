'use client'

import { useCallback, useEffect, useId, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { parseTaskInput, parseTaskPatch } from '../lib/contracts'
import type { ChecklistItem, Task, TaskPatch } from '../lib/contracts'
import { createDemoTasks } from '../lib/demo-data'
import { messageFrom, requestJson } from '../lib/http'

export interface TaskBoardProps {
  title: string
  description?: string
  mode: 'memory' | 'server'
  documents?: boolean
}

type Filter = 'all' | 'active' | 'completed'

function taskFrom(value: unknown): Task {
  if (!value || typeof value !== 'object') throw new Error('The server returned an invalid task.')
  const task = value as Task
  if (typeof task.id !== 'string' || typeof task.title !== 'string' || typeof task.completed !== 'boolean'
    || !Array.isArray(task.tags) || !task.tags.every(tag => typeof tag === 'string') || !Array.isArray(task.checklist)
    || !task.checklist.every(item => item && typeof item.id === 'string' && typeof item.text === 'string' && typeof item.completed === 'boolean')
    || typeof task.createdAt !== 'string' || typeof task.updatedAt !== 'string') {
    throw new Error('The server returned an invalid task.')
  }
  return task
}

function TaskEditor({ task, documents, disabled, onSave, onCancel }: {
  task: Task
  documents: boolean
  disabled: boolean
  onSave: (patch: TaskPatch) => Promise<boolean>
  onCancel: () => void
}) {
  const id = useId()
  const [title, setTitle] = useState(task.title)
  const [tags, setTags] = useState(task.tags.join(', '))
  const [items, setItems] = useState<ChecklistItem[]>(task.checklist.map(item => ({ ...item })))
  const [checklistText, setChecklistText] = useState('')
  const [error, setError] = useState('')

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    try {
      const patch = parseTaskPatch({
        title,
        ...(documents ? { tags: tags.split(',').map(tag => tag.trim()).filter(Boolean), checklist: items } : {}),
      })
      if (await onSave(patch)) onCancel()
    } catch (error) {
      setError(messageFrom(error))
    }
  }

  function addChecklistItem() {
    const text = checklistText.trim()
    if (!text || items.length >= 20) return
    setItems(current => [...current, { id: crypto.randomUUID(), text, completed: false }])
    setChecklistText('')
  }

  return (
    <form className="task-editor" onSubmit={submit} aria-label={`Edit ${task.title}`}>
      <label htmlFor={`${id}-title`}>Task title</label>
      <input id={`${id}-title`} value={title} onChange={event => setTitle(event.target.value)} maxLength={160} required disabled={disabled} autoFocus />
      {documents && <>
        <label htmlFor={`${id}-tags`}>Tags <span className="muted">(comma separated, up to 10)</span></label>
        <input id={`${id}-tags`} value={tags} onChange={event => setTags(event.target.value)} placeholder="demo, personal" disabled={disabled} />
        <div className="field-label">Checklist</div>
        {items.map(item => (
          <div className="checklist-editor-row" key={item.id}>
            <input type="checkbox" checked={item.completed} onChange={event => setItems(current => current.map(value => value.id === item.id ? { ...value, completed: event.target.checked } : value))} aria-label={`Mark ${item.text} complete`} disabled={disabled} />
            <input value={item.text} onChange={event => setItems(current => current.map(value => value.id === item.id ? { ...value, text: event.target.value } : value))} aria-label="Checklist item text" maxLength={160} required disabled={disabled} />
            <button type="button" className="button-text" onClick={() => setItems(current => current.filter(value => value.id !== item.id))} aria-label={`Remove checklist item ${item.text}`} disabled={disabled}>Remove</button>
          </div>
        ))}
        <div className="inline-form">
          <input value={checklistText} onChange={event => setChecklistText(event.target.value)} placeholder="New checklist item" aria-label="New checklist item" maxLength={160} disabled={disabled || items.length >= 20} />
          <button type="button" className="button-secondary" onClick={addChecklistItem} disabled={disabled || !checklistText.trim() || items.length >= 20}>Add item</button>
        </div>
      </>}
      {error && <p className="error-message" role="alert">{error}</p>}
      <div className="button-row">
        <button type="submit" disabled={disabled}>{disabled ? 'Saving…' : 'Save changes'}</button>
        <button type="button" className="button-secondary" onClick={onCancel} disabled={disabled}>Cancel</button>
      </div>
    </form>
  )
}

export function TaskBoard({ title, description, mode, documents = false }: TaskBoardProps) {
  const inputId = useId()
  const [tasks, setTasks] = useState<Task[]>(() => mode === 'memory' ? createDemoTasks() : [])
  const [draft, setDraft] = useState('')
  const [filter, setFilter] = useState<Filter>('all')
  const [editingId, setEditingId] = useState<string | null>(null)
  const [loading, setLoading] = useState(mode === 'server')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const mutationInFlight = useRef(false)

  const loadTasks = useCallback(async (signal?: AbortSignal) => {
    if (mode === 'memory') return
    setLoading(true)
    setError('')
    try {
      const body = await requestJson<{ tasks: unknown[] }>('/api/tasks', { signal })
      if (!body || !Array.isArray(body.tasks)) throw new Error('The server returned an invalid task list.')
      const next = body.tasks.map(taskFrom)
      if (!signal?.aborted) setTasks(next)
    } catch (error) {
      if (!signal?.aborted) setError(messageFrom(error))
    } finally {
      if (!signal?.aborted) setLoading(false)
    }
  }, [mode])

  useEffect(() => {
    const controller = new AbortController()
    void loadTasks(controller.signal)
    return () => controller.abort()
  }, [loadTasks])

  async function mutate(action: () => Promise<void>): Promise<boolean> {
    if (mutationInFlight.current) return false
    mutationInFlight.current = true
    setPending(true)
    setError('')
    setNotice('')
    try {
      await action()
      return true
    } catch (error) {
      setError(messageFrom(error))
      return false
    } finally {
      mutationInFlight.current = false
      setPending(false)
    }
  }

  async function addTask(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    await mutate(async () => {
      const input = parseTaskInput({ title: draft })
      const now = new Date().toISOString()
      const task = mode === 'memory'
        ? { id: crypto.randomUUID(), title: input.title, completed: false, tags: [], checklist: [], createdAt: now, updatedAt: now }
        : taskFrom((await requestJson<{ task: unknown }>('/api/tasks', { method: 'POST', body: JSON.stringify(input) })).task)
      setTasks(current => [task, ...current])
      setDraft('')
      setNotice('Task added.')
    })
  }

  async function updateTask(task: Task, patch: TaskPatch): Promise<boolean> {
    return mutate(async () => {
      const input = parseTaskPatch(patch)
      const next = mode === 'memory'
        ? { ...task, ...input, updatedAt: new Date().toISOString() }
        : taskFrom((await requestJson<{ task: unknown }>(`/api/tasks/${encodeURIComponent(task.id)}`, { method: 'PATCH', body: JSON.stringify(input) })).task)
      setTasks(current => current.map(value => value.id === task.id ? next : value))
      setNotice('Task updated.')
    })
  }

  async function removeTask(task: Task) {
    await mutate(async () => {
      if (mode === 'server') await requestJson<void>(`/api/tasks/${encodeURIComponent(task.id)}`, { method: 'DELETE' })
      setTasks(current => current.filter(value => value.id !== task.id))
      if (editingId === task.id) setEditingId(null)
      setNotice('Task deleted.')
    })
  }

  const completed = tasks.filter(task => task.completed).length
  const visible = tasks.filter(task => filter === 'all' || (filter === 'completed' ? task.completed : !task.completed))
  const disabled = pending || loading

  return (
    <main className="app-shell">
      <header className="site-header"><a className="brand" href="/" aria-label="Build examples home"><span className="brand-mark" aria-hidden="true"><svg viewBox="8 8 84 84" aria-hidden="true"><polygon points="50,10 90,30 50,50 10,30" fill="#FFD500" stroke="#000" strokeWidth="4" strokeLinejoin="round"/><polygon points="50,50 90,30 90,70 50,90" fill="#0AB7EF" stroke="#000" strokeWidth="4" strokeLinejoin="round"/><polygon points="10,30 50,50 50,90 10,70" fill="#E21C24" stroke="#000" strokeWidth="4" strokeLinejoin="round"/></svg></span><span>build.io<span className="brand-divider">/</span>examples</span></a><span className="eyebrow">EXAMPLE 02 / CLIENT</span></header>
      <section className="page-heading">
        <div><p className="framework-label"><span className="framework-swatch" aria-hidden="true" />Next.js · static export</p><h1>{title}</h1><p className="lede">{description ?? (mode === 'memory' ? 'An App Router task board exported as static files. All task changes stay in this page and reset when you reload.' : 'A simple task board backed by a real database. Your changes are saved as you go.')}</p></div>
        <span className={`status-badge ${mode === 'memory' ? 'status-neutral' : 'status-success'}`}>{mode === 'memory' ? 'Browser memory' : 'Persistent task board'}</span>
      </section>
      <section className="board-panel" aria-label="Task board">
        <div className="window-bar" aria-hidden="true"><span className="window-close" /><span className="window-title">task-board</span><span className="window-grip" /><span className="window-title">local session</span></div>
        <div className="panel-heading"><div><h2>Your tasks</h2><p className="muted">{tasks.length - completed} remaining · {completed} completed</p></div><button className="button-text" type="button" disabled={disabled} onClick={() => {
          setEditingId(null)
          if (mode === 'memory') { setTasks(createDemoTasks()); setError(''); setNotice('Sample tasks restored.') }
          else void loadTasks()
        }}>{mode === 'memory' ? 'Reset sample' : 'Refresh list'}</button></div>
        <form className="add-task-form" onSubmit={addTask}>
          <label className="sr-only" htmlFor={inputId}>New task</label>
          <input id={inputId} value={draft} onChange={event => setDraft(event.target.value)} placeholder="What would you like to build?" maxLength={160} required disabled={disabled} autoComplete="off" />
          <button type="submit" disabled={disabled || !draft.trim()}>{pending ? 'Saving…' : 'Add task'}</button>
        </form>
        <div className="filters" role="group" aria-label="Filter tasks">
          {(['all', 'active', 'completed'] as const).map(value => <button key={value} type="button" aria-pressed={filter === value} onClick={() => setFilter(value)}>{value[0].toUpperCase() + value.slice(1)}</button>)}
        </div>
        {error && <div className="error-message" role="alert"><p>{error}</p>{mode === 'server' && <button type="button" className="button-text" onClick={() => void loadTasks()} disabled={disabled}>Try refreshing</button>}</div>}
        <p className="sr-only" role="status" aria-live="polite">{notice}</p>
        {loading ? <div className="empty-state" role="status">Loading your tasks…</div> : visible.length === 0 ? <div className="empty-state"><span className="empty-icon" aria-hidden="true">✓</span><h3>{tasks.length ? 'Nothing in this view' : 'A clean slate'}</h3><p>{tasks.length ? 'Try a different filter to see your tasks.' : 'Add your first task above to get started.'}</p></div> : <ul className="task-list">
          {visible.map(task => <li className={`task-card ${task.completed ? 'is-complete' : ''}`} key={task.id}>
            {editingId === task.id ? <TaskEditor task={task} documents={documents} disabled={pending} onSave={patch => updateTask(task, patch)} onCancel={() => setEditingId(null)} /> : <>
              <div className="task-row">
                <label className="task-check"><input type="checkbox" checked={task.completed} onChange={() => void updateTask(task, { completed: !task.completed })} disabled={disabled} /><span className="task-title">{task.title}</span></label>
                <div className="task-actions"><button type="button" className="button-text" onClick={() => setEditingId(task.id)} disabled={disabled} aria-label={`Edit ${task.title}`}>Edit</button><button type="button" className="button-text button-danger" onClick={() => void removeTask(task)} disabled={disabled} aria-label={`Delete ${task.title}`}>Delete</button></div>
              </div>
              {documents && <div className="task-details">
                {task.tags.length > 0 && <div className="tag-list" aria-label="Task tags">{task.tags.map(tag => <span className="tag" key={tag}>{tag}</span>)}</div>}
                {task.checklist.length > 0 && <ul className="checklist">{task.checklist.map(item => <li key={item.id}><label><input type="checkbox" checked={item.completed} disabled={disabled} onChange={() => void updateTask(task, { checklist: task.checklist.map(value => value.id === item.id ? { ...value, completed: !value.completed } : value) })} /><span>{item.text}</span></label></li>)}</ul>}
                <p className="task-caption">Use Edit to add tags and checklist items.</p>
              </div>}
            </>}
          </li>)}
        </ul>}
        <div className="panel-footer"><span className="tiny-dot" aria-hidden="true" /><p>{mode === 'memory' ? 'Browser memory. Reload to restore sample tasks.' : 'Changes are saved through this example’s server API.'}</p></div>
      </section>
      <footer className="site-footer"><span>Next.js · static export · browser memory</span><span>build.io / examples</span></footer>
    </main>
  )
}
