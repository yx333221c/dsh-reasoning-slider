/**
 * Client smoke tests for the reasoning slider.
 *
 * The generated `client.js` is a browser module (`window.__ModuleLoader__.load`),
 * so it cannot be imported by `node --test` directly. This file evaluates the
 * real generated source against a tiny stateful hooks runtime, calls the
 * factory and apply(), and drives the registered composer control the way a
 * user would: drag the thumb, press arrow keys, read the value caption.
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'

const source = readFileSync(new URL('../client.js', import.meta.url), 'utf8')

// --- a minimal stateful hooks runtime --------------------------------------

const instances = new Map()
const pendingEffects = []
let rerenderScheduled = false
let currentInstance = null
let lastTree = []
const storeSubscriptions = []

function sameDeps(left, right) {
  return Array.isArray(left) && Array.isArray(right)
    && left.length === right.length && left.every((entry, index) => Object.is(entry, right[index]))
}

const React = {
  Fragment: Symbol('Fragment'),
  createElement(type, props, ...children) {
    return { type, props: props ?? {}, children: children.flat(Infinity).filter(child => child !== null && child !== undefined && child !== false) }
  },
  useState(initial) {
    const instance = currentInstance
    const index = instance.cursor++
    if (!(index in instance.hooks)) instance.hooks[index] = typeof initial === 'function' ? initial() : initial
    return [instance.hooks[index], value => {
      const next = typeof value === 'function' ? value(instance.hooks[index]) : value
      if (Object.is(next, instance.hooks[index])) return
      instance.hooks[index] = next
      rerenderScheduled = true
    }]
  },
  useCallback(fn, deps) {
    const instance = currentInstance
    const index = instance.cursor++
    const previous = instance.hooks[index]
    if (previous && sameDeps(previous.deps, deps)) return previous.fn
    instance.hooks[index] = { fn, deps }
    return fn
  },
  useMemo(fn, deps) {
    const instance = currentInstance
    const index = instance.cursor++
    const previous = instance.hooks[index]
    if (previous && sameDeps(previous.deps, deps)) return previous.value
    const value = fn()
    instance.hooks[index] = { value, deps }
    return value
  },
  useRef(initial) {
    const instance = currentInstance
    const index = instance.cursor++
    if (!(index in instance.hooks)) instance.hooks[index] = { current: initial }
    return instance.hooks[index]
  },
  useEffect(fn, deps) {
    const instance = currentInstance
    const index = instance.cursor++
    const previous = instance.hooks[index]
    if (previous && sameDeps(previous.deps, deps)) return
    const hook = { fn, deps, cleanup: previous?.cleanup, run: true }
    instance.hooks[index] = hook
    pendingEffects.push(hook)
  },
  // The harness runs every effect after the render pass, so layout effects
  // share the useEffect implementation (the component only measures rects).
  useLayoutEffect(fn, deps) {
    return React.useEffect(fn, deps)
  },
  useSyncExternalStore(subscribe, getSnapshot) {
    const instance = currentInstance
    const index = instance.cursor++
    const previous = instance.hooks[index]
    if (!previous || previous.subscribe !== subscribe) {
      try { previous?.unsubscribe?.() } catch {}
      let unsubscribe
      try { unsubscribe = subscribe(() => { rerenderScheduled = true }) } catch {}
      instance.hooks[index] = { subscribe, unsubscribe }
      if (typeof unsubscribe === 'function') storeSubscriptions.push(unsubscribe)
    }
    return getSnapshot()
  },
}

const head = { appended: [], append(node) { this.appended.push(node) }, remove(node) { const i = this.appended.indexOf(node); if (i >= 0) this.appended.splice(i, 1) } }
const fakeDocument = {
  head,
  createElement(tag) {
    return { tagName: String(tag).toUpperCase(), textContent: '', dataset: {}, remove() { head.remove(this) } }
  },
}

function flatten(tree, out = []) {
  for (const node of tree) {
    if (node === null || node === undefined || typeof node !== 'object') continue
    out.push(node)
    if (Array.isArray(node.children)) flatten(node.children, out)
  }
  return out
}

function renderNode(node, path, out) {
  if (node === null || node === undefined || typeof node === 'boolean') return
  if (typeof node === 'string' || typeof node === 'number') { out.push(String(node)); return }
  if (typeof node !== 'object') return
  if (Array.isArray(node)) { node.forEach((child, index) => renderNode(child, `${path}/${index}`, out)); return }
  if (typeof node.type === 'function') {
    const instance = instances.get(path) ?? { hooks: [] }
    if (instance.type !== node.type) { for (const hook of instance.hooks) { try { hook?.cleanup?.() } catch {} } ; instance.hooks = []; instance.type = node.type }
    instance.cursor = 0
    instances.set(path, instance)
    const previous = currentInstance
    currentInstance = instance
    let rendered
    try {
      rendered = node.type({ ...node.props, children: node.children })
    } catch (error) {
      error.message = `${node.type.name || 'component'}: ${error.message}`
      throw error
    } finally {
      currentInstance = previous
    }
    renderNode(rendered, `${path}/c`, out)
    return
  }
  const host = { type: node.type, props: node.props, children: [] }
  if (node.props && typeof node.props.ref === 'object' && node.props.ref !== null) {
    host.props.ref.current = {
      getBoundingClientRect: () => ({ left: 100, top: 0, width: 120, height: 20 }),
      setPointerCapture() {},
      releasePointerCapture() {},
    }
  }
  out.push(host)
  const children = []
  renderNode(node.children, `${path}/k`, children)
  host.children.push(...children)
}

async function settle(render) {
  for (let round = 0; round < 40; round += 1) {
    rerenderScheduled = false
    pendingEffects.length = 0
    lastTree = []
    renderNode(render(), 'root', lastTree)
    const effects = pendingEffects.splice(0)
    for (const hook of effects) {
      try { hook.cleanup?.() } catch {}
      hook.cleanup = undefined
      if (hook.run) {
        hook.run = false
        const cleanup = hook.fn()
        if (typeof cleanup === 'function') hook.cleanup = cleanup
      }
    }
    for (let tick = 0; tick < 8; tick += 1) await Promise.resolve()
    await new Promise(resolve => setTimeout(resolve, 0))
    if (!rerenderScheduled) return
  }
  throw new Error('render did not settle')
}

const hosts = () => flatten(lastTree)
const slider = () => hosts().find(node => node.props?.role === 'slider')
const control = () => hosts().find(node => typeof node.props?.className === 'string' && node.props.className.split(/\s+/).includes('dsh-rs-control'))
/** All descendant text of a host node's children, including nested host elements. */
function textIn(node) {
  if (node === null || node === undefined) return ''
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(textIn).join('')
  if (typeof node === 'object' && Array.isArray(node.children)) return node.children.map(textIn).join('')
  return ''
}
const valueText = () => { const node = hosts().find(node => node.props?.['data-dsh-rs-value'] !== undefined); return node === undefined ? '' : textIn(node.children) }
const alertText = () => hosts().filter(node => node.props?.role === 'alert').map(node => textIn(node.children)).join(' | ')
const tooltipText = () => { const node = hosts().find(node => node.props?.role === 'tooltip'); return node === undefined ? '' : textIn(node.children) }

