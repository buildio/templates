<script lang="ts">
  import { parseTaskInput, parseTaskPatch } from './lib/contracts'
  import type { TaskPatch } from './lib/contracts'
  import { createDemoTasks } from './lib/demo-data'

  let tasks = $state(createDemoTasks())
  let title = $state('')
  let editing = $state<string | null>(null)
  let editTitle = $state('')
  let filter = $state<'all' | 'active' | 'completed'>('all')
  let error = $state('')
  const filters = ['all', 'active', 'completed'] as const
  const completed = $derived(tasks.filter(task => task.completed).length)
  const visible = $derived(tasks.filter(task => filter === 'all' || (filter === 'completed' ? task.completed : !task.completed)))

  function operate(operation: () => void): boolean {
    error = ''
    try { operation(); return true }
    catch (cause) { error = cause instanceof Error ? cause.message : 'The operation could not be completed.'; return false }
  }

  function add(event: SubmitEvent) {
    event.preventDefault()
    if (operate(() => {
      const input = parseTaskInput({ title })
      const now = new Date().toISOString()
      tasks.push({ id: crypto.randomUUID(), title: input.title, completed: false, tags: [], checklist: [], createdAt: now, updatedAt: now })
    })) title = ''
  }

  function update(id: string, value: TaskPatch): boolean {
    return operate(() => {
      const patch = parseTaskPatch(value)
      tasks = tasks.map(task => task.id === id ? { ...task, ...patch, updatedAt: new Date().toISOString() } : task)
    })
  }

  function save(event: SubmitEvent, id: string) {
    event.preventDefault()
    if (update(id, { title: editTitle })) editing = null
  }

  function remove(id: string) {
    tasks = tasks.filter(task => task.id !== id)
    error = ''
  }

  function reset() {
    tasks = createDemoTasks()
    editing = null
    editTitle = ''
    error = ''
  }
</script>

<main class="app-shell svelte-example">
  <header class="site-header">
    <a class="brand" href="/" aria-label="Build examples home"><span class="brand-mark" aria-hidden="true"><svg viewBox="8 8 84 84" aria-hidden="true"><polygon points="50,10 90,30 50,50 10,30" fill="#FFD500" stroke="#000" stroke-width="4" stroke-linejoin="round"/><polygon points="50,50 90,30 90,70 50,90" fill="#0AB7EF" stroke="#000" stroke-width="4" stroke-linejoin="round"/><polygon points="10,30 50,50 50,90 10,70" fill="#E21C24" stroke="#000" stroke-width="4" stroke-linejoin="round"/></svg></span><span>build.io<span class="brand-divider">/</span>examples</span></a>
    <span class="eyebrow">Independent examples. Ready to run.</span>
  </header>
  <header class="app-header">
    <div><p class="framework-label"><span class="framework-swatch" aria-hidden="true"></span>Svelte / Reactive runes</p><h1>Svelte task board</h1><p class="muted">A reactive task board powered by Svelte state and derived values. Reload to restore the sample tasks.</p></div>
    <span class="badge">Browser memory</span>
  </header>
  <div class="stats" aria-label="Task totals">
    <div class="stat"><strong>{tasks.length}</strong><span>Total tasks</span></div>
    <div class="stat"><strong>{tasks.length - completed}</strong><span>Remaining</span></div>
    <div class="stat"><strong>{completed}</strong><span>Completed</span></div>
  </div>
  <section class="panel" aria-label="Add a task">
    <div class="window-bar"><h2>Add a task</h2><span class="window-lines" aria-hidden="true"></span></div>
    <div class="panel-body"><form class="task-form" onsubmit={add}>
      <label>New task<input bind:value={title} name="title" placeholder="What will you build next?" required maxlength="160" /></label>
      <button type="submit">Add task</button>
    </form></div>
  </section>
  {#if error}<p class="error" role="alert">{error}</p>{/if}
  <section class="panel" aria-label="Tasks">
    <div class="window-bar"><h2>Task board</h2><span class="window-lines" aria-hidden="true"></span></div>
    <div class="panel-body">
      <div class="toolbar">
        <div class="filters" aria-label="Filter tasks">{#each filters as option}<button type="button" class="button-secondary" aria-pressed={filter === option} onclick={() => filter = option}>{option.charAt(0).toUpperCase() + option.slice(1)}</button>{/each}</div>
        <button type="button" class="button-secondary" onclick={reset}>Reset demo</button>
      </div>
      <ul class="task-list">
        {#each visible as task (task.id)}
          <li class="task-card">
            {#if editing === task.id}
              <form class="edit-form" onsubmit={event => save(event, task.id)}>
                <label>Task title<input bind:value={editTitle} maxlength="160" required /></label>
                <div class="actions"><button type="submit">Save changes</button><button type="button" class="button-secondary" onclick={() => editing = null}>Cancel</button></div>
              </form>
            {:else}
              <div class="task-row">
                <label class="task-check"><input type="checkbox" checked={task.completed} onchange={event => update(task.id, { completed: event.currentTarget.checked })} /><span class:task-completed={task.completed}>{task.title}</span></label>
                <div class="actions"><button type="button" class="button-secondary" aria-label={`Edit ${task.title}`} onclick={() => { editTitle = task.title; editing = task.id }}>Edit</button><button type="button" class="button-danger" aria-label={`Delete ${task.title}`} onclick={() => remove(task.id)}>Delete</button></div>
              </div>
            {/if}
          </li>
        {:else}
          <li class="empty-state">No tasks in this view.</li>
        {/each}
      </ul>
    </div>
  </section>
  <p class="muted footer-note">Everything lives in this tab. Reloading the page restores the sample tasks.</p>
  <footer class="site-footer"><span>Build examples</span><span>Svelte · Vite · browser memory</span></footer>
</main>
