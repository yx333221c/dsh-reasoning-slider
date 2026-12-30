/**
 * Client tests for the v0.3 reasoning deck and settings page.
 *
 * `client.js` is a browser module (`window.__ModuleLoader__.load`), so it is
 * evaluated here against a tiny stateful hooks runtime (`test-support/harness.mjs`).
 * The tests drive the real generated bundle: the registrations it makes, the DOM
 * it produces inside the shipped picker, the pointer/keyboard behaviour of the
 * slim pill slider (free drag, dots in the pill, particle field, strength
 * gradient colours), the inline agent-teamwork switch with its hover hint, and
 * the settings page section (colour pickers, hex validation, particle switch,
 * reset, persistence through a fake `/reasoning-slider/api/prefs` route).
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { createHarness, textIn, deferred } from '../test-support/harness.mjs'
import { DEFAULT_PREFS, mixColor, strengthColor } from '../core.js'

const source = readFileSync(new URL('../client.js', import.meta.url), 'utf8')
const h = createHarness()
const ROUTE = '/reasoning-slider/api/prefs'

// --- fixtures ---------------------------------------------------------------

const level = (id, name) => ({ id, name })
const THREE = [level('low', 'Light'), level('high', 'High'), level('xhigh', 'Extra high')]
const FIVE = [level('low', 'Light'), level('medium', 'Medium'), level('high', 'High'), level('xhigh', 'Extra high'), level('max', 'Max')]
const MODELS = [
  { id: 'three', name: 'Fixture three level', reasoning: { efforts: THREE, defaultEffort: 'high' } },
  { id: 'five', name: 'Fixture five level', reasoning: { efforts: FIVE, defaultEffort: 'medium' } },
  { id: 'single', name: 'Fixture single level', reasoning: { efforts: [level('high', 'High')], defaultEffort: 'high' } },
  { id: 'plain', name: 'Fixture plain' },
]
const GROUPS = [{ id: 'fixture', name: 'Fixture', models: MODELS }]
const CATALOG = { ok: true, value: { groups: GROUPS, default: { provider: 'fixture', model: 'three' } } }
const sel = (model = 'three', reasoningEffort = 'high') => ({ provider: 'fixture', model, ...(reasoningEffort === undefined ? {} : { reasoningEffort }) })
const view = (model = 'three', reasoningEffort = 'high') => ({ lastUsed: sel(model, reasoningEffort), next: sel(model, reasoningEffort) })

function startClient({ catalog = CATALOG, projection = view(), team = { enabled: false }, selectModel, selectModelByUser, setEnabled, subagentAddress, locale = 'zh', prefs, prefsRead, prefsWrite, configForms } = {}) {
  let registered
  const fakeWindow = { __ModuleLoader__: { load(definition) { registered = definition } } }
  const portals = []
  const require = id => {
    if (id === 'react') return h.React
    if (id === 'react-dom') return { createPortal: (node, target) => { portals.push({ node, target }); return { type: 'portal', props: { target }, children: [node] } } }
    throw new Error(`unexpected require: ${id}`)
  }
  new Function('window', 'document', 'require', source)(fakeWindow, h.document ?? undefined, require)
  assert.equal(registered.id, '@yx333221c/dsh-reasoning-slider')
  const exported = registered.factory(require)
  const calls = { catalog: 0, select: [], byUser: [], setEnabled: [], prefsRead: 0, prefsWrite: [], teamDefaults: [] }
  // In-memory stand-in for the Host half's preferences route.
  let store = { ...DEFAULT_PREFS, ...(prefs ?? {}) }
  globalThis.fetch = async (url, init = {}) => {
    assert.equal(url, ROUTE, 'the client only talks to its own preferences route')
    const method = String(init.method ?? 'GET').toUpperCase()
    if (method === 'GET') {
      calls.prefsRead += 1
      if (prefsRead === 'fail') return { ok: false, status: 500, json: async () => ({ ok: false, error: { code: 'read-failed', message: 'disk down' } }) }
      return { ok: true, status: 200, json: async () => ({ ok: true, prefs: { ...store } }) }
    }
    if (method === 'PUT') {
      const body = JSON.parse(init.body)
      calls.prefsWrite.push(body.prefs)
      if (typeof prefsWrite === 'function') return { ok: true, status: 200, json: async () => prefsWrite(body.prefs) }
      store = { ...store, ...body.prefs }
      return { ok: true, status: 200, json: async () => ({ ok: true, prefs: { ...store } }) }
    }
    throw new Error('unexpected method ' + method)
  }
  const localeListeners = new Set()
  let activeLocale = locale
  const localeService = {
    getLocale: () => ({ active: activeLocale }),
    subscribe: fn => { localeListeners.add(fn); return () => { localeListeners.delete(fn) } },
  }
  const remote = {
    models: { catalog: async () => { calls.catalog += 1; return typeof catalog === 'function' ? catalog() : catalog } },
    session: { selectModel: async request => { calls.select.push(request); return typeof selectModel === 'function' ? selectModel(request) : selectModel ?? { ok: true, value: { selected: request } } } },
    subagents: { selectModelByUser: async request => { calls.byUser.push(request); return typeof selectModelByUser === 'function' ? selectModelByUser(request) : selectModelByUser ?? { ok: true, value: { selected: request } } } },
    agentTeams: { setEnabled: async (sessionId, enabled) => { calls.setEnabled.push({ sessionId, enabled }); return typeof setEnabled === 'function' ? setEnabled(sessionId, enabled) : setEnabled ?? { ok: true, value: { enabled } } } },
    $on: () => () => {},
  }
  // DSH 0.4's client configForms service: the shipped teamwork switch saves the
  // choice as the default for new root sessions via forms.get('agent-team').set('defaultEnabled', value).
  let configFormsService
  if (configForms === 'missing') configFormsService = undefined
  else if (configForms === 'no-form') configFormsService = { get: id => { calls.teamDefaultsLookups = (calls.teamDefaultsLookups ?? 0) + 1; assert.equal(id, 'agent-team'); return undefined } }
  else if (typeof configForms === 'object' && configForms !== null) configFormsService = configForms
  else configFormsService = {
    get(id) {
      assert.equal(id, 'agent-team')
      return {
        async set(field, value) {
          calls.teamDefaults.push({ id, field, value })
          return typeof configForms === 'function' ? configForms(field, value) : true
        },
      }
    },
  }
  const ctx = {
    get(name) {
      if (name === 'remote') return remote
      if (name === 'sessions') return { subagentAddress: id => (typeof subagentAddress === 'function' ? subagentAddress(id) : subagentAddress) }
      if (name === 'locale') return localeService
      if (name === 'configForms') return configFormsService
      return undefined
    },
    slots: {
      injected: [],
      inject(seat, register) { this.injected.push({ seat, register }) },
      register(def, component) { return { def, component } },
    },
    locale: localeService,
    effect(fn) { return fn() },
  }
  exported.apply(ctx)
  const optionInjection = ctx.slots.injected.find(entry => entry.seat === 'conversation.input.model.options')
  assert.notEqual(optionInjection, undefined, 'the deck registers in the model picker options slot')
  const optionRegistration = optionInjection.register()
  assert.equal(optionRegistration.def.name, 'conversation.input.model.options')
  assert.equal(optionRegistration.def.id, 'reasoning-deck')
  assert.equal(optionRegistration.def.priority, -1, 'renders before the shipped teamwork summary so the inline switch comes first')
  assert.equal(typeof optionRegistration.def.label, 'function')
  const overlayInjection = ctx.slots.injected.find(entry => entry.seat === 'shell.overlay')
  assert.notEqual(overlayInjection, undefined, 'confirmation dialog registers in the frame overlay')
  const overlayRegistration = overlayInjection.register()
  assert.equal(overlayRegistration.def.id, 'reasoning-slider.team-confirm')
  const settingsInjection = ctx.slots.injected.find(entry => entry.seat === 'settings.section')
  assert.notEqual(settingsInjection, undefined, 'the appearance settings register as a settings section')
  const settingsRegistration = settingsInjection.register()
  assert.equal(settingsRegistration.def.id, 'reasoning-slider')
  assert.equal(typeof settingsRegistration.def.label, 'function')
  const Deck = optionRegistration.component
  const Overlay = overlayRegistration.component
  const Settings = settingsRegistration.component
  const baseProps = {
    sessionId: 's-1',
    useProjection: (key, selector) => selector(key === 'agentTeam' ? (typeof team === 'function' ? team() : team) : (typeof projection === 'function' ? projection() : projection)),
    ...(team === 'missing' ? { useProjection: (key, selector) => selector(key === 'agentTeam' ? undefined : (typeof projection === 'function' ? projection() : projection)) } : {}),
    useSession: selector => selector({ subagent: null }),
    useSessions: selector => selector({ byId: { 's-1': { origin: 'root' } } }),
    dismiss() { calls.dismissed = (calls.dismissed ?? 0) + 1 },
    reportFailure(message) { (calls.reported ??= []).push(message) },
  }
  return {
    exported, ctx, Deck, Overlay, Settings, calls, remote, optionRegistration, overlayRegistration, settingsRegistration, portals,
    get style() { return h.document?.head.children.find(node => node.dataset.dshReasoningSlider !== undefined) },
    get stored() { return { ...store } },
    setLocale(next) { activeLocale = next; for (const fn of [...localeListeners]) fn() },
    render(props = {}) {
      const p = { ...baseProps, ...props }
      return [{ type: Deck, props: p }, { type: Overlay, props: { ...p, sessionId: undefined } }, { type: Settings, props: {} }]
    },
  }
}

// --- timers: fail if any code path still schedules a celebration timer --------

const realSetTimeout = globalThis.setTimeout
let timers = []
function useFakeTimers() {
  timers = []
  globalThis.setTimeout = (fn, ms) => { const timer = { fn, ms, cleared: false }; timers.push(timer); return timer }
  return () => { globalThis.setTimeout = realSetTimeout }
}

// --- selectors ---------------------------------------------------------------

const hosts = () => h.hosts()
const track = () => hosts().find(node => node.props?.['data-dsh-rs-track'] !== undefined)
const previewTrack = () => hosts().find(node => node.props?.['data-dsh-rs-preview'] !== undefined)
const previewParticles = () => hosts().filter(node => node.props?.['data-dsh-rs-preview-particle'] !== undefined)
const previewDots = () => hosts().filter(node => node.props?.['data-dsh-rs-preview-dot'] !== undefined)
const previewThumb = () => hosts().find(n => n.props?.className === 'dsh-rs-set-preview-thumb')
const previewFill = () => hosts().find(n => n.props?.className === 'dsh-rs-set-preview-fill')
const previewReadout = () => { const n = hosts().find(x => x.props?.['data-dsh-rs-preview-readout'] !== undefined); return n === undefined ? '' : textIn(n.children) }
const deck = () => hosts().find(node => node.props?.['data-dsh-rs-deck'] !== undefined)
const teamSwitch = () => hosts().find(node => node.props?.['data-dsh-rs-team'] !== undefined)
const ticks = () => hosts().filter(node => node.props?.['data-dsh-rs-tick'] !== undefined)
const particles = () => hosts().filter(node => node.props?.['data-dsh-rs-particle'] !== undefined)
const particleField = () => hosts().find(node => node.props?.['data-dsh-rs-particles-field'] !== undefined)
const valueText = () => { const node = hosts().find(n => n.props?.['data-dsh-rs-value'] !== undefined); return node === undefined ? '' : textIn(node.children) }
const thumb = () => hosts().find(n => n.props?.className === 'dsh-rs-thumb')
const fill = () => hosts().find(n => typeof n.props?.className === 'string' && n.props.className.split(/\s+/).includes('dsh-rs-fill'))
const notice = () => hosts().find(node => node.props?.role === 'alert' && typeof node.props.className === 'string' && node.props.className.includes('dsh-rs-notice'))
const dialog = () => hosts().find(node => node.props?.['data-dsh-rs-team-dialog'] !== undefined)
const portal = () => hosts().find(node => node.type === 'portal')
const settingsRoot = () => hosts().find(n => n.props?.['data-dsh-rs-settings'] !== undefined)
const colorInputs = () => hosts().filter(n => n.type === 'input' && n.props?.['data-dsh-rs-color'] !== undefined)
const hexInputs = () => hosts().filter(n => n.type === 'input' && n.props?.['data-dsh-rs-hex'] !== undefined)
const prefSwitch = () => hosts().find(n => n.props?.['data-dsh-rs-prefs-particles'] !== undefined)
const settingsStatus = () => hosts().find(n => n.props?.['data-dsh-rs-settings-status'] !== undefined)
const resetButton = () => hosts().find(n => n.props?.['data-dsh-rs-settings-reset'] !== undefined)
const particlesHint = () => { const n = hosts().find(x => x.props?.['data-dsh-rs-particles-hint'] !== undefined); return n === undefined ? '' : textIn(n.children) }

// Track rect in the harness: left 100, width 120, inset 13 => usable span [113, 207].
const xFor = fraction => 113 + fraction * 94
function pointer(clientX, extra = {}) {
  return { clientX, pointerId: 7, button: 0, preventDefault() {}, stopPropagation() {}, currentTarget: { setPointerCapture() {}, releasePointerCapture() {}, focus() {} }, ...extra }
}
function keyEvent(key) {
  return { key, preventDefault() {}, stopPropagation() {} }
}
async function open(client, props = {}) {
  return h.settle(() => client.render(props))
}

// --- deck tests --------------------------------------------------------------

test('registers inside the shipped picker, the frame overlay and the settings page; the trigger and model list are not replaced', () => {
  const restore = h.useDocument()
  try {
    const client = startClient()
    const seats = client.ctx.slots.injected.map(entry => entry.seat)
    assert.deepEqual(seats, ['conversation.input.model.options', 'shell.overlay', 'settings.section'])
    assert.equal(seats.includes('conversation.input.model'), false, 'the native trigger and model list stay in place')
    assert.equal(seats.includes('conversation.input.right'), false, 'the old inline composer chip is gone')
    // DSH 0.4 names associated Cordis services with ':' (remote:<namespace>); property access stays dotted.
    for (const needed of ['slots', 'locale', 'sessions', 'remote', 'remote:models', 'remote:session', 'remote:agentTeams']) assert.ok(client.exported.inject.includes(needed), `declares ${needed}`)
    assert.equal(client.exported.inject.some(key => key.startsWith('remote.')), false, 'no dotted associated service keys remain (removed in a later Cordis release)')
    assert.equal(client.calls.catalog, 0, 'nothing is fetched until the deck is actually rendered')
    assert.equal(client.calls.prefsRead, 0, 'nothing is fetched until a component mounts')
    assert.equal(h.document.head.children.length, 1, 'one stylesheet installed')
    assert.equal(h.document.head.children[0].dataset.dshReasoningSlider, '')
  } finally { restore(); h.unmount() }
})

test('the stylesheet follows the theme: alias tokens for surfaces, gradient endpoints as custom properties, particles and settings styles present', () => {
  const restore = h.useDocument()
  try {
    const client = startClient()
    const css = client.style.textContent
    // Everything outside var() fallbacks and the two user-customizable colour
    // defaults must be a theme token reference.
    const withoutVars = css.replace(/var\([^)]*\)/g, '').replace(/--dsh-rs-(?:low|high): #3b82f6;|--dsh-rs-(?:low|high): #8b5cf6;/g, '')
    assert.doesNotMatch(withoutVars, /#[0-9a-f]{3,8}\b|rgba?\(/i, 'no literal palette colours outside var() fallbacks')
    assert.equal((css.match(/--dsh-rs-low: #3b82f6;/g) || []).length, 1, 'only the default low colour is a literal hex')
    assert.equal((css.match(/--dsh-rs-high: #8b5cf6;/g) || []).length, 1, 'only the default high colour is a literal hex')
    assert.ok(css.includes('--dsh-rs-low: #3b82f6;'), 'default low-strength colour is blue')
    assert.ok(css.includes('--dsh-rs-high: #8b5cf6;'), 'default high-strength colour is violet')
    assert.ok(css.includes('linear-gradient(90deg, var(--dsh-rs-low, #3b82f6) 0%, var(--dsh-rs-high, #8b5cf6) 100%)'))
    assert.ok(css.includes('--dsh-rs-pill-h: 22px;'), 'slim pill')
    assert.ok(css.includes('container-type: inline-size;'), 'gradient spans the whole pill via container units')
    assert.ok(css.includes('width: 100cqw;'))
    assert.ok(css.includes('--dsh-rs-inset: 13px;') && css.includes('--dsh-rs-thumb-r: 13px;'))
    assert.ok(css.includes('data-dsh-rs-particle="star"'), 'sparkle shape')
    assert.ok(css.includes('@keyframes dsh-rs-twinkle'), 'particles twinkle continuously')
    // Particles move: a drift keyframe translates each particle by its own
    // distance, sparkles also spin, and both are applied as infinite
    // alternating animations (so the field never sits still).
    assert.ok(css.includes('@keyframes dsh-rs-drift {') && css.includes('@keyframes dsh-rs-drift-spin {'))
    assert.ok(css.includes('translate3d(var(--dsh-rs-p-dx, 0px), var(--dsh-rs-p-dy, 0px), 0)'))
    assert.ok(css.includes('rotate(var(--dsh-rs-p-rot, 360deg))'))
    assert.match(css, /\.dsh-rs-particle \{[^}]*animation:\s*\$\{ROOT\}-drift|\.dsh-rs-particle \{[^}]*animation:\s*[\s\S]*?dsh-rs-drift var\(--dsh-rs-p-dur, 4\.4s\)[^;]*infinite alternate/)
    assert.match(css, /dsh-rs-twinkle calc\(var\(--dsh-rs-p-dur, 4\.4s\) \* 0\.42\)[^;]*infinite alternate/)
    assert.ok(css.includes('data-dsh-rs-particle="star"') && /data-dsh-rs-particle="star"\] \{[^}]*dsh-rs-drift-spin/.test(css), 'sparkles spin while drifting')
    assert.ok(css.includes('@media (prefers-reduced-motion: reduce)'))
    assert.match(css, /@media \(prefers-reduced-motion: reduce\) \{[\s\S]*?\.dsh-rs-particle \{ animation: none; opacity: var\(--dsh-rs-p-o, 0\.9\); \}/)
    // The preview is a draggable mini slider: it declares the same geometry tokens as the deck.
    assert.match(css, /\.dsh-rs-set-preview \{[^}]*--dsh-rs-inset: 13px;[^}]*--dsh-rs-thumb-r: 13px;[^}]*touch-action: none;/)
    assert.match(css, /\.dsh-rs-set-preview:focus-visible \{ outline: 2px solid var\(--dsh-rs-strength/)
    assert.ok(css.includes('data-dsh-rs-hint'), 'hover hint drawn on the model row')
    assert.ok(css.includes('.dsh-rs-set-color') && css.includes('.dsh-rs-set-card'), 'settings page styles')
    assert.match(css, /\[data-model-menu\]\[data-dsh-rs-panel="root"\] > button\[role="menuitem"\]:not\(:has\(\[data-provider-id\]\)\) \{ display: none !important; \}/)
    assert.match(css, /\[data-model-menu\]\[data-dsh-rs-panel="root"\] \[data-model-menu-pane="agent-team"\] \{ display: none !important; \}/)
    assert.equal(css.includes('dsh-rs-spark'), false, 'the one-shot celebration sparks are gone')
    assert.equal(css.includes('dsh-rs-spinner') && css.includes('dsh-rs-thumb-face'), true)
  } finally { restore(); h.unmount() }
})

test('renders the level header and a slim pill slider: no infinity glyph, dots inside the pill, particles over the crossed part by default', async () => {
  const restore = h.useDocument()
  const restoreTimers = useFakeTimers()
  try {
    const client = startClient()
    await open(client)
    assert.equal(client.calls.catalog, 1)
    assert.equal(client.calls.prefsRead, 1, 'deck and settings share one preferences read')
    const t = track()
    assert.notEqual(t, undefined)
    assert.equal(t.props.role, 'slider')
    assert.equal(t.props['aria-label'], '思考强度')
    assert.equal(t.props['aria-valuemin'], 0)
    assert.equal(t.props['aria-valuemax'], 2)
    assert.equal(t.props['aria-valuenow'], 1)
    assert.equal(t.props['aria-valuetext'], 'High 思考强度')
    assert.equal(t.props['aria-orientation'], 'horizontal')
    assert.equal(t.props.tabIndex, 0)
    assert.equal(t.props['data-dsh-rs-particles'], 'on')
    assert.equal(t.props['data-dsh-rs-fraction'], 0.5)
    assert.equal(valueText(), 'High')
    assert.equal(deck().props['data-dsh-rs-explicit'], 'true')
    // Default gradient: blue -> violet, strength colour at High is the midpoint blend.
    assert.equal(deck().props['data-dsh-rs-strength'], '#636ff6')
    assert.equal(h.menu.style.getPropertyValue('--dsh-rs-low'), '#3b82f6')
    assert.equal(h.menu.style.getPropertyValue('--dsh-rs-high'), '#8b5cf6')
    assert.equal(h.menu.style.getPropertyValue('--dsh-rs-strength'), '#636ff6')
    assert.equal(h.menu.getAttribute('data-dsh-rs-strength'), '#636ff6')
    // The thumb is an empty white circle: the infinity mark was a Codex persistent-mode glyph, not ours.
    assert.equal(textIn(thumb().children), '')
    assert.equal(thumb().children.length, 0)
    // Dots sit inside the pill; with particles on, crossed dots are replaced by the particle field.
    assert.equal(ticks().length, 1, 'only the uncrossed stop (Extra high) shows a dot')
    assert.equal(ticks()[0].props['data-dsh-rs-tick-on'], 'false')
    assert.equal(ticks()[0].props.style.left, 'calc(var(--dsh-rs-inset) + (100% - 2 * var(--dsh-rs-inset)) * 1)')
    const field = particleField()
    assert.notEqual(field, undefined)
    assert.equal(particles().length, 21)
    assert.equal(particles().filter(p => p.props['data-dsh-rs-particle'] === 'star').length, 4)
    assert.equal(particles().filter(p => p.props['data-dsh-rs-particle'] === 'dot').length, 17)
    assert.ok(particles().every(p => p.props['aria-hidden'] === undefined), 'particles inherit aria-hidden from their field')
    // Fill is clipped to the thumb centre (+ thumb radius) and carries the gradient layer.
    const f = fill()
    assert.notEqual(f, undefined)
    assert.ok(f.children.some(c => c.props?.className === 'dsh-rs-fill-gradient'), 'gradient layer inside the fill')
    assert.ok(f.children.some(c => c.props?.className === 'dsh-rs-particles'), 'particle layer inside the fill')
    assert.equal(timers.length, 0, 'no celebration timer is ever scheduled')
  } finally { restoreTimers(); restore(); h.unmount() }
})

test('with particles off, every stop has a dot inside the pill: crossed dots lit, uncrossed dots neutral', async () => {
  const restore = h.useDocument()
  try {
    const client = startClient({ prefs: { particles: false } })
    await open(client)
    assert.equal(track().props['data-dsh-rs-particles'], 'off')
    assert.equal(particleField(), undefined)
    assert.equal(particles().length, 0)
    const dots = ticks()
    assert.equal(dots.length, 3, 'one dot per offered level')
    assert.deepEqual(dots.map(d => d.props['data-dsh-rs-tick-on']), ['true', 'true', 'false'])
    assert.deepEqual(dots.map(d => d.props.style.left), [
      'calc(var(--dsh-rs-inset) + (100% - 2 * var(--dsh-rs-inset)) * 0)',
      'calc(var(--dsh-rs-inset) + (100% - 2 * var(--dsh-rs-inset)) * 0.5)',
      'calc(var(--dsh-rs-inset) + (100% - 2 * var(--dsh-rs-inset)) * 1)',
    ])
    assert.deepEqual(dots.map(d => d.props.className), ['dsh-rs-tick dsh-rs-tick-on', 'dsh-rs-tick dsh-rs-tick-on', 'dsh-rs-tick'])
  } finally { restore(); h.unmount() }
})

test('custom colours and the particle switch arrive from the Host preferences and drive the deck', async () => {
  const restore = h.useDocument()
  try {
    const client = startClient({ prefs: { lowColor: '#ff5500', highColor: '#00c896', particles: false }, projection: view('five', 'medium') })
    await open(client)
    assert.equal(h.menu.style.getPropertyValue('--dsh-rs-low'), '#ff5500')
    assert.equal(h.menu.style.getPropertyValue('--dsh-rs-high'), '#00c896')
    // Five-level model at Medium: index 1 of 5 => fraction 0.25.
    assert.equal(deck().props['data-dsh-rs-strength'], mixColor('#ff5500', '#00c896', 0.25))
    assert.equal(track().props['data-dsh-rs-particles'], 'off')
    assert.deepEqual(ticks().map(d => d.props['data-dsh-rs-tick-on']), ['true', 'true', 'false', 'false', 'false'])
  } finally { restore(); h.unmount() }
})

test('the deck marks the shipped menu surface, hands it the colours and the teamwork hint, and cleans up on unmount', async () => {
  const restore = h.useDocument()
  try {
    const client = startClient()
    await open(client)
    assert.equal(h.menu.getAttribute('data-dsh-rs-panel'), 'root')
    assert.equal(h.menu.listeners.filter(l => l.type === 'keydown').length, 1, 'one keydown capture listener')
    assert.equal(h.menu.getAttribute('data-dsh-rs-strength'), '#636ff6')
    assert.equal(h.modelButton.getAttribute('data-dsh-rs-hint'), '复杂任务表现更优，但 token 开销更高。')
    h.unmount()
    assert.equal(h.menu.getAttribute('data-dsh-rs-panel'), null)
    assert.equal(h.menu.listeners.length, 0)
    assert.equal(h.modelButton.getAttribute('data-dsh-rs-hint'), null)
    h.modelButton.attrs = {}
  } finally { restore(); h.unmount() }
})

test('shows an unsupported placeholder for a model without reasoning metadata and a disabled single-stop track', async () => {
  const restore = h.useDocument()
  try {
    const plain = startClient({ projection: view('plain', undefined) })
    await open(plain)
    assert.equal(deck().props['data-dsh-rs-state'], 'unsupported')
    assert.equal(track(), undefined)
    assert.equal(valueText(), '—')
    assert.ok(textIn(hosts().find(n => n.props?.className === 'dsh-rs-placeholder').children).includes('没有提供'))
    assert.equal(teamSwitch() !== undefined, true, 'teamwork stays available')
    h.unmount()

    const single = startClient({ projection: view('single', 'high') })
    await open(single)
    assert.equal(track().props['aria-valuemax'], 0)
    assert.equal(track().props['aria-disabled'], 'true')
    assert.equal(particles().length, 0, 'a disabled single-stop track shows no particle field')
    h.unmount()

    const singleOff = startClient({ projection: view('single', 'high'), prefs: { particles: false } })
    await open(singleOff)
    assert.equal(ticks().length, 1)
    assert.equal(ticks()[0].props['data-dsh-rs-tick-on'], 'true')
  } finally { restore(); h.unmount() }
})

test('a session without a recorded selection shows the catalog default as not explicit; the first commit names the model explicitly', async () => {
  const restore = h.useDocument()
  try {
    const client = startClient({ projection: { lastUsed: null, next: null }, prefs: { particles: false } })
    await open(client)
    assert.equal(valueText(), 'High', 'catalog default effort')
    assert.equal(deck().props['data-dsh-rs-explicit'], 'false')
    assert.equal(track().props['aria-valuenow'], 1)
    track().props.onKeyDown(keyEvent('ArrowLeft'))
    await h.settle(() => client.render())
    assert.deepEqual(client.calls.select, [{ sessionId: 's-1', provider: 'fixture', model: 'three', reasoningEffort: 'low' }])
  } finally { restore(); h.unmount() }
})

test('free drag (particles off): the thumb follows the pointer continuously, dots light with the fill, nothing saves until release, then one snap and one save', async () => {
  const restore = h.useDocument()
  try {
    const save = deferred()
    const client = startClient({ selectModel: () => save.promise, prefs: { particles: false } })
    const render = () => client.render()
    await h.settle(render)
    const t = () => track()
    t().props.onPointerDown(pointer(xFor(0.5)))
    await h.settle(render)
    assert.equal(t().props['data-dsh-rs-dragging'], 'true')
    assert.equal(t().props['data-dsh-rs-fraction'], 0.5)
    assert.equal(client.calls.select.length, 0)

    // 0.68 is still nearer High: the thumb is where the pointer is, not on a stop.
    t().props.onPointerMove({ clientX: xFor(0.68), pointerId: 7 })
    await h.settle(render)
    assert.equal(t().props['data-dsh-rs-fraction'], 0.68)
    assert.equal(t().props['aria-valuenow'], 1)
    assert.equal(valueText(), 'High')
    assert.deepEqual(ticks().map(d => d.props['data-dsh-rs-tick-on']), ['true', 'true', 'false'])
    assert.equal(client.calls.select.length, 0)
    // Colour follows the free fraction, not the stop: mix(defaults, 0.68).
    assert.equal(deck().props['data-dsh-rs-strength'], mixColor(DEFAULT_PREFS.lowColor, DEFAULT_PREFS.highColor, 0.68))

    // 0.8 is nearer Extra high: the previewed level follows the nearest stop while the thumb stays free.
    t().props.onPointerMove({ clientX: xFor(0.8), pointerId: 7 })
    await h.settle(render)
    assert.equal(t().props['data-dsh-rs-fraction'], 0.8)
    assert.equal(t().props['aria-valuenow'], 2)
    assert.equal(valueText(), 'Extra high')
    assert.equal(client.calls.select.length, 0, 'no save during the drag')
    assert.deepEqual(ticks().map(d => d.props['data-dsh-rs-tick-on']), ['true', 'true', 'false'], 'dots the fill has passed are lit; the top dot at 1.0 is still ahead of the edge at 0.8')
    assert.equal(deck().props['data-dsh-rs-strength'], mixColor(DEFAULT_PREFS.lowColor, DEFAULT_PREFS.highColor, 0.8))

    // Back to 0.7 then released: snaps to High, the level it started from, so nothing is saved.
    t().props.onPointerMove({ clientX: xFor(0.7), pointerId: 7 })
    await h.settle(render)
    t().props.onPointerUp({ pointerId: 7 })
    await h.settle(render)
    assert.equal(t().props['data-dsh-rs-fraction'], 0.5, 'snapped back to the settled stop')
    assert.equal(client.calls.select.length, 0, 'releasing on the starting stop saves nothing')
    assert.equal(valueText(), 'High')
    assert.equal(deck().props['data-dsh-rs-strength'], '#636ff6', 'colour returned to the settled strength')

    // Drag again from High down to 0.2 (nearest Light), release: one save.
    t().props.onPointerDown(pointer(xFor(0.5)))
    t().props.onPointerMove({ clientX: xFor(0.2), pointerId: 7 })
    await h.settle(render)
    assert.equal(t().props['data-dsh-rs-fraction'], 0.2)
    assert.equal(valueText(), 'Light')
    assert.equal(client.calls.select.length, 0)
    t().props.onPointerUp({ pointerId: 7 })
    await h.settle(render)
    assert.equal(client.calls.select.length, 1, 'one save on release')
    assert.deepEqual(client.calls.select[0], { sessionId: 's-1', provider: 'fixture', model: 'three', reasoningEffort: 'low' })
    assert.equal(t().props['data-dsh-rs-dragging'], undefined)
    assert.equal(t().props['data-dsh-rs-fraction'], 0, 'snapped to the nearest stop on release')
    assert.equal(t().props['aria-disabled'], 'true', 'locked while the Host applies it')
    assert.equal(deck().props['data-dsh-rs-state'], 'saving')
    assert.equal(valueText(), 'Light', 'the level name stays readable while saving')
    save.resolve({ ok: true, value: { selected: { reasoningEffort: 'low' } } })
    await h.settle(render)
    assert.equal(deck().props['data-dsh-rs-state'], 'ready')
  } finally { restore(); h.unmount() }
})

test('particles on: dragging fills the crossed part with the particle field live, replacing the dots there; release to the top snaps, saves and shows no glyph or one-shot burst', async () => {
  const restore = h.useDocument()
  const restoreTimers = useFakeTimers()
  try {
    const save = deferred()
    const client = startClient({ selectModel: () => save.promise })
    const render = () => client.render()
    await h.settle(render)
    // At rest High: the two crossed dots are replaced by particles, the uncrossed one remains.
    assert.equal(ticks().length, 1)
    assert.equal(particles().length, 21)
    track().props.onPointerDown(pointer(xFor(0.5)))
    track().props.onPointerMove({ clientX: xFor(0.68), pointerId: 7 })
    await h.settle(render)
    assert.equal(track().props['data-dsh-rs-fraction'], 0.68, 'thumb stays under the pointer')
    assert.equal(ticks().length, 1, 'still only the uncrossed top dot is drawn; the fill edge has not reached it')
    assert.equal(ticks()[0].props['data-dsh-rs-tick-on'], 'false')
    track().props.onPointerMove({ clientX: xFor(0.9), pointerId: 7 })
    await h.settle(render)
    assert.equal(track().props['data-dsh-rs-fraction'], 0.9)
    assert.equal(valueText(), 'Extra high')
    assert.equal(ticks().length, 1, 'top stop at fraction 1 is still ahead of the fill edge at 0.9')
    assert.equal(client.calls.select.length, 0, 'nothing is saved while dragging')
    // Release at 0.9: snaps to the top stop, one save; the particle field now covers the whole crossed pill.
    track().props.onPointerUp({ pointerId: 7 })
    await h.settle(render)
    assert.deepEqual(client.calls.select, [{ sessionId: 's-1', provider: 'fixture', model: 'three', reasoningEffort: 'xhigh' }])
    assert.equal(track().props['data-dsh-rs-fraction'], 1, 'snapped to the top stop on release')
    assert.equal(ticks().length, 0, 'every dot is inside the crossed part, so particles cover them all')
    assert.equal(particles().length, 21, 'particles stay for the crossed part at rest')
    assert.equal(deck().props['data-dsh-rs-strength'], '#8b5cf6', 'full violet at the top')
    assert.equal(textIn(thumb().children), '', 'no infinity glyph at the top')
    assert.equal(deck().props['data-dsh-rs-burst'], undefined)
    assert.equal(hosts().filter(n => n.props?.['data-dsh-rs-sparks'] !== undefined).length, 0, 'no burst layer exists')
    assert.equal(timers.length, 0, 'no timer scheduled on reaching the top')
    save.resolve({ ok: true, value: {} })
    await h.settle(render)
    assert.equal(deck().props['data-dsh-rs-state'], 'ready')
    assert.equal(ticks().length, 0)
  } finally { restoreTimers(); restore(); h.unmount() }
})

test('a refused save reverts the thumb and colour, shows an inline notice and retry re-sends', async () => {
  const restore = h.useDocument()
  try {
    let reply = { ok: false, error: { code: 'session/writer-held', message: 'held' } }
    const client = startClient({ selectModel: async () => reply, prefs: { particles: false } })
    const render = () => client.render()
    await h.settle(render)
    track().props.onKeyDown(keyEvent('End'))
    await h.settle(render)
    assert.equal(client.calls.select.length, 1)
    assert.equal(client.calls.select[0].reasoningEffort, 'xhigh')
    assert.equal(track().props['aria-valuenow'], 1, 'reverted to the durable level')
    assert.equal(deck().props['data-dsh-rs-strength'], '#636ff6', 'colour reverted too')
    assert.ok(textIn(notice().children).includes('另一个 DSH 实例'))
    assert.equal(deck().props['data-dsh-rs-state'], 'ready')
    const retry = hosts().find(n => n.props?.className === 'dsh-rs-retry')
    assert.notEqual(retry, undefined)
    reply = { ok: true, value: {} }
    retry.props.onClick()
    await h.settle(render)
    assert.equal(client.calls.select.length, 2)
    assert.equal(track().props['aria-valuenow'], 2)
    assert.equal(deck().props['data-dsh-rs-strength'], '#8b5cf6')
    assert.equal(notice(), undefined)
  } finally { restore(); h.unmount() }
})

test('a transport failure and an undefined selection both settle back safely', async () => {
  const restore = h.useDocument()
  try {
    const failing = startClient({ selectModel: async () => { throw new Error('offline') } })
    await h.settle(() => failing.render())
    track().props.onKeyDown(keyEvent('End'))
    await h.settle(() => failing.render())
    assert.equal(track().props['aria-valuenow'], 1)
    assert.ok(textIn(notice().children).includes('连接 DSH 失败'))
    h.unmount()

    const local = startClient({ subagentAddress: { mode: 'listed' } })
    await h.settle(() => local.render())
    track().props.onKeyDown(keyEvent('ArrowLeft'))
    await h.settle(() => local.render())
    assert.equal(local.calls.select.length, 0, 'listed subagent children cannot select')
    assert.equal(track().props['aria-valuenow'], 1, 'preview reverted')
    assert.equal(notice(), undefined)
  } finally { restore(); h.unmount() }
})

test('a stale catalog that refuses the effort is refreshed so the stops catch up', async () => {
  const restore = h.useDocument()
  try {
    let first = true
    const client = startClient({
      catalog: () => {
        if (first) { first = false; return CATALOG }
        return { ok: true, value: { groups: [{ id: 'fixture', name: 'Fixture', models: [{ id: 'three', name: 'Fixture three level', reasoning: { efforts: THREE.slice(0, 2), defaultEffort: 'high' } }] }], default: { provider: 'fixture', model: 'three' } } }
      },
      selectModel: async () => ({ ok: false, error: { code: 'session/model-unavailable', message: 'model does not support reasoning effort xhigh' } }),
    })
    const render = () => client.render()
    await h.settle(render)
    assert.equal(client.calls.catalog, 1)
    track().props.onKeyDown(keyEvent('End'))
    await h.settle(render)
    assert.equal(client.calls.catalog, 2, 'catalog reloaded after the refusal')
    assert.equal(track().props['aria-valuemax'], 1, 'the offered stops shrank to what the model really offers')
    assert.equal(track().props['aria-valuenow'], 1)
    assert.ok(textIn(notice().children).includes('不提供这个思考档位'))
  } finally { restore(); h.unmount() }
})

test('an accepted change keeps its optimistic preview until the durable projection catches up, then shows the durable strength', async () => {
  const restore = h.useDocument()
  try {
    let projected = view('three', 'low')
    const save = deferred()
    const client = startClient({ projection: () => projected, selectModel: () => save.promise })
    const render = () => client.render()
    await h.settle(render)
    assert.equal(valueText(), 'Light')
    assert.equal(deck().props['data-dsh-rs-strength'], '#3b82f6', 'lowest stop is the low colour')
    track().props.onPointerDown(pointer(xFor(0)))
    track().props.onPointerMove({ clientX: xFor(0.85), pointerId: 7 })
    await h.settle(render)
    track().props.onPointerUp({ pointerId: 7 })
    await h.settle(render)
    assert.equal(deck().props['data-dsh-rs-state'], 'saving')
    assert.equal(valueText(), 'Extra high')
    assert.equal(track().props['aria-valuenow'], 2)
    // The Host accepts and its projection moves on: the durable value takes over.
    projected = view('three', 'xhigh')
    save.resolve({ ok: true, value: {} })
    await h.settle(render)
    assert.equal(deck().props['data-dsh-rs-state'], 'ready')
    assert.equal(track().props['aria-valuenow'], 2)
    assert.equal(track().props['data-dsh-rs-fraction'], 1)
    assert.equal(deck().props['data-dsh-rs-strength'], '#8b5cf6')
    // Re-opening the deck on a session already at the top renders plainly.
    h.unmount()
    const reopened = startClient({ projection: view('three', 'xhigh') })
    await h.settle(() => reopened.render())
    assert.equal(track().props['aria-valuenow'], 2)
    assert.equal(textIn(thumb().children), '')
    assert.equal(ticks().length, 0)
  } finally { restore(); h.unmount() }
})

test('keyboard: arrows/Home/End/Page keys change the level, commit and move the colour; unrelated keys are ignored', async () => {
  const restore = h.useDocument()
  try {
    const client = startClient({ projection: view('five', 'medium') })
    const render = () => client.render()
    await h.settle(render)
    assert.equal(track().props['aria-valuemax'], 4)
    assert.equal(track().props['aria-valuenow'], 1, 'catalog default Medium')
    const press = async (key) => {
      let prevented = false
      track().props.onKeyDown({ key, preventDefault() { prevented = true }, stopPropagation() {} })
      await h.settle(render)
      return prevented
    }
    assert.equal(await press('ArrowRight'), true)
    assert.equal(track().props['aria-valuenow'], 2)
    assert.equal(valueText(), 'High')
    assert.equal(client.calls.select.length, 1)
    assert.equal(client.calls.select[0].reasoningEffort, 'high')
    assert.equal(deck().props['data-dsh-rs-strength'], strengthColor(DEFAULT_PREFS, 2 / 4))
    assert.equal(await press('End'), true)
    assert.equal(track().props['aria-valuenow'], 4)
    assert.equal(valueText(), 'Max')
    assert.equal(deck().props['data-dsh-rs-strength'], '#8b5cf6')
    assert.equal(ticks().length, 0, 'all dots crossed and replaced by particles')
    assert.equal(await press('Home'), true)
    assert.equal(track().props['aria-valuenow'], 0)
    assert.equal(deck().props['data-dsh-rs-strength'], '#3b82f6')
    assert.equal(ticks().length, 4, 'only the uncrossed dots remain visible')
    assert.equal(await press('PageUp'), true)
    assert.equal(track().props['aria-valuenow'], 1)
    assert.equal(await press('a'), false)
    assert.equal(client.calls.select.length, 4)
  } finally { restore(); h.unmount() }
})

test('disabled slider ignores pointer and keyboard input', async () => {
  const restore = h.useDocument()
  try {
    const client = startClient({ projection: view('single', 'high') })
    await h.settle(() => client.render())
    let prevented = false
    track().props.onKeyDown({ key: 'ArrowLeft', preventDefault() { prevented = true }, stopPropagation() {} })
    track().props.onPointerDown(pointer(xFor(0.2)))
    await h.settle(() => client.render())
    assert.equal(prevented, false)
    assert.equal(client.calls.select.length, 0)
    assert.equal(track().props['data-dsh-rs-dragging'], undefined)
  } finally { restore(); h.unmount() }
})

test('English locale copy is used when the active locale is English and switches live, including the teamwork hint', async () => {
  const restore = h.useDocument()
  try {
    const client = startClient({ locale: 'en' })
    await h.settle(() => client.render())
    assert.equal(track().props['aria-label'], 'Reasoning effort')
    assert.equal(track().props['aria-valuetext'], 'High reasoning effort')
    assert.equal(teamSwitch().props['aria-label'], 'Agent teamwork')
    assert.equal(teamSwitch().props.title, 'Better on complex tasks, but uses more tokens.')
    assert.equal(h.modelButton.getAttribute('data-dsh-rs-hint'), 'Better on complex tasks, but uses more tokens.')
    assert.ok(textIn(hosts().find(n => n.props?.className === 'dsh-rs-level-label').children).includes('Reasoning level'))
    assert.ok(textIn(settingsRoot().children).includes('Reasoning slider'))
    client.setLocale('zh-CN')
    await h.settle(() => client.render())
    assert.equal(track().props['aria-label'], '思考强度')
    assert.equal(teamSwitch().props['aria-label'], '智能体团队协作')
    assert.equal(h.modelButton.getAttribute('data-dsh-rs-hint'), '复杂任务表现更优，但 token 开销更高。')
    assert.ok(textIn(settingsRoot().children).includes('思考强度滑块'))
  } finally { restore(); h.unmount() }
})

test('hovering or focusing the teamwork switch shows a short hint in place of the model name; leaving or blurring hides it', async () => {
  const restore = h.useDocument()
  try {
    const client = startClient()
    const render = () => client.render()
    await h.settle(render)
    const sw = () => teamSwitch()
    assert.equal(deck().props['data-dsh-rs-team-hint'], undefined)
    assert.equal(sw().props['aria-description'], '复杂任务表现更优，但 token 开销更高。')
    assert.equal(sw().props.title, '复杂任务表现更优，但 token 开销更高。')
    sw().props.onMouseEnter()
    await h.settle(render)
    assert.equal(deck().props['data-dsh-rs-team-hint'], 'shown')
    assert.equal(valueText(), 'High', 'the level header is untouched')
    sw().props.onMouseLeave()
    await h.settle(render)
    assert.equal(deck().props['data-dsh-rs-team-hint'], undefined)
    sw().props.onFocus()
    await h.settle(render)
    assert.equal(deck().props['data-dsh-rs-team-hint'], 'shown')
    sw().props.onBlur()
    await h.settle(render)
    assert.equal(deck().props['data-dsh-rs-team-hint'], undefined)
    // Hover does not change the stored preference or the title attribute on the row's button.
    assert.equal(client.calls.prefsWrite.length, 0)
  } finally { restore(); h.unmount() }
})

test('agent teamwork is a direct switch in the deck: on saves immediately; off asks first when a selection was recorded', async () => {
  const restore = h.useDocument()
  try {
    let team = { enabled: false }
    let projected = view('three', 'high')
    const first = deferred()
    const pendingSaves = [first.promise]
    const client = startClient({ team: () => team, projection: () => projected, setEnabled: async () => { const p = pendingSaves.shift(); return p ?? { ok: true, value: {} } } })
    const render = () => client.render()
    await h.settle(render)
    assert.equal(teamSwitch().props['aria-checked'], 'false')
    teamSwitch().props.onClick()
    await h.settle(render)
    assert.equal(teamSwitch().props['aria-checked'], 'true')
    assert.equal(teamSwitch().props['data-dsh-rs-team-pending'], 'true')
    assert.deepEqual(client.calls.setEnabled, [{ sessionId: 's-1', enabled: true }])
    team = { enabled: true }
    first.resolve({ ok: true, value: {} })
    await h.settle(render)
    assert.equal(teamSwitch().props['aria-checked'], 'true')
    assert.equal(teamSwitch().props['data-dsh-rs-team-pending'], undefined)
    teamSwitch().props.onClick()
    await h.settle(render)
    assert.equal(client.calls.setEnabled.length, 1, 'no save until confirmed')
    assert.equal(client.calls.dismissed, 1)
    assert.notEqual(portal(), undefined, 'dialog is portaled to the document body')
    assert.equal(portal().props.target, h.document.body)
    const d = dialog()
    assert.notEqual(d, undefined)
    const alert = hosts().find(n => n.props?.role === 'alertdialog')
    assert.notEqual(alert, undefined)
    assert.equal(alert.props['aria-modal'], 'true')
    assert.ok(alert.props['aria-labelledby'])
    assert.ok(alert.props['aria-describedby'])
    assert.ok(textIn(d.children).includes('确认关闭智能体团队协作？'))
    const cancel = hosts().find(n => n.props?.className === 'dsh-rs-btn')
    cancel.props.onClick()
    await h.settle(render)
    assert.equal(dialog(), undefined)
    assert.equal(client.calls.setEnabled.length, 1)
    assert.equal(teamSwitch().props['aria-checked'], 'true')
    teamSwitch().props.onClick()
    await h.settle(render)
    assert.notEqual(dialog(), undefined)
    const confirm = hosts().find(n => n.props?.className === 'dsh-rs-btn dsh-rs-btn-primary')
    const pendingOff = deferred()
    pendingSaves.push(pendingOff.promise)
    confirm.props.onClick()
    await h.settle(render)
    assert.deepEqual(client.calls.setEnabled[1], { sessionId: 's-1', enabled: false })
    const saving = hosts().find(n => n.props?.className === 'dsh-rs-dialog')
    assert.equal(saving.props['data-dsh-rs-dialog-state'], 'saving')
    assert.equal(hosts().find(n => n.props?.className === 'dsh-rs-btn dsh-rs-btn-primary').props.disabled, true)
    team = { enabled: false }
    pendingOff.resolve({ ok: true, value: {} })
    await h.settle(render)
    assert.equal(dialog(), undefined)
    assert.equal(teamSwitch().props['aria-checked'], 'false')
  } finally { restore(); h.unmount() }
})

test('turning teamwork off in a fresh session with no recorded selection saves without a confirmation', async () => {
  const restore = h.useDocument()
  try {
    const client = startClient({ team: { enabled: true }, projection: { lastUsed: null, next: null } })
    await h.settle(() => client.render())
    assert.equal(teamSwitch().props['aria-checked'], 'true')
    teamSwitch().props.onClick()
    await h.settle(() => client.render())
    assert.deepEqual(client.calls.setEnabled, [{ sessionId: 's-1', enabled: false }])
    assert.equal(dialog(), undefined)
  } finally { restore(); h.unmount() }
})

test('teamwork failures surface as a toast when the picker can report, and as an inline notice inside the dialog', async () => {
  const restore = h.useDocument()
  try {
    const client = startClient({ team: { enabled: false }, setEnabled: async () => ({ ok: false, error: { code: 'agent-team/failed', message: 'disk full' } }) })
    const render = () => client.render()
    await h.settle(render)
    teamSwitch().props.onClick()
    await h.settle(render)
    assert.deepEqual(client.calls.reported, ['无法确认智能体团队协作设置已保存，请重试：disk full'])
    assert.equal(teamSwitch().props['data-dsh-rs-team-pending'], undefined, 'pending clears after the failure')
    assert.equal(teamSwitch().props['aria-checked'], 'false', 'stays at the durable value')
    h.unmount()

    const second = startClient({ team: { enabled: true }, setEnabled: async () => ({ ok: false, error: { code: 'agent-team/failed', message: 'nope' } }) })
    await h.settle(() => second.render())
    teamSwitch().props.onClick()
    await h.settle(() => second.render())
    const confirm = hosts().find(n => n.props?.className === 'dsh-rs-btn dsh-rs-btn-primary')
    confirm.props.onClick()
    await h.settle(() => second.render())
    const d = dialog()
    assert.notEqual(d, undefined, 'dialog stays open on failure')
    assert.equal(hosts().find(n => n.props?.className === 'dsh-rs-dialog').props['data-dsh-rs-dialog-state'], 'failed')
    assert.ok(textIn(d.children).includes('无法确认智能体团队协作设置已保存，请重试：nope'))
    assert.equal(hosts().find(n => n.props?.className === 'dsh-rs-btn dsh-rs-btn-primary').props.disabled, false)
    const keyListener = h.document.documentListeners.find(l => l.type === 'keydown')
    assert.notEqual(keyListener, undefined)
    let stopped = false
    keyListener.fn({ key: 'Escape', preventDefault() {}, stopPropagation() { stopped = true } })
    await h.settle(() => second.render())
    assert.equal(dialog(), undefined)
    assert.equal(stopped, true)
  } finally { restore(); h.unmount() }
})

test('teamwork is hidden for subagent sessions the way the shipped option was', async () => {
  const restore = h.useDocument()
  try {
    const addressed = startClient()
    await open(addressed, { useSession: selector => selector({ subagent: { id: 'child' } }) })
    assert.equal(teamSwitch(), undefined)
    assert.notEqual(track(), undefined, 'the slider still works for an addressed child')
    h.unmount()
    const listed = startClient()
    await open(listed, { useSessions: selector => selector({ byId: { 's-1': { origin: 'subagent' } } }) })
    assert.equal(teamSwitch(), undefined)
    h.unmount()
    const noProjection = startClient({ team: 'missing' })
    await open(noProjection)
    assert.equal(teamSwitch(), undefined, 'hidden when the Host exposes no agentTeam projection')
  } finally { restore(); h.unmount() }
})

test('keyboard focus order inside the root pane: the hidden native rows are skipped and the slider takes its own arrows', async () => {
  const restore = h.useDocument()
  try {
    const client = startClient()
    await h.settle(() => client.render())
    const listener = h.menu.listeners.find(l => l.type === 'keydown')
    assert.notEqual(listener, undefined)
    assert.equal(listener.capture, true, 'capture phase, ahead of the shipped root handler')
    const model = { focus() { h.document.activeElement = model }, disabled: false, tabIndex: 0 }
    h.modelButton = model
    const t = track()
    const sw = teamSwitch()
    const trackEl = t.element
    const switchEl = sw.element
    assert.notEqual(trackEl, undefined, 'track ref is attached')
    assert.notEqual(switchEl, undefined, 'switch ref is attached')
    const press = (key, shiftKey = false) => {
      let prevented = false
      let stopped = false
      listener.fn({ key, shiftKey, isComposing: false, preventDefault() { prevented = true }, stopPropagation() { stopped = true } })
      return { prevented, stopped }
    }
    h.document.activeElement = model
    let r = press('ArrowDown')
    assert.deepEqual(r, { prevented: true, stopped: true })
    assert.equal(h.document.activeElement, trackEl)
    // On the slider the arrow keys belong to the slider itself (they change the level).
    r = press('ArrowUp')
    assert.equal(h.document.activeElement, trackEl)
    assert.deepEqual(r, { prevented: false, stopped: false })
    r = press('ArrowDown')
    assert.equal(h.document.activeElement, trackEl)
    assert.deepEqual(r, { prevented: false, stopped: false })
    // From the model row, ArrowUp wraps to the switch; from the switch, ArrowDown wraps back to the model row.
    h.document.activeElement = model
    r = press('ArrowUp')
    assert.deepEqual(r, { prevented: true, stopped: true })
    assert.equal(h.document.activeElement, switchEl, 'wraps backwards')
    r = press('ArrowDown')
    assert.equal(h.document.activeElement, model, 'wraps forwards')
    // Tab from the slider goes to the switch; Shift+Tab goes back to the model row.
    h.document.activeElement = trackEl
    r = press('Tab')
    assert.deepEqual(r, { prevented: true, stopped: true })
    assert.equal(h.document.activeElement, switchEl)
    h.document.activeElement = trackEl
    press('Tab', true)
    assert.equal(h.document.activeElement, model)
    // Tab from the switch dismisses the picker; Shift+Tab returns to the slider.
    h.document.activeElement = switchEl
    press('Tab', true)
    assert.equal(h.document.activeElement, trackEl)
    h.document.activeElement = switchEl
    press('Tab')
    assert.equal(client.calls.dismissed, 1)
    // Unrelated keys and focus outside the deck (the trigger) are left to the shipped handler.
    const before = client.calls.dismissed
    r = press('Escape')
    assert.deepEqual(r, { prevented: false, stopped: false })
    h.document.activeElement = { tagName: 'BUTTON' }
    r = press('ArrowDown')
    assert.deepEqual(r, { prevented: false, stopped: false })
    assert.equal(client.calls.dismissed, before)
  } finally { restore(); h.unmount() }
})

test('unmounting the deck clears pending work so a late answer cannot update a dead component', async () => {
  const restore = h.useDocument()
  try {
    const late = deferred()
    const client = startClient({ selectModel: () => late.promise })
    await h.settle(() => client.render())
    track().props.onKeyDown(keyEvent('ArrowRight'))
    await h.settle(() => client.render())
    assert.equal(client.calls.select.length, 1)
    h.unmount()
    late.resolve({ ok: false, error: { code: 'x', message: 'late' } })
    await new Promise(resolve => setImmediate(resolve))
    assert.equal(h.tree.length, 0)
    const fresh = startClient()
    await h.settle(() => fresh.render())
    assert.equal(valueText(), 'High')
    assert.equal(notice(), undefined)
  } finally { restore(); h.unmount() }
})

// --- settings page tests -----------------------------------------------------

test('settings page shows the saved colours and particle switch, with a live preview', async () => {
  const restore = h.useDocument()
  try {
    const client = startClient({ prefs: { lowColor: '#3b82f6', highColor: '#8b5cf6', particles: true } })
    await h.settle(() => client.render())
    assert.notEqual(settingsRoot(), undefined)
    const root = settingsRoot()
    const text = textIn(root.children)
    assert.ok(text.includes('思考强度滑块'))
    assert.ok(text.includes('强度颜色') && text.includes('粒子特效'))
    assert.deepEqual(colorInputs().map(n => [n.props['data-dsh-rs-color'], n.props.type, n.props.value]), [['low', 'color', '#3b82f6'], ['high', 'color', '#8b5cf6']])
    assert.deepEqual(hexInputs().map(n => [n.props['data-dsh-rs-hex'], n.props.type, n.props.value]), [['low', 'text', '#3b82f6'], ['high', 'text', '#8b5cf6']])
    assert.equal(prefSwitch().props.role, 'switch')
    assert.equal(prefSwitch().props['aria-checked'], 'true')
    assert.ok(particlesHint().includes('开启'))
    assert.ok(particlesHint().includes('覆盖'))
    const preview = hosts().find(n => n.props?.['data-dsh-rs-preview'] !== undefined)
    assert.equal(preview.props.style['--dsh-rs-low'], '#3b82f6')
    assert.equal(preview.props.style['--dsh-rs-high'], '#8b5cf6')
    assert.equal(settingsStatus().props['data-dsh-rs-settings-status'], 'idle')
    assert.equal(client.calls.prefsRead, 1)
  } finally { restore(); h.unmount() }
})

test('editing the hex field saves a normalized colour; the colour input also saves; the preview and the deck update', async () => {
  const restore = h.useDocument()
  try {
    const client = startClient()
    const render = () => client.render()
    await h.settle(render)
    const low = () => hexInputs().find(n => n.props['data-dsh-rs-hex'] === 'low')
    low().props.onChange({ target: { value: '#FF5500' } })
    await h.settle(render)
    assert.deepEqual(client.calls.prefsWrite, [{ lowColor: '#ff5500', highColor: '#8b5cf6', particles: true }])
    assert.equal(low().props.value, '#ff5500', 'after saving, the field shows the normalized saved colour')
    assert.equal(colorInputs()[0].props.value, '#ff5500', 'the colour input follows the saved value')
    const preview = hosts().find(n => n.props?.['data-dsh-rs-preview'] !== undefined)
    assert.equal(preview.props.style['--dsh-rs-low'], '#ff5500')
    // Deck picked the same preference up without another read.
    assert.equal(h.menu.style.getPropertyValue('--dsh-rs-low'), '#ff5500')
    assert.equal(deck().props['data-dsh-rs-strength'], mixColor('#ff5500', '#8b5cf6', 0.5))
    assert.equal(client.calls.prefsRead, 1)
    // Native colour picker input.
    colorInputs()[1].props.onChange({ target: { value: '#00c896' } })
    await h.settle(render)
    assert.deepEqual(client.calls.prefsWrite[1], { lowColor: '#ff5500', highColor: '#00c896', particles: true })
    assert.equal(hexInputs()[1].props.value, '#00c896')
    assert.equal(client.stored.highColor, '#00c896')
    assert.equal(client.stored.lowColor, '#ff5500')
  } finally { restore(); h.unmount() }
})

test('an invalid hex value shows an error, saves nothing, and blur restores the saved colour', async () => {
  const restore = h.useDocument()
  try {
    const client = startClient({ prefs: { lowColor: '#ff5500', highColor: '#8b5cf6', particles: true } })
    const render = () => client.render()
    await h.settle(render)
    const low = () => hexInputs().find(n => n.props['data-dsh-rs-hex'] === 'low')
    low().props.onChange({ target: { value: '#12' } })
    await h.settle(render)
    assert.equal(client.calls.prefsWrite.length, 0)
    assert.equal(low().props['aria-invalid'], 'true')
    const error = hosts().find(n => n.props?.role === 'alert' && typeof n.props.className === 'string' && n.props.className.includes('dsh-rs-set-error'))
    assert.notEqual(error, undefined)
    assert.ok(textIn(error.children).includes('6 位十六进制'))
    assert.equal(client.stored.lowColor, '#ff5500', 'nothing was saved')
    low().props.onBlur()
    await h.settle(render)
    assert.equal(low().props.value, '#ff5500', 'restored to the saved colour')
    assert.equal(low().props['aria-invalid'], undefined)
    assert.equal(hosts().find(n => n.props?.className === 'dsh-rs-set-error'), undefined)
    assert.equal(client.calls.prefsWrite.length, 0)
  } finally { restore(); h.unmount() }
})

test('the particle switch saves the flag, swaps the explanation, and hides particles in the deck', async () => {
  const restore = h.useDocument()
  try {
    const client = startClient()
    const render = () => client.render()
    await h.settle(render)
    assert.equal(prefSwitch().props['aria-checked'], 'true')
    assert.equal(particles().length, 21)
    prefSwitch().props.onClick()
    await h.settle(render)
    assert.deepEqual(client.calls.prefsWrite, [{ lowColor: '#3b82f6', highColor: '#8b5cf6', particles: false }])
    assert.equal(prefSwitch().props['aria-checked'], 'false')
    assert.ok(particlesHint().includes('关闭'))
    assert.ok(particlesHint().includes('只显示强度颜色'))
    assert.equal(track().props['data-dsh-rs-particles'], 'off')
    assert.equal(particles().length, 0)
    assert.deepEqual(ticks().map(d => d.props['data-dsh-rs-tick-on']), ['true', 'true', 'false'], 'the dots inside the pill are back')
    prefSwitch().props.onClick()
    await h.settle(render)
    assert.deepEqual(client.calls.prefsWrite[1], [{ lowColor: '#3b82f6', highColor: '#8b5cf6', particles: false }, { lowColor: '#3b82f6', highColor: '#8b5cf6', particles: true }][1])
    assert.equal(particles().length, 21)
    assert.equal(ticks().length, 1)
  } finally { restore(); h.unmount() }
})

test('restore defaults writes the default colours and particles on', async () => {
  const restore = h.useDocument()
  try {
    const client = startClient({ prefs: { lowColor: '#22c55e', highColor: '#ec4899', particles: false } })
    const render = () => client.render()
    await h.settle(render)
    assert.equal(prefSwitch().props['aria-checked'], 'false')
    resetButton().props.onClick()
    await h.settle(render)
    assert.deepEqual(client.calls.prefsWrite, [{ ...DEFAULT_PREFS }])
    assert.equal(settingsStatus().props['data-dsh-rs-settings-status'], 'saved')
    assert.ok(textIn(settingsStatus().children).includes('已保存'))
    assert.deepEqual(colorInputs().map(n => n.props.value), ['#3b82f6', '#8b5cf6'])
    assert.equal(prefSwitch().props['aria-checked'], 'true')
    assert.equal(h.menu.style.getPropertyValue('--dsh-rs-low'), '#3b82f6')
  } finally { restore(); h.unmount() }
})

test('the status line shows Saving while a write is in flight, Saved briefly on success, then clears itself', async () => {
  const restore = h.useDocument()
  const restoreTimers = useFakeTimers()
  try {
    const pending = deferred()
    let writes = 0
    const client = startClient({
      prefsWrite: async prefs => { writes += 1; return writes === 1 ? pending.promise : { ok: true, prefs } },
    })
    const render = () => client.render()
    await h.settle(render)
    assert.equal(settingsStatus().props['data-dsh-rs-settings-status'], 'idle')
    prefSwitch().props.onClick()
    await h.settle(render)
    assert.equal(settingsStatus().props['data-dsh-rs-settings-status'], 'saving')
    assert.ok(textIn(settingsStatus().children).includes('正在保存'))
    assert.equal(prefSwitch().props.disabled, true, 'controls are held while saving')
    assert.equal(resetButton().props.disabled, true)
    assert.equal(track().props['data-dsh-rs-particles'], 'off', 'the deck already shows the optimistic value')
    pending.resolve({ ok: true, prefs: { ...DEFAULT_PREFS, particles: false } })
    await h.settle(render)
    assert.equal(settingsStatus().props['data-dsh-rs-settings-status'], 'saved')
    assert.ok(textIn(settingsStatus().children).includes('已保存'))
    assert.equal(prefSwitch().props.disabled, false)
    const noteTimer = timers.find(t => t.ms === 1800)
    assert.notEqual(noteTimer, undefined, 'the Saved note clears after a short delay')
    noteTimer.fn()
    await h.settle(render)
    assert.equal(settingsStatus().props['data-dsh-rs-settings-status'], 'idle')
    assert.equal(textIn(settingsStatus().children), '')
  } finally { restoreTimers(); restore(); h.unmount() }
})

test('a failed save reverts the setting to the last confirmed value and reports the error inline', async () => {
  const restore = h.useDocument()
  try {
    const client = startClient({
      prefsWrite: async () => ({ ok: false, error: { code: 'write-failed', message: 'disk full' } }),
    })
    const render = () => client.render()
    await h.settle(render)
    prefSwitch().props.onClick()
    await h.settle(render)
    assert.equal(settingsStatus().props['data-dsh-rs-settings-status'], 'error')
    assert.ok(textIn(settingsStatus().children).includes('disk full'))
    assert.equal(prefSwitch().props['aria-checked'], 'true', 'reverted to the confirmed value')
    assert.equal(track().props['data-dsh-rs-particles'], 'on')
    h.unmount()

    const broken = startClient({ prefsRead: 'fail' })
    await h.settle(() => broken.render())
    // The deck still renders with the default appearance; the settings page can still save.
    assert.equal(track().props['data-dsh-rs-particles'], 'on')
    assert.equal(deck().props['data-dsh-rs-strength'], '#636ff6')
  } finally { restore(); h.unmount() }
})

// --- v0.3.1: moving particles and the draggable settings preview ---------------

test('every particle carries its own motion parameters: a drift distance, sparkles a spin, distinct negative delays', async () => {
  const restore = h.useDocument()
  try {
    const client = startClient()
    await h.settle(() => client.render())
    const all = particles()
    assert.equal(all.length, 21)
    const dxs = all.map(p => parseFloat(p.props.style['--dsh-rs-p-dx']))
    const dys = all.map(p => parseFloat(p.props.style['--dsh-rs-p-dy']))
    const durs = all.map(p => parseFloat(p.props.style['--dsh-rs-p-dur']))
    const delays = all.map(p => parseFloat(p.props.style['--dsh-rs-p-delay']))
    assert.ok(dxs.every(Number.isFinite) && dys.every(Number.isFinite), 'every particle has numeric drift offsets')
    assert.ok(dxs.every(dx => Math.abs(dx) >= 10), 'every particle drifts at least 10 px horizontally')
    assert.ok(dys.every(dy => Math.abs(dy) >= 1.5), 'and a little vertically')
    assert.ok(dxs.some(dx => dx > 0) && dxs.some(dx => dx < 0), 'particles drift in both directions')
    assert.ok(new Set(dxs.map(dx => dx.toFixed(1))).size >= 10, 'distances vary between particles')
    assert.ok(durs.every(d => d >= 2.9 && d <= 6.1), 'each particle has its own drift period')
    assert.ok(delays.every(d => d < 0), 'negative delays: the field is already mid-motion on first paint')
    assert.ok(new Set(delays.map(d => d.toFixed(2))).size >= 10, 'phases differ so the field never pulses in unison')
    for (const p of all) {
      if (p.props['data-dsh-rs-particle'] === 'star') assert.equal(p.props.style['--dsh-rs-p-rot'], '360deg', 'sparkles spin a full turn')
      else assert.equal(p.props.style['--dsh-rs-p-rot'], '0deg', 'dots only drift')
    }
    // The particles sit inside the fill's clipped layer, so drift never spills past the crossed part.
    const field = particleField()
    assert.equal(field.props['aria-hidden'], 'true')
    // No JavaScript timer drives the motion: it is pure CSS animation.
    const restoreTimers = useFakeTimers()
    try {
      track().props.onPointerMove({ clientX: xFor(0.8), pointerId: 7 })
      track().props.onKeyDown(keyEvent('ArrowLeft'))
      await h.settle(() => client.render())
      assert.equal(timers.length, 0)
    } finally { restoreTimers() }
  } finally { restore(); h.unmount() }
})

test('the settings preview is a real draggable mini slider that mirrors the deck without saving anything', async () => {
  const restore = h.useDocument()
  try {
    const client = startClient()
    const render = () => client.render()
    await h.settle(render)
    const pv = () => previewTrack()
    assert.equal(pv().props.role, 'slider')
    assert.equal(pv().props.tabIndex, 0)
    assert.equal(pv().props['aria-label'], '试一试强度渐变')
    assert.equal(pv().props['aria-valuemin'], 0)
    assert.equal(pv().props['aria-valuemax'], 100)
    assert.equal(pv().props['aria-valuenow'], 62)
    assert.equal(pv().props['aria-valuetext'], '强度 62%')
    assert.equal(pv().props['data-dsh-rs-preview-fraction'], 0.62)
    assert.equal(pv().props.style['--dsh-rs-low'], '#3b82f6')
    assert.equal(pv().props.style['--dsh-rs-high'], '#8b5cf6')
    assert.equal(pv().props.style['--dsh-rs-strength'], mixColor('#3b82f6', '#8b5cf6', 0.62))
    assert.equal(previewReadout(), '62%')
    // Rest state mirrors the deck with particles on: 21 moving particles in the crossed part, only the uncrossed dots visible.
    assert.equal(previewParticles().length, 21)
    assert.equal(previewParticles().filter(p => p.props['data-dsh-rs-preview-particle'] === 'star').length, 4)
    assert.ok(previewParticles().every(p => parseFloat(p.props.style['--dsh-rs-p-dx']) !== 0 && parseFloat(p.props.style['--dsh-rs-p-delay']) < 0))
    assert.deepEqual(previewDots().map(d => d.props['data-dsh-rs-preview-dot-on']), ['false', 'false'], 'stops at 0.75 and 1.0 are still ahead of 0.62')
    // The preview slider and the deck slider are distinct elements: the preview never becomes the deck.
    assert.notEqual(pv(), track())
    const before = { writes: client.calls.prefsWrite.length, reads: client.calls.prefsRead, selects: client.calls.select.length, deck: deck().props['data-dsh-rs-strength'], deckFraction: track().props['data-dsh-rs-fraction'] }
    // Real pointer interaction on the preview: its rect in the harness is 120 wide starting at x=100 (inset 13 => 94 usable).
    const px = f => 113 + f * 94
    pv().props.onPointerDown(pointer(px(0.62)))
    await h.settle(render)
    assert.equal(pv().props['data-dsh-rs-preview-dragging'], 'true')
    pv().props.onPointerMove({ clientX: px(0.2), pointerId: 7 })
    await h.settle(render)
    assert.equal(pv().props['data-dsh-rs-preview-fraction'], 0.2, 'thumb follows the pointer continuously (no snapping to stops)')
    assert.equal(pv().props['aria-valuenow'], 20)
    assert.equal(pv().props['aria-valuetext'], '强度 20%')
    assert.equal(pv().props.style['--dsh-rs-strength'], mixColor('#3b82f6', '#8b5cf6', 0.2))
    assert.equal(previewReadout(), '20%')
    assert.ok(previewFill().props.style.width.includes('* 0.2)'), 'fill edge follows the thumb')
    assert.ok(previewThumb().props.style.left.includes('* 0.2)'))
    assert.equal(previewParticles().length, 21, 'particles remain while dragging')
    assert.equal(previewDots().length, 4, 'only the four uncrossed dots remain')
    pv().props.onPointerMove({ clientX: px(0.8), pointerId: 7 })
    await h.settle(render)
    assert.equal(pv().props['data-dsh-rs-preview-fraction'], 0.8)
    assert.equal(pv().props.style['--dsh-rs-strength'], mixColor('#3b82f6', '#8b5cf6', 0.8))
    assert.equal(previewDots().length, 1)
    pv().props.onPointerMove({ clientX: px(1.5), pointerId: 7 })
    await h.settle(render)
    assert.equal(pv().props['data-dsh-rs-preview-fraction'], 1, 'clamped at the high end')
    assert.equal(pv().props['aria-valuenow'], 100)
    assert.equal(previewDots().length, 0)
    pv().props.onPointerUp({ pointerId: 7 })
    await h.settle(render)
    assert.equal(pv().props['data-dsh-rs-preview-dragging'], undefined)
    assert.equal(pv().props['data-dsh-rs-preview-fraction'], 1, 'the preview thumb stays where it was left (unlike the deck it has no stop to snap to)')
    // Keyboard: arrows step 10 %, PageUp/Down 25 %, Home/End the ends.
    const press = async (key) => { let prevented = false; pv().props.onKeyDown({ key, preventDefault() { prevented = true }, stopPropagation() {} }); await h.settle(render); return prevented }
    assert.equal(await press('ArrowLeft'), true)
    assert.equal(pv().props['aria-valuenow'], 90)
    assert.equal(await press('PageDown'), true)
    assert.equal(pv().props['aria-valuenow'], 65)
    assert.equal(await press('Home'), true)
    assert.equal(pv().props['aria-valuenow'], 0)
    assert.equal(pv().props.style['--dsh-rs-strength'], '#3b82f6')
    assert.equal(previewDots().length, 4, 'all four higher dots are uncrossed at 0 %')
    assert.equal(await press('End'), true)
    assert.equal(pv().props['aria-valuenow'], 100)
    assert.equal(pv().props.style['--dsh-rs-strength'], '#8b5cf6')
    assert.equal(await press('a'), false, 'unrelated keys are ignored')
    assert.equal(pv().props['aria-valuenow'], 100)
    // Nothing the preview did touched preferences, the deck or the model selection.
    assert.equal(client.calls.prefsWrite.length, before.writes, 'dragging the preview never saves a preference')
    assert.equal(client.calls.prefsRead, before.reads, 'no extra reads')
    assert.equal(client.calls.select.length, before.selects, 'dragging the preview never changes the reasoning level')
    assert.equal(deck().props['data-dsh-rs-strength'], before.deck, 'the deck keeps its own strength')
    assert.equal(track().props['data-dsh-rs-fraction'], before.deckFraction)
    assert.equal(valueText(), 'High')
  } finally { restore(); h.unmount() }
})

test('the preview follows the current colours and particle switch: moving particles when on, in-pill dots when off', async () => {
  const restore = h.useDocument()
  try {
    const client = startClient({ prefs: { lowColor: '#ff5500', highColor: '#00c896', particles: true } })
    const render = () => client.render()
    await h.settle(render)
    const pv = () => previewTrack()
    assert.equal(pv().props.style['--dsh-rs-low'], '#ff5500')
    assert.equal(pv().props.style['--dsh-rs-high'], '#00c896')
    assert.equal(pv().props.style['--dsh-rs-strength'], mixColor('#ff5500', '#00c896', 0.62))
    assert.equal(previewParticles().length, 21)
    assert.deepEqual(previewDots().map(d => d.props['data-dsh-rs-preview-dot-on']), ['false', 'false'])
    // Custom colour typed in: the preview recolours at once.
    hexInputs()[0].props.onChange({ target: { value: '#123456' } })
    await h.settle(render)
    assert.equal(pv().props.style['--dsh-rs-low'], '#123456')
    assert.equal(pv().props.style['--dsh-rs-strength'], mixColor('#123456', '#00c896', 0.62))
    // Particles off: the preview shows the dots inside its pill, lit up to the thumb.
    prefSwitch().props.onClick()
    await h.settle(render)
    assert.equal(previewParticles().length, 0, 'no particle elements in the preview when off')
    assert.deepEqual(previewDots().map(d => d.props['data-dsh-rs-preview-dot-on']), ['true', 'true', 'true', 'false', 'false'])
    // Moving the preview thumb with particles off lights/unlights dots with the fill edge.
    pv().props.onPointerDown(pointer(113 + 0.3 * 94))
    await h.settle(render)
    assert.equal(pv().props['data-dsh-rs-preview-fraction'], 0.3)
    assert.deepEqual(previewDots().map(d => d.props['data-dsh-rs-preview-dot-on']), ['true', 'true', 'false', 'false', 'false'])
    pv().props.onPointerUp({ pointerId: 7 })
    await h.settle(render)
    // Back on: the moving field returns, covering the crossed dots, and the thumb stays at 30 %.
    prefSwitch().props.onClick()
    await h.settle(render)
    assert.equal(pv().props['data-dsh-rs-preview-fraction'], 0.3, 'preview thumb position is local UI state and survives a preference change')
    assert.equal(previewParticles().length, 21)
    assert.deepEqual(previewDots().map(d => d.props['data-dsh-rs-preview-dot-on']), ['false', 'false', 'false'], 'the two crossed dots (0 % and 25 %) are replaced by particles; the three ahead stay grey')
    // Reset: colours and particles go back to defaults; the preview thumb stays where it was left.
    resetButton().props.onClick()
    await h.settle(render)
    assert.equal(pv().props.style['--dsh-rs-low'], '#3b82f6')
    assert.equal(pv().props.style['--dsh-rs-high'], '#8b5cf6')
    assert.equal(pv().props['data-dsh-rs-preview-fraction'], 0.3)
    assert.equal(previewParticles().length, 21)
    assert.equal(previewReadout(), '30%')
  } finally { restore(); h.unmount() }
})

test('the preview survives re-renders by unrelated settings and never schedules timers; unmount cleans up', async () => {
  const restore = h.useDocument()
  const restoreTimers = useFakeTimers()
  try {
    const client = startClient()
    const render = () => client.render()
    await h.settle(render)
    previewTrack().props.onPointerDown(pointer(113 + 0.4 * 94))
    await h.settle(render)
    previewTrack().props.onPointerUp({ pointerId: 7 })
    await h.settle(render)
    assert.equal(previewTrack().props['aria-valuenow'], 40)
    // Toggling the particle switch and typing an invalid hex do not reset the preview position.
    prefSwitch().props.onClick()
    await h.settle(render)
    hexInputs()[1].props.onChange({ target: { value: 'nope' } })
    await h.settle(render)
    assert.equal(previewTrack().props['aria-valuenow'], 40)
    assert.equal(timers.filter(t => t.ms === 1800).length, 1, 'only the Saved note timer exists; motion is CSS, not timers')
    h.unmount()
    const timersAfter = timers.length
    assert.equal(h.tree.length, 0)
    await new Promise(resolve => setImmediate(resolve))
    assert.equal(timers.length, timersAfter)
  } finally { restoreTimers(); restore(); h.unmount() }
})

// --- DSH 0.4: teamwork switch also remembers the default for new root sessions ---------------

test('DSH 0.4: enabling teamwork in the deck saves the session value and then the new-session default', async () => {
  const restore = h.useDocument()
  try {
    const order = []
    let team = { enabled: false }
    const client = startClient({
      team: () => team,
      setEnabled: async (sessionId, enabled) => { order.push(['session', sessionId, enabled]); team = { enabled }; return { ok: true, value: { enabled } } },
      configForms: async (field, value) => { order.push(['default', field, value]); return true },
    })
    const render = () => client.render()
    await h.settle(render)
    teamSwitch().props.onClick()
    await h.settle(render)
    assert.deepEqual(order, [['session', 's-1', true], ['default', 'defaultEnabled', true]], 'setEnabled first, then the configForms default')
    assert.deepEqual(client.calls.teamDefaults, [{ id: 'agent-team', field: 'defaultEnabled', value: true }])
    assert.equal(teamSwitch().props['aria-checked'], 'true')
    assert.equal(teamSwitch().props['data-dsh-rs-team-pending'], undefined)
    assert.equal(client.calls.reported, undefined, 'no warning when the default saved')
  } finally { restore(); h.unmount() }
})

test('DSH 0.4: turning teamwork off for a fresh session also saves the new-session default as false', async () => {
  const restore = h.useDocument()
  try {
    let team = { enabled: true }
    const client = startClient({
      team: () => team,
      projection: { lastUsed: null, next: null },
      setEnabled: async (sessionId, enabled) => { team = { enabled }; return { ok: true, value: { enabled } } },
    })
    const render = () => client.render()
    await h.settle(render)
    teamSwitch().props.onClick()
    await h.settle(render)
    assert.deepEqual(client.calls.setEnabled, [{ sessionId: 's-1', enabled: false }])
    assert.deepEqual(client.calls.teamDefaults, [{ id: 'agent-team', field: 'defaultEnabled', value: false }])
    assert.equal(teamSwitch().props['aria-checked'], 'false')
    assert.equal(client.calls.reported, undefined)
  } finally { restore(); h.unmount() }
})

test('DSH 0.4: if saving the new-session default fails, the switch stays on and the deck reports the warning', async () => {
  const restore = h.useDocument()
  try {
    let team = { enabled: false }
    const client = startClient({
      team: () => team,
      setEnabled: async (sessionId, enabled) => { team = { enabled }; return { ok: true, value: { enabled } } },
      configForms: async () => false,
    })
    const render = () => client.render()
    await h.settle(render)
    teamSwitch().props.onClick()
    await h.settle(render)
    assert.equal(teamSwitch().props['aria-checked'], 'true', 'the session switch was saved and is not reverted')
    assert.equal(teamSwitch().props['data-dsh-rs-team-pending'], undefined)
    assert.deepEqual(client.calls.reported, ['本次会话已切换，无法确认新会话的默认值是否已保存'])
    assert.equal(client.calls.teamDefaults.length, 1)

    // The configForms service rejecting is treated the same way.
    h.unmount()
    let teamB = { enabled: false }
    const second = startClient({
      team: () => teamB,
      setEnabled: async (sessionId, enabled) => { teamB = { enabled }; return { ok: true, value: { enabled } } },
      configForms: async () => { throw new Error('read-only settings') },
    })
    await h.settle(() => second.render())
    teamSwitch().props.onClick()
    await h.settle(() => second.render())
    assert.equal(teamSwitch().props['aria-checked'], 'true')
    assert.deepEqual(second.calls.reported, ['本次会话已切换，无法确认新会话的默认值是否已保存'])

    // English copy for the same warning.
    h.unmount()
    let teamC = { enabled: false }
    const third = startClient({
      locale: 'en',
      team: () => teamC,
      setEnabled: async (sessionId, enabled) => { teamC = { enabled }; return { ok: true, value: { enabled } } },
      configForms: async () => false,
    })
    await h.settle(() => third.render())
    teamSwitch().props.onClick()
    await h.settle(() => third.render())
    assert.deepEqual(third.calls.reported, ['Team mode changed for this session. Could not confirm the default was saved for new sessions.'])
  } finally { restore(); h.unmount() }
})

test('DSH 0.4: a failed or unavailable session toggle never attempts to save the new-session default', async () => {
  const restore = h.useDocument()
  try {
    const failing = startClient({ team: { enabled: false }, setEnabled: async () => ({ ok: false, error: { code: 'agent-team/failed', message: 'disk full' } }) })
    await h.settle(() => failing.render())
    teamSwitch().props.onClick()
    await h.settle(() => failing.render())
    assert.equal(failing.calls.setEnabled.length, 1)
    assert.equal(failing.calls.teamDefaults.length, 0, 'no default written when the session value was not saved')
    assert.equal(failing.calls.reported.length, 1)
    assert.ok(failing.calls.reported[0].includes('disk full'))
  } finally { restore(); h.unmount() }
})

test('DSH 0.4: an older or reduced client without the configForms service still switches teamwork normally', async () => {
  const restore = h.useDocument()
  try {
    for (const configForms of ['missing', 'no-form']) {
      h.unmount()
      let team = { enabled: false }
      const client = startClient({ team: () => team, setEnabled: async (sessionId, enabled) => { team = { enabled }; return { ok: true, value: { enabled } } }, configForms })
      const render = () => client.render()
      await h.settle(render)
      teamSwitch().props.onClick()
      await h.settle(render)
      assert.deepEqual(client.calls.setEnabled, [{ sessionId: 's-1', enabled: true }], `setEnabled called with configForms=${configForms}`)
      assert.equal(teamSwitch().props['aria-checked'], 'true')
      assert.equal(teamSwitch().props['data-dsh-rs-team-pending'], undefined)
      assert.equal(client.calls.teamDefaults.length, 0)
      assert.equal(client.calls.reported, undefined, 'no warning without the forms service')
    }
  } finally { restore(); h.unmount() }
})

test('DSH 0.4: confirming teamwork off also saves the new-session default; a default-save failure closes the dialog and shows a warning toast', async () => {
  const restore = h.useDocument()
  const restoreTimers = useFakeTimers()
  try {
    let team = { enabled: true }
    const client = startClient({
      team: () => team,
      setEnabled: async (sessionId, enabled) => { team = { enabled }; return { ok: true, value: { enabled } } },
      configForms: async () => false,
    })
    const render = () => client.render()
    await h.settle(render)
    teamSwitch().props.onClick()
    await h.settle(render)
    assert.notEqual(dialog(), undefined)
    const confirm = hosts().find(n => n.props?.className === 'dsh-rs-btn dsh-rs-btn-primary')
    confirm.props.onClick()
    await h.settle(render)
    assert.equal(dialog(), undefined, 'the dialog closes: the session switch itself succeeded')
    assert.deepEqual(client.calls.setEnabled, [{ sessionId: 's-1', enabled: false }])
    assert.deepEqual(client.calls.teamDefaults, [{ id: 'agent-team', field: 'defaultEnabled', value: false }])
    assert.equal(teamSwitch().props['aria-checked'], 'false')
    assert.equal(client.calls.reported, undefined, 'the shell.overlay slot gets no props, so the overlay owns the warning')
    const toast = () => hosts().find(n => n.props?.['data-dsh-rs-team-toast'] !== undefined)
    assert.notEqual(toast(), undefined, 'a toast is portaled to the body')
    assert.equal(toast().props.role, 'status')
    assert.ok(textIn(toast().children).includes('本次会话已切换，无法确认新会话的默认值是否已保存'))
    const timer = timers.find(t => t.ms === 5000)
    assert.notEqual(timer, undefined, 'the toast clears itself after a few seconds')
    timer.fn()
    await h.settle(render)
    assert.equal(toast(), undefined)
    // Dismiss button also clears a toast early.
    h.unmount()
    let teamB = { enabled: true }
    const second = startClient({
      team: () => teamB,
      setEnabled: async (sessionId, enabled) => { teamB = { enabled }; return { ok: true, value: { enabled } } },
      configForms: async () => { throw new Error('offline') },
    })
    await h.settle(() => second.render())
    teamSwitch().props.onClick()
    await h.settle(() => second.render())
    hosts().find(n => n.props?.className === 'dsh-rs-btn dsh-rs-btn-primary').props.onClick()
    await h.settle(() => second.render())
    const toastB = () => hosts().find(n => n.props?.['data-dsh-rs-team-toast'] !== undefined)
    assert.notEqual(toastB(), undefined)
    hosts().find(n => n.props?.className === 'dsh-rs-toast-close').props.onClick()
    await h.settle(() => second.render())
    assert.equal(toastB(), undefined)
    h.unmount()
    // A successful default save shows no toast at all.
    const timersBefore = timers.length
    let teamC = { enabled: true }
    const third = startClient({
      team: () => teamC,
      setEnabled: async (sessionId, enabled) => { teamC = { enabled }; return { ok: true, value: { enabled } } },
    })
    await h.settle(() => third.render())
    teamSwitch().props.onClick()
    await h.settle(() => third.render())
    hosts().find(n => n.props?.className === 'dsh-rs-btn dsh-rs-btn-primary').props.onClick()
    await h.settle(() => third.render())
    assert.equal(hosts().find(n => n.props?.['data-dsh-rs-team-toast'] !== undefined), undefined)
    assert.equal(third.calls.teamDefaults.length, 1)
    assert.equal(timers.slice(timersBefore).filter(t => t.ms === 5000).length, 0, 'no toast timer when the default saved')
  } finally { restoreTimers(); restore(); h.unmount() }
})
