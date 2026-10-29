import { createServer } from 'node:http'
import { createReadStream } from 'node:fs'
import { realpath, stat } from 'node:fs/promises'
import { resolve, relative, isAbsolute, extname, join } from 'node:path'

const args = process.argv.slice(2)
let directory
let fallback = null
for (let index = 0; index < args.length; index++) {
  if (args[index] === '--root') directory = args[++index]
  else if (args[index] === '--fallback') fallback = args[++index]
  else if (args[index] === '--no-fallback') fallback = null
  else throw new Error(`Unknown static server option: ${args[index]}`)
}
if (!directory) throw new Error('Usage: node static-server.mjs --root <build-directory> [--fallback index.html | --no-fallback]')
const root = await realpath(resolve(directory))
const portInput = process.env.PORT ?? '5101'
if (!/^\d+$/.test(portInput) || Number(portInput) < 1 || Number(portInput) > 65535) throw new Error('PORT must be between 1 and 65535.')
const port = Number(portInput)
const mime = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8', '.map': 'application/json' }

function inside(path) {
  const fromRoot = relative(root, path)
  return !fromRoot.startsWith('..') && !isAbsolute(fromRoot)
}

async function fileAt(path) {
  try {
    let candidate = await realpath(path)
    if (!inside(candidate)) return null
    let info = await stat(candidate)
    if (info.isDirectory()) {
      candidate = await realpath(join(candidate, 'index.html'))
      if (!inside(candidate)) return null
      info = await stat(candidate)
    }
    return info.isFile() ? { path: candidate, info } : null
  } catch { return null }
}

const server = createServer(async (request, response) => {
  try {
    if (!['GET', 'HEAD'].includes(request.method ?? '')) {
      response.writeHead(405, { Allow: 'GET, HEAD' }); response.end(); return
    }
    let pathname
    try { pathname = decodeURIComponent(new URL(request.url ?? '/', 'http://localhost').pathname) }
    catch { response.writeHead(400); response.end('Invalid request path.'); return }
    if (pathname === '/healthz' || pathname === '/readyz') {
      response.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
      response.end(request.method === 'HEAD' ? undefined : JSON.stringify({ status: 'ok', mode: 'static' })); return
    }
    const candidate = resolve(root, '.' + pathname)
    if (!inside(candidate)) { response.writeHead(403); response.end(); return }
    let file = await fileAt(candidate)
    const acceptsHtml = (request.headers.accept ?? '').includes('text/html')
    if (!file && fallback && !extname(pathname) && acceptsHtml && !pathname.startsWith('/api/')) file = await fileAt(resolve(root, fallback))
    if (!file) { response.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); response.end(request.method === 'HEAD' ? undefined : 'Not found.'); return }
    response.writeHead(200, {
      'Content-Type': mime[extname(file.path)] ?? 'application/octet-stream',
      'Content-Length': file.info.size,
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': extname(file.path) === '.html' ? 'no-cache' : 'public, max-age=3600',
    })
    if (request.method === 'HEAD') { response.end(); return }
    const stream = createReadStream(file.path)
    stream.once('error', () => response.destroy())
    stream.pipe(response)
  } catch {
    if (!response.headersSent) response.writeHead(500)
    response.end('Unable to serve this request.')
  }
})
server.listen(port, '0.0.0.0', () => console.log(`Serving static output on port ${port}.`))
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => {
  server.close(() => process.exit(0))
  setTimeout(() => process.exit(1), 10_000).unref()
})
