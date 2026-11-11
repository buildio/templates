<script setup lang="ts">
import { computed, ref } from 'vue'
import type { TaskPatch } from '../lib/contracts'
import { parseTaskInput, parseTaskPatch } from '../lib/contracts'
import { createDemoTasks } from '../lib/demo-data'
import TaskRow from './TaskRow.vue'

const tasks = ref(createDemoTasks())
const title = ref('')
const filter = ref<'all' | 'active' | 'completed'>('all')
const filters = ['all', 'active', 'completed'] as const
const error = ref('')
const generation = ref(0)
const completed = computed(() => tasks.value.filter(task => task.completed).length)
const visible = computed(() => tasks.value.filter(task => filter.value === 'all' || (filter.value === 'completed' ? task.completed : !task.completed)))

function operate(operation: () => void): boolean {
  error.value = ''
  try {
    operation()
    return true
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : 'The operation could not be completed.'
    return false
  }
}

function add() {
  if (operate(() => {
    const input = parseTaskInput({ title: title.value })
    const now = new Date().toISOString()
    tasks.value.push({ id: crypto.randomUUID(), title: input.title, completed: false, tags: [], checklist: [], createdAt: now, updatedAt: now })
  })) title.value = ''
}

function update(id: string, value: TaskPatch): boolean {
  return operate(() => {
    const patch = parseTaskPatch(value)
    tasks.value = tasks.value.map(task => task.id === id ? { ...task, ...patch, updatedAt: new Date().toISOString() } : task)
  })
}

function remove(id: string) {
  tasks.value = tasks.value.filter(task => task.id !== id)
  error.value = ''
}

function reset() {
  tasks.value = createDemoTasks()
  generation.value++
  error.value = ''
}
</script>

<template>
  <main class="app-shell vue-example">
    <header class="site-header">
      <a class="brand" href="/" aria-label="Build examples home"><span class="brand-mark" aria-hidden="true"><svg viewBox="8 8 84 84" aria-hidden="true"><polygon points="50,10 90,30 50,50 10,30" fill="#FFD500" stroke="#000" stroke-width="4" stroke-linejoin="round"/><polygon points="50,50 90,30 90,70 50,90" fill="#0AB7EF" stroke="#000" stroke-width="4" stroke-linejoin="round"/><polygon points="10,30 50,50 50,90 10,70" fill="#E21C24" stroke="#000" stroke-width="4" stroke-linejoin="round"/></svg></span><span>build.io<span class="brand-divider">/</span>examples</span></a>
      <span class="eyebrow">Independent examples. Ready to run.</span>
    </header>
    <header class="app-header">
      <div><p class="framework-label"><span class="framework-swatch" aria-hidden="true" />Vue / Composition API</p><h1>Vue task board</h1><p class="muted">A reactive task board powered by Vue refs and computed state. Reload to restore the sample tasks.</p></div>
      <span class="badge">Browser memory</span>
    </header>
    <div class="stats" aria-label="Task totals">
      <div class="stat"><strong>{{ tasks.length }}</strong><span>Total tasks</span></div>
      <div class="stat"><strong>{{ tasks.length - completed }}</strong><span>Remaining</span></div>
      <div class="stat"><strong>{{ completed }}</strong><span>Completed</span></div>
    </div>
    <section class="panel" aria-label="Add a task">
      <div class="window-bar"><h2>Add a task</h2><span class="window-lines" aria-hidden="true" /></div>
      <div class="panel-body"><form class="task-form" @submit.prevent="add">
        <label>New task<input v-model="title" name="title" placeholder="What will you build next?" required maxlength="160" /></label>
        <button type="submit">Add task</button>
      </form></div>
    </section>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
    <section class="panel" aria-label="Tasks">
      <div class="window-bar"><h2>Task board</h2><span class="window-lines" aria-hidden="true" /></div>
      <div class="panel-body">
        <div class="toolbar">
          <div class="filters" aria-label="Filter tasks"><button v-for="option in filters" :key="option" type="button" class="button-secondary" :aria-pressed="filter === option" @click="filter = option">{{ option[0].toUpperCase() + option.slice(1) }}</button></div>
          <button type="button" class="button-secondary" @click="reset">Reset demo</button>
        </div>
        <ul class="task-list">
          <TaskRow v-for="task in visible" :key="`${generation}:${task.id}`" :task="task" :update="update" @remove="remove" />
          <li v-if="visible.length === 0" class="empty-state">No tasks in this view.</li>
        </ul>
      </div>
    </section>
    <p class="muted footer-note">Everything lives in this tab. Reloading the page restores the sample tasks.</p>
    <footer class="site-footer"><span>Build examples</span><span>Vue · Vite · browser memory</span></footer>
  </main>
</template>
