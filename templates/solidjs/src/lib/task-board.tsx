import { For, Show, createMemo, createSignal, onCleanup, onSettled } from 'solid-js'
import type { ChecklistItem, Task, TaskPatch } from './contracts'
import { parseTaskInput, parseTaskPatch } from './contracts'
import { createDemoTasks } from './demo-data'
import './task-board.css'

interface BoardProps {
  title: string
  description?: string
  mode: 'memory' | 'server'
  documents?: boolean
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(path, {
    ...init,
    headers: { Accept: 'application/json', ...(init.body ? { 'Content-Type': 'application/json' } : {}), ...init.headers },
  })
  if (!response.ok) {
    const body = await response.json().catch(() => ({})) as { error?: string }
    throw new Error(body.error || `Request failed (${response.status}).`)
  }
  if (response.status === 204) return undefined as T
  return response.json() as Promise<T>
}

function message(error: unknown): string {
  return error instanceof Error ? error.message : 'The operation could not be completed.'
}

function tags(value: string): string[] {
  return value.split(',').map(tag => tag.trim()).filter(Boolean)
}

function checklist(value: string, previous: ChecklistItem[] = []): ChecklistItem[] {
  const used = new Set<string>()
  return value.split('\n').map(line => line.trim()).filter(Boolean).map(text => {
    const existing = previous.find(item => item.text === text && !used.has(item.id))
    if (existing) used.add(existing.id)
    return existing ? { ...existing } : { id: crypto.randomUUID(), text, completed: false }
  })
}

function TaskRow(props: {
  task: Task
  documents?: boolean
  busy: boolean
  update: (id: string, patch: TaskPatch) => Promise<boolean>
  remove: (id: string) => Promise<void>
}) {
  const [editing, setEditing] = createSignal(false)
  const [title, setTitle] = createSignal('')
  const [tagText, setTagText] = createSignal('')
  const [checklistText, setChecklistText] = createSignal('')

  function edit() {
    setTitle(props.task.title)
    setTagText(props.task.tags.join(', '))
    setChecklistText(props.task.checklist.map(item => item.text).join('\n'))
    setEditing(true)
  }

  async function save(event: SubmitEvent) {
    event.preventDefault()
    const patch: TaskPatch = { title: title() }
    if (props.documents) {
      patch.tags = tags(tagText())
      patch.checklist = checklist(checklistText(), props.task.checklist)
    }
    if (await props.update(props.task.id, patch)) setEditing(false)
  }

  return (
    <li class="task-card">
      <Show when={editing()} fallback={
        <>
          <div class="task-row">
            <label class="task-check">
              <input type="checkbox" checked={props.task.completed} disabled={props.busy} onChange={event => void props.update(props.task.id, { completed: event.currentTarget.checked })} />
              <span class={{ 'task-completed': props.task.completed }}>{props.task.title}</span>
            </label>
            <div class="actions">
              <button type="button" class="button-secondary" disabled={props.busy} onClick={edit} aria-label={`Edit ${props.task.title}`}>Edit</button>
              <button type="button" class="button-danger" disabled={props.busy} onClick={() => void props.remove(props.task.id)} aria-label={`Delete ${props.task.title}`}>Delete</button>
            </div>
          </div>
          <Show when={props.documents}>
            <div class="task-tags"><For each={props.task.tags}>{tag => <span class="badge">{tag}</span>}</For></div>
            <Show when={props.task.checklist.length > 0}>
              <ul class="checklist">
                <For each={props.task.checklist}>{item => (
                  <li><label>
                    <input type="checkbox" checked={item.completed} disabled={props.busy} onChange={event => {
                      const completed = event.currentTarget.checked
                      void props.update(props.task.id, { checklist: props.task.checklist.map(entry => entry.id === item.id ? { ...entry, completed } : entry) })
                    }} />
                    <span>{item.text}</span>
                  </label></li>
                )}</For>
              </ul>
            </Show>
          </Show>
        </>
      }>
        <form class="edit-form" onSubmit={event => void save(event)}>
          <label>Task title<input value={title()} maxlength={160} required onInput={event => setTitle(event.currentTarget.value)} /></label>
          <Show when={props.documents}>
            <label>Tags, separated by commas<input value={tagText()} onInput={event => setTagText(event.currentTarget.value)} /></label>
            <label>Checklist, one item per line<textarea rows={3} value={checklistText()} onInput={event => setChecklistText(event.currentTarget.value)} /></label>
          </Show>
          <div class="actions">
            <button type="submit" disabled={props.busy}>Save changes</button>
            <button type="button" class="button-secondary" disabled={props.busy} onClick={() => setEditing(false)}>Cancel</button>
          </div>
        </form>
      </Show>
    </li>
  )
}