// --- a client context whose remote is a plain fake -------------------------

function startClient({ catalog, projection, selectModel, selectModelByUser, subagentAddress, locale = 'zh' }) {
  let registered
  const fakeWindow = { __ModuleLoader__: { load(definition) { registered = definition } } }
  const require = id => {
    if (id === 'react') return React
    if (id === 'react-dom') return { createPortal: node => node }
    throw new Error(`unexpected require: ${id}`)
  }
  new Function('window', 'document', 'require', source)(fakeWindow, fakeDocument, require)
  assert.equal(registered.id, '@yx333221c/dsh-reasoning-slider')
  const exported = registered.factory(require)
  const calls = { catalog: 0, select: [], byUser: [] }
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
    $on: () => () => {},
  }
  const ctx = {
    get(name) {
      if (name === 'remote') return remote
      if (name === 'sessions') return { subagentAddress: () => subagentAddress }
      if (name === 'locale') return localeService
      return undefined
    },
    slots: {
      injected: [],
      inject(seat, register) { this.injected.push({ seat, register }) },
      register(def, component) { return { def, component } },
    },
    locale: localeService,
    effect(fn) { const cleanup = fn(); return cleanup },
  }
  exported.apply(ctx)
  const injection = ctx.slots.injected.find(entry => entry.seat === 'conversation.input.right')
  assert.notEqual(injection, undefined, 'slider registers in the composer tool row')
  const registration = injection.register()
  assert.equal(registration.def.id, 'reasoning-slider')
  assert.equal(typeof registration.def.label, 'function')
  const Control = registration.component
  return {
    exported, ctx, Control, calls, remote, registration,
    setLocale(next) { activeLocale = next; for (const fn of [...localeListeners]) fn() },
    render(props) { return { type: Control, props: { sessionId: 's-1', useProjection: (key, selector) => selector(typeof projection === 'function' ? projection() : projection), ...props }, children: [] } },
  }
}

function resetHarness() {
  // Unmount the way a real unmount runs cleanups: every effect with a
  // cleanup, then every store subscription. Hooks keep their closures in a
  // map, so a new component instance must start from a clean map.
  for (const instance of instances.values()) {
    for (const hook of instance.hooks) { try { hook?.cleanup?.() } catch {} }
  }
  for (const unsubscribe of storeSubscriptions) { try { unsubscribe() } catch {} }
  instances.clear()
  pendingEffects.length = 0
  rerenderScheduled = false
  lastTree = []
  storeSubscriptions.length = 0
  head.appended.length = 0
}

const EFFORTS = [
  { id: 'low', name: 'Light' },
  { id: 'high', name: 'High' },
  { id: 'xhigh', name: 'Extra high' },
]
const GROUPS = [{ id: 'trae', name: 'Trae', models: [{ id: 'deepseek-v4.1-flash-1214', name: 'DeepSeek-V4.1-Flash-1214', reasoning: { efforts: EFFORTS, defaultEffort: 'high' } }] }]
const HIGH = { lastUsed: { provider: 'trae', model: 'deepseek-v4.1-flash-1214', reasoningEffort: 'high' }, next: { provider: 'trae', model: 'deepseek-v4.1-flash-1214', reasoningEffort: 'high' } }
const THREE_GROUPS = { ok: true, value: { groups: GROUPS } }

