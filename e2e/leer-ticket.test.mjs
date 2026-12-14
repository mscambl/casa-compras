// Prueba la función «leer-ticket» tal como la llama la app, con una API de Claude simulada.
// Necesita Deno (variable DENO o `deno` en el PATH). Ejecutar: node --test e2e/leer-ticket.test.mjs
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const FN = fileURLToPath(new URL('../supabase/functions/leer-ticket/index.ts', import.meta.url))
const DENO = process.env.DENO ?? 'deno'
// Sin credenciales de Anthropic del entorno: la función solo ve las de la prueba.
const cleanEnv = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('ANTHROPIC_')))

let api, apiUrl, reply = () => ({ status: 500, body: {} })
const seen = []
const servers = []

const message = (text, stop_reason = 'end_turn') => ({
  id: 'msg_1', type: 'message', role: 'assistant', model: 'claude-opus-5-5', stop_reason, stop_sequence: null,
  content: text == null ? [] : [{ type: 'text', text }], usage: { input_tokens: 10, output_tokens: 5 },
})

before(async () => {
  api = http.createServer((req, res) => {
    let body = ''
    req.on('data', (c) => (body += c))
    req.on('end', () => {
      seen.push({ url: req.url, headers: req.headers, body: JSON.parse(body) })
      const r = reply()
      res.writeHead(r.status, { 'content-type': 'application/json' }).end(JSON.stringify(r.body))
    })
  })
  await new Promise((r) => api.listen(0, '127.0.0.1', r))
  apiUrl = `http://127.0.0.1:${api.address().port}`
})

after(() => { api.close(); for (const s of servers) s.kill() })

async function freePort() {
  const s = http.createServer()
  await new Promise((r) => s.listen(0, '127.0.0.1', r))
  const { port } = s.address()
  await new Promise((r) => s.close(r))
  return port
}

async function startFunction(env) {
  // Una función cada vez, en un puerto libre (DENO_SERVE_ADDRESS cambia el de Deno.serve).
  for (const s of servers.splice(0)) { s.kill(); await new Promise((r) => (s.exitCode != null ? r() : s.once('exit', r))) }
  const p = spawn(DENO, ['run', '--allow-net', '--allow-env', '--allow-read', FN], {
    env: { ...cleanEnv, DENO_SERVE_ADDRESS: `tcp:127.0.0.1:${await freePort()}`, ANTHROPIC_BASE_URL: apiUrl, ANTHROPIC_API_KEY: '', ...env },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  servers.push(p)
  let log = ''
  await new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('la función no arrancó:\n' + log)), 120_000)
    const on = (d) => { log += d; if (/Listening on/i.test(log)) { clearTimeout(t); resolve() } }
    p.stdout.on('data', on); p.stderr.on('data', on)
    p.once('exit', (c) => reject(new Error(`deno salió con ${c}:\n${log}`)))
  })
  const url = log.match(/Listening on (https?:\/\/[^\s]+)/i)[1].replace('0.0.0.0', '127.0.0.1').replace('localhost', '127.0.0.1')
  return (body) => fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
}

const photo = { image: Buffer.from('foto').toString('base64'), media_type: 'image/jpeg', products: [{ id: 'p1', name: 'Leche semidesnatada' }], stores: [{ id: 's1', name: 'Mercadona' }] }

test('sin clave configurada avisa de que falta', async () => {
  const call = await startFunction({})
  const r = await call(photo)
  assert.equal(r.status, 503)
  assert.equal((await r.json()).error, 'sin_clave')
})

test('con clave', async (t) => {
  const call = await startFunction({ ANTHROPIC_API_KEY: 'clave-de-prueba' })

  await t.test('rechaza una petición sin imagen sin llamar a la API', async () => {
    const before = seen.length
    const r = await call({ ...photo, image: '' })
    assert.equal(r.status, 400)
    assert.equal(seen.length, before)
  })

  await t.test('devuelve el ticket leído y manda foto, tiendas y productos', async () => {
    const ticket = { store_id: 's1', date: '2026-12-13', total: 0.95, lines: [{ text: 'LECHE SEMI', name: 'Leche semidesnatada', product_id: 'p1', qty: 1, line_total: 0.95 }] }
    reply = () => ({ status: 200, body: message(JSON.stringify(ticket)) })
    const r = await call(photo)
    assert.equal(r.status, 200)
    assert.deepEqual((await r.json()).ticket, ticket)
    const sent = seen.at(-1)
    assert.match(`${sent.headers['x-api-key']} ${sent.headers.authorization}`, /clave-de-prueba/)
    assert.equal(sent.body.model, 'claude-opus-5-5')
    assert.equal(sent.body.output_config.format.type, 'json_schema')
    const [img, txt] = sent.body.messages[0].content
    assert.deepEqual(img.source, { type: 'base64', media_type: 'image/jpeg', data: photo.image })
    assert.match(txt.text, /Leche semidesnatada/)
    assert.match(txt.text, /Mercadona/)
  })

  await t.test('si Claude no lo lee lo dice', async () => {
    reply = () => ({ status: 200, body: message(null, 'refusal') })
    const r = await call(photo)
    assert.equal(r.status, 422)
    assert.equal((await r.json()).error, 'no_leido')
  })

  await t.test('una clave no válida se explica', async () => {
    reply = () => ({ status: 401, body: { type: 'error', error: { type: 'authentication_error', message: 'invalid x-api-key' } } })
    const r = await call(photo)
    assert.equal(r.status, 503)
    assert.equal((await r.json()).error, 'clave_no_valida')
  })
})
