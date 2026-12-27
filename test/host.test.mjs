/**
 * Host-half tests for index.js: the preferences route contract and the JSON
 * store under DSH_HOME. No real web server or real DSH home is touched.
 */
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import * as plugin from '../index.js'
import { DEFAULT_PREFS } from '../core.js'

function scratchDir() {
  try { return mkdtempSync(join(tmpdir(), 'rs-host-')) } catch { return mkdtempSync(join(import.meta.dirname, '..', 'rs-host-')) }
}

function fakeContext() {
  const routes = []
  const injections = []
  const ctx = {
    routes,
    injections,
    get() { return undefined },
    effect(fn) { return fn() },
    inject(names, fn) {
      injections.push(names)
      fn({ webServer: { register(route) { routes.push(route); return () => {} } } })
    },
  }
  return ctx
}

async function call(handler, method, body) {
  const payload = body === undefined ? [] : [Buffer.from(typeof body === 'string' ? body : JSON.stringify(body), 'utf8')]
  const req = { method, url: '/reasoning-slider/api/prefs', async *[Symbol.asyncIterator]() { for (const chunk of payload) yield chunk } }
  const res = {
    statusCode: 200,
    headers: {},
    setHeader(name, value) { this.headers[name] = value },
    end(text) {
      let parsed
      try { parsed = text === undefined ? undefined : JSON.parse(text) } catch { parsed = text }
      this.resolve({ status: this.statusCode, headers: this.headers, body: parsed })
    },
  }
  const done = new Promise(resolve => { res.resolve = resolve })
  await handler(req, res)
  return done
}

test('the preferences route registers on webServer with auth required and is removed with its effect', () => {
  const ctx = fakeContext()
  plugin.apply(ctx)
  assert.deepEqual(ctx.injections, [['webServer']], 'waits for the optional web server lifecycle')
  assert.equal(ctx.routes.length, 1)
  const route = ctx.routes[0]
  assert.equal(route.kind, 'exact')
  assert.equal(route.path, '/reasoning-slider/api/prefs')
  assert.equal(route.auth, 'required', 'declared explicitly, never left to chance')
  assert.equal(typeof route.handler, 'function')
})

test('a Host without a web server still loads: apply only registers a deferred injection', () => {
  const ctx = { get() { return undefined }, effect(fn) { return fn() }, inject(names, fn) { this.names = names } }
  assert.doesNotThrow(() => plugin.apply(ctx))
  assert.deepEqual(ctx.names, ['webServer'])
})

test('prefsPath honours a non-blank DSH_HOME and otherwise falls back to ~/.dsh', () => {
  assert.equal(plugin.prefsPath({ DSH_HOME: '/tmp/some-dsh-home' }), join('/tmp/some-dsh-home', 'reasoning-slider.json'))
  assert.equal(plugin.prefsPath({ DSH_HOME: '   ' }).endsWith(join('.dsh', 'reasoning-slider.json')), true)
  assert.equal(plugin.prefsPath({}).endsWith(join('.dsh', 'reasoning-slider.json')), true)
})

test('GET returns the defaults when no file exists; PUT persists, normalizes and survives a fresh handler', async () => {
  const dir = scratchDir()
  try {
    const file = join(dir, 'nested', 'reasoning-slider.json')
    const handler = plugin.createPrefsHandler(file)
    const first = await call(handler, 'GET')
    assert.equal(first.status, 200)
    assert.deepEqual(first.body, { ok: true, prefs: { ...DEFAULT_PREFS } })
    assert.equal(first.headers['cache-control'], 'no-store')
    assert.equal(existsSync(file), false, 'a read never creates the file')

    const put = await call(handler, 'PUT', { prefs: { lowColor: '#FF5500', highColor: '#00C896', particles: false } })
    assert.equal(put.status, 200)
    assert.deepEqual(put.body, { ok: true, prefs: { lowColor: '#ff5500', highColor: '#00c896', particles: false } })
    const onDisk = JSON.parse(readFileSync(file, 'utf8'))
    assert.deepEqual(onDisk, { version: 1, prefs: { lowColor: '#ff5500', highColor: '#00c896', particles: false } })

    // A partial patch merges into what is on disk.
    const patch = await call(handler, 'PUT', { prefs: { particles: true } })
    assert.deepEqual(patch.body.prefs, { lowColor: '#ff5500', highColor: '#00c896', particles: true })

    // A brand-new handler (a restarted Host) reads the saved values back.
    const restarted = await call(plugin.createPrefsHandler(file), 'GET')
    assert.deepEqual(restarted.body.prefs, { lowColor: '#ff5500', highColor: '#00c896', particles: true })
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('PUT refuses invalid colours or a non-boolean particle flag and leaves the file untouched', async () => {
  const dir = scratchDir()
  try {
    const file = join(dir, 'reasoning-slider.json')
    const handler = plugin.createPrefsHandler(file)
    await call(handler, 'PUT', { prefs: { lowColor: '#22c55e', highColor: '#ec4899', particles: false } })
    const before = readFileSync(file, 'utf8')
    for (const bad of [{ lowColor: 'red' }, { highColor: '#12345' }, { particles: 'on' }, { particles: 1 }, 'nonsense', []]) {
      const res = await call(handler, 'PUT', { prefs: bad })
      assert.equal(res.status, 400, `rejects ${JSON.stringify(bad)}`)
      assert.equal(res.body.ok, false)
      assert.equal(res.body.error.code, 'invalid-prefs')
    }
    assert.equal(readFileSync(file, 'utf8'), before, 'nothing was written')
    const malformed = await call(handler, 'PUT', '{not json')
    assert.equal(malformed.status, 400)
    assert.equal(malformed.body.error.code, 'invalid-body')
    assert.equal((await call(handler, 'POST', {})).status, 405)
    assert.equal((await call(handler, 'GET')).body.prefs.lowColor, '#22c55e')
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('a damaged or hostile file is treated as defaults, and an oversized body is refused', async () => {
  const dir = scratchDir()
  try {
    const file = join(dir, 'reasoning-slider.json')
    writeFileSync(file, '{ broken json', 'utf8')
    const handler = plugin.createPrefsHandler(file)
    assert.deepEqual((await call(handler, 'GET')).body.prefs, DEFAULT_PREFS)
    // A partial / wrongly typed file keeps the valid fields and defaults the rest.
    writeFileSync(file, JSON.stringify({ version: 1, prefs: { lowColor: '#123456', highColor: 'nope', particles: 'yes' } }), 'utf8')
    assert.deepEqual((await call(handler, 'GET')).body.prefs, { lowColor: '#123456', highColor: DEFAULT_PREFS.highColor, particles: true })
    const huge = await call(handler, 'PUT', { prefs: { lowColor: '#123456' }, padding: 'x'.repeat(9000) })
    assert.equal(huge.status, 400)
    assert.equal(huge.body.error.code, 'invalid-body')
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('concurrent PUTs are serialized so the last one wins without losing fields', async () => {
  const dir = scratchDir()
  try {
    const file = join(dir, 'reasoning-slider.json')
    const handler = plugin.createPrefsHandler(file)
    const results = await Promise.all([
      call(handler, 'PUT', { prefs: { lowColor: '#112233' } }),
      call(handler, 'PUT', { prefs: { highColor: '#445566' } }),
      call(handler, 'PUT', { prefs: { particles: false } }),
    ])
    assert.deepEqual(results.map(r => r.status), [200, 200, 200])
    assert.deepEqual((await call(handler, 'GET')).body.prefs, { lowColor: '#112233', highColor: '#445566', particles: false })
  } finally { rmSync(dir, { recursive: true, force: true }) }
})