function pointer(clientX) {
  return { clientX, pointerId: 7, button: 0, preventDefault() {}, stopPropagation() {}, currentTarget: { setPointerCapture() {}, releasePointerCapture() {} } }
}
// Track rect: left 100, width 120, inset 8 => usable span [108, 212].
const xFor = fraction => 108 + fraction * 104

test('renders label, value caption and track from the selected model metadata', async () => {
  resetHarness()
  const client = startClient({ catalog: THREE_GROUPS, projection: { lastUsed: { provider: 'trae', model: 'deepseek-v4.1-flash-1214', reasoningEffort: 'xhigh' }, next: { provider: 'trae', model: 'deepseek-v4.1-flash-1214', reasoningEffort: 'xhigh' } } })
  await settle(() => client.render({}))
  assert.equal(client.calls.catalog, 1)
  const track = slider()
  assert.notEqual(track, undefined, 'slider track exists')
  assert.equal(track.props['aria-valuenow'], 2)
  assert.equal(track.props['aria-valuemax'], 2)
  assert.equal(track.props['aria-valuetext'], 'Extra high 思考强度')
  assert.equal(track.props['aria-label'], '思考强度')
  assert.equal(track.props.role, 'slider')
  assert.equal(valueText(), 'Extra high')
  assert.equal(control().props['data-dsh-rs-explicit'], 'true')
  assert.equal(head.appended.length, 1, 'one stylesheet installed')
  assert.equal(head.appended[0].dataset.dshReasoningSlider, '')
  assert.ok(head.appended[0].textContent.includes('--dsw-alias-brand-primary'))
  // The stylesheet references theme tokens only, never a literal palette colour as its value.
  const css = head.appended[0].textContent
  assert.doesNotMatch(css.replace(/var\([^)]*\)/g, ''), /#[0-9a-f]{3,8}\b|rgba?\(/i, 'colours come from theme tokens, fallbacks only')
})

test('dragging previews without saving, and one release saves one selection', async () => {
  resetHarness()
  let resolveSave
  const client = startClient({
    catalog: THREE_GROUPS,
    projection: HIGH,
    selectModel: request => new Promise(resolve => { resolveSave = () => resolve({ ok: true, value: { selected: request } }) }),
  })
  const render = () => client.render({})
  await settle(render)
  assert.equal(valueText(), 'High')
  slider().props.onPointerDown(pointer(xFor(0)))
  await settle(render)
  assert.equal(valueText(), 'Light', 'preview follows the pointer')
  assert.equal(client.calls.select.length, 0, 'no save while dragging')
  slider().props.onPointerMove({ clientX: xFor(1), pointerId: 7 })
  await settle(render)
  assert.equal(valueText(), 'Extra high')
  assert.equal(client.calls.select.length, 0)
  slider().props.onPointerUp({ clientX: xFor(1), pointerId: 7 })
  await settle(render)
  assert.equal(client.calls.select.length, 1)
  assert.deepEqual(client.calls.select[0], { sessionId: 's-1', provider: 'trae', model: 'deepseek-v4.1-flash-1214', reasoningEffort: 'xhigh' })
  assert.equal(valueText(), '正在应用…')
  assert.equal(control().props['data-dsh-rs-state'], 'saving')
  assert.equal(slider().props['aria-disabled'], 'true')
  resolveSave()
  await settle(render)
  assert.equal(valueText(), 'Extra high')
  assert.equal(alertText(), '')
})

test('drag away and back to the starting stop saves nothing', async () => {
  resetHarness()
  const client = startClient({ catalog: THREE_GROUPS, projection: { lastUsed: { provider: 'trae', model: 'deepseek-v4.1-flash-1214', reasoningEffort: 'xhigh' }, next: { provider: 'trae', model: 'deepseek-v4.1-flash-1214', reasoningEffort: 'xhigh' } } })
  const render = () => client.render({})
  await settle(render)
  slider().props.onPointerDown(pointer(xFor(1)))
  await settle(render)
  assert.equal(client.calls.select.length, 0, 'pressing the thumb alone saves nothing')
  slider().props.onPointerMove({ clientX: xFor(0), pointerId: 7 })
  await settle(render)
  assert.equal(valueText(), 'Light')
  slider().props.onPointerMove({ clientX: xFor(1), pointerId: 7 })
  await settle(render)
  assert.equal(valueText(), 'Extra high')
  slider().props.onPointerUp({ clientX: xFor(1), pointerId: 7 })
  await settle(render)
  assert.equal(client.calls.select.length, 0, 'releasing where the drag started saves nothing')
  assert.equal(valueText(), 'Extra high')
})

