/**
 * Reasoning slider — Host half.
 *
 * The slider lives inside the model picker and writes its value through DSH's
 * own model selection. The Host side only persists the deck's appearance
 * preferences (strength gradient colours and the particle toggle) in a small
 * JSON file under DSH's home directory and exposes them to the browser through
 * an authenticated loopback route. Nothing here changes a prompt, a tool, or
 * any other plugin's settings.
 */
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { DEFAULT_PREFS, mergePrefs, normalizePrefs } from './core.js'

/** Cordis plugin name. */
export const name = 'reasoning-slider'

/** No required Host seams: the route attaches when a web server exists. */
export const inject = []

const STATE_FILE = 'reasoning-slider.json'
const ROUTE = '/reasoning-slider/api/prefs'
const MAX_BODY_BYTES = 8 * 1024

/**
 * Absolute path of the persisted preferences. `DSH_HOME` wins when it is a
 * non-blank string, exactly like the rest of DSH; otherwise `~/.dsh`.
 */
export function prefsPath(env = process.env) {
  const configured = env?.DSH_HOME
  const home = typeof configured === 'string' && configured.trim() !== '' ? configured : join(homedir(), '.dsh')
  return join(home, STATE_FILE)
}

/** Read preferences; an absent or damaged file means defaults. */
export async function readPrefs(file = prefsPath()) {
  try {
    const raw = JSON.parse(await readFile(file, 'utf8'))
    return normalizePrefs(raw?.prefs ?? raw)
  } catch {
    return { ...DEFAULT_PREFS }
  }
}

/** Write preferences atomically, creating the DSH home directory if needed. */
export async function writePrefs(prefs, file = prefsPath()) {
  const normalized = normalizePrefs(prefs)
  await mkdir(dirname(file), { recursive: true })
  const temporary = `${file}.${process.pid}.${Date.now()}.tmp`
  await writeFile(temporary, `${JSON.stringify({ version: 1, prefs: normalized }, null, 2)}\n`, 'utf8')
  await rename(temporary, file)
  return normalized
}

function sendJson(res, status, body) {
  res.statusCode = status
  res.setHeader('content-type', 'application/json; charset=utf-8')
  res.setHeader('cache-control', 'no-store')
  res.end(JSON.stringify(body))
}

async function readJsonBody(req) {
  const chunks = []
  let bytes = 0
  for await (const chunk of req) {
    bytes += chunk.length
    if (bytes > MAX_BODY_BYTES) throw new Error('request body is too large')
    chunks.push(chunk)
  }
  const text = Buffer.concat(chunks).toString('utf8')
  return JSON.parse(text)
}

/**
 * Build the route handler around a serialized preference store. Exported so
 * the contract can be unit-tested without a real web server.
 */
export function createPrefsHandler(file = prefsPath()) {
  let queue = Promise.resolve()
  const serial = (task) => {
    const run = queue.then(task, task)
    queue = run.then(() => undefined, () => undefined)
    return run
  }
  return async (req, res) => {
    if (req.method === 'GET') {
      sendJson(res, 200, { ok: true, prefs: await serial(() => readPrefs(file)) })
      return
    }
    if (req.method === 'PUT') {
      let body
      try {
        body = await readJsonBody(req)
      } catch (error) {
        sendJson(res, 400, { ok: false, error: { code: 'invalid-body', message: String(error?.message ?? error) } })
        return
      }
      try {
        const result = await serial(async () => {
          const current = await readPrefs(file)
          const next = mergePrefs(current, body?.prefs ?? body)
          if (next === null) return null
          await writePrefs(next, file)
          return next
        })
        if (result === null) {
          sendJson(res, 400, { ok: false, error: { code: 'invalid-prefs', message: 'Colours must be #rrggbb and particles must be a boolean.' } })
          return
        }
        sendJson(res, 200, { ok: true, prefs: result })
      } catch (error) {
        sendJson(res, 500, { ok: false, error: { code: 'write-failed', message: String(error?.message ?? error) } })
      }
      return
    }
    res.statusCode = 405
    res.setHeader('allow', 'GET, PUT')
    res.end()
  }
}

/** Host plugin body. */
export function apply(ctx) {
  // The route is its own lifecycle: `webServer` may activate after this row,
  // so waiting on it keeps the preferences route working either way. The
  // route's own auth policy is enforced by WebServer before the handler runs.
  ctx.inject(['webServer'], (browser) => {
    const { webServer } = browser
    const handler = createPrefsHandler()
    ctx.effect(() => webServer.register({
      kind: 'exact',
      path: ROUTE,
      auth: 'required',
      handler,
    }), `reasoning-slider: ${ROUTE}`)
  })
}
