/**
 * Reasoning slider — browser half. GENERATED FILE: do not edit by hand.
 * Edit core.js or src/slider-view.js, then run `node scripts/build-client.mjs`.
 */

window.__ModuleLoader__.load({
  id: '@yx333221c/dsh-reasoning-slider',
  factory(require) {
    const React = require('react')
    const core = (() => {
/**
 * Pure logic for the reasoning slider. Importable by Node tests and by both
 * halves of the plugin; contains no DOM and no Cordis calls.
 *
 * The vocabulary is the adapter's, not ours: DSH already exposes each model's
 * offered reasoning efforts (`model.reasoning.efforts`, ordered by the
 * adapter from least to most thinking) together with its default. This module
 * only decides how to lay those offered levels onto a slider, which level a
 * pointer position means, and what to do when the selected model has no
 * reasoning metadata at all.
 */

/**
 * Order in which reasoning-effort ids are known to escalate, from least to
 * most thinking. Used only when the adapter's own order disagrees with the
 * known ladder (a few adapters list levels in a different order), or to give
 * a stable reading for ids the ladder does not know.
 */
const EFFORT_ORDER = Object.freeze([
  'off', 'none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'extra_high', 'max',
])

/** Position of an id on the known ladder, or -1 when it is not on it. */
function knownRank(id) {
  return EFFORT_ORDER.indexOf(String(id))
}

/**
 * Sort a model's offered efforts from least to most thinking.
 *
 * The adapter's own order is preserved whenever it is already monotonic on the
 * known ladder (the common case, including adapters that invent their own
 * ids). Only a strictly inverted known pair is corrected; unknown ids keep
 * their adapter position, so an adapter is never reordered on a guess.
 * @param {readonly { id: string, name?: string, description?: string }[]} efforts
 * @returns {Array<{ id: string, name: string, description?: string }>} detached sorted copy
 */
function sortEfforts(efforts) {
  if (!Array.isArray(efforts)) return []
  const list = efforts
    .filter(e => e !== null && typeof e === 'object' && typeof e.id === 'string' && e.id !== '')
    .map((e, index) => ({
      effort: { id: e.id, name: typeof e.name === 'string' && e.name !== '' ? e.name : e.id, ...(typeof e.description === 'string' ? { description: e.description } : {}) },
      index,
    }))
  // Adapter order wins unless the adapter lists a known higher level before a
  // known lower one. Check adjacent known pairs only: a single inversion is
  // what the adapters that list descending are; a total unknown-id list stays.
  let inverted = false
  let previousKnown = -1
  for (const entry of list) {
    const rank = knownRank(entry.effort.id)
    if (rank < 0) continue
    if (previousKnown > rank) { inverted = true; break }
    previousKnown = rank
  }
  if (!inverted) return list.map(e => e.effort)
  return list
    .map(entry => ({ ...entry, rank: knownRank(entry.effort.id) }))
    .sort((a, b) => {
      if (a.rank >= 0 && b.rank >= 0) return a.rank - b.rank || a.index - b.index
      return a.index - b.index
    })
    .map(e => e.effort)
}

/**
 * Project a raw `model.reasoning` value onto slider stops.
 * @param {unknown} reasoning - `{ efforts, defaultEffort }` from the catalog, if any
 * @returns {{ stops: Array<{ id: string, name: string, description?: string }>, defaultEffort: string | undefined, defaultValue: number | undefined, adjustable: boolean }}
 */
function ladderOf(reasoning) {
  const raw = reasoning !== null && typeof reasoning === 'object' ? reasoning : {}
  const stops = sortEfforts(raw.efforts)
  const ids = new Set(stops.map(s => s.id))
  const defaultEffort = typeof raw.defaultEffort === 'string' && ids.has(raw.defaultEffort) ? raw.defaultEffort : undefined
  const defaultValue = defaultEffort === undefined ? undefined : stops.findIndex(s => s.id === defaultEffort)
  return { stops, defaultEffort, defaultValue, adjustable: stops.length > 0 }
}

/**
 * Resolve the value the slider should show for a session's current selection.
 * An explicit recorded effort wins; otherwise the adapter's default; otherwise
 * the highest offered level, so a model that always thinks is not shown at the
 * bottom of the track by accident.
 * @param {{ stops: Array<{ id: string, name: string }>, defaultEffort: string | undefined, defaultValue: number | undefined }} ladder
 * @param {string | undefined | null} explicitEffort
 * @returns {{ value: number, explicit: boolean, effectiveEffort: string | undefined, label: string }}
 */
function resolveValue(ladder, explicitEffort) {
  const { stops } = ladder
  if (stops.length === 0) return { value: 0, explicit: false, effectiveEffort: undefined, label: '' }
  const explicitIndex = typeof explicitEffort === 'string' ? stops.findIndex(s => s.id === explicitEffort) : -1
  if (explicitIndex >= 0) {
    return { value: explicitIndex, explicit: true, effectiveEffort: stops[explicitIndex].id, label: stops[explicitIndex].name }
  }
  if (ladder.defaultValue !== undefined) {
    return { value: ladder.defaultValue, explicit: false, effectiveEffort: stops[ladder.defaultValue].id, label: stops[ladder.defaultValue].name }
  }
  const last = stops.length - 1
  return { value: last, explicit: false, effectiveEffort: stops[last].id, label: stops[last].name }
}

/** Clamp a number into [min, max]. */
function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value))
}

/**
 * Map a pointer fraction on the track to the nearest stop index.
 * @param {number} fraction - 0..1 position along the usable track
 * @param {number} count - number of stops (>= 1)
 * @returns {number} stop index in [0, count-1]
 */
function indexFromFraction(fraction, count) {
  if (!Number.isFinite(count) || count <= 1) return 0
  const f = Number.isFinite(fraction) ? clamp(fraction, 0, 1) : 0
  return Math.round(f * (count - 1))
}

/**
 * Fraction along the track for a stop index.
 * @param {number} index
 * @param {number} count
 * @returns {number} 0..1
 */
function fractionOfIndex(index, count) {
  if (!Number.isFinite(count) || count <= 1) return 0
  return clamp(index, 0, count - 1) / (count - 1)
}

/**
 * The keyboard step from one stop index: arrow keys move one stop and clamp
 * at the ends (the slider never wraps); Home/End jump to the ends. Page keys
 * jump by a third of the track.
 * @param {number} index - current stop index
 * @param {string} key - KeyboardEvent.key
 * @param {number} count - number of stops
 * @returns {number | undefined} the next index, or undefined when the key is not a slider key
 */
function nextIndexForKey(index, key, count) {
  if (!Number.isFinite(count) || count <= 0) return undefined
  const last = count - 1
  const current = clamp(Number.isFinite(index) ? index : 0, 0, last)
  const page = Math.max(1, Math.round(last / 3))
  switch (key) {
    case 'ArrowRight': case 'ArrowUp': case 'Right': case 'Up':
      return Math.min(last, current + 1)
    case 'ArrowLeft': case 'ArrowDown': case 'Left': case 'Down':
      return Math.max(0, current - 1)
    case 'PageUp': return Math.min(last, current + page)
    case 'PageDown': return Math.max(0, current - page)
    case 'Home': return 0
    case 'End': return last
    default: return undefined
  }
}

/**
 * Validate a selection request against the ladder before it leaves the
 * browser: only an offered effort id, for the same route, is accepted. This
 * keeps the Host's strict validation as the final authority while sparing a
 * round trip for a stale stop.
 * @param {{ provider: string, model: string, reasoningEffort?: string }} selection
 * @param {{ id: string }[]} stops
 * @returns {{ ok: true, value: { provider: string, model: string, reasoningEffort: string } } | { ok: false, reason: string }}
 */
function selectionForStop(selection, index, stops) {
  if (selection === null || typeof selection !== 'object') return { ok: false, reason: 'no-selection' }
  if (typeof selection.provider !== 'string' || selection.provider === '' || typeof selection.model !== 'string' || selection.model === '') {
    return { ok: false, reason: 'no-selection' }
  }
  if (!Array.isArray(stops) || !Number.isInteger(index) || index < 0 || index >= stops.length) {
    return { ok: false, reason: 'not-offered' }
  }
  const effort = stops[index]
  if (effort === null || typeof effort !== 'object' || typeof effort.id !== 'string' || effort.id === '') {
    return { ok: false, reason: 'not-offered' }
  }
  return { ok: true, value: { provider: selection.provider, model: selection.model, reasoningEffort: effort.id } }
}

/**
 * Pull a plain selection out of whatever the Host's `modelSelection`
 * projection looks like: `{ lastUsed, next }` in the wire view. The slider
 * edits the selection in use (`next ?? lastUsed`).
 * @param {unknown} projected
 * @returns {{ provider: string, model: string, reasoningEffort?: string } | null}
 */
function selectionFromProjection(projected) {
  if (projected === null || typeof projected !== 'object') return null
  const candidate = projected.next ?? projected.lastUsed ?? projected.current ?? null
  return normalizeSelection(candidate)
}

/**
 * Keep only the fields a selection needs, or return null for an unusable value.
 * @param {unknown} value
 */
function normalizeSelection(value) {
  if (value === null || typeof value !== 'object') return null
  if (typeof value.provider !== 'string' || value.provider === '' || typeof value.model !== 'string' || value.model === '') return null
  return {
    provider: value.provider,
    model: value.model,
    ...(typeof value.reasoningEffort === 'string' && value.reasoningEffort !== '' ? { reasoningEffort: value.reasoningEffort } : {}),
  }
}

/**
 * Find the reasoning metadata for a provider/model pair in a `models/catalog`
 * response or its groups array.
 * @param {readonly { id: string, models: readonly { id: string, reasoning?: unknown }[] }[] | undefined} groups
 * @param {{ provider: string, model: string } | null} selection
 * @returns {unknown} the raw reasoning object, or undefined
 */
function reasoningFor(groups, selection) {
  if (!Array.isArray(groups) || selection === null || selection === undefined) return undefined
  for (const group of groups) {
    if (group === null || typeof group !== 'object' || group.id !== selection.provider) continue
    for (const model of Array.isArray(group.models) ? group.models : []) {
      if (model !== null && typeof model === 'object' && model.id === selection.model) return model.reasoning
    }
  }
  return undefined
}

/**
 * Bilingual slider labels. The same table serves the client and is checked by
 * the unit tests for key parity with the package's locale files.
 */
const COPY = Object.freeze({
  en: {
    label: 'Reasoning',
    triggerAria: (effort) => `Reasoning effort: ${effort}. Use the slider to change it.`,
    sliderAria: 'Reasoning effort',
    valuetext: (effort) => `${effort} reasoning effort`,
    unsupported: 'This model does not expose adjustable reasoning levels.',
    singleLevel: 'Only one reasoning level is offered.',
    unavailable: 'The model catalog is not loaded yet.',
    failedInUse: 'Could not change reasoning effort: this session is already in use by another running DSH instance. Quit the other instance and try again.',
    failedRefused: 'Could not change reasoning effort: the model no longer offers this level. The available levels have been refreshed.',
    failedTransport: 'Could not change reasoning effort: could not reach DSH. Check the connection and try again.',
    failedGeneric: 'Could not change reasoning effort. Please try again.',
    pending: 'Applying…',
    hint: 'Drag to adjust how hard the model thinks. Changes apply to the next model request; a running step keeps the effort it started with.',
    retry: 'Retry',
    dismiss: 'Dismiss',
  },
  zh: {
    label: '思考',
    triggerAria: (effort) => `思考强度：${effort}。拖动滑块即可调整。`,
    sliderAria: '思考强度',
    valuetext: (effort) => `${effort} 思考强度`,
    unsupported: '当前模型没有提供可调的思考档位。',
    singleLevel: '当前模型只提供一个思考档位。',
    unavailable: '模型目录尚未加载。',
    failedInUse: '无法修改思考强度：当前会话正被另一个 DSH 实例占用。请退出另一个实例后重试。',
    failedRefused: '无法修改思考强度：模型当前不提供这个思考档位，已刷新可选档位。',
    failedTransport: '无法修改思考强度：连接 DSH 失败，请检查连接后重试。',
    failedGeneric: '无法修改思考强度，请重试。',
    pending: '正在应用…',
    hint: '拖动调整模型的思考强度。修改将在下一次模型请求时生效；正在进行的步骤仍使用开始时的强度。',
    retry: '重试',
    dismiss: '关闭提示',
  },
})
      return { EFFORT_ORDER, sortEfforts, ladderOf, resolveValue, clamp, indexFromFraction, fractionOfIndex, nextIndexForKey, selectionForStop, selectionFromProjection, normalizeSelection, reasoningFor, COPY }
    })()
    const view = (() => {
/**
 * Browser-side slider implementation, kept free of `window.__ModuleLoader__`
 * so Node tests can exercise it with a fake React/DOM. The loader wrapper is
 * `client.js`; it evaluates this file and passes the shared React instance.
 *
 * The control is a single row that sits in the composer tool row
 * (`conversation.input.right`), right before the model seat. It reads the
 * session's durable `modelSelection` projection and the Host's model catalog,
 * and writes through `remote.session.selectModel` (or the subagent route for
 * continuable children) — the same entry the shipped model picker uses, so
 * both surfaces stay in agreement.
 */

/**
 * @param {object} React - the shared React module from the page module table
 * @param {object} require - the page's module require (kept for symmetry)
 * @param {object} core - the pure helpers from core.js
 */
function createSliderPlugin(React, require, core) {
  const h = React.createElement
  const { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } = React
  const {
    COPY, ladderOf, resolveValue, fractionOfIndex, indexFromFraction,
    nextIndexForKey, selectionForStop, selectionFromProjection, normalizeSelection, reasoningFor,
  } = core

  const ROOT = 'dsh-rs'

  /** Locale id from the host locale service, read defensively. */
  function activeLocale(ctx) {
    try { return String(ctx?.locale?.getLocale?.()?.active ?? '') } catch { return '' }
  }

  /** Copy for a locale id. */
  function copyFor(locale) {
    return String(locale ?? '').toLowerCase().startsWith('zh') ? COPY.zh : COPY.en
  }

  /** Subscribe a component to the active locale so a switch re-renders it. */
  function useLocale(ctx) {
    const subscribe = useCallback((listener) => {
      try { return typeof ctx?.locale?.subscribe === 'function' ? ctx.locale.subscribe(listener) : () => {} } catch { return () => {} }
    }, [ctx])
    const get = useCallback(() => activeLocale(ctx), [ctx])
    const id = useSyncExternalStore(subscribe, get, () => '')
    return { id, copy: copyFor(id) }
  }

  /**
   * One shared catalog reader per page: the catalog changes rarely, and every
   * mounted slider should reuse the same fetch.
   */
  function makeCatalogSource(readCatalog) {
    let state = { status: 'idle', value: null, error: null }
    let inflight
    const listeners = new Set()
    const publish = (next) => { state = next; for (const fn of [...listeners]) fn() }
    return {
      subscribe(listener) { listeners.add(listener); return () => { listeners.delete(listener) } },
      get() { return state },
      load(force = false) {
        if (!force && state.status === 'ready') return Promise.resolve(state.value)
        if (inflight !== undefined) return inflight
        const previous = state.value
        publish({ status: 'loading', value: previous, error: null })
        inflight = Promise.resolve().then(readCatalog).then((result) => {
          if (result === null || typeof result !== 'object' || !Array.isArray(result.groups)) {
            throw new Error('The model catalog response is malformed.')
          }
          publish({ status: 'ready', value: result, error: null })
          return result
        }).catch((error) => {
          try { console.warn('[reasoning-slider] could not load the model catalog:', error) } catch {}
          publish({ status: 'error', value: previous, error: error instanceof Error ? error.message : String(error) })
          return null
        }).finally(() => { inflight = undefined })
        return inflight
      },
    }
  }

  /** CSS length that places a point at `fraction` along the inset track. */
  function pointLeft(fraction) {
    return 'calc(var(--dsh-rs-inset) + (100% - 2 * var(--dsh-rs-inset)) * ' + Number(fraction.toFixed(4)) + ')'
  }

  /**
   * The visual track: a rail, a filled portion, a thumb and a tick per stop.
   * Pointer drag previews live; the commit happens once on release so a drag
   * across the track sends one selection, not one per stop.
   */
  function Track({ stops, value, disabled, copy, onChange, onCommit, onCancel, trackRef }) {
    const [dragging, setDragging] = useState(false)
    const last = stops.length - 1
    const fraction = fractionOfIndex(value, stops.length)
    const current = stops[Math.max(0, Math.min(last, value))]
    const drag = useRef(null)

    const indexAt = (clientX) => {
      const el = trackRef.current
      if (el === null || el === undefined) return value
      const rect = el.getBoundingClientRect()
      const inset = rect.width <= 0 ? 0 : Math.min(rect.width / 2, 8)
      const usable = Math.max(1, rect.width - inset * 2)
      return indexFromFraction((clientX - rect.left - inset) / usable, stops.length)
    }

    const onPointerDown = (event) => {
      if (disabled || (event.button !== undefined && event.button !== 0)) return
      // Keep the composer editor from taking the pointer: the drag belongs to
      // the slider until the button is released.
      event.preventDefault()
      event.stopPropagation()
      // A pressed slider takes keyboard focus like a native range input, so
      // arrow keys work straight after a click or drag.
      try { event.currentTarget.focus?.({ preventScroll: true }) } catch {}
      const next = indexAt(event.clientX)
      // Remember where the drag started: the commit is a no-op when the
      // pointer is released back on that same stop.
      drag.current = { pointerId: event.pointerId, index: next, start: value }
      try { event.currentTarget.setPointerCapture?.(event.pointerId) } catch {}
      setDragging(true)
      if (next !== value) onChange(next)
    }
    const onPointerMove = (event) => {
      if (drag.current === null || drag.current.pointerId !== event.pointerId) return
      const next = indexAt(event.clientX)
      if (next !== drag.current.index) {
        drag.current.index = next
        if (next !== value) onChange(next)
      }
    }
    const endDrag = (event) => {
      if (drag.current === null || drag.current.pointerId !== event.pointerId) return
      const { index, start } = drag.current
      drag.current = null
      try { event.currentTarget.releasePointerCapture?.(event.pointerId) } catch {}
      setDragging(false)
      onCommit(index, start)
    }
    const cancelDrag = (event) => {
      if (drag.current === null || drag.current.pointerId !== event.pointerId) return
      drag.current = null
      try { event.currentTarget.releasePointerCapture?.(event.pointerId) } catch {}
      setDragging(false)
      onCancel()
    }

    const onKeyDown = (event) => {
      if (disabled) return
      const next = nextIndexForKey(value, event.key, stops.length)
      if (next === undefined) return
      event.preventDefault()
      event.stopPropagation()
      if (next !== value) { onChange(next); onCommit(next, value) }
    }

    return h('div', {
      ref: trackRef,
      className: ROOT + '-track' + (dragging ? ' ' + ROOT + '-dragging' : ''),
      role: 'slider',
      tabIndex: disabled ? -1 : 0,
      'aria-label': copy.sliderAria,
      'aria-orientation': 'horizontal',
      'aria-valuemin': 0,
      'aria-valuemax': last,
      'aria-valuenow': value,
      'aria-valuetext': copy.valuetext(current?.name ?? ''),
      'aria-disabled': disabled ? 'true' : undefined,
      'data-dsh-rs-track': '',
      onPointerDown,
      onPointerMove,
      onPointerUp: endDrag,
      onPointerCancel: cancelDrag,
      onKeyDown,
      onMouseDown: (event) => { event.preventDefault(); event.stopPropagation() },
    },
      h('span', { className: ROOT + '-rail', 'aria-hidden': 'true' }),
      h('span', {
        className: ROOT + '-fill',
        'aria-hidden': 'true',
        style: { width: 'calc((100% - 2 * var(--dsh-rs-inset)) * ' + Number(fraction.toFixed(4)) + ')' },
      }),
      h('span', { className: ROOT + '-ticks', 'aria-hidden': 'true' },
        stops.map((stop, i) => h('span', {
          key: stop.id,
          className: ROOT + '-tick' + (i <= value ? ' ' + ROOT + '-tick-on' : ''),
          style: { left: pointLeft(fractionOfIndex(i, stops.length)) },
        }))),
      h('span', {
        className: ROOT + '-thumb',
        'aria-hidden': 'true',
        style: { left: pointLeft(fraction) },
      }))
  }

  /**
   * Build the composer control for one client context. Returns the React
   * component registered into `conversation.input.right`.
   */
  function makeControl(ctx, ports) {
    const catalog = makeCatalogSource(ports.readCatalog)

    function ReasoningSlider(props) {
      const { copy } = useLocale(ctx)
      const sessionId = props.sessionId === undefined ? undefined : String(props.sessionId)
      const catalogState = useSyncExternalStore(
        (listener) => catalog.subscribe(listener),
        () => catalog.get(),
        () => catalog.get(),
      )
      const projectedRaw = typeof props.useProjection === 'function'
        ? props.useProjection('modelSelection', value => value ?? null)
        : undefined
      const recorded = useMemo(() => selectionFromProjection(projectedRaw), [projectedRaw])
      // Ordinary sessions with no recorded selection yet use the Host's
      // default selection from the catalog; local subagent children do not.
      const fallbackDefault = useMemo(() => {
        if (recorded !== null || sessionId === undefined) return null
        if (typeof ports.isSubagent === 'function' && ports.isSubagent(sessionId)) return null
        return normalizeSelection(catalogState.value?.default)
      }, [recorded, catalogState.value, sessionId])
      const projected = recorded ?? fallbackDefault
      // A live preview while dragging; kept after a successful save until the
      // durable projection catches up, so the thumb never flicks back.
      const [preview, setPreview] = useState(null) // { index, key }
      const [pending, setPending] = useState(null) // selection being saved
      const [failure, setFailure] = useState(null) // { message, retryIndex }
      const [toast, setToast] = useState(null)
      // Fixed-viewport placement for the failure notice, measured from the
      // control so it never leaves the screen (the composer may sit in a
      // narrow panel or a phone viewport).
      const [toastPos, setToastPos] = useState(null)
      const generation = useRef(0)
      const trackRef = useRef(null)
      const rootRef = useRef(null)
      const toastRef = useRef(null)
      const mounted = useRef(true)
      const projectionAtSubmit = useRef(undefined)
      useEffect(() => { mounted.current = true; return () => { mounted.current = false } }, [])

      useLayoutEffect(() => {
        if (toast === null) { setToastPos(null); return }
        const root = rootRef.current
        const el = toastRef.current
        if (root === null || el === null || typeof window === 'undefined' || typeof window.innerWidth !== 'number') return
        const measure = () => {
          const r = root.getBoundingClientRect()
          const vw = window.innerWidth
          const vh = window.innerHeight
          const width = Math.max(120, Math.min(360, vw - 24))
          const left = Math.max(12, Math.min(vw - width - 12, r.left + r.width / 2 - width / 2))
          const box = el.getBoundingClientRect()
          const height = Number.isFinite(box.height) && box.height > 0 ? box.height : 40
          // Above the control when there is room, otherwise below it.
          if (r.top - 8 - height >= 8) setToastPos({ left: Math.round(left), bottom: Math.round(vh - r.top + 8), maxWidth: width })
          else setToastPos({ left: Math.round(left), top: Math.round(r.bottom + 8), maxWidth: width })
        }
        measure()
        window.addEventListener?.('resize', measure)
        return () => { window.removeEventListener?.('resize', measure) }
      }, [toast])

      // Load the catalog on mount; a Host-side model change refreshes it.
      useEffect(() => {
        if (sessionId === undefined) return
        void catalog.load()
      }, [sessionId])
      useEffect(() => {
        if (typeof ports.subscribeCatalog !== 'function') return
        return ports.subscribeCatalog(() => { void catalog.load(true) })
      }, [])

      const groups = catalogState.value?.groups
      const rawReasoning = useMemo(() => reasoningFor(groups, projected), [groups, projected?.provider, projected?.model])
      const ladder = useMemo(() => ladderOf(rawReasoning), [rawReasoning])
      // The catalog default is the deployment's model choice, not a level the
      // user pinned for this session; only a recorded selection counts as
      // explicit. The default may still carry an effort the deployment saved,
      // and that effort is the one in effect until the session records one.
      const inEffectEffort = recorded === null ? fallbackDefault?.reasoningEffort : recorded.reasoningEffort
      const settled = useMemo(() => {
        const resolved = resolveValue(ladder, inEffectEffort)
        return recorded === null || recorded.reasoningEffort === undefined ? { ...resolved, explicit: false } : resolved
      }, [ladder, inEffectEffort, recorded])

      const routeKey = projected === null ? '' : projected.provider + '\u0000' + projected.model
      // The complete selection the Host projection currently reports, as a
      // string: identity of the object is not reliable across snapshots.
      const projectedKey = projected === null ? '' : routeKey + '\u0000' + (projected.reasoningEffort ?? '')

      // A new route or session drops every transient value from the old one,
      // and any save still in flight for the old route is no longer ours.
      useEffect(() => {
        generation.current += 1
        setPreview(null); setPending(null); setFailure(null); setToast(null)
      }, [routeKey, sessionId])

      // Once the Host projection has moved past the value recorded at submit,
      // the optimistic preview has done its job and the durable value shows.
      useEffect(() => {
        setPreview((current) => {
          if (current === null || !current.saved) return current
          return projectedKey === projectionAtSubmit.current ? current : null
        })
      }, [projectedKey])

      const shownIndex = preview !== null && preview.key === routeKey
        ? preview.index
        : settled.value
      const shownStop = ladder.stops[Math.max(0, Math.min(ladder.stops.length - 1, shownIndex))]
      const saving = pending !== null
      const locked = props.locked === true || sessionId === undefined
      const usable = !locked && ladder.stops.length > 1

      const report = useCallback((message, retryIndex, fromIndex) => {
        setFailure({ message, retryIndex: retryIndex === undefined ? null : retryIndex, fromIndex })
        setToast({ seq: Date.now() + Math.random(), text: message })
      }, [])

      // The save-failure path builds its message from the copy that was active
      // when it started; keep a ref to the latest so a language switch during
      // a pending save reports in the language the user is looking at now.
      const copyRef = useRef(copy)
      copyRef.current = copy

      const commit = useCallback((index, fromIndex) => {
        if (projected === null) return
        const next = selectionForStop(projected, index, ladder.stops)
        if (!next.ok) {
          setPreview(null)
          return
        }
        // Releasing on the stop the interaction started from changes nothing:
        // nothing is sent and no notice is shown. Compare with `fromIndex`
        // (the thumb's value when the drag or keypress began), not with the
        // durable projection, which may still lag behind an accepted change.
        if (index === fromIndex) {
          setPreview((current) => current !== null && current.saved ? current : null)
          setFailure(null)
          return
        }
        const mine = ++generation.current
        projectionAtSubmit.current = projectedKey
        setPending(next.value)
        setFailure(null)
        setToast(null)
        Promise.resolve().then(() => ports.select(sessionId, next.value)).then((result) => {
          if (!mounted.current || mine !== generation.current) return
          setPending(null)
          if (result === undefined) {
            // The session cannot select (e.g. an addressed subagent): revert.
            setPreview(null)
            return
          }
          if (result !== null && typeof result === 'object' && result.ok === true) {
            setPreview({ index, key: routeKey, saved: true })
            setFailure(null)
            setToast(null)
            return
          }
          const error = result !== null && typeof result === 'object' ? result.error : undefined
          const code = error?.code
          const detail = typeof error?.message === 'string' ? error.message : ''
          setPreview(null)
          const now = copyRef.current
          // The Host refused the effort this browser believed the model
          // offers: the catalog in hand is stale. Reload it so the stops
          // catch up with the provider instead of failing again on retry.
          const refused = code === 'session/model-unavailable' || /does not support reasoning effort|UNSUPPORTED_REASONING_EFFORT/i.test(detail)
          const message = code === 'session/writer-held' ? now.failedInUse
            : refused ? now.failedRefused
            : now.failedGeneric
          report(message, index, fromIndex)
          try { console.warn('[reasoning-slider] the Host refused the effort change:', code ?? '', detail) } catch {}
          if (refused || code === undefined) void catalog.load(true)
        }).catch((error) => {
          if (!mounted.current || mine !== generation.current) return
          setPending(null)
          setPreview(null)
          try { console.warn('[reasoning-slider] the effort change did not reach the Host:', error) } catch {}
          report(copyRef.current.failedTransport, index, fromIndex)
        })
      }, [projected, ladder, settled, sessionId, report, projectedKey, routeKey])

      if (sessionId === undefined) return null

      const label = shownStop?.name ?? ''
      const disabled = !usable || saving
      const unsupported = ladder.stops.length === 0 && (catalogState.status === 'ready' || catalogState.status === 'error')
      const loading = catalogState.status === 'loading' || catalogState.status === 'idle'
      const singleLevel = ladder.stops.length === 1
      const title = unsupported ? copy.unsupported
        : singleLevel ? copy.singleLevel
        : failure !== null ? failure.message
        : copy.hint

      const onPreview = (index) => {
        if (projected === null) return
        setPreview({ index, key: routeKey, saved: false })
      }

      return h('div', { ref: rootRef, className: ROOT + '-root', 'data-dsh-reasoning-slider': '', 'data-dsh-rs-alert': toast !== null ? 'true' : undefined },
        h('div', {
          className: ROOT + '-control',
          'data-dsh-rs-state': saving ? 'saving' : unsupported ? 'unsupported' : 'ready',
          'data-dsh-rs-explicit': settled.explicit ? 'true' : 'false',
        },
          h('span', { className: ROOT + '-label', 'aria-hidden': 'true' }, copy.label),
          ladder.stops.length > 0
            ? h(Track, {
                stops: ladder.stops,
                value: shownIndex,
                disabled,
                copy,
                trackRef,
                onChange: onPreview,
                onCommit: commit,
                onCancel: () => { setPreview((current) => current !== null && current.saved ? current : null) },
              })
            : h('span', {
                className: ROOT + '-empty',
                role: 'status',
                title: unsupported ? copy.unsupported : loading ? copy.unavailable : copy.unsupported,
              }, unsupported ? '—' : '…'),
          h('span', { className: ROOT + '-value', 'aria-hidden': 'true', 'data-dsh-rs-value': '' },
            saving
              ? [h('span', { key: 'spinner', className: ROOT + '-spinner', 'aria-hidden': 'true' }), h('span', { key: 'text', className: ROOT + '-pending' }, copy.pending)]
              : label),
          h('span', { className: ROOT + '-sr', role: 'status', 'aria-live': 'polite' }, saving ? copy.pending : (unsupported ? copy.unsupported : singleLevel ? copy.singleLevel : '')),
          h('span', { className: ROOT + '-tooltip', role: 'tooltip' }, title),
        ),
        toast !== null
          ? h('div', {
              ref: toastRef,
              className: ROOT + '-toast' + (toastPos === null ? '' : ' ' + ROOT + '-toast-fixed'),
              role: 'alert',
              style: toastPos === null ? undefined : {
                left: toastPos.left + 'px',
                maxWidth: toastPos.maxWidth + 'px',
                ...(toastPos.top !== undefined ? { top: toastPos.top + 'px', bottom: 'auto' } : { bottom: toastPos.bottom + 'px', top: 'auto' }),
              },
            },
              h('span', { className: ROOT + '-toast-text' }, toast.text),
              failure?.retryIndex !== null && failure?.retryIndex !== undefined
                ? h('button', {
                    type: 'button',
                    className: ROOT + '-retry',
                    onClick: () => { const { retryIndex, fromIndex } = failure; setToast(null); commit(retryIndex, fromIndex ?? settled.value) },
                  }, copy.retry)
                : null,
              h('button', {
                type: 'button',
                className: ROOT + '-dismiss',
                'aria-label': copy.dismiss,
                onClick: () => { setToast(null); setFailure(null) },
              }, '×'))
          : null,
      )
    }
    ReasoningSlider.displayName = 'ReasoningSlider'
    return ReasoningSlider
  }

  const STYLE = `
.${ROOT}-root { position: relative; display: inline-flex; align-items: center; min-width: 0; }
.${ROOT}-control {
  position: relative; display: inline-flex; align-items: center; gap: 6px;
  height: 28px; padding: 0 8px; border-radius: var(--dsw-radius-sm, 8px);
  color: var(--dsw-alias-label-secondary, #8a8f98);
  font-size: 13px; line-height: 20px; font-weight: 400;
  white-space: nowrap; user-select: none; min-width: 0;
  outline: none;
}
.${ROOT}-control:hover { background: var(--dsw-alias-interactive-bg-hover, rgba(127,127,127,0.12)); }
.${ROOT}-control:has(.${ROOT}-track:focus-visible) {
  box-shadow: 0 0 0 2px var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary, #4b8bf5));
}
.${ROOT}-control[data-dsh-rs-state="saving"] { opacity: 0.75; }
.${ROOT}-control[data-dsh-rs-explicit="true"] .${ROOT}-value { color: var(--dsw-alias-label-primary, #e6e8eb); }
.${ROOT}-label { flex: 0 0 auto; }
/* The value column has one reserved width for every stop name and for the
   applying notice, so the chip, its track and the thumb never shift when the
   caption changes during a drag or while a save is in flight. */
.${ROOT}-value {
  flex: 0 0 auto; position: relative; display: inline-flex; align-items: center;
  width: var(--dsh-rs-value-width, 6.5em); overflow: hidden;
  color: var(--dsw-alias-label-secondary, #8a8f98); font-variant-numeric: tabular-nums;
  /* The width above is a minimum reservation; a stop name longer than it may
     grow the column rather than being cut off. */
  min-width: var(--dsh-rs-value-width, 6.5em); width: auto;
}
.${ROOT}-pending { flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; }
.${ROOT}-empty { display: inline-flex; align-items: center; justify-content: center; min-width: 84px; height: 16px; color: var(--dsw-alias-label-tertiary, #6b7079); }
.${ROOT}-track {
  --dsh-rs-inset: 8px;
  position: relative; flex: 0 0 auto; width: 104px; height: 28px; cursor: pointer;
  touch-action: none; outline: none;
}
.${ROOT}-track[aria-disabled="true"] { cursor: default; opacity: 0.55; }
.${ROOT}-rail, .${ROOT}-fill { position: absolute; top: 50%; height: 4px; margin-top: -2px; border-radius: 999px; pointer-events: none; }
.${ROOT}-rail { left: var(--dsh-rs-inset); right: var(--dsh-rs-inset); background: var(--dsw-alias-border-l2, rgba(127,127,127,0.35)); }
.${ROOT}-fill { left: var(--dsh-rs-inset); background: var(--dsw-alias-brand-primary, #4b8bf5); }
.${ROOT}-ticks { position: absolute; inset: 0; pointer-events: none; }
.${ROOT}-tick { position: absolute; top: 50%; width: 4px; height: 4px; margin: -2px 0 0 -2px; border-radius: 50%; background: var(--dsw-alias-border-l2, rgba(127,127,127,0.5)); }
.${ROOT}-tick-on { background: var(--dsw-alias-brand-primary, #4b8bf5); }
.${ROOT}-thumb {
  position: absolute; top: 50%; width: 14px; height: 14px; margin: -7px 0 0 -7px; border-radius: 50%;
  background: var(--dsw-alias-brand-primary, #4b8bf5);
  box-shadow: 0 0 0 2px var(--dsw-alias-bg-layer-1, #ffffff);
  transition: transform 90ms ease; pointer-events: none;
}
.${ROOT}-track:hover .${ROOT}-thumb, .${ROOT}-dragging .${ROOT}-thumb { transform: scale(1.12); }
.${ROOT}-tooltip {
  position: absolute; left: 50%; bottom: calc(100% + 8px); transform: translateX(-50%);
  max-width: 260px; width: max-content; padding: 6px 9px; border-radius: var(--dsw-radius-sm, 8px);
  background: var(--dsw-alias-bg-overlay, #1f2227); color: var(--dsw-alias-label-primary, #e6e8eb);
  border: 1px solid var(--dsw-alias-border-l1, rgba(127,127,127,0.25));
  box-shadow: var(--dsw-elevation-prominent, 0 4px 16px rgba(0,0,0,0.2));
  font-size: 12px; line-height: 17px; white-space: normal; text-align: left;
  opacity: 0; pointer-events: none; transition: opacity 100ms ease; z-index: 1100;
}
.${ROOT}-control:hover .${ROOT}-tooltip, .${ROOT}-control:focus-within .${ROOT}-tooltip { opacity: 1; }
/* A failure notice occupies the same space above the control: never stack the
   explanatory tooltip underneath it. */
.${ROOT}-root[data-dsh-rs-alert="true"] .${ROOT}-tooltip { opacity: 0; }
.${ROOT}-control[data-dsh-rs-state="unsupported"] .${ROOT}-tooltip { text-align: center; }
.${ROOT}-sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
.${ROOT}-spinner {
  flex: 0 0 auto; width: 10px; height: 10px; margin-right: 4px; box-sizing: border-box;
  border-radius: 50%; border: 1.5px solid var(--dsw-alias-border-l2, rgba(127,127,127,0.4));
  border-top-color: var(--dsw-alias-brand-primary, #4b8bf5); animation: ${ROOT}-spin 700ms linear infinite;
}
@keyframes ${ROOT}-spin { to { transform: rotate(360deg); } }
.${ROOT}-toast {
  position: absolute; right: 0; bottom: calc(100% + 8px); z-index: 1200; box-sizing: border-box;
  display: flex; align-items: flex-start; gap: 8px; max-width: 340px; width: max-content;
  padding: 7px 10px; border-radius: var(--dsw-radius-md, 12px);
  background: var(--dsw-alias-bg-overlay, #1f2227); color: var(--dsw-alias-state-error-primary, #e5484d);
  border: 1px solid var(--dsw-alias-border-l1, rgba(127,127,127,0.25));
  box-shadow: var(--dsw-elevation-prominent, 0 4px 16px rgba(0,0,0,0.2));
  font-size: 12px; line-height: 17px; white-space: normal; text-align: left;
}
/* Once measured, the notice is placed in viewport coordinates and clamped to
   the viewport, so a narrow composer or a phone never pushes it off-screen. */
.${ROOT}-toast-fixed { position: fixed; right: auto; bottom: auto; }
.${ROOT}-toast-text { flex: 1 1 auto; min-width: 0; overflow-wrap: anywhere; }
.${ROOT}-retry { flex: none; border: none; background: transparent; color: var(--dsw-alias-brand-primary, #4b8bf5); font: inherit; font-weight: 600; cursor: pointer; padding: 0; white-space: nowrap; }
.${ROOT}-dismiss { flex: none; border: none; background: transparent; color: var(--dsw-alias-label-secondary, #8a8f98); font: inherit; font-size: 14px; line-height: 17px; cursor: pointer; padding: 0 2px; }
.${ROOT}-retry:focus-visible, .${ROOT}-dismiss:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary, #4b8bf5); outline-offset: 2px; border-radius: 4px; }
@media (prefers-reduced-motion: reduce) { .${ROOT}-thumb, .${ROOT}-tooltip { transition: none; } .${ROOT}-spinner { animation: none; } }
@media (max-width: 640px) { .${ROOT}-control { --dsh-rs-value-width: 6.5em; } .${ROOT}-track { width: 76px; } .${ROOT}-label { display: none; } }
`

  return { makeControl, STYLE, catalogSource: makeCatalogSource }
}
      return { createSliderPlugin }
    })()
    const { makeControl, STYLE } = view.createSliderPlugin(React, require, core)
    const COPY = core.COPY
    function copyFor(locale) { return String(locale ?? '').toLowerCase().startsWith('zh') ? COPY.zh : COPY.en }
    return {
      inject: ['slots', 'locale', 'sessions', 'remote', 'remote.models', 'remote.session', 'remote.subagents'],
      apply(ctx) {
        const ports = {
          async readCatalog() {
            const remote = ctx.get('remote')
            if (typeof remote?.models?.catalog !== 'function') throw new Error('The model catalog is unavailable.')
            const response = await remote.models.catalog()
            if (response === null || typeof response !== 'object' || response.ok !== true) {
              const error = response?.error
              throw new Error(error?.message !== undefined ? `${error.code}: ${error.message}` : 'The model catalog request failed.')
            }
            return response.value
          },
          select(sessionId, selection) {
            const remote = ctx.get('remote')
            const sessions = ctx.get('sessions')
            const address = typeof sessions?.subagentAddress === 'function' ? sessions.subagentAddress(sessionId) : undefined
            if (address !== undefined) {
              if (address.mode !== 'continuable' || typeof remote?.subagents?.selectModelByUser !== 'function') return Promise.resolve(undefined)
              return remote.subagents.selectModelByUser({ childSessionId: sessionId, ...selection })
            }
            if (typeof remote?.session?.selectModel !== 'function') return Promise.resolve(undefined)
            return remote.session.selectModel({ sessionId, ...selection })
          },
          isSubagent(sessionId) {
            const sessions = ctx.get('sessions')
            return typeof sessions?.subagentAddress === 'function' && sessions.subagentAddress(sessionId) !== undefined
          },
          subscribeCatalog(listener) {
            const remote = ctx.get('remote')
            if (typeof remote?.$on !== 'function') return () => {}
            const offs = []
            for (const event of ['llm/models-updated', 'llm/adapters-updated', 'settings/document-updated']) {
              try { const off = remote.$on(event, listener); if (typeof off === 'function') offs.push(off) } catch {}
            }
            return () => { for (const off of offs) { try { off() } catch {} } }
          },
        }
        const Control = makeControl(ctx, ports)
        ctx.slots.inject('conversation.input.right', () => ctx.slots.register({
          name: 'conversation.input.right',
          id: 'reasoning-slider',
          order: 7,
          label: () => copyFor(ctx.locale?.getLocale?.()?.active).label,
        }, Control))
        ctx.effect(() => {
          const style = document.createElement('style')
          style.dataset.dshReasoningSlider = ''
          style.textContent = STYLE
          document.head.append(style)
          return () => { style.remove() }
        }, 'reasoning-slider: styles')
      },
    }
  },
})
