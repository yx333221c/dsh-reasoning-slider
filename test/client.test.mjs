/**
 * Client tests for the v0.2 reasoning deck.
 *
 * `client.js` is a browser module (`window.__ModuleLoader__.load`), so it is
 * evaluated here against a tiny stateful hooks runtime (`harness.mjs`). The
 * tests drive the real generated bundle: the registrations it makes, the DOM
 * it produces inside the shipped picker, the pointer/keyboard behaviour of the
 * slider, the inline agent-teamwork switch and the confirmation dialog.
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { createHarness, textIn, deferred } from '../test-support/harness.mjs'

const source = readFileSync(new URL('../client.js', import.meta.url), 'utf8')
const h = createHarness()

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

function startClient({ catalog = CATALOG, projection = view(), team = { enabled: false }, selectModel, selectModelByUser, setEnabled, subagentAddress, locale = 'zh', session, sessions } = {}) {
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
  const calls = { catalog: 0, select: [], byUser: [], setEnabled: [] }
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
  const ctx = {
    get(name) {
      if (name === 'remote') return remote
      if (name === 'sessions') return { subagentAddress: id => (typeof subagentAddress === 'function' ? subagentAddress(id) : subagentAddress) }
      if (name === 'locale') return localeService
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
  const Deck = optionRegistration.component
  const Overlay = overlayRegistration.component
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
    exported, ctx, Deck, Overlay, calls, remote, optionRegistration, overlayRegistration, portals,
    get style() { return h.document?.head.children.find(node => node.dataset.dshReasoningSlider !== undefined) },
    setLocale(next) { activeLocale = next; for (const fn of [...localeListeners]) fn() },
    render(props = {}) {
      const p = { ...baseProps, ...props }
      if (session === 'omit') delete p.sessionId
      return [{ type: Deck, props: p }, { type: Overlay, props: { ...p, sessionId: undefined } }]
    },
  }
}

// --- timers: capture the celebration timeout so tests can advance it ---------

const realSetTimeout = globalThis.setTimeout
const realClearTimeout = globalThis.clearTimeout
let timers = []
function useFakeTimers() {
  timers = []
  globalThis.setTimeout = (fn, ms) => { const timer = { fn, ms, cleared: false }; timers.push(timer); return timer }
  globalThis.clearTimeout = timer => { if (timer) timer.cleared = true }
  return () => { globalThis.setTimeout = realSetTimeout; globalThis.clearTimeout = realClearTimeout }
}
function fireTimers(ms) {
  for (const timer of timers.filter(t => !t.cleared && (ms === undefined || t.ms === ms))) { timer.cleared = true; timer.fn() }
}

// --- selectors ---------------------------------------------------------------

const hosts = () => h.hosts()
const track = () => hosts().find(node => node.props?.role === 'slider')
const deck = () => hosts().find(node => node.props?.['data-dsh-rs-deck'] !== undefined)
const teamSwitch = () => hosts().find(node => node.props?.['data-dsh-rs-team'] !== undefined)
const ticks = () => hosts().filter(node => node.props?.['data-dsh-rs-tick'] !== undefined)
const valueText = () => { const node = hosts().find(n => n.props?.['data-dsh-rs-value'] !== undefined); return node === undefined ? '' : textIn(node.children) }
const sparks = () => hosts().filter(node => node.props?.['data-dsh-rs-sparks'] !== undefined)
const notice = () => hosts().find(node => node.props?.role === 'alert')
const dialog = () => hosts().find(node => node.props?.['data-dsh-rs-team-dialog'] !== undefined)
const portal = () => hosts().find(node => node.type === 'portal')

// Track rect in the harness: left 100, width 120, inset 14 => usable span [114, 206].
const xFor = fraction => 114 + fraction * 92
function pointer(clientX, extra = {}) {
  return { clientX, pointerId: 7, button: 0, preventDefault() {}, stopPropagation() {}, currentTarget: { setPointerCapture() {}, releasePointerCapture() {}, focus() {} }, ...extra }
}

async function open(client, props = {}) {
  const tree = await h.settle(() => client.render(props))
  return tree
}

// --- tests -------------------------------------------------------------------

test('registers only inside the shipped picker and the frame overlay; the trigger and model list are not replaced', () => {
  const restore = h.useDocument()
  try {
    const client = startClient()
    const seats = client.ctx.slots.injected.map(entry => entry.seat)
    assert.deepEqual(seats, ['conversation.input.model.options', 'shell.overlay'])
    assert.equal(seats.includes('conversation.input.model'), false, 'the native trigger and model list stay in place')
    assert.equal(seats.includes('conversation.input.right'), false, 'the old inline composer chip is gone')
    for (const needed of ['slots', 'locale', 'sessions', 'remote', 'remote.models', 'remote.session', 'remote.agentTeams']) assert.ok(client.exported.inject.includes(needed), `declares ${needed}`)
    assert.equal(client.calls.catalog, 0, 'nothing is fetched until the deck is actually rendered')
    assert.equal(h.document.head.children.length, 1, 'one stylesheet installed')
    assert.equal(h.document.head.children[0].dataset.dshReasoningSlider, '')
  } finally { restore(); h.unmount() }
})

test('the stylesheet follows the theme: alias tokens for surfaces and static palette tokens for the violet accent only', () => {
  const restore = h.useDocument()
  try {
    const client = startClient()
    const css = client.style.textContent
    // Colours come from theme tokens; the only literal colours are fallbacks inside var().
    const withoutVars = css.replace(/var\([^)]*\)/g, '')
    assert.doesNotMatch(withoutVars, /#[0-9a-f]{3,8}\b|rgba?\(/i, 'no literal palette colours outside var() fallbacks')
    assert.ok(css.includes('--dsh-rs-accent-a: var(--dsw-static-violet-600'))
    assert.ok(css.includes('--dsh-rs-on-fill: var(--dsw-alias-label-on-color'))
    assert.ok(css.includes('--dsw-alias-label-secondary'))
    assert.ok(css.includes('--dsw-alias-state-done-primary'))
    assert.ok(css.includes('--dsw-alias-state-error-primary'))
    // The native reasoning row and the shipped teamwork summary are hidden only while our root pane is on screen.
    assert.match(css, /\[data-model-menu\]\[data-dsh-rs-panel="root"\] > button\[role="menuitem"\]:not\(:has\(\[data-provider-id\]\)\) \{ display: none !important; \}/)
    assert.match(css, /\[data-model-menu\]\[data-dsh-rs-panel="root"\] \[data-model-menu-pane="agent-team"\] \{ display: none !important; \}/)
    assert.match(css, /@media \(prefers-reduced-motion: reduce\)/)
  } finally { restore(); h.unmount() }
})

test('renders the level header, the free-drag slider and the dots; the top level is shown with the infinity thumb', async () => {
  const restore = h.useDocument()
  try {
    const client = startClient()
    await open(client)
    assert.equal(client.calls.catalog, 1)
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
    assert.equal(valueText(), 'High')
    assert.equal(deck().props['data-dsh-rs-explicit'], 'true')
    const dots = ticks()
    assert.equal(dots.length, 3, 'one dot per offered level')
    assert.deepEqual(dots.map(d => d.props['data-dsh-rs-tick-on']), ['true', 'true', 'false'])
    assert.equal(sparks().length, 0, 'no celebration on open')
    assert.equal(t.props['data-dsh-rs-burst'], undefined)
    assert.equal(teamSwitch().props.role, 'switch')
    assert.equal(teamSwitch().props['aria-checked'], 'false')
    assert.equal(teamSwitch().props['aria-label'], '智能体团队协作')
  } finally { restore(); h.unmount() }
})

test('the deck marks the shipped menu surface as its root pane and removes the mark on unmount', async () => {
  const restore = h.useDocument()
  try {
    const client = startClient()
    await open(client)
    assert.equal(h.menu.getAttribute('data-dsh-rs-panel'), 'root')
    assert.equal(h.menu.listeners.filter(l => l.type === 'keydown').length, 1, 'one keydown capture listener')
    h.unmount()
    assert.equal(h.menu.getAttribute('data-dsh-rs-panel'), null)
    assert.equal(h.menu.listeners.length, 0)
  } finally { restore(); h.unmount() }
})

test('shows an unsupported placeholder for a model without reasoning metadata and a single-level track for one stop', async () => {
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
    assert.equal(ticks().length, 1)
    assert.equal(ticks()[0].props['data-dsh-rs-tick-on'], 'true')
    assert.equal(sparks().length, 0)
  } finally { restore(); h.unmount() }
})

test('a session without a recorded selection shows the catalog default as not explicit and never celebrates on open', async () => {
  const restore = h.useDocument()
  try {
    const client = startClient({ projection: { lastUsed: null, next: null } })
    await open(client)
    assert.equal(valueText(), 'High', 'catalog default effort')
    assert.equal(deck().props['data-dsh-rs-explicit'], 'false')
    assert.equal(track().props['aria-valuenow'], 1)
    assert.equal(sparks().length, 0)
    // The first commit is built on the default selection and names the model explicitly.
    track().props.onKeyDown({ key: 'ArrowLeft', preventDefault() {}, stopPropagation() {} })
    await h.settle(() => client.render())
    assert.deepEqual(client.calls.select, [{ sessionId: 's-1', provider: 'fixture', model: 'three', reasoningEffort: 'low' }])
  } finally { restore(); h.unmount() }
})

test('free drag: the thumb follows the pointer continuously, dots light with the fill, nothing saves until release, then one snap and one save', async () => {
  const restore = h.useDocument()
  const restoreTimers = useFakeTimers()
  try {
    const save = deferred()
    const client = startClient({ selectModel: () => save.promise })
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

    // 0.8 is nearer Extra high: the previewed level follows the nearest stop while the thumb stays free.
    t().props.onPointerMove({ clientX: xFor(0.8), pointerId: 7 })
    await h.settle(render)
    assert.equal(t().props['data-dsh-rs-fraction'], 0.8)
    assert.equal(t().props['aria-valuenow'], 2)
    assert.equal(valueText(), 'Extra high')
    assert.equal(client.calls.select.length, 0, 'no save during the drag')
    assert.equal(t().props['data-dsh-rs-burst'], undefined, 'hovering the top zone during a drag does not celebrate')

    // Back below 0.75 then released at 0.7: snaps to High, the level it started from, so nothing is saved.
    t().props.onPointerMove({ clientX: xFor(0.7), pointerId: 7 })
    await h.settle(render)
    t().props.onPointerUp({ pointerId: 7 })
    await h.settle(render)
    assert.equal(t().props['data-dsh-rs-fraction'], 0.5, 'snapped back to the settled stop')
    assert.equal(client.calls.select.length, 0, 'releasing on the starting stop saves nothing')
    assert.equal(valueText(), 'High')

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
  } finally { restoreTimers(); restore(); h.unmount() }
})

test('dragging to the top snapshots the highest stop on release and celebrates briefly; the sparkles and glow clear afterwards', async () => {
  const restore = h.useDocument()
  const restoreTimers = useFakeTimers()
  try {
    const client = startClient()
    const render = () => client.render()
    await h.settle(render)
    track().props.onPointerDown(pointer(xFor(0.5)))
    track().props.onPointerMove({ clientX: xFor(0.9), pointerId: 7 })
    await h.settle(render)
    assert.equal(track().props['data-dsh-rs-fraction'], 0.9, 'thumb is still at the pointer')
    assert.equal(track().props['data-dsh-rs-burst'], undefined, 'not yet: the drag has not been committed')
    assert.equal(sparks().length, 0)
    track().props.onPointerUp({ pointerId: 7 })
    await h.settle(render)
    assert.deepEqual(client.calls.select, [{ sessionId: 's-1', provider: 'fixture', model: 'three', reasoningEffort: 'xhigh' }])
    assert.equal(track().props['data-dsh-rs-fraction'], 1, 'snapped to the top stop on release')
    assert.equal(track().props['data-dsh-rs-burst'], 'true')
    assert.equal(track().props['data-dsh-rs-dragging'], undefined)
    assert.equal(sparks().length, 1, 'celebration layer present')
    assert.equal(hosts().filter(n => n.props?.className === 'dsh-rs-spark').length, 7, 'seven sparks')
    const textNode = hosts().find(n => n.props?.className === 'dsh-rs-thumb')
    assert.equal(textIn(textNode.children), '∞', 'top level shows the infinity mark')
    assert.equal(valueText(), 'Extra high')
    assert.ok(timers.some(timer => timer.ms === 900 && !timer.cleared), 'one 900ms celebration timer')
    fireTimers(900)
    await h.settle(render)
    assert.equal(track().props['data-dsh-rs-burst'], undefined)
    assert.equal(sparks().length, 0)
    assert.equal(textIn(hosts().find(n => n.props?.className === 'dsh-rs-thumb').children), '∞', 'the infinity mark stays after the glow')
  } finally { restoreTimers(); restore(); h.unmount() }
})

test('a refused or failed save reverts the thumb, shows an inline notice and never celebrates; retry re-sends', async () => {
  const restore = h.useDocument()
  try {
    let reply = { ok: false, error: { code: 'session/writer-held', message: 'held' } }
    const client = startClient({ selectModel: async () => reply })
    const render = () => client.render()
    await h.settle(render)
    track().props.onKeyDown({ key: 'End', preventDefault() {}, stopPropagation() {} })
    await h.settle(render)
    assert.equal(client.calls.select.length, 1)
    assert.equal(client.calls.select[0].reasoningEffort, 'xhigh')
    assert.equal(track().props['aria-valuenow'], 1, 'reverted to the durable level')
    assert.equal(sparks().length, 0, 'no celebration for a refused change')
    assert.equal(track().props['data-dsh-rs-burst'], undefined)
    assert.ok(textIn(notice().children).includes('另一个 DSH 实例'))
    assert.equal(deck().props['data-dsh-rs-state'], 'ready')
    const retry = hosts().find(n => n.props?.className === 'dsh-rs-retry')
    assert.notEqual(retry, undefined)
    reply = { ok: true, value: {} }
    retry.props.onClick()
    await h.settle(render)
    assert.equal(client.calls.select.length, 2)
    assert.equal(track().props['aria-valuenow'], 2)
    assert.equal(track().props['data-dsh-rs-burst'], 'true')
    assert.equal(notice(), undefined)
  } finally { restore(); h.unmount() }
})

test('a transport failure and an undefined selection both settle back safely', async () => {
  const restore = h.useDocument()
  try {
    const failing = startClient({ selectModel: async () => { throw new Error('offline') } })
    await h.settle(() => failing.render())
    track().props.onKeyDown({ key: 'End', preventDefault() {}, stopPropagation() {} })
    await h.settle(() => failing.render())
    assert.equal(track().props['aria-valuenow'], 1)
    assert.ok(textIn(notice().children).includes('连接 DSH 失败'))
    assert.equal(sparks().length, 0)
    h.unmount()

    const local = startClient({ subagentAddress: { mode: 'listed' } })
    await h.settle(() => local.render())
    track().props.onKeyDown({ key: 'ArrowLeft', preventDefault() {}, stopPropagation() {} })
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
    track().props.onKeyDown({ key: 'End', preventDefault() {}, stopPropagation() {} })
    await h.settle(render)
    assert.equal(client.calls.catalog, 2, 'catalog reloaded after the refusal')
    assert.equal(track().props['aria-valuemax'], 1, 'the offered stops shrank to what the model really offers')
    assert.equal(track().props['aria-valuenow'], 1)
    assert.ok(textIn(notice().children).includes('不提供这个思考档位'))
    assert.equal(sparks().length, 0)
  } finally { restore(); h.unmount() }
})

test('a durable projection change clears the optimistic preview and keeps an explicit top level from celebrating on its own', async () => {
  const restore = h.useDocument()
  const restoreTimers = useFakeTimers()
  try {
    let projected = view('three', 'low')
    const save = deferred()
    const client = startClient({ projection: () => projected, selectModel: () => save.promise })
    const render = () => client.render()
    await h.settle(render)
    assert.equal(valueText(), 'Light')
    // Drag from Low to the top and release.
    track().props.onPointerDown(pointer(xFor(0)))
    track().props.onPointerMove({ clientX: xFor(0.85), pointerId: 7 })
    await h.settle(render)
    track().props.onPointerUp({ pointerId: 7 })
    await h.settle(render)
    assert.equal(deck().props['data-dsh-rs-state'], 'saving')
    assert.equal(valueText(), 'Extra high')
    assert.equal(sparks().length, 0, 'celebration waits for the Host to accept the change')
    // The Host accepts and its projection moves on: preview hands over to the durable value.
    projected = view('three', 'xhigh')
    save.resolve({ ok: true, value: {} })
    await h.settle(render)
    assert.equal(deck().props['data-dsh-rs-state'], 'ready')
    assert.equal(track().props['aria-valuenow'], 2)
    assert.equal(track().props['data-dsh-rs-burst'], 'true', 'celebrates the accepted arrival')
    fireTimers(900)
    await h.settle(render)
    assert.equal(sparks().length, 0)
    // Re-opening the deck on a session already at the top does not celebrate.
    h.unmount()
    const reopened = startClient({ projection: view('three', 'xhigh') })
    await h.settle(() => reopened.render())
    assert.equal(track().props['aria-valuenow'], 2)
    assert.equal(sparks().length, 0)
    assert.equal(track().props['data-dsh-rs-burst'], undefined)
    assert.equal(textIn(hosts().find(n => n.props?.className === 'dsh-rs-thumb').children), '∞')
  } finally { restoreTimers(); restore(); h.unmount() }
})

test('keyboard: arrows/Home/End/Page keys change the level and commit; unrelated keys are ignored', async () => {
  const restore = h.useDocument()
  const restoreTimers = useFakeTimers()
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
    assert.equal(await press('End'), true)
    assert.equal(track().props['aria-valuenow'], 4)
    assert.equal(valueText(), 'Max')
    assert.equal(track().props['data-dsh-rs-burst'], 'true')
    assert.equal(sparks().length, 1)
    assert.equal(await press('Home'), true)
    assert.equal(track().props['aria-valuenow'], 0)
    assert.equal(sparks().length, 0, 'leaving the top clears the celebration')
    assert.equal(track().props['data-dsh-rs-burst'], undefined)
    assert.equal(await press('PageUp'), true)
    assert.equal(track().props['aria-valuenow'], 1)
    assert.equal(await press('a'), false)
    assert.equal(client.calls.select.length, 4)
    fireTimers(900)
  } finally { restoreTimers(); restore(); h.unmount() }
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

test('English locale copy is used when the active locale is English and switches live', async () => {
  const restore = h.useDocument()
  try {
    const client = startClient({ locale: 'en' })
    await h.settle(() => client.render())
    assert.equal(track().props['aria-label'], 'Reasoning effort')
    assert.equal(track().props['aria-valuetext'], 'High reasoning effort')
    assert.equal(teamSwitch().props['aria-label'], 'Agent teamwork')
    assert.ok(textIn(hosts().find(n => n.props?.className === 'dsh-rs-level-label').children).includes('Reasoning level'))
    client.setLocale('zh-CN')
    await h.settle(() => client.render())
    assert.equal(track().props['aria-label'], '思考强度')
    assert.equal(teamSwitch().props['aria-label'], '智能体团队协作')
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
    // Turn on: no confirmation, one Host call, optimistic until the projection catches up.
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
    // Turn off mid-conversation: dismisses the picker and opens the confirmation instead of saving straight away.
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
    // Cancel: dialog closes, nothing saved, teamwork still on.
    const cancel = hosts().find(n => n.props?.className === 'dsh-rs-btn')
    cancel.props.onClick()
    await h.settle(render)
    assert.equal(dialog(), undefined)
    assert.equal(client.calls.setEnabled.length, 1)
    assert.equal(teamSwitch().props['aria-checked'], 'true')
    // Turn off again and confirm.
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

    // Confirmation path: a rejected disable stays in the dialog with the error and re-enables its buttons.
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
    // Escape closes the dialog without saving.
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
    // From the model row, ArrowDown moves to the slider; ArrowUp from the model wraps to the switch.
    h.document.activeElement = model
    let r = press('ArrowDown')
    assert.deepEqual(r, { prevented: true, stopped: true })
    assert.equal(h.document.activeElement, trackEl)
    // On the slider the arrow keys belong to the slider itself (they change the
    // level), so they are never stolen for the focus walk.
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
    track().props.onKeyDown({ key: 'ArrowRight', preventDefault() {}, stopPropagation() {} })
    await h.settle(() => client.render())
    assert.equal(client.calls.select.length, 1)
    h.unmount()
    late.resolve({ ok: false, error: { code: 'x', message: 'late' } })
    await new Promise(resolve => setImmediate(resolve))
    assert.equal(h.tree.length, 0)
    // A fresh mount starts clean.
    const fresh = startClient()
    await h.settle(() => fresh.render())
    assert.equal(valueText(), 'High')
    assert.equal(notice(), undefined)
  } finally { restore(); h.unmount() }
})
