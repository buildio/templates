import { createServer as httpServer } from 'node:http'
import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'

const MAX_BODY_BYTES = 65_536
const UUID = /^[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12}$/i
class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status }
}
const fail = (status, message) => { throw new HttpError(status, message) }
export class TaskStore {
  constructor() {
    const now = new Date().toISOString()
    this.tasks = [
      { id: '76135c37-6071-4a23-a467-62efa9acd201', title: 'Run the Node.js example', completed: false, tags: ['node'], checklist: [], createdAt: now, updatedAt: now },
      { id: '76135c37-6071-4a23-a467-62efa9acd202', title: 'Inspect the task API', completed: true, tags: [], checklist: [], createdAt: now, updatedAt: now },
    ]
  }
  list() { return structuredClone(this.tasks) }
  create(value) {
    const now = new Date().toISOString()
    const task = { id: randomUUID(), completed: false, tags: [], checklist: [], createdAt: now, updatedAt: now, ...structuredClone(value) }
    this.tasks.unshift(task); return structuredClone(task)
  }
  update(id, value) {
    const task = this.tasks.find(item => item.id === id)
    if (!task) fail(404, 'Task not found.')
    Object.assign(task, structuredClone(value), { updatedAt: new Date().toISOString() })
    return structuredClone(task)
  }
  remove(id) {
    const index = this.tasks.findIndex(item => item.id === id)
    if (index === -1) fail(404, 'Task not found.')
    this.tasks.splice(index, 1)
  }
}
function text(value, label, limit) {
  if (typeof value !== 'string' || !value.isWellFormed()) fail(400, `${label} must contain valid Unicode text.`)
  const result = value.trim()
  if (!result || [...result].length > limit) fail(400, `${label} must contain 1–${limit} characters.`)
  return result
}
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value)
function input(value, create) {
  const allowed = ['title', 'completed', 'tags', 'checklist']
  if (!object(value) || !Object.keys(value).length) fail(400, 'Expected a nonempty JSON object.')
  if (Object.keys(value).some(key => !allowed.includes(key))) fail(400, 'Unknown task field.')
  if (create && !Object.hasOwn(value, 'title')) fail(400, 'Title is required.')
  const result = {}
  if (Object.hasOwn(value, 'title')) result.title = text(value.title, 'Title', 160)
  if (Object.hasOwn(value, 'completed')) {
    if (typeof value.completed !== 'boolean') fail(400, 'Completed must be a boolean.')
    result.completed = value.completed
  }
  if (Object.hasOwn(value, 'tags')) {
    if (!Array.isArray(value.tags) || value.tags.length > 10) fail(400, 'Provide at most 10 tags.')
    result.tags = [...new Set(value.tags.map(tag => text(tag, 'Tag', 32)))]
  }
  if (Object.hasOwn(value, 'checklist')) {
    if (!Array.isArray(value.checklist) || value.checklist.length > 20) fail(400, 'Provide at most 20 checklist items.')
    result.checklist = value.checklist.map(item => {
      if (!object(item) || Object.keys(item).length !== 3 || Object.keys(item).some(key => !['id', 'text', 'completed'].includes(key)) || typeof item.completed !== 'boolean') fail(400, 'Invalid checklist item.')
      return { id: text(item.id, 'Checklist ID', 80), text: text(item.text, 'Checklist text', 160), completed: item.completed }
    })
    if (new Set(result.checklist.map(item => item.id)).size !== result.checklist.length) fail(400, 'Checklist IDs must be unique.')
  }
  return result
}
function origin(value) {
  const url = new URL(value)
  if (!['http:', 'https:'].includes(url.protocol) || !url.hostname || url.username || url.password || url.pathname !== '/' || url.search || url.hash) throw new Error('Invalid origin')
  return url.origin
}
function assertOrigin(req, publicOrigin) {
  if (req.headers['sec-fetch-site'] === 'cross-site') fail(403, 'Cross-origin writes are not allowed.')
  if (req.headers.origin === undefined) return
  let expected
  try { expected = origin(publicOrigin ?? `http://${req.headers.host}`) }
  catch { fail(503, 'Check the PUBLIC_ORIGIN server configuration.') }
  try { if (origin(req.headers.origin) !== expected) throw new Error('Origin mismatch') }
  catch { fail(403, 'Cross-origin writes are not allowed.') }
}
async function readJson(req) {
  const type = (req.headers['content-type'] ?? '').split(';', 1)[0].trim().toLowerCase()
  if (!/^application\/(?:json|[a-z0-9!#$&^_.+-]+\+json)$/.test(type)) { req.resume(); fail(415, 'Send an application/json request body.') }
  if (Number(req.headers['content-length']) > MAX_BODY_BYTES) { req.resume(); fail(413, 'Request body exceeds 64 KiB.') }
  const raw = await new Promise((resolve, reject) => {
    const chunks = []; let size = 0; let over = false
    req.on('data', chunk => {
      if (over) return
      size += chunk.length
      if (size > MAX_BODY_BYTES) { over = true; chunks.length = 0; reject(new HttpError(413, 'Request body exceeds 64 KiB.')); return }
      chunks.push(chunk)
    })
    req.once('end', () => { if (!over) resolve(Buffer.concat(chunks)) })
    req.once('error', reject)
    req.once('aborted', () => reject(new HttpError(400, 'Incomplete request body.')))
  })
  try { return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(raw)) }
  catch { fail(400, 'The body must contain valid UTF-8 JSON.') }
}
const files = new Map([
  ['/', ['index.html', 'text/html; charset=utf-8']],
  ['/app.js', ['app.js', 'text/javascript; charset=utf-8']],
  ['/style.css', ['style.css', 'text/css; charset=utf-8']],
])
export function createApp({ store = new TaskStore(), publicOrigin = process.env.PUBLIC_ORIGIN } = {}) {
  return httpServer({ requestTimeout: 30_000, headersTimeout: 15_000 }, async (req, res) => {
    const send = (status, body, type = 'application/json; charset=utf-8') => {
      if (res.destroyed || res.writableEnded) return
      const bytes = Buffer.isBuffer(body) ? body : Buffer.from(typeof body === 'string' ? body : JSON.stringify(body))
      res.writeHead(status, { 'Content-Type': type, 'Content-Length': bytes.length, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' })
      res.end(req.method === 'HEAD' || status === 204 ? undefined : bytes)
    }
    try {
      const path = new URL(req.url, 'http://localhost').pathname
      const read = req.method === 'GET' || req.method === 'HEAD'
      if (files.has(path)) {
        if (!read) fail(405, 'Method not allowed.')
        const [name, type] = files.get(path)
        return send(200, await readFile(new URL(`./public/${name}`, import.meta.url)), type)
      }
      if (path === '/healthz' || path === '/readyz') {
        if (!read) fail(405, 'Method not allowed.')
        return send(200, { status: path === '/healthz' ? 'ok' : 'ready', example: 'node', mode: 'server-memory' })
      }
      if (path === '/api/tasks') {
        if (read) return send(200, { tasks: store.list() })
        if (req.method !== 'POST') fail(405, 'Method not allowed.')
        assertOrigin(req, publicOrigin)
        return send(201, { task: store.create(input(await readJson(req), true)) })
      }
      const match = /^\/api\/tasks\/([^/]+)$/.exec(path)
      if (match) {
        if (!['PATCH', 'DELETE'].includes(req.method)) fail(405, 'Method not allowed.')
        assertOrigin(req, publicOrigin)
        if (!UUID.test(match[1])) fail(400, 'Invalid task ID.')
        if (req.method === 'DELETE') { store.remove(match[1]); return send(204, '') }
        return send(200, { task: store.update(match[1], input(await readJson(req), false)) })
      }
      fail(404, 'Route not found.')
    } catch (error) {
      req.resume()
      send(error instanceof HttpError ? error.status : 503, { error: error instanceof HttpError ? error.message : 'Service unavailable. Check the server configuration.' })
    }
  })
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = Number(process.env.PORT ?? 5180)
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('PORT must be an integer between 1 and 65535.')
  const app = createApp()
  app.listen(port, process.env.HOST ?? '0.0.0.0', () => console.log(`Node.js task board listening on port ${port}`))
  for (const signal of ['SIGTERM', 'SIGINT']) process.once(signal, () => {
    app.close(() => process.exit(0))
    setTimeout(() => { app.closeAllConnections(); process.exit(0) }, 10_000).unref()
  })
}
