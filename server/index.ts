import { createHash, randomBytes } from 'node:crypto'
import { createReadStream, existsSync, statSync } from 'node:fs'
import { createServer } from 'node:http'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { extname, resolve, sep } from 'node:path'
import { parseAction } from '../src/story.ts'
import type { State } from '../src/story.ts'
import { answer, modelEnabled } from './intent.ts'
import { openStore } from './store.ts'
import { createVoice } from './voice.ts'

const dev = process.argv.includes('--dev')
const port = Number(process.env.PORT || 4173)
const publicOrigin = process.env.PUBLIC_ORIGIN ? new URL(process.env.PUBLIC_ORIGIN).origin : null
const store = openStore(process.env.PARADOX_DATA || './data/paradox.sqlite')
const voice = createVoice({ getState: store.read, notifyRoom: () => {}, answer })
const cookieName = 'paradox_room'
const cookiePattern = /^[A-Za-z0-9_-]{43}$/
const actionPattern = /^[0-9a-f-]{36}$/i
const root = resolve('dist')
const touched = new Map<string, number>()
const dialogueRate = new Map<string, { count: number; now: number }>()
const cleanup = () => {
  store.prune()
  const cutoff = Date.now() - 60_000
  for (const [id, stamp] of touched) if (stamp < cutoff) touched.delete(id)
  for (const [id, item] of dialogueRate) if (item.now < cutoff) dialogueRate.delete(id)
}
cleanup()
setInterval(cleanup, 60_000).unref()

const vite = dev ? await (await import('vite')).createServer({ server: { middlewareMode: true }, appType: 'spa' }) : null

function respond(res: ServerResponse, status: number, value: unknown) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff'
  })
  res.end(JSON.stringify(value))
}

function getOrigin(req: IncomingMessage) {
  return publicOrigin ?? `http://${req.headers.host ?? 'localhost'}`
}

function roomFromCookie(req: IncomingMessage) {
  const cookies = req.headers.cookie?.split(';').map(part => part.trim()) ?? []
  const token = cookies.find(part => part.startsWith(`${cookieName}=`))?.slice(cookieName.length + 1)
  return token && cookiePattern.test(token) ? digest(token) : null
}

function digest(value: string) {
  return createHash('sha256').update(value).digest('hex')
}

function startRoom(req: IncomingMessage, res: ServerResponse) {
  const token = randomBytes(32).toString('base64url')
  const id = digest(token)
  const story = store.create(id)
  if (!story) return null
  const secure = getOrigin(req).startsWith('https://') ? '; Secure' : ''
  res.setHeader('Set-Cookie', `${cookieName}=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=172800${secure}`)
  return { id, story }
}

function session(id: string, story: State) {
  return {
    story,
    voice: { available: voice.available, judgeAccess: voice.judgeAccess, ...voice.status(id), from: voice.available ? process.env.TWILIO_FROM : undefined },
    modelEnabled
  }
}

async function readBody(req: IncomingMessage) {
  const chunks: Buffer[] = []
  let bytes = 0
  for await (const piece of req.iterator({ destroyOnReturn: false })) {
    const chunk = Buffer.isBuffer(piece) ? piece : Buffer.from(piece)
    bytes += chunk.length
    if (bytes > 4096) {
      req.resume()
      return null
    }
    chunks.push(chunk)
  }
  try {
    const body: unknown = JSON.parse(Buffer.concat(chunks).toString())
    return body && typeof body === 'object' && !Array.isArray(body) ? body as Record<string, unknown> : null
  } catch {
    return null
  }
}