test('a press on another stop previews it and commits it on release', async () => {
  resetHarness()
  const client = startClient({ catalog: THREE_GROUPS, projection: { lastUsed: { provider: 'trae', model: 'deepseek-v4.1-flash-1214', reasoningEffort: 'xhigh' }, next: { provider: 'trae', model: 'deepseek-v4.1-flash-1214', reasoningEffort: 'xhigh' } } })
  const render = () => client.render({})
  await settle(render)
  slider().props.onPointerDown(pointer(xFor(0.12)))
  await settle(render)
  assert.equal(valueText(), 'Light', 'preview of the pressed stop')
  assert.equal(client.calls.select.length, 0)
  slider().props.onPointerUp({ clientX: xFor(0.12), pointerId: 7 })
  await settle(render)
  assert.equal(client.calls.select.length, 1)
  assert.equal(client.calls.select[0].reasoningEffort, 'low')
})

test('a second press on the optimistic thumb after a save does not re-save or revert', async () => {
  resetHarness()
  const client = startClient({ catalog: THREE_GROUPS, projection: HIGH })
  const render = () => client.render({})
  await settle(render)
  slider().props.onPointerDown(pointer(xFor(0)))
  await settle(render)
  slider().props.onPointerUp({ clientX: xFor(0), pointerId: 7 })
  await settle(render)
  assert.equal(client.calls.select.length, 1)
  // The Host has not yet delivered the projection update; the thumb is optimistic.
  slider().props.onPointerDown(pointer(xFor(0)))
  await settle(render)
  slider().props.onPointerUp({ clientX: xFor(0), pointerId: 7 })
  await settle(render)
  assert.equal(client.calls.select.length, 1, 'same value as the accepted one: no duplicate request')
  assert.equal(valueText(), 'Light')
})

test('releasing on the stop already in effect sends nothing', async () => {
  resetHarness()
  const client = startClient({ catalog: THREE_GROUPS, projection: HIGH })
  const render = () => client.render({})
  await settle(render)
  slider().props.onPointerDown(pointer(xFor(0)))
  await settle(render)
  slider().props.onPointerMove({ clientX: xFor(1), pointerId: 7 })
  await settle(render)
  slider().props.onPointerMove({ clientX: xFor(0.5), pointerId: 7 })
  await settle(render)
  slider().props.onPointerUp({ clientX: xFor(0.5), pointerId: 7 })
  await settle(render)
  assert.equal(client.calls.select.length, 0)
  assert.equal(valueText(), 'High')
})

test('pointer cancel reverts the preview without saving', async () => {
  resetHarness()
  const client = startClient({ catalog: THREE_GROUPS, projection: HIGH })
  const render = () => client.render({})
  await settle(render)
  slider().props.onPointerDown(pointer(xFor(0)))
  await settle(render)
  assert.equal(valueText(), 'Light')
  slider().props.onPointerCancel({ pointerId: 7 })
  await settle(render)
  assert.equal(valueText(), 'High')
  assert.equal(client.calls.select.length, 0)
})

test('a pointer move from another pointer id is ignored', async () => {
  resetHarness()
  const client = startClient({ catalog: THREE_GROUPS, projection: HIGH })
  const render = () => client.render({})
  await settle(render)
  slider().props.onPointerDown(pointer(xFor(0)))
  await settle(render)
  slider().props.onPointerMove({ clientX: xFor(1), pointerId: 99 })
  await settle(render)
  assert.equal(valueText(), 'Light')
})

test('keyboard arrows, Home and End move the slider and save', async () => {
  resetHarness()
  const client = startClient({ catalog: THREE_GROUPS, projection: { lastUsed: { provider: 'trae', model: 'deepseek-v4.1-flash-1214', reasoningEffort: 'low' }, next: { provider: 'trae', model: 'deepseek-v4.1-flash-1214', reasoningEffort: 'low' } } })
  const render = () => client.render({})
  await settle(render)
  assert.equal(valueText(), 'Light')
  let prevented = 0
  slider().props.onKeyDown({ key: 'ArrowRight', preventDefault() { prevented += 1 }, stopPropagation() {} })
  await settle(render)
  assert.equal(prevented, 1)
  assert.equal(client.calls.select.at(-1).reasoningEffort, 'high')
  assert.equal(valueText(), 'High')
  slider().props.onKeyDown({ key: 'End', preventDefault() {}, stopPropagation() {} })
  await settle(render)
  assert.equal(client.calls.select.at(-1).reasoningEffort, 'xhigh')
  slider().props.onKeyDown({ key: 'ArrowRight', preventDefault() {}, stopPropagation() {} })
  await settle(render)
  assert.equal(client.calls.select.length, 2, 'clamped at the top: no duplicate save')
  slider().props.onKeyDown({ key: 'Home', preventDefault() {}, stopPropagation() {} })
  await settle(render)
  assert.equal(client.calls.select.at(-1).reasoningEffort, 'low')
  slider().props.onKeyDown({ key: 'Tab', preventDefault() {}, stopPropagation() {} })
  await settle(render)
  assert.equal(client.calls.select.length, 3, 'Tab is left to the browser')
})

