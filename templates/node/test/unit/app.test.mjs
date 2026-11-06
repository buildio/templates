import { test } from 'node:test'
import assert from 'node:assert/strict'
import { request as httpRequest } from 'node:http'
import { createApp, TaskStore } from '../../server.mjs'
async function withApp(fn, options = {}) {
  const app = createApp(options)
  await new Promise(resolve => app.listen(0, '127.0.0.1', resolve))
  const base = `http://127.0.0.1:${app.address().port}`
  try { await fn(base) } finally { await new Promise(resolve => app.close(resolve)) }
}
const request = async (base, path, method = 'GET', value, headers = {}) => fetch(base + path, { method, headers: { ...(value === undefined ? {} : { 'Content-Type': 'application/json' }), ...headers }, body: value === undefined ? undefined : typeof value === 'string' ? value : JSON.stringify(value) })

test('read routes, HEAD, assets and private/unknown paths', () => withApp(async base => {
  for (const path of ['/', '/app.js', '/style.css', '/api/tasks', '/healthz', '/readyz']) {
    const response = await request(base, path)
    assert.equal(response.status, 200)
    assert.equal(response.headers.get('X-Content-Type-Options'), 'nosniff')
    const head = await request(base, path, 'HEAD'); assert.equal(head.status, 200); assert.equal(await head.text(), '')
  }
  assert.equal((await (await request(base, '/healthz')).json()).status, 'ok')
  assert.equal((await (await request(base, '/readyz')).json()).status, 'ready')
  for (const path of ['/missing', '/assets/missing.js', '/server.mjs', '/package.json', '/.env', '/%2e%2e/server.mjs']) assert.equal((await request(base, path)).status, 404)
  assert.equal((await request(base, '/healthz', 'POST', {})).status, 405)
}))
test('CRUD persists metadata and defensive copies, deletes only selected ID', () => withApp(async base => {
  const seed = (await (await request(base, '/api/tasks')).json()).tasks
  let response = await request(base, '/api/tasks', 'POST', { title: '  API test  ', tags: ['a', ' a '], checklist: [{ id: 'item-1', text: ' Check ', completed: false }] })
  assert.equal(response.status, 201); const created = (await response.json()).task
  assert.equal(created.title, 'API test'); assert.deepEqual(created.tags, ['a']); assert.equal(created.checklist[0].text, 'Check')
  const path = '/api/tasks/' + created.id
  response = await request(base, path, 'PATCH', { title: 'Edited', completed: true }); assert.equal(response.status, 200)
  const updated = (await response.json()).task
  assert.equal(updated.createdAt, created.createdAt); assert.deepEqual(updated.checklist, created.checklist); assert.deepEqual(updated.tags, created.tags); assert.equal(updated.completed, true)
  const fresh = (await (await request(base, '/api/tasks')).json()).tasks.find(task => task.id === created.id); assert.deepEqual(fresh, updated)
  response = await request(base, path, 'DELETE'); assert.equal(response.status, 204); assert.equal(await response.text(), '')
  assert.equal((await request(base, path, 'DELETE')).status, 404)
  assert.deepEqual((await (await request(base, '/api/tasks')).json()).tasks, seed)
  const store = new TaskStore(); const copy = store.list(); copy[0].title = 'mutated'; assert.notEqual(store.list()[0].title, 'mutated')
}))
test('validation rejects malformed JSON, Unicode, fields, limits and wrong types without mutation', () => withApp(async base => {
  const initial = (await (await request(base, '/api/tasks')).json()).tasks
  const invalid = ['null', '[]', '{}', '{', '{"title":"x"} {}', '{"title":"\\ud800"}', '{"title":NaN}', { completed: true }, { title: '' }, { title: 'x'.repeat(161) }, { title: 1 }, { title: 'x', completed: 1 }, { title: 'x', extra: 1 }, { title: 'x', tags: [''] }, { title: 'x', tags: new Array(11).fill('a') }, { title: 'x', checklist: [{ id: 'a', text: 'b', completed: 1 }] }, { title: 'x', checklist: [{ id: 'a', text: 'b', completed: true }, { id: 'a', text: 'c', completed: false }] }]
  for (const value of invalid) assert.equal((await request(base, '/api/tasks', 'POST', value)).status, 400, JSON.stringify(value))
  assert.equal((await fetch(base + '/api/tasks', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: Buffer.from([255]) })).status, 400)
  assert.equal((await request(base, '/api/tasks', 'POST', ' '.repeat(65537))).status, 413)
  assert.equal((await request(base, '/api/tasks', 'POST', '{}', { 'Content-Type': 'text/plain' })).status, 415)
  assert.equal((await request(base, '/api/tasks/invalid', 'DELETE')).status, 400)
  assert.deepEqual((await (await request(base, '/api/tasks')).json()).tasks, initial)
}))
test('streamed oversized requests receive 413 without resetting the connection', () => withApp(async base => {
  const status = await new Promise((resolve, reject) => {
    const req = httpRequest(base + '/api/tasks', { method: 'POST', headers: { 'Content-Type': 'application/json', 'Transfer-Encoding': 'chunked' } }, res => { res.resume(); resolve(res.statusCode) })
    req.on('error', reject); req.write(' '.repeat(33000)); req.end(' '.repeat(33000))
  })
  assert.equal(status, 413)
}))
test('same-origin browser writes pass and cross-origin writes fail for every method', () => withApp(async base => {
  const id = '76135c37-6071-4a23-a467-62efa9acd201'
  for (const method of ['POST', 'PATCH', 'DELETE']) {
    const path = method === 'POST' ? '/api/tasks' : '/api/tasks/' + id
    assert.equal((await request(base, path, method, method === 'DELETE' ? undefined : { title: 'blocked' }, { Origin: 'https://elsewhere.example' })).status, 403)
    assert.equal((await request(base, path, method, method === 'DELETE' ? undefined : { title: 'blocked' }, { 'Sec-Fetch-Site': 'cross-site' })).status, 403)
  }
  const response = await request(base, '/api/tasks', 'POST', { title: 'same origin' }, { Origin: base, 'Content-Type': 'application/vnd.example+json' }); assert.equal(response.status, 201)
  const created = (await response.json()).task; assert.equal((await request(base, '/api/tasks/' + created.id, 'DELETE')).status, 204)
}))
test('configured public HTTPS origin works behind a proxy; invalid config fails closed', async () => {
  await withApp(async base => {
    const response = await request(base, '/api/tasks', 'POST', { title: 'proxy' }, { Origin: 'https://app.example:443' }); assert.equal(response.status, 201)
    assert.equal((await request(base, '/api/tasks', 'POST', { title: 'local blocked' }, { Origin: base })).status, 403)
  }, { publicOrigin: 'https://app.example' })
  await withApp(async base => assert.equal((await request(base, '/api/tasks', 'POST', { title: 'invalid config' }, { Origin: base })).status, 503), { publicOrigin: 'https://app.example/path' })
})