async function api(req: IncomingMessage, res: ServerResponse, path: string) {
  const id = roomFromCookie(req)
  const story = id ? store.read(id) : null
  if (path === '/api/session' && req.method === 'GET') {
    if (id && story) {
      if (!touched.has(id) || Date.now() - touched.get(id)! > 60_000) {
        touched.set(id, Date.now())
        store.touch(id)
      }
      respond(res, 200, session(id, story))
    } else {
      const room = startRoom(req, res)
      respond(res, room ? 200 : 503, room ? session(room.id, room.story) : { error: 'The station is at capacity. Try again shortly.' })
    }
    return
  }
  if (req.method !== 'POST' || req.headers.origin !== getOrigin(req) || !req.headers['content-type']?.toLowerCase().startsWith('application/json')) {
    respond(res, 403, { error: 'Open the station in this browser to continue.' })
    return
  }
  if (!id || !story) {
    respond(res, 401, { error: 'This shift has expired. Reload to start a new one.' })
    return
  }
  const body = await readBody(req)
  if (!body) {
    respond(res, 400, { error: 'The station could not read that request.' })
    return
  }
  if (path === '/api/restart') {
    const room = startRoom(req, res)
    if (room) voice.stop(id)
    respond(res, room ? 200 : 503, room ? session(room.id, room.story) : { error: 'The station is at capacity.' })
    return
  }
  if (path === '/api/action') {
    const action = parseAction(body.action)
    if (!action || typeof body.id !== 'string' || !actionPattern.test(body.id) || typeof body.revision !== 'number' ||
      !Number.isSafeInteger(body.revision) || body.revision < 0) {
      respond(res, 400, { error: 'The confirmation is incomplete.' })
      return
    }
    const phoneProposal = body.voiceProposal
    const result = store.confirm(id, body.id, body.revision, action, phoneProposal === undefined ? undefined : () => {
      const call = voice.status(id)
      return call.state === 'connected' && call.proposalId === phoneProposal && Boolean(call.proposalId) &&
        call.proposal?.kind === action.kind && call.proposal.value === action.value
    })
    if (result.kind === 'missing') {
      respond(res, 401, { error: 'This shift has expired.' })
    } else if (result.kind === 'ok') {
      if (result.changed && !result.duplicate) voice.onState(id)
      respond(res, 200, { session: session(id, result.story), changed: result.changed, duplicate: result.duplicate })
    } else {
      const message = {
        stale: 'The shift changed. Review the updated settings before confirming again.',
        sealed: 'This shift is already sealed.',
        conflict: 'That confirmation was already used.',
        full: 'The ledger is full. You can still seal the shift.',
        withdrawn: 'Evelyn withdrew that suggestion. Review the setting again on the desk.'
      }[result.kind]
      respond(res, 409, { error: message, session: session(id, result.story) })
    }
    return
  }
  if (path === '/api/dialogue') {
    const current = store.read(id)
    if (!current || current.ending || current.sequence !== body.sequence) {
      respond(res, 409, { error: 'The shift changed. Ask Evelyn again from the current revision.', session: current ? session(id, current) : undefined })
      return
    }
    if (typeof body.message !== 'string' || !body.message.trim() || body.message.length > 400) {
      respond(res, 400, { error: 'Keep the message under 400 characters.' })
      return
    }
    const now = Date.now()
    const limit = dialogueRate.get(id)
    const next = limit && now - limit.now < 60_000 ? { ...limit, count: limit.count + 1 } : { count: 1, now }
    if (next.count > 30) {
      respond(res, 429, { error: 'The line is busy. Give it a moment.' })
      return
    }
    dialogueRate.set(id, next)
    const result = await answer(current, body.message.trim())
    const latest = store.read(id)
    if (!latest || latest.sequence !== current.sequence) {
      respond(res, 409, { error: 'The shift changed while Evelyn was replying.', session: latest ? session(id, latest) : undefined })
      return
    }
    respond(res, 200, { ...result, revision: latest.revision })
    return
  }
  if (path === '/api/call') {
    if (!voice.available || story.ending || body.consent !== true || typeof body.to !== 'string') {
      respond(res, 400, { error: 'An open shift and permission to ring your phone are required.' })
      return
    }
    try {
      await voice.start(id, body.to.trim(), typeof body.judgeCode === 'string' ? body.judgeCode : undefined)
      respond(res, 200, session(id, store.read(id) ?? story))
    } catch {
      respond(res, 409, { error: 'This station could not ring that number. Check the number and call status, or play with text.' })
    }
    return
  }
  if (path === '/api/call/stop') {
    voice.stop(id)
    respond(res, 200, session(id, store.read(id) ?? story))
    return
  }
  respond(res, 404, { error: 'The station could not find that page.' })
}

const types: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp',
  '.woff2': 'font/woff2', '.woff': 'font/woff', '.svg': 'image/svg+xml', '.ico': 'image/x-icon'
}

function serve(req: IncomingMessage, res: ServerResponse, url: URL) {
  if (vite) {
    vite.middlewares(req, res)
    return
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    respond(res, 405, { error: 'This page is read-only.' })
    return
  }
  const path = url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname).replace(/^\/+/, '')
  const target = resolve(root, path)
  if (!target.startsWith(root + sep) || !existsSync(target) || !statSync(target).isFile()) {
    respond(res, 404, { error: 'Page not found.' })
    return
  }
  res.writeHead(200, {
    'Content-Type': types[extname(target)] ?? 'application/octet-stream',
    'Cache-Control': path.startsWith('assets/') ? 'public, max-age=31536000, immutable' : 'no-cache',
    'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
    'Referrer-Policy': 'same-origin',
    'X-Content-Type-Options': 'nosniff'
  })
  if (req.method === 'HEAD') res.end()
  else createReadStream(target).pipe(res)
}

const server = createServer((req, res) => {
  void (async () => {
    const url = new URL(req.url ?? '/', 'http://localhost')
    if (await voice.http(req, res, url)) return
    if (url.pathname.startsWith('/api/')) await api(req, res, url.pathname)
    else serve(req, res, url)
  })().catch(() => {
    if (!res.headersSent) respond(res, 500, { error: 'Station connection interrupted.' })
    else res.end()
  })
})
server.on('upgrade', (req, socket, head) => {
  try {
    const url = new URL(req.url ?? '/', 'http://localhost')
    if (!voice.upgrade(req, socket, head, url)) socket.destroy()
  } catch {
    socket.destroy()
  }
})
server.requestTimeout = 15_000
server.listen(port, process.env.HOST || '127.0.0.1', () => console.log(`Paradox is listening on port ${port}.`))