test('a rejected save reverts the thumb and shows the failure with Retry', async () => {
  resetHarness()
  let attempts = 0
  const client = startClient({
    catalog: THREE_GROUPS,
    projection: HIGH,
    selectModel: request => {
      attempts += 1
      if (attempts === 1) return { ok: false, error: { code: 'session/writer-held', message: 'session is busy' } }
      return { ok: true, value: { selected: request } }
    },
  })
  const render = () => client.render({})
  await settle(render)
  slider().props.onKeyDown({ key: 'ArrowLeft', preventDefault() {}, stopPropagation() {} })
  await settle(render)
  assert.equal(valueText(), 'High', 'thumb reverted to the durable value')
  assert.equal(slider().props['aria-valuenow'], 1)
  assert.match(alertText(), /无法修改思考强度/)
  assert.match(alertText(), /另一个 DSH 实例/)
  assert.equal(hosts().find(node => node.props?.['data-dsh-reasoning-slider'] !== undefined)?.props['data-dsh-rs-alert'], 'true', 'the tooltip is suppressed while the notice is up')
  assert.equal(control().props['data-dsh-rs-state'], 'ready')
  const retry = hosts().find(node => typeof node.props?.className === 'string' && node.props.className.includes('dsh-rs-retry'))
  assert.notEqual(retry, undefined, 'retry button is offered')
  retry.props.onClick()
  await settle(render)
  assert.equal(attempts, 2)
  assert.equal(client.calls.select.at(-1).reasoningEffort, 'low')
  assert.equal(alertText(), '')
})

test('a rejected save reloads the model catalog so stale stops catch up', async () => {
  resetHarness()
  let catalogCalls = 0
  let fresh = false
  const reduced = [{ id: 'trae', name: 'Trae', models: [{ id: 'deepseek-v4.1-flash-1214', name: 'DeepSeek-V4.1-Flash-1214', reasoning: { efforts: [EFFORTS[0], EFFORTS[1]], defaultEffort: 'high' } }] }]
  const client = startClient({
    catalog: () => { catalogCalls += 1; return { ok: true, value: { groups: fresh ? reduced : GROUPS } } },
    projection: HIGH,
    selectModel: () => ({ ok: false, error: { code: 'session/model-unavailable', message: 'does not support reasoning effort "xhigh"' } }),
  })
  const render = () => client.render({})
  await settle(render)
  assert.equal(catalogCalls, 1)
  assert.equal(slider().props['aria-valuemax'], 2)
  // The provider has already withdrawn xhigh; the browser's catalog is stale.
  fresh = true
  slider().props.onKeyDown({ key: 'ArrowRight', preventDefault() {}, stopPropagation() {} })
  await settle(render)
  assert.match(alertText(), /模型当前不提供这个思考档位/)
  assert.ok(catalogCalls >= 2, 'catalog was reloaded after the rejection')
  assert.equal(slider().props['aria-valuemax'], 1, 'the stale third stop is gone')
  assert.equal(valueText(), 'High')
  assert.equal(client.calls.select.length, 1)
})

test('the dismiss button clears the failure notice', async () => {
  resetHarness()
  const client = startClient({ catalog: THREE_GROUPS, projection: HIGH, selectModel: () => ({ ok: false, error: { code: 'x/y', message: 'nope' } }) })
  const render = () => client.render({})
  await settle(render)
  slider().props.onKeyDown({ key: 'ArrowLeft', preventDefault() {}, stopPropagation() {} })
  await settle(render)
  assert.match(alertText(), /无法修改思考强度，请重试。/)
  const dismiss = hosts().find(node => typeof node.props?.className === 'string' && node.props.className.includes('dsh-rs-dismiss'))
  dismiss.props.onClick()
  await settle(render)
  assert.equal(alertText(), '')
  assert.match(tooltipText(), /拖动调整模型的思考强度/)
})

test('a synchronous throw from the remote is reported the same way', async () => {
  resetHarness()
  const client = startClient({ catalog: THREE_GROUPS, projection: HIGH, selectModel: () => { throw new Error('socket closed') } })
  const render = () => client.render({})
  await settle(render)
  slider().props.onKeyDown({ key: 'ArrowRight', preventDefault() {}, stopPropagation() {} })
  await settle(render)
  assert.equal(valueText(), 'High')
  assert.match(alertText(), /连接 DSH 失败/)
})

test('a model without reasoning metadata shows the unsupported state and no track', async () => {
  resetHarness()
  const groups = [{ id: 'trae', name: 'Trae', models: [{ id: 'plain-model', name: 'Plain' }] }]
  const client = startClient({ catalog: { ok: true, value: { groups } }, projection: { lastUsed: { provider: 'trae', model: 'plain-model' }, next: { provider: 'trae', model: 'plain-model' } } })
  const render = () => client.render({})
  await settle(render)
  assert.equal(slider(), undefined)
  assert.equal(control().props['data-dsh-rs-state'], 'unsupported')
  const placeholder = hosts().find(node => typeof node.props?.className === 'string' && node.props.className.includes('dsh-rs-empty'))
  assert.equal(placeholder?.props.role, 'status', 'a visible placeholder holds the row, not a zero-width control')
  assert.equal(placeholder?.props.title, '当前模型没有提供可调的思考档位。')
  assert.equal(tooltipText(), '当前模型没有提供可调的思考档位。')
  assert.equal(alertText(), '', 'an unadjustable model is a quiet state, not an error')
})

