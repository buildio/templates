import test from 'node:test'
import assert from 'node:assert/strict'
import { InputError, parseQuery, parseTaskId, parseTaskInput, parseTaskPatch } from '../../app/lib/contracts.ts'

test('task validation trims titles and preserves explicit false completion', () => {
  assert.deepEqual(parseTaskInput({ title: '  Read the guide  ', completed: false }), { title: 'Read the guide', completed: false })
})

test('invalid mutations reject empty, oversized, unknown, and malformed fields', () => {
  for (const input of [{}, { title: ' ' }, { title: 'x'.repeat(161) }, { title: 'ok', extra: true }, { title: 'ok', completed: 1 }]) {
    assert.throws(() => parseTaskInput(input), InputError)
  }
  assert.throws(() => parseTaskPatch({}), InputError)
  assert.throws(() => parseTaskPatch({ tags: Array(11).fill('tag') }), InputError)
  assert.throws(() => parseTaskPatch({ checklist: [{ id: 'same', text: 'one', completed: false }, { id: 'same', text: 'two', completed: false }] }), InputError)
})

test('supported task IDs and bounded normalized cache queries are accepted', () => {
  assert.equal(parseTaskId('00000000-0000-4000-8000-000000000001'), '00000000-0000-4000-8000-000000000001')
  assert.equal(parseTaskId('507f1f77bcf86cd799439011'), '507f1f77bcf86cd799439011')
  assert.throws(() => parseTaskId('../tasks'), InputError)
  assert.equal(parseQuery('  Office  '), 'office')
  assert.throws(() => parseQuery('x'.repeat(121)), InputError)
})

import { createDemoTasks } from '../../app/lib/demo-data.ts'

test('sample state is fresh for each new task board', () => {
  const first = createDemoTasks()
  const second = createDemoTasks()
  first[0]!.title = 'Changed only in this tab'
  first[2]!.checklist[0]!.completed = true
  assert.notEqual(second[0]!.title, first[0]!.title)
  assert.equal(second[2]!.checklist[0]!.completed, false)
})
