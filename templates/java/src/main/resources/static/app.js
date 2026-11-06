const createForm = document.querySelector('#create-task')
const newTitle = document.querySelector('#new-task')
const list = document.querySelector('#tasks')
const empty = document.querySelector('#empty')
const status = document.querySelector('#status')
const error = document.querySelector('#error')
let tasks = []
let editing = null
let busy = false

async function api(path = '/api/tasks', options = {}) {
  const response = await fetch(path, {
    ...options,
    headers: options.body ? { 'Content-Type': 'application/json' } : {},
  })
  if (response.status === 204) return null
  const result = await response.json()
  if (!response.ok) throw new Error(result.error || `Request failed (${response.status}).`)
  return result
}

function setBusy(value) {
  busy = value
  for (const control of document.querySelectorAll('button, input')) control.disabled = value
  list.setAttribute('aria-busy', String(value))
}

async function perform(action) {
  if (busy) return
  setBusy(true)
  error.textContent = ''
  status.textContent = 'Loading…'
  try {
    if (action) await action()
    tasks = (await api()).tasks
    render()
    status.textContent = `${tasks.length} task${tasks.length === 1 ? '' : 's'}.`
  } catch (cause) {
    error.textContent = cause instanceof Error ? cause.message : 'Unable to reach the server. Try again.'
    status.textContent = 'Could not complete the request.'
    render()
  } finally {
    setBusy(false)
  }
}

function button(text, onClick, accessibleName) {
  const element = document.createElement('button')
  element.type = 'button'
  element.textContent = text
  if (text === 'Delete') element.className = 'button-danger'
  else if (text === 'Cancel') element.className = 'button-secondary'
  if (accessibleName) element.setAttribute('aria-label', accessibleName)
  element.addEventListener('click', onClick)
  return element
}

function render() {
  list.replaceChildren()
  empty.hidden = tasks.length > 0
  for (const task of tasks) {
    const row = document.createElement('li')
    const toggle = document.createElement('input')
    toggle.type = 'checkbox'
    toggle.checked = task.completed
    toggle.setAttribute('aria-label', task.title)
    toggle.addEventListener('change', () => {
      const completed = toggle.checked
      void perform(() => api(`/api/tasks/${encodeURIComponent(task.id)}`, {
        method: 'PATCH', body: JSON.stringify({ completed }),
      }))
    })
    const title = document.createElement('span')
    title.className = task.completed ? 'task-title completed' : 'task-title'
    title.textContent = task.title
    row.append(toggle, title)

    if (editing?.id === task.id) {
      const form = document.createElement('form')
      form.className = 'edit-task'
      const label = document.createElement('label')
      label.htmlFor = `title-${task.id}`
      label.textContent = 'Task title'
      const input = document.createElement('input')
      input.type = 'text'
      input.id = label.htmlFor
      input.value = editing.title
      input.required = true
      input.maxLength = 160
      input.addEventListener('input', () => { editing.title = input.value })
      const save = document.createElement('button')
      save.type = 'submit'
      save.textContent = 'Save changes'
      form.append(label, input, save, button('Cancel', () => { editing = null; render() }))
      form.addEventListener('submit', event => {
        event.preventDefault()
        const title = input.value.trim()
        if (!title) { input.focus(); return }
        void perform(async () => {
          await api(`/api/tasks/${encodeURIComponent(task.id)}`, {
            method: 'PATCH', body: JSON.stringify({ title }),
          })
          editing = null
        })
      })
      row.append(form)
    } else {
      row.append(
        button('Edit', () => {
          editing = { id: task.id, title: task.title }
          render()
          document.getElementById(`title-${task.id}`).focus()
        }, `Edit ${task.title}`),
        button('Delete', () => {
          void perform(() => api(`/api/tasks/${encodeURIComponent(task.id)}`, { method: 'DELETE' }))
        }, `Delete ${task.title}`),
      )
    }
    list.append(row)
  }
  setBusy(busy)
}

createForm.addEventListener('submit', event => {
  event.preventDefault()
  const title = newTitle.value.trim()
  if (!title) { newTitle.focus(); return }
  void perform(async () => {
    await api('/api/tasks', { method: 'POST', body: JSON.stringify({ title }) })
    newTitle.value = ''
  })
})
document.querySelector('#reload').addEventListener('click', () => { void perform() })
void perform()