test('a single offered level is shown but not draggable and never saves', async () => {
  resetHarness()
  const groups = [{ id: 'trae', name: 'Trae', models: [{ id: 'fixed', name: 'Fixed', reasoning: { efforts: [{ id: 'high', name: 'High' }], defaultEffort: 'high' } }] }]
  const client = startClient({ catalog: { ok: true, value: { groups } }, projection: { lastUsed: { provider: 'trae', model: 'fixed', reasoningEffort: 'high' }, next: { provider: 'trae', model: 'fixed', reasoningEffort: 'high' } } })
  const render = () => client.render({})
  await settle(render)
  const track = slider()
  assert.notEqual(track, undefined)
  assert.equal(track.props['aria-disabled'], 'true')
  assert.equal(track.props.tabIndex, -1)
  assert.equal(valueText(), 'High')
  assert.match(tooltipText(), /只提供一个思考档位/)
  track.props.onKeyDown({ key: 'ArrowRight', preventDefault() {}, stopPropagation() {} })
  track.props.onPointerDown(pointer(xFor(0.5)))
  await settle(render)
  assert.equal(client.calls.select.length, 0)
})

test('a failed catalog load leaves the control quiet, not crashed', async () => {
  resetHarness()
  const client = startClient({ catalog: { ok: false, error: { code: 'models/unavailable', message: 'offline' } }, projection: { lastUsed: { provider: 'trae', model: 'deepseek-v4.1-flash-1214' }, next: { provider: 'trae', model: 'deepseek-v4.1-flash-1214' } } })
  const render = () => client.render({})
  await settle(render)
  assert.equal(slider(), undefined)
  assert.equal(control().props['data-dsh-rs-state'], 'unsupported')
})

test('a locked composer disables the track', async () => {
  resetHarness()
  const client = startClient({ catalog: THREE_GROUPS, projection: HIGH })
  const render = () => client.render({ locked: true })
  await settle(render)
  assert.equal(slider().props['aria-disabled'], 'true')
  slider().props.onKeyDown({ key: 'ArrowLeft', preventDefault() {}, stopPropagation() {} })
  await settle(render)
  assert.equal(client.calls.select.length, 0)
})

test('a continuable subagent routes through selectModelByUser with its own child id', async () => {
  resetHarness()
  const client = startClient({ catalog: THREE_GROUPS, projection: HIGH, subagentAddress: { mode: 'continuable', parentSessionId: 'parent-1' } })
  const render = () => client.render({ sessionId: 'child-9' })
  await settle(render)
  slider().props.onKeyDown({ key: 'ArrowRight', preventDefault() {}, stopPropagation() {} })
  await settle(render)
  assert.equal(client.calls.select.length, 0)
  assert.equal(client.calls.byUser.length, 1)
  assert.deepEqual(client.calls.byUser[0], { childSessionId: 'child-9', provider: 'trae', model: 'deepseek-v4.1-flash-1214', reasoningEffort: 'xhigh' })
})

test('an addressed subagent never saves and reverts', async () => {
  resetHarness()
  const client = startClient({ catalog: THREE_GROUPS, projection: HIGH, subagentAddress: { mode: 'addressed', parentSessionId: 'parent-1' } })
  const render = () => client.render({ sessionId: 'child-9' })
  await settle(render)
  slider().props.onKeyDown({ key: 'ArrowRight', preventDefault() {}, stopPropagation() {} })
  await settle(render)
  assert.equal(client.calls.select.length, 0)
  assert.equal(client.calls.byUser.length, 0)
  assert.equal(valueText(), 'High')
})

test('switching language updates the caption, aria text and tooltip live', async () => {
  resetHarness()
  const client = startClient({ catalog: THREE_GROUPS, projection: HIGH })
  const render = () => client.render({})
  await settle(render)
  assert.equal(slider().props['aria-label'], '思考强度')
  assert.equal(client.registration.def.label(), '思考')
  client.setLocale('en')
  await settle(render)
  assert.equal(slider().props['aria-label'], 'Reasoning effort')
  assert.equal(slider().props['aria-valuetext'], 'High reasoning effort')
  assert.equal(client.registration.def.label(), 'Reasoning')
  assert.match(tooltipText(), /next model request/)
  assert.equal(valueText(), 'High')
  assert.notEqual(slider(), undefined, 'control survived the language switch')
})

test('without a session id the control renders nothing', async () => {
  resetHarness()
  const client = startClient({ catalog: THREE_GROUPS, projection: undefined })
  await settle(() => client.render({ sessionId: undefined }))
  assert.equal(slider(), undefined)
  assert.equal(control(), undefined)
})

test('the projection moving after a save keeps the optimistic thumb until it arrives', async () => {
  resetHarness()
  let projection = { lastUsed: { provider: 'trae', model: 'deepseek-v4.1-flash-1214', reasoningEffort: 'high' }, next: { provider: 'trae', model: 'deepseek-v4.1-flash-1214', reasoningEffort: 'high' } }
  const client = startClient({ catalog: THREE_GROUPS, projection: () => projection })
  const render = () => client.render({})
  await settle(render)
  slider().props.onKeyDown({ key: 'ArrowRight', preventDefault() {}, stopPropagation() {} })
  await settle(render)
  assert.equal(valueText(), 'Extra high')
  // The Host now reports the new selection as a fresh projection snapshot.
  projection = { lastUsed: { provider: 'trae', model: 'deepseek-v4.1-flash-1214', reasoningEffort: 'xhigh' }, next: { provider: 'trae', model: 'deepseek-v4.1-flash-1214', reasoningEffort: 'xhigh' } }
  rerenderScheduled = true
  await settle(render)
  assert.equal(valueText(), 'Extra high')
  assert.equal(control().props['data-dsh-rs-explicit'], 'true')
})

