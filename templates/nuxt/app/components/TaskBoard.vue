<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { parseTaskInput, parseTaskPatch } from '../lib/contracts'
import { createDemoTasks } from '../lib/demo-data'

const ready = ref(false)
onMounted(() => { ready.value = true })

const tasks = ref(createDemoTasks())
const title = ref('')
const editing = ref<string | null>(null)
const editTitle = ref('')
const filter = ref<'all' | 'active' | 'completed'>('all')
const error = ref('')
const completed = computed(() => tasks.value.filter(task => task.completed).length)
const visible = computed(() => tasks.value.filter(task => filter.value === 'all' || (filter.value === 'completed' ? task.completed : !task.completed)))
const filters = ['all', 'active', 'completed'] as const

function attempt(operation: () => void) {
  error.value = ''
  try { operation() } catch (cause) { error.value = cause instanceof Error ? cause.message : 'The operation could not be completed.' }
}
function add() {
  attempt(() => {
    const input = parseTaskInput({ title: title.value })
    const now = new Date().toISOString()
    tasks.value.push({ id: crypto.randomUUID(), title: input.title, completed: false, tags: [], checklist: [], createdAt: now, updatedAt: now })
    title.value = ''
  })
}
function save(id: string) {
  attempt(() => {
    const patch = parseTaskPatch({ title: editTitle.value })
    tasks.value = tasks.value.map(task => task.id === id ? { ...task, ...patch, updatedAt: new Date().toISOString() } : task)
    editing.value = null
  })
}
function toggle(id: string) {
  tasks.value = tasks.value.map(task => task.id === id ? { ...task, completed: !task.completed, updatedAt: new Date().toISOString() } : task)
}
function reset() {
  tasks.value = createDemoTasks()
  editing.value = null
  error.value = ''
}
</script>

<template>
  <main class="app-shell nuxt-example">
    <header class="site-header"><a class="brand" href="/" aria-label="Build examples home"><span class="brand-mark" aria-hidden="true"><svg viewBox="8 8 84 84"><polygon points="50,10 90,30 50,50 10,30" fill="#FFD500" stroke="#000" stroke-width="4" stroke-linejoin="round"/><polygon points="50,50 90,30 90,70 50,90" fill="#0AB7EF" stroke="#000" stroke-width="4" stroke-linejoin="round"/><polygon points="10,30 50,50 50,90 10,70" fill="#E21C24" stroke="#000" stroke-width="4" stroke-linejoin="round"/></svg></span><span>build.io<span class="brand-divider">/</span>examples</span></a><span class="eyebrow">Independent examples. Ready to run.</span></header>
    <header class="app-header"><div><p class="framework-label"><span class="framework-swatch" aria-hidden="true" />Nuxt / Vue + static generation</p><h1>Nuxt task board</h1><p class="muted">A small task board, with the data flow kept visible.</p></div><span class="badge">Browser memory</span></header>
    <div class="stats" aria-label="Task totals"><div class="stat"><strong>{{ tasks.length }}</strong><span>Total tasks</span></div><div class="stat"><strong>{{ tasks.length - completed }}</strong><span>Remaining</span></div><div class="stat"><strong>{{ completed }}</strong><span>Completed</span></div></div>
    <section class="panel" aria-label="Add a task"><div class="window-bar"><h2>Add a task</h2><span class="window-lines" aria-hidden="true" /></div><div class="panel-body"><form class="task-form" @submit.prevent="add"><label>New task<input :disabled="!ready" v-model="title" name="title" placeholder="What will you build next?" required maxlength="160" /></label><button :disabled="!ready" type="submit">Add task</button></form></div></section>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
    <section class="panel" aria-label="Tasks"><div class="window-bar"><h2>Task board</h2><span class="window-lines" aria-hidden="true" /></div><div class="panel-body">
      <div class="toolbar"><div class="filters" aria-label="Filter tasks"><button :disabled="!ready" v-for="option in filters" :key="option" type="button" class="button-secondary" :aria-pressed="filter === option" @click="filter = option">{{ option.charAt(0).toUpperCase() + option.slice(1) }}</button></div><button :disabled="!ready" type="button" class="button-secondary" @click="reset">Reset demo</button></div>
      <ul v-if="visible.length" class="task-list"><li v-for="task in visible" :key="task.id" class="task-card">
        <form v-if="editing === task.id" class="edit-form" @submit.prevent="save(task.id)"><label>Task title<input :disabled="!ready" v-model="editTitle" required maxlength="160" /></label><div class="actions"><button :disabled="!ready" type="submit">Save changes</button><button :disabled="!ready" type="button" class="button-secondary" @click="editing = null">Cancel</button></div></form>
        <div v-else class="task-row"><label class="task-check"><input :disabled="!ready" type="checkbox" :checked="task.completed" @change="toggle(task.id)" /><span :class="{ 'task-completed': task.completed }">{{ task.title }}</span></label><div class="actions"><button :disabled="!ready" type="button" class="button-secondary" :aria-label="`Edit ${task.title}`" @click="editing = task.id; editTitle = task.title">Edit</button><button :disabled="!ready" type="button" class="button-danger" :aria-label="`Delete ${task.title}`" @click="tasks = tasks.filter(item => item.id !== task.id)">Delete</button></div></div>
      </li></ul>
      <p v-else class="empty-state">No tasks in this view.</p>
    </div></section>
    <p class="muted footer-note">Everything lives in this tab. Reloading the page restores the sample tasks.</p>
    <footer class="site-footer"><span>Build examples · <NuxtLink to="/about">About this example</NuxtLink></span><span>Nuxt · Vue · browser memory</span></footer>
  </main>
</template>