export function TaskBoard(props: BoardProps) {
  const [tasks, setTasks] = createSignal<Task[]>(props.mode === 'memory' ? createDemoTasks() : [])
  const [title, setTitle] = createSignal('')
  const [tagText, setTagText] = createSignal('')
  const [checklistText, setChecklistText] = createSignal('')
  const [filter, setFilter] = createSignal<'all' | 'active' | 'completed'>('all')
  const [busy, setBusy] = createSignal(props.mode === 'server')
  const [error, setError] = createSignal('')
  const [loaded, setLoaded] = createSignal(props.mode === 'memory')
  const controller = new AbortController()
  const completed = createMemo(() => tasks().filter(task => task.completed).length)
  const visible = createMemo(() => tasks().filter(task => filter() === 'all' || (filter() === 'completed' ? task.completed : !task.completed)))

  async function load() {
    const body = await request<{ tasks: Task[] }>('/api/tasks', { signal: controller.signal, cache: 'no-store' })
    if (!Array.isArray(body.tasks)) throw new Error('The server returned an invalid task list.')
    setTasks(body.tasks)
    setLoaded(true)
  }

  async function operate(operation: () => Promise<void>, refresh = true): Promise<boolean> {
    setBusy(true)
    setError('')
    try {
      await operation()
      if (props.mode === 'server' && refresh) await load()
      return true
    } catch (cause) {
      if (!controller.signal.aborted) setError(message(cause))
      return false
    } finally {
      setBusy(false)
    }
  }

  onSettled(() => {
    if (props.mode === 'server') void operate(load, false)
  })
  onCleanup(() => controller.abort())

  async function add(event: SubmitEvent) {
    event.preventDefault()
    const succeeded = await operate(async () => {
      const input = parseTaskInput({ title: title(), ...(props.documents ? { tags: tags(tagText()), checklist: checklist(checklistText()) } : {}) })
      if (props.mode === 'server') {
        await request<{ task: Task }>('/api/tasks', { method: 'POST', body: JSON.stringify(input), signal: controller.signal })
      } else {
        const now = new Date().toISOString()
        setTasks(current => [...current, { id: crypto.randomUUID(), title: input.title, completed: input.completed ?? false, tags: input.tags ?? [], checklist: input.checklist ?? [], createdAt: now, updatedAt: now }])
      }
    })
    if (succeeded) { setTitle(''); setTagText(''); setChecklistText('') }
  }

  async function update(id: string, value: TaskPatch): Promise<boolean> {
    return operate(async () => {
      const patch = parseTaskPatch(value)
      if (props.mode === 'server') await request<{ task: Task }>(`/api/tasks/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(patch), signal: controller.signal })
      else setTasks(current => current.map(task => task.id === id ? { ...task, ...patch, updatedAt: new Date().toISOString() } : task))
    })
  }

  async function remove(id: string) {
    await operate(async () => {
      if (props.mode === 'server') await request<void>(`/api/tasks/${encodeURIComponent(id)}`, { method: 'DELETE', signal: controller.signal })
      else setTasks(current => current.filter(task => task.id !== id))
    })
  }

  return (
    <main class="app-shell solid-example">
      <header class="site-header"><a class="brand" href="/" aria-label="Build examples home"><span class="brand-mark" aria-hidden="true"><svg viewBox="8 8 84 84" aria-hidden="true"><polygon points="50,10 90,30 50,50 10,30" fill="#FFD500" stroke="#000" stroke-width="4" stroke-linejoin="round"/><polygon points="50,50 90,30 90,70 50,90" fill="#0AB7EF" stroke="#000" stroke-width="4" stroke-linejoin="round"/><polygon points="10,30 50,50 50,90 10,70" fill="#E21C24" stroke="#000" stroke-width="4" stroke-linejoin="round"/></svg></span><span>build.io<span class="brand-divider">/</span>examples</span></a><span class="eyebrow">Independent examples. Ready to run.</span></header>
      <header class="app-header">
        <div><p class="framework-label"><span class="framework-swatch" aria-hidden="true" />Solid / fine-grained reactivity</p><h1>{props.title}</h1><p class="muted">{props.description ?? 'A small task board, with the data flow kept visible.'}</p></div>
        <span class="badge">{props.mode === 'memory' ? 'Browser memory' : 'Server persistence'}</span>
      </header>
      <div class="stats" aria-label="Task totals">
        <div class="stat"><strong>{tasks().length}</strong><span>Total tasks</span></div>
        <div class="stat"><strong>{tasks().length - completed()}</strong><span>Remaining</span></div>
        <div class="stat"><strong>{completed()}</strong><span>Completed</span></div>
      </div>
      <section class="panel" aria-label="Add a task"><div class="window-bar"><h2>Add a task</h2><span class="window-lines" aria-hidden="true" /></div><div class="panel-body">
        <form class="task-form" onSubmit={event => void add(event)}>
          <label>New task<input name="title" placeholder="What will you build next?" required maxlength={160} value={title()} disabled={busy()} onInput={event => setTitle(event.currentTarget.value)} /></label>
          <Show when={props.documents}>
            <label>Tags<input placeholder="work, learning" value={tagText()} disabled={busy()} onInput={event => setTagText(event.currentTarget.value)} /></label>
            <label>Checklist, one item per line<textarea rows={2} value={checklistText()} disabled={busy()} onInput={event => setChecklistText(event.currentTarget.value)} /></label>
          </Show>
          <button type="submit" disabled={busy()}>Add task</button>
        </form></div>
      </section>
      <Show when={error()}><p class="error" role="alert">{error()}</p></Show>
      <section class="panel" aria-label="Tasks" aria-busy={busy() ? 'true' : 'false'}><div class="window-bar"><h2>Task board</h2><span class="window-lines" aria-hidden="true" /></div><div class="panel-body">
        <div class="toolbar">
          <div class="filters" aria-label="Filter tasks"><For each={['all', 'active', 'completed'] as const}>{option => <button type="button" class="button-secondary" aria-pressed={filter() === option ? 'true' : 'false'} onClick={() => setFilter(option)}>{option[0].toUpperCase() + option.slice(1)}</button>}</For></div>
          <Show when={props.mode === 'memory'} fallback={<button type="button" class="button-secondary" disabled={busy()} onClick={() => void operate(load, false)}>Refresh</button>}>
            <button type="button" class="button-secondary" disabled={busy()} onClick={() => { setTasks(createDemoTasks()); setError('') }}>Reset demo</button>
          </Show>
        </div>
        <Show when={loaded()} fallback={<p class="muted" role="status">{busy() ? 'Loading tasks…' : 'Use Refresh to try loading tasks again.'}</p>}>
          <ul class="task-list"><For each={visible()} fallback={<li class="empty-state">No tasks in this view.</li>}>{task => <TaskRow task={task} documents={props.documents} busy={busy()} update={update} remove={remove} />}</For></ul>
        </Show></div>
      </section>
      <p class="muted footer-note">{props.mode === 'memory' ? 'Everything lives in this tab. Reloading the page restores the sample tasks.' : 'Writes go through SolidStart API routes to the selected managed service.'}</p>
      <footer class="site-footer"><span>Build examples</span><span>Solid 2.x · Vite · browser memory</span></footer>
    </main>
  )
}