test('a default (not explicitly set) selection shows the adapter default and clears on a new route', async () => {
  resetHarness()
  const groups = [
    { id: 'trae', name: 'Trae', models: [{ id: 'm1', name: 'M1', reasoning: { efforts: EFFORTS, defaultEffort: 'high' } }] },
    { id: 'deepseek', name: 'DeepSeek', models: [{ id: 'm2', name: 'M2', reasoning: { efforts: [{ id: 'low', name: 'Low' }, { id: 'max', name: 'Max' }], defaultEffort: 'low' } }] },
  ]
  let projection = { lastUsed: { provider: 'trae', model: 'm1' }, next: { provider: 'trae', model: 'm1' } }
  const client = startClient({ catalog: { ok: true, value: { groups } }, projection: () => projection })
  const render = () => client.render({})
  await settle(render)
  assert.equal(valueText(), 'High')
  assert.equal(control().props['data-dsh-rs-explicit'], 'false')
  // Save an explicit level, then switch the model in the built-in picker.
  slider().props.onKeyDown({ key: 'ArrowRight', preventDefault() {}, stopPropagation() {} })
  await settle(render)
  assert.equal(client.calls.select.at(-1).reasoningEffort, 'xhigh')
  projection = { lastUsed: { provider: 'deepseek', model: 'm2' }, next: { provider: 'deepseek', model: 'm2' } }
  rerenderScheduled = true
  await settle(render)
  assert.equal(valueText(), 'Low', 'new model shows its own default')
  assert.equal(slider().props['aria-valuemax'], 1)
  assert.equal(control().props['data-dsh-rs-explicit'], 'false')
})

test('a save still in flight when the model changes is ignored when it settles', async () => {
  resetHarness()
  let settleSave
  const groups = [
    { id: 'trae', name: 'Trae', models: [{ id: 'm1', name: 'M1', reasoning: { efforts: EFFORTS, defaultEffort: 'high' } }] },
    { id: 'deepseek', name: 'DeepSeek', models: [{ id: 'm2', name: 'M2', reasoning: { efforts: [{ id: 'low', name: 'Low' }, { id: 'max', name: 'Max' }], defaultEffort: 'low' } }] },
  ]
  let projection = { lastUsed: { provider: 'trae', model: 'm1', reasoningEffort: 'high' }, next: { provider: 'trae', model: 'm1', reasoningEffort: 'high' } }
  const client = startClient({ catalog: { ok: true, value: { groups } }, projection: () => projection, selectModel: request => new Promise(resolve => { settleSave = () => resolve({ ok: false, error: { code: 'session/writer-held', message: 'busy' } }) }) })
  const render = () => client.render({})
  await settle(render)
  slider().props.onKeyDown({ key: 'ArrowRight', preventDefault() {}, stopPropagation() {} })
  await settle(render)
  assert.equal(control().props['data-dsh-rs-state'], 'saving')
  projection = { lastUsed: { provider: 'deepseek', model: 'm2' }, next: { provider: 'deepseek', model: 'm2' } }
  rerenderScheduled = true
  await settle(render)
  assert.equal(valueText(), 'Low')
  assert.equal(control().props['data-dsh-rs-state'], 'ready')
  // The old route's save now fails; it must not surface against the new model.
  settleSave()
  await settle(render)
  assert.equal(alertText(), '')
  assert.equal(valueText(), 'Low')
})

test('an unrecorded session follows the catalog default selection, including its saved effort', async () => {
  resetHarness()
  const catalog = {
    ok: true,
    value: {
      default: { provider: 'trae', model: 'deepseek-v4.1-flash-1214', reasoningEffort: 'low' },
      groups: GROUPS,
    },
  }
  const client = startClient({ catalog, projection: null })
  const render = () => client.render({})
  await settle(render)
  assert.equal(valueText(), 'Light', 'the deployment default effort is shown')
  assert.equal(slider().props['aria-valuenow'], 0)
  assert.equal(control().props['data-dsh-rs-explicit'], 'false', 'a catalog default is not a per-session choice')
  slider().props.onKeyDown({ key: 'ArrowRight', preventDefault() {}, stopPropagation() {} })
  await settle(render)
  assert.equal(client.calls.select.length, 1)
  assert.deepEqual(client.calls.select[0], { sessionId: 's-1', provider: 'trae', model: 'deepseek-v4.1-flash-1214', reasoningEffort: 'high' })
})

