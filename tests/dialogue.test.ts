import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { createServer } from 'node:net'
import { test } from 'node:test'
import { initialState, reply } from '../src/story.ts'

test('browser dialogue stays authored with phone model recognition configured', { timeout: 8_000 }, async t => {
  const reserve = createServer()
  reserve.listen(0, '127.0.0.1')
  await once(reserve, 'listening')
  const address = reserve.address()
  assert(address && typeof address !== 'string')
  const { port } = address
  await new Promise<void>((resolve, reject) => reserve.close(error => error ? reject(error) : resolve()))

  const origin = `http://127.0.0.1:${port}`
  const unmistakableModelTopic = 'date'
  const preload = `globalThis.fetch = async () => Response.json({choices:[{message:{content:JSON.stringify({topic:'${unmistakableModelTopic}'})}}]})`
  const server = spawn(process.execPath, ['--import', `data:text/javascript,${encodeURIComponent(preload)}`, 'server/index.ts'], {
    env: { ...process.env, HOST: '127.0.0.1', PORT: String(port), PUBLIC_ORIGIN: origin, PARADOX_DATA: ':memory:',
      OPENAI_API_KEY: 'mock-only', PARADOX_MODEL: 'mock-only' },
    stdio: ['ignore', 'pipe', 'pipe']
  })
  t.after(() => { server.kill() })
  await Promise.race([
    once(server.stdout, 'data'),
    once(server, 'exit').then(([code]) => { throw new Error(`Paradox exited during startup (${code})`) })
  ])

  const session = await fetch(`${origin}/api/session`)
  assert.equal(session.status, 200)
  const cookie = session.headers.get('set-cookie')?.split(';')[0]
  assert(cookie)
  const { story } = await session.json()
  const message = 'Tell me the colour of Wednesday.'
  const authored = reply(initialState(), message)
  assert.notEqual(authored.text, reply(initialState(), 'What date is it there?').text)
  const response = await fetch(`${origin}/api/dialogue`, {
    method: 'POST',
    headers: { Origin: origin, Cookie: cookie, 'Content-Type': 'application/json' },
    body: JSON.stringify({ message, sequence: story.sequence })
  })
  assert.equal(response.status, 200)
  assert.deepEqual(await response.json(), { ...authored, revision: story.revision })
})
