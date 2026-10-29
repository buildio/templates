import test from 'node:test'
import assert from 'node:assert/strict'
import { InputError, parseTaskInput, parseTaskPatch } from '../../src/lib/contracts.ts'
import { createDemoTasks } from '../../src/lib/demo-data.ts'

test('task validation trims a title and preserves false completion', () => {
  assert.deepEqual(parseTaskInput({ title: '  Read the guide  ', completed: false }), { title: 'Read the guide', completed: false })
})

test('invalid task changes reject empty titles, unknown fields, and invalid completion', () => {
  for (const value of [{}, { title: ' ' }, { title: 'x'.repeat(161) }, { title: 'ok', extra: true }, { title: 'ok', completed: 1 }]) {
    assert.throws(() => parseTaskInput(value), InputError)
  }
  assert.throws(() => parseTaskPatch({}), InputError)
})

test('reset fixtures are fresh copies so edits do not survive a reset', () => {
  const original = createDemoTasks()
  const edited = createDemoTasks()
  edited[0]!.title = 'Edited'
  edited[0]!.tags.push('changed')
  edited[2]!.checklist[0]!.completed = true
  assert.deepEqual(createDemoTasks(), original)
  assert.notDeepEqual(edited, original)
})