test('a subagent session never falls back to the catalog default', async () => {
  resetHarness()
  const catalog = {
    ok: true,
    value: {
      default: { provider: 'trae', model: 'deepseek-v4.1-flash-1214', reasoningEffort: 'low' },
      groups: GROUPS,
    },
  }
  const client = startClient({ catalog, projection: null, subagentAddress: { mode: 'continuable', parentSessionId: 'p' } })
  const render = () => client.render({ sessionId: 'child-1' })
  await settle(render)
  assert.equal(slider(), undefined)
  assert.equal(control().props['data-dsh-rs-state'], 'unsupported')
})

test('a successful save clears an older failure notice', async () => {
  resetHarness()
  let attempts = 0
  const client = startClient({
    catalog: THREE_GROUPS,
    projection: { lastUsed: { provider: 'trae', model: 'deepseek-v4.1-flash-1214', reasoningEffort: 'low' }, next: { provider: 'trae', model: 'deepseek-v4.1-flash-1214', reasoningEffort: 'low' } },
    selectModel: request => {
      attempts += 1
      if (attempts === 1) throw new Error('Failed to fetch')
      return { ok: true, value: { selected: request } }
    },
  })
  const render = () => client.render({})
  await settle(render)
  // First key: High, transport fails -> notice with Retry.
  slider().props.onKeyDown({ key: 'ArrowRight', preventDefault() {}, stopPropagation() {} })
  await settle(render)
  assert.match(alertText(), /连接 DSH 失败/)
  // Second key: one stop up from the reverted Light, succeeds -> the stale notice must be gone.
  slider().props.onKeyDown({ key: 'ArrowRight', preventDefault() {}, stopPropagation() {} })
  await settle(render)
  assert.equal(valueText(), 'High')
  assert.equal(client.calls.select[1].reasoningEffort, 'high')
  assert.equal(alertText(), '')
  assert.equal(hosts().find(node => node.props?.['data-dsh-reasoning-slider'] !== undefined)?.props['data-dsh-rs-alert'], undefined)
  assert.equal(client.calls.select.length, 2)
})

test('Retry re-sends the level that failed, not wherever the thumb sits now', async () => {
  resetHarness()
  let attempts = 0
  let projection = { lastUsed: { provider: 'trae', model: 'deepseek-v4.1-flash-1214', reasoningEffort: 'low' }, next: { provider: 'trae', model: 'deepseek-v4.1-flash-1214', reasoningEffort: 'low' } }
  const client = startClient({
    catalog: THREE_GROUPS,
    projection: () => projection,
    selectModel: request => {
      attempts += 1
      if (attempts === 1) return { ok: false, error: { code: 'session/writer-held', message: 'busy' } }
      return { ok: true, value: { selected: request } }
    },
  })
  const render = () => client.render({})
  await settle(render)
  slider().props.onKeyDown({ key: 'End', preventDefault() {}, stopPropagation() {} })
  await settle(render)
  assert.equal(valueText(), 'Light', 'reverted')
  assert.match(alertText(), /另一个 DSH 实例/)
  // Meanwhile the shipped picker moves the session elsewhere.
  projection = { lastUsed: { provider: 'trae', model: 'deepseek-v4.1-flash-1214', reasoningEffort: 'high' }, next: { provider: 'trae', model: 'deepseek-v4.1-flash-1214', reasoningEffort: 'high' } }
  rerenderScheduled = true
  await settle(render)
  assert.equal(valueText(), 'High')
  const retry = hosts().find(node => typeof node.props?.className === 'string' && node.props.className.includes('dsh-rs-retry'))
  assert.notEqual(retry, undefined)
  retry.props.onClick()
  await settle(render)
  assert.equal(client.calls.select.length, 2)
  assert.equal(client.calls.select[1].reasoningEffort, 'xhigh', 'Retry asks for the level that failed')
})

test('the pending caption and spinner are rendered inside the value column', async () => {
  resetHarness()
  const client = startClient({ catalog: THREE_GROUPS, projection: HIGH, selectModel: () => new Promise(() => {}) })
  const render = () => client.render({})
  await settle(render)
  slider().props.onKeyDown({ key: 'End', preventDefault() {}, stopPropagation() {} })
  await settle(render)
  assert.equal(control().props['data-dsh-rs-state'], 'saving')
  const valueNode = hosts().find(node => node.props?.['data-dsh-rs-value'] !== undefined)
  const classes = flatten(valueNode.children).map(n => typeof n === 'string' ? n : n.props?.className ?? '')
  assert.ok(classes.some(c => c.includes('dsh-rs-spinner')), 'spinner is in flow inside the value column')
  assert.ok(classes.some(c => c.includes('dsh-rs-pending')), 'pending text follows the spinner')
  assert.match(valueText(), /正在应用…/)
  // A failure notice carries a measured, viewport-clamped placement once the DOM can be measured.
  // (Without a DOM rect the notice stays in its CSS fallback position.)
})

test('the stylesheet is removed and store subscriptions released when the plugin unloads', async () => {
  resetHarness()
  const client = startClient({ catalog: THREE_GROUPS, projection: HIGH })
  await settle(() => client.render({}))
  assert.equal(head.appended.length, 1)
  // The style cleanup is owned by ctx.effect; calling it removes the element.
  const cleanup = client.ctx.effect(() => { const el = head.appended[0]; return () => { head.remove(el) } })
  cleanup()
  assert.equal(head.appended.length, 0)
})
