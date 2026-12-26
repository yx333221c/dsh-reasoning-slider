/**
 * Browser-side implementation of the Codex-style reasoning deck inside the
 * DSH model picker, kept free of `window.__ModuleLoader__` so Node tests can
 * exercise it with a fake React/DOM. The loader wrapper is generated into
 * `client.js` by `scripts/build-client.mjs`.
 *
 * The deck is registered into the shipped model picker's options slot
 * (`conversation.input.model.options`) and only exists while the picker's root
 * pane is open. It turns that pane into:
 *
 *        Reasoning level        (top, centred, accent colour)
 *            High
 *
 *         Model name  ›          (middle, centred — the shipped model row,
 *                                 clicking it opens the unchanged model list)
 *
 *     ●━━━━━━━━━━━━━━━━●        (bottom: free-drag slider, snaps on release)
 *
 *        Agent teamwork   [◉]    (native-style switch, replaces the old row)
 *
 * The shipped model list pane (`role="group"` once drilled into) is untouched:
 * our panel attribute is only set while the root pane is on screen.
 */

/**
 * @param {object} React - the shared React module from the page module table
 * @param {object} require - the page's module require
 * @param {object} core - the pure helpers from core.js
 */
export function createSliderPlugin(React, require, core) {
  const h = React.createElement
  const { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } = React
  const {
    COPY, ladderOf, resolveValue, fractionOfIndex, indexFromFraction,
    nextIndexForKey, selectionForStop, selectionFromProjection, normalizeSelection, reasoningFor,
  } = core

  const ROOT = 'dsh-rs'
  /** How long the highest-level celebration stays on screen (ms). */
  const BURST_MS = 900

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
   * mounted deck should reuse the same fetch.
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

  /** Deterministic sparkle positions for the highest-level celebration. */
  const SPARKS = Object.freeze([
    { x: 9, y: 38, dx: -6, dy: -9, delay: 0, scale: 0.9 },
    { x: 21, y: 64, dx: 5, dy: -8, delay: 70, scale: 0.7 },
    { x: 34, y: 30, dx: -4, dy: -10, delay: 120, scale: 1.1 },
    { x: 48, y: 58, dx: 6, dy: -9, delay: 40, scale: 0.8 },
    { x: 62, y: 36, dx: -5, dy: -8, delay: 160, scale: 1.0 },
    { x: 74, y: 62, dx: 4, dy: -10, delay: 90, scale: 0.75 },
    { x: 86, y: 42, dx: 6, dy: -8, delay: 20, scale: 0.95 },
  ])

  /**
   * The pill track: a rail, a gradient fill, one visible dot per offered stop,
   * a thumb that follows the pointer freely while dragging, and a short
   * celebration when the thumb reaches the highest stop. The selection is
   * committed once, on release, at the stop nearest to where it was dropped.
   */
  function Track({ stops, value, disabled, copy, routeKey, celebrate, onChange, onCommit, onCancel, trackRef }) {
    const [dragging, setDragging] = useState(false)
    const [dragFraction, setDragFraction] = useState(null)
    const [burst, setBurst] = useState(0)
    const drag = useRef(null)
    const last = stops.length - 1
    // The top-level state only means "settled at the highest stop". Reaching
    // it is not enough to celebrate: the thumb can pass over the top during a
    // free drag. `celebrate` is bumped by the deck only when the highest stop
    // is actually committed (released on, or selected by keyboard).
    const atTop = last > 0 && value === last
    const seenCelebrate = useRef(celebrate)
    const lastRoute = useRef(routeKey)
    const fraction = dragFraction !== null ? dragFraction : fractionOfIndex(value, stops.length)
    const current = stops[Math.max(0, Math.min(last, value))]

    useEffect(() => {
      if (lastRoute.current !== routeKey) {
        lastRoute.current = routeKey
        seenCelebrate.current = celebrate
        setBurst(0)
        return undefined
      }
      // Leaving the highest stop (dragging down, a key press, a revert) ends
      // the celebration at once instead of letting it linger at another stop.
      if (!atTop) {
        setBurst(0)
        return undefined
      }
      if (celebrate === seenCelebrate.current) return undefined
      seenCelebrate.current = celebrate
      setBurst((count) => count + 1)
      const timer = setTimeout(() => { setBurst(0) }, BURST_MS)
      return () => clearTimeout(timer)
    }, [celebrate, routeKey, atTop])

    const fractionAt = (clientX) => {
      const el = trackRef.current
      if (el === null || el === undefined || typeof el.getBoundingClientRect !== 'function') return fractionOfIndex(value, stops.length)
      const rect = el.getBoundingClientRect()
      // Must match --dsh-rs-inset (the thumb radius) in the stylesheet: the
      // thumb centre travels between inset and width - inset, so the pointer
      // stays exactly under the thumb centre at both ends.
      const inset = rect.width <= 0 ? 0 : Math.min(rect.width / 2, 14)
      const usable = Math.max(1, rect.width - inset * 2)
      const raw = (clientX - rect.left - inset) / usable
      return Number.isFinite(raw) ? Math.max(0, Math.min(1, raw)) : 0
    }

    const onPointerDown = (event) => {
      if (disabled || (event.button !== undefined && event.button !== 0)) return
      // Keep the composer editor from taking the pointer: the drag belongs to
      // the slider until the button is released.
      event.preventDefault()
      event.stopPropagation()
      // A pressed slider takes keyboard focus like a native range input.
      try { event.currentTarget.focus?.({ preventScroll: true }) } catch {}
      const f = fractionAt(event.clientX)
      const next = indexFromFraction(f, stops.length)
      drag.current = { pointerId: event.pointerId, index: next, start: value, fraction: f }
      try { event.currentTarget.setPointerCapture?.(event.pointerId) } catch {}
      setDragging(true)
      setDragFraction(f)
      if (next !== value) onChange(next)
    }
    const onPointerMove = (event) => {
      if (drag.current === null || drag.current.pointerId !== event.pointerId) return
      // Free movement: the thumb tracks the pointer continuously; only the
      // previewed level name follows the nearest stop.
      const f = fractionAt(event.clientX)
      drag.current.fraction = f
      setDragFraction(f)
      const next = indexFromFraction(f, stops.length)
      if (next !== drag.current.index) {
        drag.current.index = next
        if (next !== value) onChange(next)
      }
    }
    const finishDrag = (event, cancelled) => {
      if (drag.current === null || drag.current.pointerId !== event.pointerId) return
      const { index, start } = drag.current
      drag.current = null
      try { event.currentTarget.releasePointerCapture?.(event.pointerId) } catch {}
      setDragging(false)
      setDragFraction(null)
      if (cancelled) onCancel()
      else onCommit(index, start)
    }

    const onKeyDown = (event) => {
      if (disabled) return
      const next = nextIndexForKey(value, event.key, stops.length)
      if (next === undefined) return
      event.preventDefault()
      event.stopPropagation()
      if (next !== value) { onChange(next); onCommit(next, value) }
    }

    const classes = ROOT + '-track'
      + (dragging ? ' is-dragging' : '')
      + (atTop ? ' is-top' : '')
      + (burst > 0 ? ' is-burst' : '')

    return h('div', {
      ref: trackRef,
      className: classes,
      role: 'slider',
      tabIndex: disabled ? -1 : 0,
      'aria-label': copy.sliderAria,
      'aria-orientation': 'horizontal',
      'aria-valuemin': 0,
      'aria-valuemax': last,
      'aria-valuenow': value,
      'aria-valuetext': copy.valuetext(current?.name ?? ''),
      'aria-disabled': disabled ? 'true' : undefined,
      title: copy.hint,
      'data-dsh-rs-track': '',
      'data-dsh-rs-dragging': dragging ? 'true' : undefined,
      'data-dsh-rs-burst': burst > 0 ? 'true' : undefined,
      'data-dsh-rs-fraction': Number(fraction.toFixed(4)),
      onPointerDown,
      onPointerMove,
      onPointerUp: (event) => finishDrag(event, false),
      onPointerCancel: (event) => finishDrag(event, true),
      onKeyDown,
      onMouseDown: (event) => { event.preventDefault(); event.stopPropagation() },
    },
      h('span', { className: ROOT + '-rail', 'aria-hidden': 'true' }),
      h('span', {
        className: ROOT + '-fill',
        'aria-hidden': 'true',
        style: { width: 'calc(' + pointLeft(fraction) + ' + var(--dsh-rs-thumb-r, 14px))' },
      }),
      h('span', { className: ROOT + '-ticks', 'aria-hidden': 'true' },
        stops.map((stop, i) => {
          // A dot is lit when the coloured fill covers it. While the thumb is
          // dragged freely between stops this follows the fill edge, not the
          // previewed stop, so no white dot ever lands on the neutral rail.
          const lit = fractionOfIndex(i, stops.length) <= fraction + 1e-6
          return h('span', {
            key: stop.id,
            className: ROOT + '-tick' + (lit ? ' ' + ROOT + '-tick-on' : ''),
            'data-dsh-rs-tick': '',
            'data-dsh-rs-tick-on': lit ? 'true' : 'false',
            style: { left: pointLeft(fractionOfIndex(i, stops.length)) },
          })
        })),
      burst > 0
        ? h('span', { className: ROOT + '-sparks', 'aria-hidden': 'true', 'data-dsh-rs-sparks': '' },
            SPARKS.map((spark, i) => h('span', {
              key: i,
              className: ROOT + '-spark',
              style: {
                '--dsh-rs-spark-x': spark.x + '%',
                '--dsh-rs-spark-y': spark.y + '%',
                '--dsh-rs-spark-dx': spark.dx + 'px',
                '--dsh-rs-spark-dy': spark.dy + 'px',
                '--dsh-rs-spark-delay': spark.delay + 'ms',
                '--dsh-rs-spark-scale': String(spark.scale),
              },
            })))
        : null,
      h('span', {
        className: ROOT + '-thumb',
        'aria-hidden': 'true',
        style: { left: pointLeft(fraction) },
      }, atTop ? '∞' : ''),
    )
  }

  /** Tiny external store carrying the pending "disable teamwork?" request. */
  function makeTeamConfirmStore() {
    let request = null
    const listeners = new Set()
    const emit = () => { for (const fn of [...listeners]) fn() }
    return {
      subscribe(listener) { listeners.add(listener); return () => { listeners.delete(listener) } },
      get() { return request },
      open(next) { request = next; emit() },
      close() { if (request !== null) { request = null; emit() } },
    }
  }

  /**
   * Build the deck rendered inside the shipped model picker's root pane.
   * Returns the React component.
   */
  function makeDeck(ctx, ports, teamStore) {
    const catalog = makeCatalogSource(ports.readCatalog)

    function ReasoningDeck(props) {
      const { copy } = useLocale(ctx)
      const sessionId = props.sessionId === undefined ? undefined : String(props.sessionId)
      const catalogState = useSyncExternalStore(
        (listener) => catalog.subscribe(listener),
        () => catalog.get(),
        () => catalog.get(),
      )
      const useProjection = typeof props.useProjection === 'function' ? props.useProjection : null
      const projectedRaw = useProjection !== null ? useProjection('modelSelection', value => value ?? null) : undefined
      const teamMode = useProjection !== null ? useProjection('agentTeam', value => value ?? null) : undefined
      // The shipped picker hides the teamwork option inside subagent sessions.
      const addressedChild = typeof props.useSession === 'function'
        ? props.useSession(snapshot => snapshot?.subagent !== null && snapshot?.subagent !== undefined)
        : false
      const listedChild = typeof props.useSessions === 'function'
        ? props.useSessions(state => state?.byId?.[sessionId]?.origin === 'subagent')
        : false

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
      const [preview, setPreview] = useState(null) // { index, key, saved }
      // Bumped whenever the highest stop is committed; the track celebrates.
      const [celebrate, setCelebrate] = useState(0)
      const [pending, setPending] = useState(null) // selection being saved
      const [failure, setFailure] = useState(null) // { message, retryIndex, fromIndex }
      const [teamPending, setTeamPending] = useState(false)
      const [teamError, setTeamError] = useState(null)
      // Optimistic switch position while a save is in flight; null means the
      // durable agentTeam projection is shown.
      const [teamOptimistic, setTeamOptimistic] = useState(null)
      const generation = useRef(0)
      const trackRef = useRef(null)
      const switchRef = useRef(null)
      const rootRef = useRef(null)
      const mounted = useRef(true)
      const projectionAtSubmit = useRef(undefined)
      const copyRef = useRef(copy)
      copyRef.current = copy
      const propsRef = useRef(props)
      propsRef.current = props
      useEffect(() => { mounted.current = true; return () => { mounted.current = false } }, [])

      // Load the catalog when the deck mounts; a Host-side model change refreshes it.
      useEffect(() => {
        if (sessionId === undefined) return
        void catalog.load()
      }, [sessionId])
      useEffect(() => {
        if (typeof ports.subscribeCatalog !== 'function') return
        return ports.subscribeCatalog(() => { void catalog.load(true) })
      }, [])

      // Mark the shipped menu surface as our root pane and own the keyboard
      // walk over its rows (the shipped walk would land on the hidden native
      // effort row). The model list pane is not marked and keeps its own keys.
      useLayoutEffect(() => {
        const root = rootRef.current
        const menu = root !== null && root !== undefined && typeof root.closest === 'function' ? root.closest('[data-model-menu]') : null
        if (menu === null || typeof menu.addEventListener !== 'function') return undefined
        menu.setAttribute('data-dsh-rs-panel', 'root')
        const onKeyDownCapture = (event) => {
          if (event.isComposing === true) return
          const active = typeof document !== 'undefined' ? document.activeElement : null
          const track = trackRef.current
          const sw = switchRef.current
          const model = typeof menu.querySelector === 'function' ? menu.querySelector(':scope > button[role="menuitem"]:has([data-provider-id])') : null
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            if (active === track) return // the slider handles its own arrows
            const order = [model, track, sw].filter(el => el && el.disabled !== true && el.tabIndex !== -1)
            if (!order.includes(active)) return // trigger or elsewhere: leave it to the shipped handler
            event.preventDefault()
            event.stopPropagation()
            const step = event.key === 'ArrowDown' ? 1 : -1
            order[(order.indexOf(active) + step + order.length) % order.length]?.focus?.()
            return
          }
          if (event.key === 'Tab') {
            if (active === track) {
              event.preventDefault()
              event.stopPropagation()
              if (event.shiftKey) model?.focus?.()
              else (sw && sw.disabled !== true && sw.tabIndex !== -1 ? sw : model)?.focus?.()
              return
            }
            if (active === sw) {
              event.preventDefault()
              event.stopPropagation()
              if (event.shiftKey) track?.focus?.()
              else propsRef.current.dismiss?.()
            }
          }
        }
        menu.addEventListener('keydown', onKeyDownCapture, true)
        return () => {
          menu.removeEventListener('keydown', onKeyDownCapture, true)
          menu.removeAttribute('data-dsh-rs-panel')
        }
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
      const projectedKey = projected === null ? '' : routeKey + '\u0000' + (projected.reasoningEffort ?? '')

      // A new route or session drops every transient value from the old one,
      // and any save still in flight for the old route is no longer ours.
      useEffect(() => {
        generation.current += 1
        setPreview(null); setPending(null); setFailure(null); setTeamError(null)
      }, [routeKey, sessionId])

      // Once the Host projection has moved past the value recorded at submit,
      // the optimistic preview has done its job and the durable value shows.
      useEffect(() => {
        setPreview((current) => {
          if (current === null || !current.saved) return current
          return projectedKey === projectionAtSubmit.current ? current : null
        })
      }, [projectedKey])

      const shownIndex = preview !== null && preview.key === routeKey ? preview.index : settled.value
      const shownStop = ladder.stops[Math.max(0, Math.min(ladder.stops.length - 1, shownIndex))]
      const saving = pending !== null
      const locked = props.locked === true
      const usable = !locked && ladder.stops.length > 1

      const commit = useCallback((index, fromIndex) => {
        if (projected === null) return
        const next = selectionForStop(projected, index, ladder.stops)
        if (!next.ok) {
          setPreview(null)
          return
        }
        // Releasing on the stop the interaction started from changes nothing.
        // Compare with `fromIndex` (the thumb's value when the drag or keypress
        // began), not with the durable projection, which may lag behind an
        // accepted change.
        if (index === fromIndex) {
          setPreview((current) => current !== null && current.saved ? current : null)
          setFailure(null)
          return
        }
        const mine = ++generation.current
        projectionAtSubmit.current = projectedKey
        setPending(next.value)
        setFailure(null)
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
            // The Host accepted the highest stop: celebrate briefly. Not on a
            // release that lands back on the same stop, not on load, not when
            // the model changes underneath the thumb, and not on failure.
            if (ladder.stops.length > 1 && index === ladder.stops.length - 1) setCelebrate((count) => count + 1)
            return
          }
          const error = result !== null && typeof result === 'object' ? result.error : undefined
          const code = error?.code
          const detail = typeof error?.message === 'string' ? error.message : ''
          setPreview(null)
          const now = copyRef.current
          // The Host refused the effort this browser believed the model
          // offers: the catalog in hand is stale. Reload it so the stops catch
          // up with the provider instead of failing again on retry.
          const refused = code === 'session/model-unavailable' || /does not support reasoning effort|UNSUPPORTED_REASONING_EFFORT/i.test(detail)
          const message = code === 'session/writer-held' ? now.failedInUse
            : refused ? now.failedRefused
            : now.failedGeneric
          setFailure({ message, retryIndex: index, fromIndex })
          try { console.warn('[reasoning-slider] the Host refused the effort change:', code ?? '', detail) } catch {}
          if (refused || code === undefined) void catalog.load(true)
        }).catch((error) => {
          if (!mounted.current || mine !== generation.current) return
          setPending(null)
          setPreview(null)
          try { console.warn('[reasoning-slider] the effort change did not reach the Host:', error) } catch {}
          setFailure({ message: copyRef.current.failedTransport, retryIndex: index, fromIndex })
        })
      }, [projected, ladder, settled, sessionId, projectedKey, routeKey])

      const onPreview = useCallback((index) => {
        if (projected === null) return
        setPreview({ index, key: routeKey, saved: false })
      }, [projected, routeKey])

      const teamVisible = teamMode !== undefined && teamMode !== null && !addressedChild && !listedChild
      const teamEnabled = teamOptimistic ?? (teamMode?.enabled === true)
      const teamLocked = locked || props.locked === true

      const reportTeamFailure = useCallback((message) => {
        const report = propsRef.current.reportFailure
        if (typeof report === 'function') {
          try { report(message); return } catch {}
        }
        setTeamError(message)
      }, [])

      const applyTeam = useCallback((enabled) => {
        if (teamPending) return
        setTeamPending(true)
        setTeamError(null)
        // Flip at once; a failure puts the switch back on the durable value.
        setTeamOptimistic(enabled)
        Promise.resolve().then(() => ports.setTeam(sessionId, enabled)).then((result) => {
          if (!mounted.current) return
          if (result !== null && typeof result === 'object' && result.ok === true) return
          setTeamOptimistic(null)
          const detail = result?.error?.message ?? result?.error?.code ?? ''
          reportTeamFailure(copyRef.current.teamFailed.replace('{message}', String(detail)))
        }).catch((error) => {
          if (!mounted.current) return
          setTeamOptimistic(null)
          reportTeamFailure(copyRef.current.teamFailed.replace('{message}', error instanceof Error ? error.message : String(error)))
        }).finally(() => {
          if (!mounted.current) return
          setTeamPending(false)
          setTeamOptimistic(null)
        })
      }, [teamPending, sessionId, reportTeamFailure])

      const onToggleTeam = () => {
        if (!teamVisible || teamPending || teamLocked) return
        const next = !teamEnabled
        if (!next) {
          // Same guard as the shipped pane: turning teamwork off mid-session
          // asks first.
          const lastUsed = projectedRaw !== null && typeof projectedRaw === 'object' ? projectedRaw.lastUsed : null
          if (lastUsed !== null && lastUsed !== undefined) {
            propsRef.current.dismiss?.()
            teamStore.open({ sessionId })
            return
          }
        }
        applyTeam(next)
      }

      if (sessionId === undefined) return null

      const label = shownStop?.name ?? ''
      const disabled = !usable || saving
      const unsupported = ladder.stops.length === 0 && (catalogState.status === 'ready' || catalogState.status === 'error')
      const loading = catalogState.status === 'loading' || catalogState.status === 'idle'
      const singleLevel = ladder.stops.length === 1
      // While the Host applies a change the new level is already named in the
      // header (with a small busy indicator); a spinner instead of the name
      // would make the slider look empty for a moment on every save. While the
      // catalog is still loading, keep naming the level in effect.
      const levelText = label !== '' ? label : '—'

      return h('div', {
        ref: rootRef,
        className: ROOT + '-deck',
        'data-dsh-rs-deck': '',
        'data-dsh-rs-state': saving ? 'saving' : unsupported ? 'unsupported' : loading ? 'loading' : 'ready',
        'data-dsh-rs-explicit': settled.explicit ? 'true' : 'false',
      },
        h('div', { className: ROOT + '-level' },
          h('span', { className: ROOT + '-level-label', 'aria-hidden': 'true' }, copy.levelLabel),
          h('span', { className: ROOT + '-level-value', 'data-dsh-rs-value': '', 'aria-hidden': 'true' },
            saving ? h('span', { className: ROOT + '-spinner', 'aria-hidden': 'true' }) : null,
            h('span', { className: ROOT + '-level-name' }, levelText)),
        ),
        h('div', { className: ROOT + '-slider-block' },
          ladder.stops.length > 0
            ? h(Track, {
                stops: ladder.stops,
                value: shownIndex,
                disabled,
                copy,
                routeKey,
                celebrate,
                trackRef,
                onChange: onPreview,
                onCommit: commit,
                onCancel: () => { setPreview((current) => current !== null && current.saved ? current : null) },
              })
            : h('div', { className: ROOT + '-placeholder', role: 'status' }, unsupported ? copy.unsupported : copy.unavailable),
        ),
        h('span', { className: ROOT + '-sr', role: 'status', 'aria-live': 'polite' },
          saving ? copy.pending : unsupported ? copy.unsupported : singleLevel ? copy.singleLevel : ''),
        teamVisible
          ? h('div', { className: ROOT + '-team' },
              h('span', { className: ROOT + '-team-label' }, copy.team),
              h('button', {
                ref: switchRef,
                type: 'button',
                role: 'switch',
                className: ROOT + '-switch',
                'aria-checked': teamEnabled ? 'true' : 'false',
                'aria-label': copy.team,
                title: copy.team,
                disabled: teamPending || teamLocked,
                'data-dsh-rs-team': '',
                'data-dsh-rs-team-pending': teamPending ? 'true' : undefined,
                onClick: onToggleTeam,
              }, h('span', { className: ROOT + '-switch-thumb', 'aria-hidden': 'true' })),
            )
          : null,
        failure !== null
          ? h('div', { className: ROOT + '-notice', role: 'alert' },
              h('span', { className: ROOT + '-notice-text' }, failure.message),
              failure.retryIndex !== null && failure.retryIndex !== undefined
                ? h('button', {
                    type: 'button',
                    className: ROOT + '-retry',
                    onClick: () => { const { retryIndex, fromIndex } = failure; setFailure(null); commit(retryIndex, fromIndex ?? settled.value) },
                  }, copy.retry)
                : null,
              h('button', {
                type: 'button',
                className: ROOT + '-dismiss',
                'aria-label': copy.dismiss,
                onClick: () => { setFailure(null) },
              }, '×'))
          : null,
        teamError !== null && failure === null
          ? h('div', { className: ROOT + '-notice', role: 'alert' },
              h('span', { className: ROOT + '-notice-text' }, teamError),
              h('button', {
                type: 'button',
                className: ROOT + '-dismiss',
                'aria-label': copy.dismiss,
                onClick: () => { setTeamError(null) },
              }, '×'))
          : null,
      )
    }
    ReasoningDeck.displayName = 'ReasoningDeck'
    return ReasoningDeck
  }

  /**
   * Confirmation dialog for turning agent teamwork off mid-conversation. It
   * lives in `shell.overlay` so it survives the picker closing underneath it.
   */
  function makeTeamOverlay(ctx, ports, teamStore) {
    function TeamConfirmOverlay() {
      const { copy } = useLocale(ctx)
      const request = useSyncExternalStore(
        (listener) => teamStore.subscribe(listener),
        () => teamStore.get(),
        () => null,
      )
      const [state, setState] = useState({ kind: 'ready' })
      const mounted = useRef(true)
      useEffect(() => { mounted.current = true; return () => { mounted.current = false } }, [])
      const copyRef = useRef(copy)
      copyRef.current = copy
      const cancel = useCallback(() => {
        if (state.kind === 'saving') return
        teamStore.close()
        setState({ kind: 'ready' })
      }, [state.kind])
      const confirm = useCallback(() => {
        if (state.kind === 'saving' || request === null) return
        const sessionId = request.sessionId
        setState({ kind: 'saving' })
        Promise.resolve().then(() => ports.setTeam(sessionId, false)).then((result) => {
          if (!mounted.current) return
          if (result !== null && typeof result === 'object' && result.ok === true) {
            teamStore.close()
            setState({ kind: 'ready' })
            return
          }
          const detail = result?.error?.message ?? result?.error?.code ?? ''
          setState({ kind: 'failed', message: String(detail) })
        }).catch((error) => {
          if (!mounted.current) return
          setState({ kind: 'failed', message: error instanceof Error ? error.message : String(error) })
        })
      }, [state.kind, request])
      // Reset the form each time a new request opens.
      const requestId = request === null ? null : request.sessionId
      useEffect(() => { setState({ kind: 'ready' }) }, [requestId])
      useEffect(() => {
        if (request === null || typeof document === 'undefined') return undefined
        const onKey = (event) => { if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); cancel() } }
        document.addEventListener('keydown', onKey, true)
        return () => document.removeEventListener('keydown', onKey, true)
      }, [request, cancel])
      if (request === null || typeof document === 'undefined') return null
      const saving = state.kind === 'saving'
      const titleId = ROOT + '-team-dialog-title'
      const descId = ROOT + '-team-dialog-desc'
      const node = h('div', {
        className: ROOT + '-dialog-layer',
        'data-dsh-rs-team-dialog': '',
        onMouseDown: (event) => { if (event.target === event.currentTarget) cancel() },
      },
        h('div', {
          className: ROOT + '-dialog',
          role: 'alertdialog',
          'aria-modal': 'true',
          'aria-labelledby': titleId,
          'aria-describedby': descId,
          'data-dsh-rs-dialog-state': state.kind,
        },
          h('div', { className: ROOT + '-dialog-title', id: titleId }, copy.teamDisableTitle),
          h('div', { className: ROOT + '-dialog-copy', id: descId },
            h('p', null, copy.teamDisableDescription),
            h('p', null, copy.teamDisableWarning)),
          state.kind === 'failed'
            ? h('p', { role: 'alert', className: ROOT + '-dialog-error' }, copy.teamFailed.replace('{message}', state.message))
            : null,
          h('div', { className: ROOT + '-dialog-actions' },
            h('button', { type: 'button', className: ROOT + '-btn', disabled: saving, autoFocus: true, onClick: cancel }, copy.teamDisableCancel),
            h('button', { type: 'button', className: ROOT + '-btn ' + ROOT + '-btn-primary', disabled: saving, onClick: confirm }, saving ? copy.pending : copy.teamDisableConfirm)),
        ),
      )
      let render = null
      try { render = typeof require === 'function' ? require('react-dom') : null } catch {}
      return render !== null && typeof render?.createPortal === 'function' ? render.createPortal(node, document.body) : node
    }
    TeamConfirmOverlay.displayName = 'TeamConfirmOverlay'
    return TeamConfirmOverlay
  }

  const STYLE = `
/* ---------- the picker root pane becomes the reasoning deck ---------- */
[data-model-menu][data-dsh-rs-panel="root"] {
  /* Alias tokens carry the panel surfaces and text so they follow the
     appearance switch. The reference's purple pill has no alias token, so the
     fill uses the theme's static violet palette: a medium violet that keeps
     white dots readable at the left, deepening toward the right. */
  --dsh-rs-accent-a: var(--dsw-static-violet-600, #7c3aed);
  --dsh-rs-accent-b: color-mix(in srgb, var(--dsw-static-violet-600, #7c3aed) 62%, var(--dsw-static-neutral-bluish-1000, #0f1115));
  --dsh-rs-on-fill: var(--dsw-alias-label-on-color, #ffffff);
  --dsh-rs-thumb-face: var(--dsw-static-neutral-bluish-00, #ffffff);
  --dsh-rs-thumb-ink: var(--dsw-static-neutral-bluish-1000, #0f1115);
  box-sizing: border-box;
  width: min(320px, 100vw - 24px);
  min-width: min(300px, 100vw - 24px);
  max-width: min(340px, 100vw - 24px);
  padding: 14px 16px 12px;
  gap: 0;
  border-radius: var(--dsw-radius-lg, 16px);
  align-items: stretch;
}
[data-model-menu][data-dsh-rs-panel="root"] .${ROOT}-deck { display: contents; }
[data-model-menu][data-dsh-rs-panel="root"] .${ROOT}-level { order: 1; }
[data-model-menu][data-dsh-rs-panel="root"] > button[role="menuitem"]:has([data-provider-id]) { order: 2; }
[data-model-menu][data-dsh-rs-panel="root"] .${ROOT}-slider-block { order: 3; }
[data-model-menu][data-dsh-rs-panel="root"] .${ROOT}-team { order: 4; }
[data-model-menu][data-dsh-rs-panel="root"] .${ROOT}-notice { order: 5; }
[data-model-menu][data-dsh-rs-panel="root"] .${ROOT}-sr { order: 6; }
/* The native reasoning-level row (the old selector) is replaced by the slider,
   and the shipped teamwork summary row is replaced by the inline switch. */
[data-model-menu][data-dsh-rs-panel="root"] > button[role="menuitem"]:not(:has([data-provider-id])) { display: none !important; }
[data-model-menu][data-dsh-rs-panel="root"] [data-model-menu-pane="agent-team"] { display: none !important; }

/* the shipped model row, restyled as the centred model name */
[data-model-menu][data-dsh-rs-panel="root"] > button[role="menuitem"]:has([data-provider-id]) {
  box-sizing: border-box; width: 100%; height: 36px; padding: 0 8px; margin: 2px 0 0;
  display: flex; align-items: center; justify-content: center; gap: 2px;
  background: transparent; border: none; border-radius: var(--dsw-radius-sm, 8px);
  color: var(--dsw-alias-label-primary, #f9fafb);
  font-family: inherit; font-size: 15px; line-height: 22px; font-weight: 500; letter-spacing: 0;
  text-align: center; cursor: pointer; outline: none; min-width: 0;
}
[data-model-menu][data-dsh-rs-panel="root"] > button[role="menuitem"]:has([data-provider-id]) > span:first-child { display: none; }
[data-model-menu][data-dsh-rs-panel="root"] > button[role="menuitem"]:has([data-provider-id]) > span:nth-child(2) {
  flex: 0 1 auto; min-width: 0; color: inherit; text-align: center; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
[data-model-menu][data-dsh-rs-panel="root"] > button[role="menuitem"]:has([data-provider-id]) > svg {
  flex: none; width: 15px; height: 15px; color: var(--dsw-alias-label-tertiary, #adb2b8);
}
[data-model-menu][data-dsh-rs-panel="root"] > button[role="menuitem"]:has([data-provider-id]):hover {
  background: var(--dsw-alias-interactive-bg-hover, rgba(127,127,127,0.12));
}
[data-model-menu][data-dsh-rs-panel="root"] > button[role="menuitem"]:has([data-provider-id]):focus-visible {
  background: var(--dsw-alias-interactive-bg-hover, rgba(127,127,127,0.12));
  box-shadow: 0 0 0 2px var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary, #4176e6));
}

/* ---------- reasoning level header (top, centred) ---------- */
.${ROOT}-level {
  display: flex; flex-direction: column; align-items: center; gap: 1px;
  min-width: 0; padding: 2px 0 0; text-align: center; user-select: none;
}
.${ROOT}-level-label {
  font-size: 12px; line-height: 18px; letter-spacing: 0.02em;
  color: var(--dsw-alias-label-secondary, #cfd3d6);
}
.${ROOT}-level-value {
  display: inline-flex; align-items: center; justify-content: center; gap: 6px;
  max-width: 100%; min-height: 26px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
  font-size: 18px; line-height: 26px; font-weight: 600; letter-spacing: 0.01em;
  color: var(--dsw-alias-state-done-primary, #7c3aed);
  font-variant-numeric: tabular-nums;
}
.${ROOT}-deck[data-dsh-rs-explicit="false"] .${ROOT}-level-value { color: color-mix(in srgb, var(--dsw-alias-state-done-primary, #7c3aed) 86%, var(--dsw-alias-label-secondary, #8a8f98)); }
.${ROOT}-spinner {
  flex: none; box-sizing: border-box; width: 12px; height: 12px; border-radius: 50%;
  border: 1.5px solid color-mix(in srgb, currentColor 28%, transparent);
  border-top-color: currentColor; animation: ${ROOT}-spin 700ms linear infinite;
}
@keyframes ${ROOT}-spin { to { transform: rotate(360deg); } }
.${ROOT}-pending { min-width: 0; overflow: hidden; text-overflow: ellipsis; }

/* ---------- slider block (bottom) ---------- */
.${ROOT}-slider-block { display: flex; flex-direction: column; min-width: 0; padding: 8px 0 2px; }
.${ROOT}-track {
  --dsh-rs-inset: 14px;
  --dsh-rs-thumb-r: 14px;
  position: relative; box-sizing: border-box; width: 100%; height: 40px; margin-bottom: 15px;
  border-radius: 999px; cursor: pointer; touch-action: none; outline: none;
  user-select: none; -webkit-user-select: none; -webkit-tap-highlight-color: transparent;
}
.${ROOT}-track[aria-disabled="true"] { cursor: default; opacity: 0.55; }
.${ROOT}-track:focus-visible { outline: 2px solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary, #4176e6)); outline-offset: 3px; }
.${ROOT}-rail {
  position: absolute; inset: 0; border-radius: 999px; pointer-events: none;
  background: color-mix(in srgb, var(--dsw-alias-label-secondary, #8a8f98) 24%, transparent);
  box-shadow: inset 0 0 0 1px var(--dsw-alias-border-l2, rgba(127,127,127,0.18));
}
.${ROOT}-fill {
  position: absolute; left: 0; top: 0; height: 100%; border-radius: 999px; pointer-events: none;
  background: linear-gradient(90deg, var(--dsh-rs-accent-a, #4176e6) 0%, var(--dsh-rs-accent-b, #7c3aed) 100%);
  overflow: hidden; will-change: width;
}
.${ROOT}-track:not(.is-dragging) .${ROOT}-fill { transition: width 170ms cubic-bezier(0.2, 0.8, 0.2, 1); }
/* One dot per offered level, in a lane directly under the pill so the thumb
   never hides the dot of the level it currently sits on: every stop stays
   visible at all times. A dot is filled (accent colour) once the coloured
   fill has reached its position, and unfilled (neutral label colour) before
   that. Both states use theme tokens and read clearly in light and dark. */
.${ROOT}-ticks {
  position: absolute; left: 0; right: 0; top: calc(100% + 8px); height: 8px; pointer-events: none;
}
.${ROOT}-tick {
  position: absolute; top: 50%; box-sizing: border-box; width: 6px; height: 6px; margin: -3px 0 0 -3px;
  border-radius: 50%; corner-shape: round; pointer-events: none;
  background: var(--dsw-alias-label-tertiary, #8a8f98);
  transition: background-color 120ms ease, transform 120ms ease, box-shadow 120ms ease;
}
.${ROOT}-tick-on {
  background: var(--dsw-alias-state-done-primary, #7c3aed);
  transform: scale(1.2);
  box-shadow: 0 0 0 2px color-mix(in srgb, var(--dsw-alias-state-done-primary, #7c3aed) 22%, transparent);
}
.${ROOT}-thumb {
  position: absolute; top: 50%; box-sizing: border-box; width: 28px; height: 28px; margin: -14px 0 0 -14px;
  display: grid; place-items: center; border-radius: 50%; corner-shape: round; pointer-events: none; user-select: none;
  background: var(--dsh-rs-thumb-face, #ffffff);
  color: var(--dsh-rs-thumb-ink, #0f1115);
  font-family: inherit; font-size: 17px; line-height: 1; font-weight: 600; letter-spacing: 0;
  box-shadow: 0 0 0 2px var(--dsh-rs-thumb-face, #ffffff), var(--dsw-shadow-lv1, 0 2px 4px rgba(0, 0, 0, 0.12));
  will-change: left, transform;
}
.${ROOT}-track:not(.is-dragging) .${ROOT}-thumb { transition: left 170ms cubic-bezier(0.2, 0.8, 0.2, 1); }
.${ROOT}-track.is-dragging { cursor: grabbing; }
.${ROOT}-track.is-dragging .${ROOT}-thumb { transform: scale(1.06); }
@media (hover: hover) {
  .${ROOT}-track:not([aria-disabled="true"]):not(.is-dragging):hover .${ROOT}-thumb { transform: scale(1.06); }
}
.${ROOT}-placeholder {
  display: flex; align-items: center; justify-content: center; min-height: 40px; padding: 0 12px;
  border-radius: 999px; text-align: center;
  background: color-mix(in srgb, var(--dsw-alias-label-secondary, #8a8f98) 14%, transparent);
  color: var(--dsw-alias-label-tertiary, #adb2b8); font-size: 12px; line-height: 17px;
}

/* ---------- highest-level celebration (brief, theme-token colours only) ---------- */
.${ROOT}-sparks { position: absolute; inset: 0; border-radius: inherit; overflow: hidden; pointer-events: none; }
.${ROOT}-spark {
  position: absolute; left: var(--dsh-rs-spark-x); top: var(--dsh-rs-spark-y);
  width: 4px; height: 4px; margin: -2px 0 0 -2px; border-radius: 50%; corner-shape: round;
  background: var(--dsh-rs-on-fill, #ffffff); opacity: 0; pointer-events: none;
}
.${ROOT}-fill::after {
  content: ''; position: absolute; inset: 0; border-radius: inherit; pointer-events: none;
  background: linear-gradient(100deg, transparent 18%, color-mix(in srgb, var(--dsh-rs-on-fill, #ffffff) 75%, transparent) 50%, transparent 82%);
  transform: translateX(-100%); opacity: 0;
}
.${ROOT}-track.is-burst .${ROOT}-fill::after { animation: ${ROOT}-sheen 760ms ease-out both; }
@keyframes ${ROOT}-sheen {
  0% { transform: translateX(-100%); opacity: 0; }
  22% { opacity: 0.85; }
  100% { transform: translateX(100%); opacity: 0; }
}
.${ROOT}-track.is-burst .${ROOT}-spark {
  animation: ${ROOT}-spark 720ms ease-out var(--dsh-rs-spark-delay, 0ms) both;
}
@keyframes ${ROOT}-spark {
  0% { opacity: 0; transform: translate(0, 0) scale(0.3); }
  28% { opacity: 1; transform: translate(calc(var(--dsh-rs-spark-dx) * 0.35), calc(var(--dsh-rs-spark-dy) * 0.35)) scale(var(--dsh-rs-spark-scale)); }
  100% { opacity: 0; transform: translate(var(--dsh-rs-spark-dx), var(--dsh-rs-spark-dy)) scale(0.4); }
}
.${ROOT}-track.is-burst .${ROOT}-thumb {
  animation: ${ROOT}-pulse 680ms cubic-bezier(0.2, 0.8, 0.2, 1) both;
}
@keyframes ${ROOT}-pulse {
  0% { transform: scale(1); box-shadow: 0 0 0 2px var(--dsh-rs-thumb-face, #ffffff), 0 0 0 0 var(--dsh-rs-accent-b, #7c3aed), var(--dsw-shadow-lv1, 0 2px 4px rgba(0, 0, 0, 0.12)); }
  38% { transform: scale(1.18); box-shadow: 0 0 0 2px var(--dsh-rs-thumb-face, #ffffff), 0 0 0 7px color-mix(in srgb, var(--dsh-rs-accent-b, #7c3aed) 45%, transparent), var(--dsw-shadow-lv1, 0 2px 4px rgba(0, 0, 0, 0.12)); }
  100% { transform: scale(1); box-shadow: 0 0 0 2px var(--dsh-rs-thumb-face, #ffffff), 0 0 0 14px transparent, var(--dsw-shadow-lv1, 0 2px 4px rgba(0, 0, 0, 0.12)); }
}

/* ---------- agent teamwork as an inline switch ---------- */
.${ROOT}-team {
  display: flex; align-items: center; justify-content: space-between; gap: 12px; min-width: 0;
  margin-top: 12px; padding: 10px 2px 2px;
  border-top: 1px solid var(--dsw-alias-border-l2, rgba(127,127,127,0.2));
}
.${ROOT}-team-label {
  min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
  font-size: 13px; line-height: 20px; color: var(--dsw-alias-label-primary, #f9fafb);
}
.${ROOT}-switch {
  box-sizing: border-box; position: relative; flex: none; width: 36px; height: 20px; padding: 2px;
  border: none; border-radius: 999px; corner-shape: round; cursor: pointer; outline: none;
  background: var(--dsw-alias-border-l3, rgba(127,127,127,0.35));
  transition: background-color 120ms ease;
}
.${ROOT}-switch[aria-checked="true"] { background: var(--dsw-alias-state-business-primary, #4176e6); }
.${ROOT}-switch:disabled { cursor: default; opacity: 0.5; }
.${ROOT}-switch:focus-visible { outline: 2px solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary, #4176e6)); outline-offset: 2px; }
.${ROOT}-switch-thumb {
  display: block; width: 16px; height: 16px; border-radius: 50%; corner-shape: round;
  background: var(--dsw-alias-label-tertiary, #81858c);
  box-shadow: var(--dsw-shadow-lv1, 0 2px 4px rgba(0, 0, 0, 0.12));
  transition: transform 140ms ease, background-color 120ms ease;
}
.${ROOT}-switch[aria-checked="true"] .${ROOT}-switch-thumb {
  transform: translateX(16px); background: var(--dsw-alias-label-primary-foreground, #ffffff);
}
.${ROOT}-switch[data-dsh-rs-team-pending="true"] .${ROOT}-switch-thumb { animation: ${ROOT}-breathe 900ms ease-in-out infinite alternate; }
@keyframes ${ROOT}-breathe { from { opacity: 0.55; } to { opacity: 1; } }

/* ---------- inline failure notice ---------- */
.${ROOT}-notice {
  display: flex; align-items: flex-start; gap: 8px; margin-top: 10px; padding: 8px 10px;
  border-radius: var(--dsw-radius-md, 12px); box-sizing: border-box; min-width: 0;
  background: var(--dsw-alias-interactive-bg-hover-danger, rgba(229, 72, 77, 0.08));
  color: var(--dsw-alias-state-error-primary, #e5484d);
  font-size: 12px; line-height: 17px; text-align: left; white-space: normal;
}
.${ROOT}-notice-text { flex: 1 1 auto; min-width: 0; overflow-wrap: anywhere; }
.${ROOT}-retry {
  flex: none; border: none; background: transparent; color: inherit; font: inherit; font-weight: 600;
  cursor: pointer; padding: 0; white-space: nowrap; text-decoration: underline; text-underline-offset: 2px;
}
.${ROOT}-dismiss {
  flex: none; border: none; background: transparent; color: inherit; font: inherit; font-size: 14px; line-height: 17px;
  cursor: pointer; padding: 0 2px; opacity: 0.8;
}
.${ROOT}-retry:focus-visible, .${ROOT}-dismiss:focus-visible { outline: 2px solid currentColor; outline-offset: 2px; border-radius: 4px; }
.${ROOT}-sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }

/* ---------- confirmation dialog (shell.overlay, portaled to body) ---------- */
.${ROOT}-dialog-layer {
  position: fixed; inset: 0; z-index: 1300; display: grid; place-items: center; padding: 16px;
  box-sizing: border-box; pointer-events: auto; background: var(--dsw-alias-bg-mask-1, rgba(0, 0, 0, 0.32));
}
.${ROOT}-dialog {
  box-sizing: border-box; width: min(420px, 100%); max-height: 100%; overflow: auto;
  padding: 20px 20px 16px; border-radius: var(--dsw-radius-lg, 16px);
  background: var(--dsw-alias-bg-layer-2, #232324); color: var(--dsw-alias-label-primary, #f9fafb);
  border: 1px solid var(--dsw-alias-border-l2, rgba(127,127,127,0.2));
  box-shadow: var(--dsw-elevation-prominent, 0 3px 8px rgba(0, 0, 0, 0.1));
  font-family: inherit; font-size: 14px; line-height: 22px; text-align: left; white-space: normal;
}
.${ROOT}-dialog-title { font-size: 16px; line-height: 24px; font-weight: 600; margin-bottom: 10px; }
.${ROOT}-dialog-copy { color: var(--dsw-alias-label-secondary, #cfd3d6); overflow-wrap: anywhere; }
.${ROOT}-dialog-copy p { margin: 0; }
.${ROOT}-dialog-copy p + p { margin-top: 10px; }
.${ROOT}-dialog-error { margin: 10px 0 0; color: var(--dsw-alias-state-error-primary, #e5484d); font-size: 13px; line-height: 20px; overflow-wrap: anywhere; }
.${ROOT}-dialog-actions { display: flex; justify-content: flex-end; flex-wrap: wrap; gap: 8px; margin-top: 18px; }
.${ROOT}-btn {
  box-sizing: border-box; min-height: 34px; padding: 0 14px; border-radius: var(--dsw-radius-sm, 8px);
  border: 1px solid var(--dsw-alias-border-l3, rgba(127,127,127,0.35)); background: transparent;
  color: var(--dsw-alias-label-primary, #f9fafb); font-family: inherit; font-size: 13px; line-height: 20px; font-weight: 500;
  cursor: pointer; outline: none; white-space: nowrap;
}
.${ROOT}-btn:hover:not(:disabled) { background: var(--dsw-alias-interactive-bg-hover, rgba(127,127,127,0.12)); }
.${ROOT}-btn:focus-visible { box-shadow: 0 0 0 2px var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary, #4176e6)); }
.${ROOT}-btn:disabled { opacity: 0.55; cursor: default; }
.${ROOT}-btn-primary {
  border-color: transparent; background: var(--dsw-alias-button-primary-fill, var(--dsw-alias-brand-primary, #f9fafb));
  color: var(--dsw-alias-label-primary-foreground, #0f1115); font-weight: 600;
}
.${ROOT}-btn-primary:hover:not(:disabled) { background: var(--dsw-alias-button-primary-hover, var(--dsw-alias-brand-primary, #f9fafb)); }

@media (prefers-reduced-motion: reduce) {
  .${ROOT}-thumb, .${ROOT}-fill, .${ROOT}-tick, .${ROOT}-switch, .${ROOT}-switch-thumb { transition: none; }
  .${ROOT}-spinner, .${ROOT}-switch-thumb { animation: none; }
  .${ROOT}-track.is-burst .${ROOT}-thumb, .${ROOT}-track.is-burst .${ROOT}-fill::after { animation: none; }
  .${ROOT}-spark { display: none; }
}
@media (max-width: 360px) {
  [data-model-menu][data-dsh-rs-panel="root"] { padding-left: 12px; padding-right: 12px; }
}
`

  return { makeDeck, makeTeamOverlay, makeTeamConfirmStore, STYLE, catalogSource: makeCatalogSource, BURST_MS }
}
