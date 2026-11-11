<script lang="ts">
  import { onMount } from 'svelte'
  import { parseTaskInput, parseTaskPatch } from './contracts'
  import { createDemoTasks } from './demo-data'

  let ready = $state(false)
  onMount(() => { ready = true })

  let tasks = $state(createDemoTasks())
  let title = $state('')
  let editing = $state<string | null>(null)
  let editTitle = $state('')
  let filter = $state<'all' | 'active' | 'completed'>('all')
  let error = $state('')
  const filters = ['all', 'active', 'completed'] as const
  const completed = $derived(tasks.filter(task => task.completed).length)
  const visible = $derived(tasks.filter(task => filter === 'all' || (filter === 'completed' ? task.completed : !task.completed)))

  function attempt(operation: () => void) {
    error = ''
    try { operation() } catch (cause) { error = cause instanceof Error ? cause.message : 'The operation could not be completed.' }
  }
  function add(event: SubmitEvent) {
    event.preventDefault()
    attempt(() => {
      const input = parseTaskInput({ title })
      const now = new Date().toISOString()
      tasks.push({ id: crypto.randomUUID(), title: input.title, completed: false, tags: [], checklist: [], createdAt: now, updatedAt: now })
      title = ''
    })
  }
  function save(event: SubmitEvent, id: string) {
    event.preventDefault()
    attempt(() => {
      const patch = parseTaskPatch({ title: editTitle })
      tasks = tasks.map(task => task.id === id ? { ...task, ...patch, updatedAt: new Date().toISOString() } : task)
      editing = null
    })
  }
  function toggle(id: string) {
    tasks = tasks.map(task => task.id === id ? { ...task, completed: !task.completed, updatedAt: new Date().toISOString() } : task)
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

<main class="app-shell sveltekit-example">
  <header class="site-header">
    <a class="brand" href="/" aria-label="Build examples home"><span class="brand-mark" aria-hidden="true"><svg viewBox="8 8 84 84"><polygon points="50,10 90,30 50,50 10,30" fill="#FFD500" stroke="#000" stroke-width="4" stroke-linejoin="round"/><polygon points="50,50 90,30 90,70 50,90" fill="#0AB7EF" stroke="#000" stroke-width="4" stroke-linejoin="round"/><polygon points="10,30 50,50 50,90 10,70" fill="#E21C24" stroke="#000" stroke-width="4" stroke-linejoin="round"/></svg></span><span>build.io<span class="brand-divider">/</span>examples</span></a>
    <span class="eyebrow">Independent examples. Ready to run.</span>
  </header>
  <header class="app-header"><div><p class="framework-label"><span class="framework-swatch" aria-hidden="true"></span>SvelteKit / Svelte + static generation</p><h1>SvelteKit task board</h1><p class="muted">A small task board, with the data flow kept visible.</p></div><span class="badge">Browser memory</span></header>
  <div class="stats" aria-label="Task totals">
    <div class="stat"><strong>{tasks.length}</strong><span>Total tasks</span></div>
    <div class="stat"><strong>{tasks.length - completed}</strong><span>Remaining</span></div>
    <div class="stat"><strong>{completed}</strong><span>Completed</span></div>
  </div>
  <section class="panel" aria-label="Add a task">
    <div class="window-bar"><h2>Add a task</h2><span class="window-lines" aria-hidden="true"></span></div>
    <div class="panel-body"><form class="task-form" onsubmit={add}><label>New task<input disabled={!ready} bind:value={title} name="title" placeholder="What will you build next?" required maxlength="160" /></label><button disabled={!ready} type="submit">Add task</button></form></div>
  </section>
  {#if error}<p class="error" role="alert">{error}</p>{/if}
  <section class="panel" aria-label="Tasks">
    <div class="window-bar"><h2>Task board</h2><span class="window-lines" aria-hidden="true"></span></div>
    <div class="panel-body">
      <div class="toolbar">
        <div class="filters" aria-label="Filter tasks">{#each filters as option}<button disabled={!ready} type="button" class="button-secondary" aria-pressed={filter === option} onclick={() => filter = option}>{option.charAt(0).toUpperCase() + option.slice(1)}</button>{/each}</div>
        <button disabled={!ready} type="button" class="button-secondary" onclick={reset}>Reset demo</button>
      </div>
      {#if visible.length}
        <ul class="task-list">
          {#each visible as task (task.id)}
            <li class="task-card">
              {#if editing === task.id}
                <form class="edit-form" onsubmit={event => save(event, task.id)}>
                  <label>Task title<input disabled={!ready} bind:value={editTitle} required maxlength="160" /></label>
                  <div class="actions"><button disabled={!ready} type="submit">Save changes</button><button disabled={!ready} type="button" class="button-secondary" onclick={() => editing = null}>Cancel</button></div>
                </form>
              {:else}
                <div class="task-row">
                  <label class="task-check"><input disabled={!ready} type="checkbox" checked={task.completed} onchange={() => toggle(task.id)} /><span class:task-completed={task.completed}>{task.title}</span></label>
                  <div class="actions"><button disabled={!ready} type="button" class="button-secondary" aria-label={`Edit ${task.title}`} onclick={() => { editing = task.id; editTitle = task.title }}>Edit</button><button disabled={!ready} type="button" class="button-danger" aria-label={`Delete ${task.title}`} onclick={() => remove(task.id)}>Delete</button></div>
                </div>
              {/if}
            </li>
          {/each}
        </ul>
      {:else}<p class="empty-state">No tasks in this view.</p>{/if}
    </div>
  </section>
  <p class="muted footer-note">Everything lives in this tab. Reloading the page restores the sample tasks.</p>
  <footer class="site-footer"><span>Build examples · <a href="/about/">About this example</a></span><span>SvelteKit · Svelte · browser memory</span></footer>
</main>
