<script setup lang="ts">
import { ref } from 'vue'
import type { Task, TaskPatch } from '../lib/contracts'

const props = defineProps<{ task: Task; update: (id: string, patch: TaskPatch) => boolean }>()
const emit = defineEmits<{ remove: [id: string] }>()
const editing = ref(false)
const title = ref('')

function edit() {
  title.value = props.task.title
  editing.value = true
}

function save() {
  if (props.update(props.task.id, { title: title.value })) editing.value = false
}
</script>

<template>
  <li class="task-card">
    <form v-if="editing" class="edit-form" @submit.prevent="save">
      <label>Task title<input v-model="title" maxlength="160" required /></label>
      <div class="actions">
        <button type="submit">Save changes</button>
        <button type="button" class="button-secondary" @click="editing = false">Cancel</button>
      </div>
    </form>
    <div v-else class="task-row">
      <label class="task-check">
        <input type="checkbox" :checked="task.completed" @change="update(task.id, { completed: ($event.target as HTMLInputElement).checked })" />
        <span :class="{ 'task-completed': task.completed }">{{ task.title }}</span>
      </label>
      <div class="actions">
        <button type="button" class="button-secondary" :aria-label="`Edit ${task.title}`" @click="edit">Edit</button>
        <button type="button" class="button-danger" :aria-label="`Delete ${task.title}`" @click="emit('remove', task.id)">Delete</button>
      </div>
    </div>
  </li>
</template>
