/**
 * A tiny stateful hooks runtime for testing the v0.2 reasoning deck without a
 * browser. It renders plain function components to host descriptors, keeps
 * hook state per component path, runs effects after each pass and re-renders
 * until state settles. It is deliberately small: only the hooks the deck uses.
 */

export function createHarness() {
  const instances = new Map()
  const pendingEffects = []
  const warnings = []
  let currentInstance = null
  let dirty = false
  let document = null
  let tree = []

  function sameDeps(left, right) {
    return Array.isArray(left) && Array.isArray(right)
      && left.length === right.length && left.every((entry, index) => Object.is(entry, right[index]))
  }

  const React = {
    Fragment: Symbol('Fragment'),
    createElement(type, props, ...children) {
      const flat = []
      const push = (child) => {
        if (child === null || child === undefined || child === false || child === true) return
        if (Array.isArray(child)) { child.forEach(push); return }
        flat.push(child)
      }
      children.forEach(push)
      return { type, props: props ?? {}, children: flat }
    },
    useState(initial) {
      const instance = currentInstance
      const index = instance.cursor++
      if (!(index in instance.hooks)) instance.hooks[index] = typeof initial === 'function' ? initial() : initial
      return [instance.hooks[index], (value) => {
        const next = typeof value === 'function' ? value(instance.hooks[index]) : value
        if (Object.is(next, instance.hooks[index])) return
        instance.hooks[index] = next
        dirty = true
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
        try { unsubscribe = subscribe(() => { dirty = true }) } catch {}
        instance.hooks[index] = { subscribe, unsubscribe }
      }
      return getSnapshot()
    },
  }

  function createDocument() {
    const head = {
      children: [],
      append(node) { this.children.push(node) },
      remove(node) { const i = this.children.indexOf(node); if (i >= 0) this.children.splice(i, 1) },
    }
    const doc = {
      head,
      body: { tagName: 'BODY' },
      activeElement: null,
      documentListeners: [],
      addEventListener(type, fn, capture) { this.documentListeners.push({ type, fn, capture }) },
      removeEventListener(type, fn, capture) { const i = this.documentListeners.findIndex(l => l.type === type && l.fn === fn); if (i >= 0) this.documentListeners.splice(i, 1) },
      createElement(tag) {
        return { tagName: String(tag).toUpperCase(), textContent: '', dataset: {}, remove() { head.remove(this) } }
      },
    }
    return doc
  }

  function makeElement(node) {
    const element = {
      node,
      tagName: String(node.type).toUpperCase(),
      focus() { if (document) document.activeElement = element; element.focused = true },
      disabled: node.props.disabled === true,
      tabIndex: node.props.tabIndex === undefined ? (node.type === 'button' ? 0 : -1) : node.props.tabIndex,
      capturedPointers: new Set(),
      setPointerCapture(pointerId) { this.capturedPointers.add(pointerId) },
      releasePointerCapture(pointerId) { this.capturedPointers.delete(pointerId) },
      hasPointerCapture(pointerId) { return this.capturedPointers.has(pointerId) },
      // 240x40 px test rect: the preview and any other element can override it per node.
      getBoundingClientRect: () => node.props?.__rect ?? { left: 100, top: 0, width: 120, height: 20 },
      closest(selector) { return selector === '[data-model-menu]' ? harness.menu : null },
      addEventListener() {},
      removeEventListener() {},
    }
    return element
  }

  function renderNode(node, path, out) {
    if (node === null || node === undefined || typeof node === 'boolean') return
    if (typeof node === 'string' || typeof node === 'number') { out.push(String(node)); return }
    if (typeof node !== 'object') return
    if (Array.isArray(node)) { node.forEach((child, index) => renderNode(child, `${path}/${index}`, out)); return }
    if (typeof node.type === 'function') {
      const instance = instances.get(path) ?? { hooks: [] }
      if (instance.type !== node.type) {
        for (const hook of instance.hooks) { try { hook?.cleanup?.() } catch {} }
        instance.hooks = []
        instance.type = node.type
      }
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
    if (node.props && node.props.ref !== null && typeof node.props.ref === 'object') {
      host.element = makeElement(node)
      node.props.ref.current = host.element
    }
    out.push(host)
    const children = []
    renderNode(node.children, `${path}/k`, children)
    host.children.push(...children)
  }

  async function settle(renderFn, rootPath = 'root') {
    for (let round = 0; round < 60; round += 1) {
      dirty = false
      pendingEffects.length = 0
      tree = []
      renderNode(renderFn(), rootPath, tree)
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
      for (let tick = 0; tick < 12; tick += 1) await Promise.resolve()
      await new Promise(resolve => setImmediate(resolve))
      if (!dirty) return tree
    }
    throw new Error('render did not settle')
  }

  const harness = {
    React,
    warnings,
    document: null,
    tree: [],
    menu: null,
    modelButton: null,
    createDocument,
    settle,
    /** All host nodes currently on screen, including nested host children. */
    hosts() {
      const out = []
      const walk = (nodes) => {
        for (const node of nodes) {
          if (node === null || node === undefined || typeof node !== 'object') continue
          out.push(node)
          if (Array.isArray(node.children)) walk(node.children)
        }
      }
      walk(tree)
      return out
    },
    /** Install a document for the duration of a test; returns a restore function. */
    useDocument() {
      document = createDocument()
      harness.document = document
      const previous = globalThis.document
      globalThis.document = document
      return () => { if (previous === undefined) delete globalThis.document; else globalThis.document = previous }
    },
    unmount() {
      for (const instance of instances.values()) {
        for (const hook of instance.hooks) { try { hook?.cleanup?.() } catch {} }
      }
      instances.clear()
      pendingEffects.length = 0
      dirty = false
      tree = []
    },
  }

  harness.menu = makeFakeMenu(harness)
  harness.modelButton = {
    attrs: {},
    setAttribute(name, value) { this.attrs[name] = String(value) },
    removeAttribute(name) { delete this.attrs[name] },
    getAttribute(name) { return name in this.attrs ? this.attrs[name] : null },
  }
  return harness
}

function makeFakeMenu(harness) {
  const listeners = []
  return {
    attrs: {},
    listeners,
    setAttribute(name, value) { this.attrs[name] = String(value) },
    removeAttribute(name) { delete this.attrs[name] },
    getAttribute(name) { return name in this.attrs ? this.attrs[name] : null },
    addEventListener(type, fn, capture) { listeners.push({ type, fn, capture }) },
    removeEventListener(type, fn, capture) { const i = listeners.findIndex(l => l.type === type && l.fn === fn); if (i >= 0) listeners.splice(i, 1) },
    querySelector(selector) {
      if (selector.includes('data-provider-id')) return harness.modelButton
      return null
    },
    style: {
      props: {},
      setProperty(name, value) { this.props[name] = String(value) },
      getPropertyValue(name) { return this.props[name] ?? '' },
      removeProperty(name) { delete this.props[name] },
    },
  }
}

/** Flattened descendant text of a host descriptor. */
export function textIn(node) {
  if (node === null || node === undefined) return ''
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(textIn).join('')
  if (typeof node === 'object' && Array.isArray(node.children)) return node.children.map(textIn).join('')
  return ''
}

export function deferred() {
  let resolve
  let reject
  const promise = new Promise((res, rej) => { resolve = res; reject = rej })
  return { promise, resolve, reject }
}
