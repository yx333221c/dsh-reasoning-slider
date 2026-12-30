/**
 * Reasoning slider — browser half. GENERATED FILE: do not edit by hand.
 * Edit core.js or src/slider-view.js, then run `node scripts/build-client.mjs`.
 */

window.__ModuleLoader__.load({
  id: '@yx333221c/dsh-reasoning-slider',
  factory(require) {
    const React = require('react')
    const PREFS_ROUTE = '/reasoning-slider/api/prefs'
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
  if (!Number.isFinite(value)) return min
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
 * Appearance defaults for the deck. The colours are the two ends of the
 * strength gradient: blue at the lowest level, violet at the highest.
 * `particles` turns the particle field inside the crossed part of the bar on
 * or off.
 */
const DEFAULT_PREFS = Object.freeze({
  lowColor: '#3b82f6',
  highColor: '#8b5cf6',
  particles: true,
})

const HEX_COLOR = /^#[0-9a-fA-F]{6}$/

/** Whether a value is a `#rrggbb` colour literal. */
function isHexColor(value) {
  return typeof value === 'string' && HEX_COLOR.test(value)
}

function parseHex(hex) {
  return [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)]
}

function byteToHex(byte) {
  return clamp(Math.round(byte), 0, 255).toString(16).padStart(2, '0')
}

/**
 * Linear sRGB blend between two `#rrggbb` colours. `t` is clamped to 0..1.
 * Invalid colours fall back to the default endpoints, so a damaged settings
 * file can never break the fill.
 */
function mixColor(from, to, t) {
  const a = isHexColor(from) ? from.toLowerCase() : DEFAULT_PREFS.lowColor
  const b = isHexColor(to) ? to.toLowerCase() : DEFAULT_PREFS.highColor
  const k = clamp(Number.isFinite(t) ? t : 0, 0, 1)
  const left = parseHex(a)
  const right = parseHex(b)
  return '#' + [0, 1, 2].map(i => byteToHex(left[i] + (right[i] - left[i]) * k)).join('')
}

/**
 * Tolerant reader for the persisted appearance settings. Unknown fields are
 * dropped; a missing or invalid field takes its default.
 */
function normalizePrefs(raw) {
  const source = raw !== null && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}
  return {
    lowColor: isHexColor(source.lowColor) ? source.lowColor.toLowerCase() : DEFAULT_PREFS.lowColor,
    highColor: isHexColor(source.highColor) ? source.highColor.toLowerCase() : DEFAULT_PREFS.highColor,
    particles: typeof source.particles === 'boolean' ? source.particles : DEFAULT_PREFS.particles,
  }
}

/**
 * Strictly merge a settings patch into the current preferences. Returns null
 * when the patch carries an invalid colour or a non-boolean particle flag, so
 * the Host can refuse it instead of silently discarding user input.
 */
function mergePrefs(current, patch) {
  if (patch === null || typeof patch !== 'object' || Array.isArray(patch)) return null
  const next = normalizePrefs(current)
  for (const key of ['lowColor', 'highColor']) {
    if (!(key in patch)) continue
    if (!isHexColor(patch[key])) return null
    next[key] = patch[key].toLowerCase()
  }
  if ('particles' in patch) {
    if (typeof patch.particles !== 'boolean') return null
    next.particles = patch.particles
  }
  return next
}

/**
 * The colour shown at a given strength: 0 is the low-strength colour, 1 the
 * high-strength colour, anything between is a blend. A fraction is used
 * rather than a stop index so the colour follows a free drag continuously.
 */
function strengthColor(prefs, fraction) {
  const p = normalizePrefs(prefs)
  return mixColor(p.lowColor, p.highColor, fraction)
}

/**
 * Bilingual slider labels. The same table serves the client and is checked by
 * the unit tests for key parity with the package's locale files.
 */
const COPY = Object.freeze({
  en: {
    label: 'Reasoning',
    levelLabel: 'Reasoning level',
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
    hint: 'Drag to adjust how hard the model thinks. The thumb follows freely and snaps to the nearest level when released. Changes apply to the next model request; a running step keeps the effort it started with.',
    retry: 'Retry',
    dismiss: 'Dismiss',
    team: 'Agent teamwork',
    teamFailed: 'Could not confirm the agent teamwork setting was saved. Try again: {message}',
    teamDefaultFailed: 'Team mode changed for this session. Could not confirm the default was saved for new sessions.',
    teamDisableTitle: 'Disable agent teamwork?',
    teamDisableDescription: 'Disabling agent teamwork during a conversation stops the use of shared task tools and team coordination instructions.',
    teamDisableWarning: 'Disabling it may affect cache reuse, increase subsequent token usage and costs, and affect collaboration on the current task.',
    teamDisableCancel: 'Cancel',
    teamDisableConfirm: 'Disable',
    teamHint: 'Better on complex tasks, but uses more tokens.',
    settingsTitle: 'Reasoning slider',
    settingsLead: 'Customize the reasoning slider inside the model picker. Changes apply immediately and are kept for this DSH home.',
    colorTitle: 'Strength colours',
    colorHint: 'The slider colour follows the reasoning level: it blends from the low-strength colour toward the high-strength colour as the level rises.',
    lowColor: 'Low strength',
    highColor: 'High strength',
    colorInvalid: 'Use a 6-digit hex colour such as #3b82f6.',
    previewLabel: 'Preview',
    previewAria: 'Try the strength gradient',
    previewValue: (percent) => `Strength ${percent}%`,
    previewHint: 'Drag the preview thumb, or use the arrow keys, to try the colours and particles at any strength. This is only a preview and does not change the reasoning level of the model.',
    particlesTitle: 'Particle effect',
    particlesLabel: 'Show particles',
    particlesHintOn: 'On: the crossed part of the bar shows drifting, twinkling particles instead of its level dots; the rest keeps its grey dots.',
    particlesHintOff: 'Off: only the strength colours and the level dots are shown.',
    reset: 'Restore defaults',
    saving: 'Saving…',
    saved: 'Saved',
    loadingSettings: 'Loading settings…',
    saveFailed: 'Could not save the settings: {message}',
    loadFailed: 'Could not load the settings: {message}',
  },
  zh: {
    label: '思考',
    levelLabel: '推理等级',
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
    hint: '拖动调整模型的思考强度：拖动时滑块自由跟手，松开后吸附到最近的档位。修改将在下一次模型请求时生效；正在进行的步骤仍使用开始时的强度。',
    retry: '重试',
    dismiss: '关闭提示',
    team: '智能体团队协作',
    teamFailed: '无法确认智能体团队协作设置已保存，请重试：{message}',
    teamDefaultFailed: '本次会话已切换，无法确认新会话的默认值是否已保存',
    teamDisableTitle: '确认关闭智能体团队协作？',
    teamDisableDescription: '对话过程中关闭智能体团队协作，将停止共享任务工具和团队协调指令。',
    teamDisableWarning: '关闭后可能影响缓存复用、增加后续 token 用量与开销，并影响当前任务的协作效果。',
    teamDisableCancel: '取消',
    teamDisableConfirm: '确认关闭',
    teamHint: '复杂任务表现更优，但 token 开销更高。',
    settingsTitle: '思考强度滑块',
    settingsLead: '自定义模型选择器里的思考强度滑块。修改立即生效，并保存在当前 DSH 主目录中。',
    colorTitle: '强度颜色',
    colorHint: '滑块颜色随推理等级变化：强度越高，颜色越从低强度颜色过渡到高强度颜色。',
    lowColor: '低强度颜色',
    highColor: '高强度颜色',
    colorInvalid: '请输入 6 位十六进制颜色，例如 #3b82f6。',
    previewLabel: '预览',
    previewAria: '试一试强度渐变',
    previewValue: (percent) => `强度 ${percent}%`,
    previewHint: '拖动预览滑块（或使用方向键）可在任意强度下试用颜色和粒子效果；这里只是预览，不会改变模型的思考档位。',
    particlesTitle: '粒子特效',
    particlesLabel: '显示粒子特效',
    particlesHintOn: '开启：被划过的部分显示持续漂浮闪烁的粒子，覆盖该区域的档位圆点；未划过的部分仍显示灰色圆点。',
    particlesHintOff: '关闭：只显示强度颜色和表示强度的档位圆点，不显示粒子。',
    reset: '恢复默认',
    saving: '正在保存…',
    saved: '已保存',
    loadingSettings: '正在读取设置…',
    saveFailed: '无法保存设置：{message}',
    loadFailed: '无法读取设置：{message}',
  },
})
      return { EFFORT_ORDER, sortEfforts, ladderOf, resolveValue, clamp, indexFromFraction, fractionOfIndex, nextIndexForKey, selectionForStop, selectionFromProjection, normalizeSelection, reasoningFor, DEFAULT_PREFS, isHexColor, mixColor, normalizePrefs, mergePrefs, strengthColor, COPY }
    })()
    const view = (() => {
/**
 * Browser-side implementation of the Codex-style reasoning deck inside the
 * DSH model picker, plus the plugin's settings page. Kept free of
 * `window.__ModuleLoader__` so Node tests can exercise it with a fake React.
 * The loader wrapper is generated into `client.js` by
 * `scripts/build-client.mjs`.
 *
 * The deck is registered into the shipped model picker's options slot
 * (`conversation.input.model.options`) and only exists while the picker's root
 * pane is open. It turns that pane into:
 *
 *        Reasoning level        (top, centred, strength colour)
 *            High
 *
 *         Model name  ›          (middle, centred — the shipped model row,
 *                                 clicking it opens the unchanged model list)
 *
 *     ╭────────────────────╮      (bottom: a slim, fully rounded pill;
 *     ╰──────────────●─────╯       free-drag thumb, snaps on release)
 *
 *        Agent teamwork   [◉]    (inline switch; hovering shows a short hint
 *                                 in place of the model name)
 *
 * The pill's fill blends from the low-strength colour to the high-strength
 * colour as strength rises. Dots marking each level sit inside the pill.
 * With particles on, the crossed part of the pill is covered by a twinkling
 * particle field instead of those dots; with particles off, only the colours
 * and the dots are shown.
 */

/**
 * @param {object} React - the shared React module from the page module table
 * @param {object} require - the page's module require
 * @param {object} core - the pure helpers from core.js
 */
function createSliderPlugin(React, require, core) {
  const h = React.createElement
  const { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } = React
  const {
    COPY, DEFAULT_PREFS, isHexColor, mergePrefs, normalizePrefs, strengthColor,
    ladderOf, resolveValue, fractionOfIndex, indexFromFraction,
    nextIndexForKey, selectionForStop, selectionFromProjection, normalizeSelection, reasoningFor,
  } = core

  const ROOT = 'dsh-rs'
  /** How long the settings page keeps its Saved confirmation visible. */
  const SAVED_NOTE_MS = 1800
  /** How long the teamwork-default warning toast stays after the dialog closes. */
  const TEAM_WARNING_MS = 5000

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

  /**
   * Appearance preferences shared by the deck and the settings page. The deck
   * renders immediately with the defaults; the Host's saved values replace
   * them when the read arrives. Saves are optimistic and serialized so rapid
   * colour-picker input cannot land out of order.
   */
  function makePrefsSource(read, write) {
    let state = { status: 'idle', value: { ...DEFAULT_PREFS }, error: null, saving: false }
    let confirmed = { ...DEFAULT_PREFS }
    let inflight
    let seq = 0
    let queue = Promise.resolve()
    const listeners = new Set()
    const publish = (patch) => { state = { ...state, ...patch }; for (const fn of [...listeners]) fn() }
    const messageOf = (error) => (error instanceof Error ? error.message : String(error ?? ''))
    return {
      subscribe(listener) { listeners.add(listener); return () => { listeners.delete(listener) } },
      get() { return state },
      load(force = false) {
        if (!force && (state.status === 'ready' || state.status === 'loading')) return inflight ?? Promise.resolve(confirmed)
        if (inflight !== undefined) return inflight
        publish({ status: 'loading', error: null })
        inflight = Promise.resolve().then(read).then((result) => {
          if (result === null || typeof result !== 'object') throw new Error('The settings response is malformed.')
          confirmed = normalizePrefs(result)
          publish({ status: 'ready', value: confirmed, error: null })
          return confirmed
        }).catch((error) => {
          try { console.warn('[reasoning-slider] could not load the appearance settings:', error) } catch {}
          publish({ status: 'error', error: messageOf(error) })
          return null
        }).finally(() => { inflight = undefined })
        return inflight
      },
      save(patch) {
        const next = mergePrefs(state.value, patch)
        if (next === null) return Promise.resolve(false)
        const mine = ++seq
        publish({ value: next, saving: true, error: null })
        const run = queue.then(() => Promise.resolve().then(() => write(next))).then((result) => {
          if (result !== null && typeof result === 'object' && result.ok === true) {
            confirmed = normalizePrefs(result.prefs ?? next)
            if (mine === seq) publish({ status: 'ready', value: confirmed, saving: false, error: null })
            return true
          }
          const detail = result?.error?.message ?? result?.error?.code ?? ''
          if (mine === seq) publish({ status: 'ready', value: confirmed, saving: false, error: messageOf(detail) || 'unknown error' })
          return false
        }).catch((error) => {
          if (mine === seq) publish({ status: 'ready', value: confirmed, saving: false, error: messageOf(error) })
          return false
        })
        queue = run.then(() => undefined, () => undefined)
        return run
      },
      reset() { return this.save({ ...DEFAULT_PREFS }) },
    }
  }

  /** CSS length that places a point at `fraction` along the inset track. */
  function pointLeft(fraction) {
    return 'calc(var(--dsh-rs-inset) + (100% - 2 * var(--dsh-rs-inset)) * ' + Number(fraction.toFixed(4)) + ')'
  }
  /**
   * Deterministic particle field. Positions are percentages along the whole
   * pill; the fill clips them to the crossed part. Each particle is a dot or
   * four-point sparkle with its own twinkle period and phase, and its own
   * slow drift: over one cycle it travels from its base position to the base
   * offset by (dx, dy) as a percentage of the pill, while the sparkles also
   * spin a full turn. Motion is CSS-only (see the keyframes below), so it
   * keeps running at rest, during a drag and while the picker is open.
   * `delay` values are negative so the field starts already in motion.
   */
  const PARTICLES = Object.freeze([
    { x: 5.5, y: 38, size: 3, shape: 'dot', o: 0.95, dur: 2.90, delay: -1.13, dx: 20.3, dy: 3.1, rot: 0 },
    { x: 10, y: 64, size: 2, shape: 'dot', o: 0.7, dur: 4.37, delay: -4.54, dx: 20.7, dy: -1.7, rot: 0 },
    { x: 15, y: 28, size: 2.5, shape: 'dot', o: 0.85, dur: 3.53, delay: -2.06, dx: -25.3, dy: -3.0, rot: 0 },
    { x: 20.5, y: 70, size: 7, shape: 'star', o: 0.95, dur: 5.50, delay: -5.47, dx: 13.2, dy: 2.5, rot: 360 },
    { x: 25, y: 44, size: 2, shape: 'dot', o: 0.65, dur: 4.16, delay: -2.99, dx: -25.2, dy: 2.6, rot: 0 },
    { x: 30, y: 62, size: 3.5, shape: 'dot', o: 1, dur: 3.32, delay: -0.51, dx: -21.1, dy: -3.0, rot: 0 },
    { x: 35.5, y: 34, size: 2.5, shape: 'dot', o: 0.8, dur: 4.79, delay: -3.92, dx: 19.9, dy: -1.8, rot: 0 },
    { x: 40, y: 68, size: 2, shape: 'dot', o: 0.7, dur: 3.95, delay: -1.44, dx: -25.6, dy: 3.1, rot: 0 },
    { x: 45, y: 40, size: 8, shape: 'star', o: 0.9, dur: 3.61, delay: -4.85, dx: -14.2, dy: 2.2, rot: 360 },
    { x: 49.5, y: 60, size: 3, shape: 'dot', o: 0.9, dur: 4.58, delay: -2.37, dx: 24.8, dy: -2.8, rot: 0 },
    { x: 54, y: 30, size: 2, shape: 'dot', o: 0.75, dur: 3.74, delay: -5.78, dx: -21.8, dy: 2.8, rot: 0 },
    { x: 58.5, y: 72, size: 2.5, shape: 'dot', o: 0.85, dur: 2.90, delay: -3.30, dx: 19.1, dy: 2.1, rot: 0 },
    { x: 63, y: 46, size: 3.5, shape: 'dot', o: 0.95, dur: 4.37, delay: -0.82, dx: 25.8, dy: -3.1, rot: 0 },
    { x: 67.5, y: 66, size: 6.5, shape: 'star', o: 0.9, dur: 4.03, delay: -4.23, dx: -15.1, dy: -1.9, rot: 360 },
    { x: 72, y: 34, size: 2.5, shape: 'dot', o: 0.8, dur: 5.00, delay: -1.75, dx: 24.4, dy: 3.0, rot: 0 },
    { x: 76.5, y: 58, size: 3, shape: 'dot', o: 0.9, dur: 4.16, delay: -5.16, dx: -22.5, dy: 2.6, rot: 0 },
    { x: 81, y: 40, size: 2, shape: 'dot', o: 0.7, dur: 3.32, delay: -2.68, dx: -18.2, dy: -2.4, rot: 0 },
    { x: 85.5, y: 70, size: 2.5, shape: 'dot', o: 0.8, dur: 4.79, delay: -0.20, dx: -25.9, dy: -3.0, rot: 0 },
    { x: 90, y: 32, size: 7.5, shape: 'star', o: 0.95, dur: 4.45, delay: -3.61, dx: -16.1, dy: 1.7, rot: 360 },
    { x: 94, y: 60, size: 3, shape: 'dot', o: 0.9, dur: 3.11, delay: -1.13, dx: -23.9, dy: 3.1, rot: 0 },
    { x: 97.5, y: 44, size: 2, shape: 'dot', o: 0.7, dur: 4.58, delay: -4.54, dx: -23.1, dy: -2.3, rot: 0 },
  ])

  /**
   * The settings page's preview pill. It is a real mini slider with five
   * evenly spaced demo stops and no persistence: dragging (or using the
   * keyboard on) it lets the user try the strength gradient and the particle
   * field at any strength, with the current colours and particle setting.
   * It mirrors the deck at any strength: the fill reveals the fixed gradient,
   * the moving particle field covers the crossed part when the effect is on
   * (so it is visible at rest too, just like the deck), and the dots inside
   * the pill show when it is off. The thumb position is only local UI state.
   */
  const PREVIEW_STOPS = 5

  function PreviewTrack({ fraction, onChange, low, high, particles, copy }) {
    const drag = useRef(null)
    const trackRef = useRef(null)
    // `dragging` is component state (not only a ref) so that pointerup, which
    // does not change `fraction`, still re-renders the dragged style.
    const [dragging, setDragging] = useState(false)
    const live = particles === true
    const strength = strengthColor({ lowColor: low, highColor: high }, fraction)
    const fractionAt = (clientX) => {
      const el = trackRef.current
      if (el === null || el === undefined || typeof el.getBoundingClientRect !== 'function') return fraction
      const rect = el.getBoundingClientRect()
      // Same geometry as the deck: the thumb radius is the inset.
      const inset = rect.width <= 0 ? 0 : Math.min(rect.width / 2, 13)
      const usable = Math.max(1, rect.width - inset * 2)
      const raw = (clientX - rect.left - inset) / usable
      return Number.isFinite(raw) ? Math.max(0, Math.min(1, raw)) : fraction
    }
    const onPointerDown = (event) => {
      if (event.button !== undefined && event.button !== 0) return
      event.preventDefault()
      event.stopPropagation()
      try { event.currentTarget.focus?.({ preventScroll: true }) } catch {}
      const next = fractionAt(event.clientX)
      drag.current = { pointerId: event.pointerId, fraction: next }
      try { event.currentTarget.setPointerCapture?.(event.pointerId) } catch {}
      setDragging(true)
      onChange(next)
    }
    const onPointerMove = (event) => {
      if (drag.current === null || drag.current.pointerId !== event.pointerId) return
      const next = fractionAt(event.clientX)
      drag.current.fraction = next
      onChange(next)
    }
    const finishDrag = (event) => {
      if (drag.current === null || drag.current.pointerId !== event.pointerId) return
      drag.current = null
      try { event.currentTarget.releasePointerCapture?.(event.pointerId) } catch {}
      setDragging(false)
    }
    const onKeyDown = (event) => {
      let next = fraction
      switch (event.key) {
        case 'ArrowRight': case 'ArrowUp': case 'Right': case 'Up': next = Math.min(1, fraction + 0.1); break
        case 'ArrowLeft': case 'ArrowDown': case 'Left': case 'Down': next = Math.max(0, fraction - 0.1); break
        case 'PageUp': next = Math.min(1, fraction + 0.25); break
        case 'PageDown': next = Math.max(0, fraction - 0.25); break
        case 'Home': next = 0; break
        case 'End': next = 1; break
        default: return
      }
      event.preventDefault()
      event.stopPropagation()
      onChange(next)
    }
    return h('div', {
      ref: trackRef,
      className: ROOT + '-set-preview' + (dragging ? ' is-dragging' : ''),
      role: 'slider',
      tabIndex: 0,
      'aria-label': copy.previewAria,
      'aria-orientation': 'horizontal',
      'aria-valuemin': 0,
      'aria-valuemax': 100,
      'aria-valuenow': Math.round(fraction * 100),
      'aria-valuetext': copy.previewValue(Math.round(fraction * 100)),
      title: copy.previewHint,
      'data-dsh-rs-preview': '',
      'data-dsh-rs-preview-fraction': Number(fraction.toFixed(3)),
      'data-dsh-rs-preview-dragging': dragging ? 'true' : undefined,
      style: { '--dsh-rs-low': low, '--dsh-rs-high': high, '--dsh-rs-strength': strength },
      onPointerDown,
      onPointerMove,
      onPointerUp: finishDrag,
      onPointerCancel: finishDrag,
      onKeyDown,
      onMouseDown: (event) => { event.preventDefault(); event.stopPropagation() },
    },
      h('span', { className: ROOT + '-set-preview-rail', 'aria-hidden': 'true' }),
      h('span', {
        className: ROOT + '-set-preview-fill',
        'aria-hidden': 'true',
        style: { width: 'calc(' + pointLeft(fraction) + ' + var(--dsh-rs-thumb-r, 13px))' },
      },
        h('span', { className: ROOT + '-set-preview-gradient', 'aria-hidden': 'true' }),
        live
          ? h('span', { className: ROOT + '-particles', 'aria-hidden': 'true', 'data-dsh-rs-preview-particles-field': '' },
              PARTICLES.map((p, i) => h('span', {
                key: i,
                className: ROOT + '-particle',
                'data-dsh-rs-preview-particle': p.shape,
                style: {
                  left: p.x + '%', top: p.y + '%',
                  '--dsh-rs-p-size': p.size + 'px',
                  '--dsh-rs-p-o': String(p.o),
                  '--dsh-rs-p-dur': p.dur + 's',
                  '--dsh-rs-p-delay': p.delay + 's',
                  '--dsh-rs-p-dx': p.dx + 'px',
                  '--dsh-rs-p-dy': p.dy + 'px',
                  '--dsh-rs-p-rot': p.rot + 'deg',
                },
              })))
          : null,
      ),
      h('span', { className: ROOT + '-ticks', 'aria-hidden': 'true' },
        Array.from({ length: PREVIEW_STOPS }, (_, i) => {
          const position = fractionOfIndex(i, PREVIEW_STOPS)
          const lit = position <= fraction + 1e-6
          if (live && lit) return null
          return h('span', {
            key: i,
            className: ROOT + '-tick' + (lit ? ' ' + ROOT + '-tick-on' : ''),
            'data-dsh-rs-preview-dot': '',
            'data-dsh-rs-preview-dot-on': lit ? 'true' : 'false',
            style: { left: pointLeft(position) },
          })
        })),
      h('span', { className: ROOT + '-set-preview-thumb', 'aria-hidden': 'true', style: { left: pointLeft(fraction) } }),
    )
  }

  /**
   * The slim pill track: a neutral rail, a strength-coloured gradient fill, a
   * white circular thumb that follows the pointer freely while dragging, dots
   * for the offered levels inside the pill, and (when enabled) a particle
   * field over the crossed part. The selection is committed once, on release,
   * at the stop nearest to where it was dropped.
   */
  function Track({ stops, value, disabled, copy, prefs, dragFraction, onDragFraction, onChange, onCommit, onCancel, trackRef }) {
    const drag = useRef(null)
    const last = stops.length - 1
    const dragging = dragFraction !== null
    const fraction = dragging ? dragFraction : fractionOfIndex(value, stops.length)
    const current = stops[Math.max(0, Math.min(last, value))]
    // A single-stop (disabled) track has nothing to cross, so it never shows the particle field.
    const particles = prefs.particles === true && stops.length > 1

    const fractionAt = (clientX) => {
      const el = trackRef.current
      if (el === null || el === undefined || typeof el.getBoundingClientRect !== 'function') return fractionOfIndex(value, stops.length)
      const rect = el.getBoundingClientRect()
      // Must match --dsh-rs-inset (the thumb radius) in the stylesheet: the
      // thumb centre travels between inset and width - inset, so the pointer
      // stays exactly under the thumb centre at both ends.
      const inset = rect.width <= 0 ? 0 : Math.min(rect.width / 2, 13)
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
      onDragFraction(f)
      if (next !== value) onChange(next)
    }
    const onPointerMove = (event) => {
      if (drag.current === null || drag.current.pointerId !== event.pointerId) return
      // Free movement: the thumb tracks the pointer continuously; only the
      // previewed level name follows the nearest stop.
      const f = fractionAt(event.clientX)
      drag.current.fraction = f
      onDragFraction(f)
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
      onDragFraction(null)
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
      + (particles ? ' has-particles' : '')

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
      'data-dsh-rs-particles': particles ? 'on' : 'off',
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
        style: { width: 'calc(' + pointLeft(fraction) + ' + var(--dsh-rs-thumb-r, 13px))' },
      },
        h('span', { className: ROOT + '-fill-gradient', 'aria-hidden': 'true' }),
        particles
          ? h('span', { className: ROOT + '-particles', 'aria-hidden': 'true', 'data-dsh-rs-particles-field': '' },
              PARTICLES.map((p, i) => h('span', {
                key: i,
                className: ROOT + '-particle',
                'data-dsh-rs-particle': p.shape,
                style: {
                  left: p.x + '%', top: p.y + '%',
                  '--dsh-rs-p-size': p.size + 'px',
                  '--dsh-rs-p-o': String(p.o),
                  '--dsh-rs-p-dur': p.dur + 's',
                  '--dsh-rs-p-delay': p.delay + 's',
                  '--dsh-rs-p-dx': p.dx + 'px',
                  '--dsh-rs-p-dy': p.dy + 'px',
                  '--dsh-rs-p-rot': p.rot + 'deg',
                },
              })))
          : null,
      ),
      h('span', { className: ROOT + '-ticks', 'aria-hidden': 'true' },
        stops.map((stop, i) => {
          const at = fractionOfIndex(i, stops.length)
          const lit = at <= fraction + 1e-6
          // With particles on, the crossed part shows the particle field
          // instead of the level dots there; the dots ahead of the fill stay.
          if (particles && lit) return null
          return h('span', {
            key: stop.id,
            className: ROOT + '-tick' + (lit ? ' ' + ROOT + '-tick-on' : ''),
            'data-dsh-rs-tick': '',
            'data-dsh-rs-tick-on': lit ? 'true' : 'false',
            style: { left: pointLeft(at) },
          })
        })),
      h('span', {
        className: ROOT + '-thumb',
        'aria-hidden': 'true',
        style: { left: pointLeft(fraction) },
      }),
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
  function makeDeck(ctx, ports, teamStore, prefs) {
    const catalog = makeCatalogSource(ports.readCatalog)

    function ReasoningDeck(props) {
      const { copy } = useLocale(ctx)
      const sessionId = props.sessionId === undefined ? undefined : String(props.sessionId)
      const catalogState = useSyncExternalStore(
        (listener) => catalog.subscribe(listener),
        () => catalog.get(),
        () => catalog.get(),
      )
      const prefsState = useSyncExternalStore(
        (listener) => prefs.subscribe(listener),
        () => prefs.get(),
        () => prefs.get(),
      )
      const appearance = useMemo(() => normalizePrefs(prefsState.value), [prefsState.value])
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
      // Continuous thumb position while a drag is in progress (null otherwise).
      const [dragFraction, setDragFraction] = useState(null)
      const [pending, setPending] = useState(null) // selection being saved
      const [failure, setFailure] = useState(null) // { message, retryIndex, fromIndex }
      const [teamPending, setTeamPending] = useState(false)
      const [teamError, setTeamError] = useState(null)
      const [teamHint, setTeamHint] = useState(false)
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

      // Load the catalog and the appearance preferences when the deck mounts.
      useEffect(() => {
        if (sessionId === undefined) return
        void catalog.load()
        void prefs.load()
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
        setPreview(null); setPending(null); setFailure(null); setTeamError(null); setDragFraction(null)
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
      const stopCount = ladder.stops.length
      const liveFraction = dragFraction !== null ? dragFraction : fractionOfIndex(shownIndex, stopCount)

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
          if (result !== null && typeof result === 'object' && result.ok === true) {
            // DSH 0.4 also stores the choice as the default for new root sessions. The
            // session itself switched; if saving that default failed, say so (do not revert).
            if (result.warning) reportTeamFailure(copyRef.current.teamDefaultFailed)
            return
          }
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
      const strength = strengthColor(appearance, liveFraction)

      // The teamwork hint is drawn by the model row's own ::after pseudo
      // element (the row is a shipped button we must not restructure), so the
      // localized text is handed to CSS as an attribute on that button. The
      // user's colours and the current strength colour are written to the
      // marked surface at the same time: the deck root is display:contents and
      // cannot carry inherited custom properties itself.
      useEffect(() => {
        const root = rootRef.current
        const menu = root !== null && root !== undefined && typeof root.closest === 'function' ? root.closest('[data-model-menu]') : null
        if (menu === null) return undefined
        const row = typeof menu.querySelector === 'function' ? menu.querySelector(':scope > button[role="menuitem"]:has([data-provider-id])') : null
        row?.setAttribute?.('data-dsh-rs-hint', copy.teamHint)
        menu.style.setProperty('--dsh-rs-low', appearance.lowColor)
        menu.style.setProperty('--dsh-rs-high', appearance.highColor)
        menu.style.setProperty('--dsh-rs-strength', strength)
        menu.setAttribute('data-dsh-rs-strength', strength)
        return () => { row?.removeAttribute?.('data-dsh-rs-hint') }
      }, [copy.teamHint, appearance.lowColor, appearance.highColor, strength])

      return h('div', {
        ref: rootRef,
        className: ROOT + '-deck',
        'data-dsh-rs-deck': '',
        'data-dsh-rs-state': saving ? 'saving' : unsupported ? 'unsupported' : loading ? 'loading' : 'ready',
        'data-dsh-rs-explicit': settled.explicit ? 'true' : 'false',
        'data-dsh-rs-particles': appearance.particles ? 'on' : 'off',
        'data-dsh-rs-strength': strength,
        'data-dsh-rs-team-hint': teamHint ? 'shown' : undefined,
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
                prefs: appearance,
                dragFraction,
                onDragFraction: setDragFraction,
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
                'aria-description': copy.teamHint,
                title: copy.teamHint,
                disabled: teamPending || teamLocked,
                'data-dsh-rs-team': '',
                'data-dsh-rs-team-pending': teamPending ? 'true' : undefined,
                onMouseEnter: () => { setTeamHint(true) },
                onMouseLeave: () => { setTeamHint(false) },
                onFocus: () => { setTeamHint(true) },
                onBlur: () => { setTeamHint(false) },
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
      // A short warning shown after the dialog closes (DSH 0.4: the session switched but
      // the new-session default could not be confirmed as saved).
      const [toast, setToast] = useState(null)
      const mounted = useRef(true)
      useEffect(() => { mounted.current = true; return () => { mounted.current = false } }, [])
      useEffect(() => {
        if (toast === null) return undefined
        const timer = setTimeout(() => { if (mounted.current) setToast(null) }, TEAM_WARNING_MS)
        return () => clearTimeout(timer)
      }, [toast])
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
            if (result.warning) setToast(copyRef.current.teamDefaultFailed)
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
      if (typeof document === 'undefined') return null
      const saving = state.kind === 'saving'
      const titleId = ROOT + '-team-dialog-title'
      const descId = ROOT + '-team-dialog-desc'
      const dialogNode = request === null ? null : h('div', {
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
      const toastNode = toast === null ? null : h('div', { className: ROOT + '-toast-layer', 'data-dsh-rs-team-toast-layer': '' },
        h('div', { className: ROOT + '-toast', role: 'status', 'aria-live': 'polite', 'data-dsh-rs-team-toast': '' },
          h('span', { className: ROOT + '-toast-text' }, toast),
          h('button', { type: 'button', className: ROOT + '-toast-close', 'aria-label': copy.dismiss, onClick: () => setToast(null) }, '×'),
        ),
      )
      const node = dialogNode !== null ? dialogNode : toastNode
      if (node === null) return null
      let render = null
      try { render = typeof require === 'function' ? require('react-dom') : null } catch {}
      return render !== null && typeof render?.createPortal === 'function' ? render.createPortal(node, document.body) : node
    }
    TeamConfirmOverlay.displayName = 'TeamConfirmOverlay'
    return TeamConfirmOverlay
  }

  /**
   * Settings page section (`settings.section`): strength gradient colours and
   * the particle-effect switch. Writes through the shared preferences store,
   * so the open deck and the settings page always agree.
   */
  function makeSettings(ctx, ports, prefs) {
    function ReasoningSettings() {
      const { copy } = useLocale(ctx)
      const state = useSyncExternalStore(
        (listener) => prefs.subscribe(listener),
        () => prefs.get(),
        () => prefs.get(),
      )
      const value = useMemo(() => normalizePrefs(state.value), [state.value])
      const [draft, setDraft] = useState({ low: value.lowColor, high: value.highColor })
      const [textError, setTextError] = useState(null)
      // Where the user last left the preview thumb (0..1). Session-only: it is
      // a try-out control, not a stored preference.
      const [previewAt, setPreviewAt] = useState(0.62)
      // 'idle' | 'saving' | 'error' (a save failed) | 'saved' (briefly, after success)
      const [saveNote, setSaveNote] = useState('idle')
      const mounted = useRef(true)
      useEffect(() => { mounted.current = true; return () => { mounted.current = false } }, [])
      useEffect(() => { void prefs.load() }, [])
      // Follow external changes (reset, another page) in the text fields.
      useEffect(() => { setDraft({ low: value.lowColor, high: value.highColor }) }, [value.lowColor, value.highColor])
      // Keep the status line up to date: "Saving…" while a write is in flight,
      // then cleared once confirmed. A failed save keeps its error until the
      // next attempt or a reset.
      useEffect(() => {
        if (state.saving === true) { setSaveNote('saving'); return }
        setSaveNote((current) => {
          if (current !== 'saving') return current
          return state.error ? 'error' : 'saved'
        })
      }, [state.saving, state.error])
      // A confirmation is shown for a moment after a successful save, then
      // the status line clears itself.
      useEffect(() => {
        if (saveNote !== 'saved') return undefined
        const timer = setTimeout(() => { if (mounted.current) setSaveNote('idle') }, SAVED_NOTE_MS)
        return () => clearTimeout(timer)
      }, [saveNote])

      // `field` is the short draft key ('low' | 'high'); the saved preference
      // key is its plural-suffixed form ('lowColor' | 'highColor').
      const prefKeyOf = field => field + 'Color'
      const commitColor = (field, next) => {
        if (!isHexColor(next)) { setTextError(copy.colorInvalid); return }
        setTextError(null)
        void prefs.save({ [prefKeyOf(field)]: next })
      }
      const onText = (field, text) => {
        setDraft(current => ({ ...current, [field]: text }))
        const normalized = String(text ?? '').trim()
        if (isHexColor(normalized)) { setTextError(null); void prefs.save({ [prefKeyOf(field)]: normalized.toLowerCase() }) }
        else setTextError(copy.colorInvalid)
      }
      const onBlur = (field) => {
        const typed = String(draft[field] ?? '').trim()
        if (!isHexColor(typed)) {
          setDraft(current => ({ ...current, [field]: value[prefKeyOf(field)] }))
          setTextError(null)
        } else {
          setDraft(current => ({ ...current, [field]: typed.toLowerCase() }))
        }
      }
      const status = saveNote === 'saving'
        ? { kind: 'saving', text: copy.saving }
        : saveNote === 'error' && state.error !== null && state.error !== undefined
          ? { kind: 'error', text: copy.saveFailed.replace('{message}', state.error) }
          : saveNote === 'saved' ? { kind: 'saved', text: copy.saved } : null
      const loading = state.status === 'loading' && state.saving !== true
      const resetAll = () => { setTextError(null); void prefs.reset() }

      const colorRow = (field, label) => {
        const current = value[prefKeyOf(field)]
        const typed = String(draft[field] ?? '')
        return h('div', { className: ROOT + '-set-row' },
          h('label', { className: ROOT + '-set-label', htmlFor: ROOT + '-set-' + field }, label),
          h('div', { className: ROOT + '-set-color-ctl' },
            h('input', {
              id: ROOT + '-set-' + field + '-picker', type: 'color', className: ROOT + '-set-color',
              value: current, 'aria-label': label,
              'data-dsh-rs-color': field,
              onChange: event => { const next = event.target.value; setDraft(state => ({ ...state, [field]: next })); commitColor(field, next) },
            }),
            h('input', {
              id: ROOT + '-set-' + field, type: 'text', className: ROOT + '-set-hex', value: typed, spellCheck: false,
              autoComplete: 'off', autoCapitalize: 'off', maxLength: 7, 'aria-invalid': isHexColor(typed.trim()) ? undefined : 'true',
              'aria-label': label + ' hex', 'data-dsh-rs-hex': field,
              onChange: event => { onText(field, event.target.value) },
              onBlur: () => { onBlur(field) },
            })))
      }

      return h('div', { className: ROOT + '-set', 'data-dsh-rs-settings': '' },
        h('h2', { className: ROOT + '-set-title' }, copy.settingsTitle),
        h('p', { className: ROOT + '-set-lead' }, copy.settingsLead),
        loading ? h('p', { className: ROOT + '-set-lead', role: 'status' }, copy.loadingSettings) : null,
        h('section', { className: ROOT + '-set-group', 'aria-labelledby': ROOT + '-set-colors-title' },
          h('h3', { id: ROOT + '-set-colors-title', className: ROOT + '-set-group-title' }, copy.colorTitle),
          h('div', { className: ROOT + '-set-card' },
            h('p', { className: ROOT + '-set-hint' }, copy.colorHint),
            colorRow('low', copy.lowColor),
            colorRow('high', copy.highColor),
            textError !== null ? h('p', { className: ROOT + '-set-error', role: 'alert' }, textError) : null,
            h('div', { className: ROOT + '-set-preview-wrap' },
              h('span', { className: ROOT + '-set-preview-label' }, copy.previewLabel),
              h(PreviewTrack, {
                fraction: previewAt,
                onChange: setPreviewAt,
                low: value.lowColor,
                high: value.highColor,
                particles: value.particles,
                copy,
              }),
              h('span', { className: ROOT + '-set-preview-readout', 'data-dsh-rs-preview-readout': '', 'aria-hidden': 'true', style: { color: strengthColor(value, previewAt) } }, Math.round(previewAt * 100) + '%'),
            ),
            h('p', { className: ROOT + '-set-hint', 'data-dsh-rs-preview-hint': '' }, copy.previewHint),
          ),
        ),
        h('section', { className: ROOT + '-set-group', 'aria-labelledby': ROOT + '-set-particles-title' },
          h('h3', { id: ROOT + '-set-particles-title', className: ROOT + '-set-group-title' }, copy.particlesTitle),
          h('div', { className: ROOT + '-set-card' },
            h('div', { className: ROOT + '-set-row' },
              h('label', { className: ROOT + '-set-label', htmlFor: ROOT + '-set-particles' }, copy.particlesLabel),
              h('button', {
                id: ROOT + '-set-particles', type: 'button', role: 'switch', className: ROOT + '-switch',
                'aria-checked': value.particles ? 'true' : 'false', 'aria-label': copy.particlesLabel,
                'data-dsh-rs-prefs-particles': '', disabled: saveNote === 'saving',
                onClick: () => { void prefs.save({ particles: !value.particles }) },
              }, h('span', { className: ROOT + '-switch-thumb', 'aria-hidden': 'true' })),
            ),
            h('p', { className: ROOT + '-set-hint', 'data-dsh-rs-particles-hint': '' }, value.particles ? copy.particlesHintOn : copy.particlesHintOff),
          ),
        ),
        h('div', { className: ROOT + '-set-footer' },
          status !== null
            ? h('span', { className: ROOT + '-set-status', role: status.kind === 'error' ? 'alert' : 'status', 'data-dsh-rs-settings-status': status.kind }, status.text)
            : h('span', { className: ROOT + '-set-status', role: 'status', 'data-dsh-rs-settings-status': 'idle' }),
          h('button', { type: 'button', className: ROOT + '-set-reset', 'data-dsh-rs-settings-reset': '', disabled: saveNote === 'saving', onClick: resetAll }, copy.reset),
        ),
      )
    }
    ReasoningSettings.displayName = 'ReasoningSettings'
    return ReasoningSettings
  }

  const STYLE = `
/* ---------- the picker root pane becomes the reasoning deck ---------- */
[data-model-menu][data-dsh-rs-panel="root"] {
  /* Panel surfaces and text follow the alias tokens (light/dark). The
     strength gradient colours arrive as --dsh-rs-low / --dsh-rs-high on the
     deck root; the defaults are the blue and violet endpoints. */
  --dsh-rs-low: #3b82f6;
  --dsh-rs-high: #8b5cf6;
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
  overflow: visible;
}
/* The deck root carries the user's colours as inline custom properties. As a
   display:contents box it generates no CSS box of its own, so descendants
   could not inherit them; the shipped surface is therefore marked with the
   deck class too and receives the gradient tokens directly. */
[data-model-menu][data-dsh-rs-panel="root"] .${ROOT}-deck { display: contents; }
[data-model-menu][data-dsh-rs-panel="root"] > button[role="menuitem"]:has([data-provider-id])::after {
  content: attr(data-dsh-rs-hint);
  position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; padding: 0 8px;
  pointer-events: none; text-align: center; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
  color: var(--dsw-alias-label-primary, #f9fafb); font-size: 12px; line-height: 18px; font-weight: 500; letter-spacing: 0;
  opacity: 0; transition: opacity 120ms ease;
}
[data-model-menu][data-dsh-rs-panel="root"]:has(.${ROOT}-deck[data-dsh-rs-team-hint="shown"]) > button[role="menuitem"]:has([data-provider-id])::after { opacity: 1; }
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
  position: relative; box-sizing: border-box; width: 100%; height: 36px; padding: 0 8px; margin: 2px 0 0;
  display: flex; align-items: center; justify-content: center; gap: 2px;
  background: transparent; border: none; border-radius: var(--dsw-radius-sm, 8px);
  color: var(--dsw-alias-label-primary, #f9fafb);
  font-family: inherit; font-size: 15px; line-height: 22px; font-weight: 500; letter-spacing: 0;
  text-align: center; cursor: pointer; outline: none; min-width: 0;
}
[data-model-menu][data-dsh-rs-panel="root"] > button[role="menuitem"]:has([data-provider-id]) > span:first-child { display: none; }
[data-model-menu][data-dsh-rs-panel="root"] > button[role="menuitem"]:has([data-provider-id]) > span:nth-child(2) {
  flex: 0 1 auto; min-width: 0; color: inherit; text-align: center; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
  transition: opacity 120ms ease;
}
[data-model-menu][data-dsh-rs-panel="root"] > button[role="menuitem"]:has([data-provider-id]) > svg {
  flex: none; width: 15px; height: 15px; color: var(--dsw-alias-label-tertiary, #adb2b8);
  transition: opacity 120ms ease;
}
[data-model-menu][data-dsh-rs-panel="root"] > button[role="menuitem"]:has([data-provider-id]):hover {
  background: var(--dsw-alias-interactive-bg-hover, rgba(127,127,127,0.12));
}
[data-model-menu][data-dsh-rs-panel="root"] > button[role="menuitem"]:has([data-provider-id]):focus-visible {
  background: var(--dsw-alias-interactive-bg-hover, rgba(127,127,127,0.12));
  box-shadow: 0 0 0 2px var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary, #4176e6));
}
/* While the teamwork hint is shown it covers the model name in the same spot;
   the row stays mounted and only its contents are faded out. */
[data-model-menu][data-dsh-rs-panel="root"]:has(.${ROOT}-deck[data-dsh-rs-team-hint="shown"]) > button[role="menuitem"]:has([data-provider-id]) > span:nth-child(2),
[data-model-menu][data-dsh-rs-panel="root"]:has(.${ROOT}-deck[data-dsh-rs-team-hint="shown"]) > button[role="menuitem"]:has([data-provider-id]) > svg { opacity: 0; }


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
  color: var(--dsh-rs-strength, var(--dsh-rs-high));
  font-variant-numeric: tabular-nums;
  transition: color 140ms ease;
}
.${ROOT}-deck[data-dsh-rs-explicit="false"] .${ROOT}-level-value { color: color-mix(in srgb, var(--dsh-rs-strength, var(--dsh-rs-high)) 84%, var(--dsw-alias-label-secondary, #8a8f98)); }
.${ROOT}-spinner {
  flex: none; box-sizing: border-box; width: 12px; height: 12px; border-radius: 50%; corner-shape: round;
  border: 1.5px solid color-mix(in srgb, currentColor 28%, transparent);
  border-top-color: currentColor; animation: ${ROOT}-spin 700ms linear infinite;
}
@keyframes ${ROOT}-spin { to { transform: rotate(360deg); } }
.${ROOT}-pending { min-width: 0; overflow: hidden; text-overflow: ellipsis; }

/* ---------- slider block ---------- */
.${ROOT}-slider-block { display: flex; flex-direction: column; min-width: 0; padding: 10px 0 0; }
.${ROOT}-track {
  --dsh-rs-inset: 13px;
  --dsh-rs-thumb-r: 13px;
  --dsh-rs-pill-h: 22px;
  container-type: inline-size;
  position: relative; box-sizing: border-box; width: 100%; height: 36px;
  border-radius: 999px; corner-shape: round; cursor: pointer; touch-action: none; outline: none;
  user-select: none; -webkit-user-select: none; -webkit-tap-highlight-color: transparent;
}
.${ROOT}-track[aria-disabled="true"] { cursor: default; opacity: 0.55; }
.${ROOT}-track:focus-visible { outline: 2px solid var(--dsh-rs-strength, var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary, #4176e6))); outline-offset: 4px; }
.${ROOT}-rail {
  position: absolute; left: 0; right: 0; top: 50%; height: var(--dsh-rs-pill-h, 22px); transform: translateY(-50%);
  border-radius: 999px; corner-shape: round; pointer-events: none;
  background: color-mix(in srgb, var(--dsw-alias-label-secondary, #8a8f98) 24%, transparent);
  box-shadow: inset 0 0 0 1px var(--dsw-alias-border-l2, rgba(127,127,127,0.18));
}
/* The fill is a rounded clip that grows with the thumb. Inside it, the
   gradient spans the WHOLE pill (100cqw = track width), so the colour at any
   point is fixed: low colour at the left end, high colour at the right end,
   revealing as strength rises. */
.${ROOT}-fill {
  position: absolute; left: 0; top: 50%; height: var(--dsh-rs-pill-h, 22px); transform: translateY(-50%);
  border-radius: 999px; corner-shape: round; pointer-events: none; overflow: hidden; will-change: width;
}
.${ROOT}-track:not(.is-dragging) .${ROOT}-fill { transition: width 170ms cubic-bezier(0.2, 0.8, 0.2, 1); }
.${ROOT}-fill-gradient {
  position: absolute; left: 0; top: 0; height: 100%; width: 100cqw; pointer-events: none;
  background: linear-gradient(90deg, var(--dsh-rs-low, #3b82f6) 0%, var(--dsh-rs-high, #8b5cf6) 100%);
}
/* Level dots live inside the pill. Uncrossed dots use the secondary label
   colour (readable on the neutral rail in both themes); dots the fill has
   reached switch to the on-fill colour. With particles on, crossed dots are
   not rendered at all: the particle field covers that region instead. */
.${ROOT}-ticks { position: absolute; inset: 0; pointer-events: none; }
.${ROOT}-tick {
  position: absolute; top: 50%; box-sizing: border-box; width: 6px; height: 6px; margin: -3px 0 0 -3px;
  border-radius: 50%; corner-shape: round; pointer-events: none;
  background: var(--dsw-alias-label-secondary, #8a8f98);
  box-shadow: 0 0 0 1px color-mix(in srgb, var(--dsw-alias-bg-base, #151517) 30%, transparent);
  transition: background-color 120ms ease, opacity 120ms ease;
}
.${ROOT}-tick-on {
  background: var(--dsh-rs-on-fill, #ffffff); opacity: 0.96;
  box-shadow: 0 0 0 1px color-mix(in srgb, var(--dsw-static-neutral-bluish-1000, #0f1115) 16%, transparent);
}
.${ROOT}-thumb {
  position: absolute; top: 50%; box-sizing: border-box; width: 26px; height: 26px; margin: -13px 0 0 -13px;
  border-radius: 50%; corner-shape: round; pointer-events: none; user-select: none;
  background: var(--dsh-rs-thumb-face, #ffffff);
  box-shadow: 0 0 0 1.5px color-mix(in srgb, var(--dsh-rs-thumb-face, #ffffff) 92%, transparent), var(--dsw-shadow-lv1, 0 2px 4px rgba(0, 0, 0, 0.12));
  will-change: left, transform;
}
.${ROOT}-track:not(.is-dragging) .${ROOT}-thumb { transition: left 170ms cubic-bezier(0.2, 0.8, 0.2, 1); }
.${ROOT}-track.is-dragging { cursor: grabbing; }
.${ROOT}-track.is-dragging .${ROOT}-thumb { transform: scale(1.08); }
@media (hover: hover) {
  .${ROOT}-track:not([aria-disabled="true"]):not(.is-dragging):hover .${ROOT}-thumb { transform: scale(1.06); }
}
/* ---------- particle field over the crossed part ---------- */
.${ROOT}-particles {
  position: absolute; left: 0; top: 0; height: 100%; width: 100cqw; pointer-events: none;
}
.${ROOT}-particle {
  position: absolute; display: block; width: var(--dsh-rs-p-size, 3px); height: var(--dsh-rs-p-size, 3px);
  margin: calc(var(--dsh-rs-p-size, 3px) / -2) 0 0 calc(var(--dsh-rs-p-size, 3px) / -2);
  background: var(--dsh-rs-on-fill, #ffffff); opacity: var(--dsh-rs-p-o, 0.9);
  /* Two independent animations per particle: a slow drift with its own
     distance and direction (transform), and a quicker twinkle (opacity).
     Negative delays start the field mid-motion. The alternate direction makes every
     particle float back and forth around its base position. */
  animation:
    ${ROOT}-drift var(--dsh-rs-p-dur, 4.4s) cubic-bezier(0.45, 0.05, 0.55, 0.95) var(--dsh-rs-p-delay, 0s) infinite alternate,
    ${ROOT}-twinkle calc(var(--dsh-rs-p-dur, 4.4s) * 0.42) ease-in-out var(--dsh-rs-p-delay, 0s) infinite alternate;
  will-change: opacity, transform;
}
.${ROOT}-particle[data-dsh-rs-particle="dot"] { border-radius: 50%; corner-shape: round; }
.${ROOT}-particle[data-dsh-rs-particle="star"] {
  border-radius: 0;
  clip-path: polygon(50% 0%, 61% 39%, 100% 50%, 61% 61%, 50% 100%, 39% 61%, 0% 50%, 39% 39%);
  /* Sparkles also spin a full turn while they drift. */
  animation:
    ${ROOT}-drift-spin var(--dsh-rs-p-dur, 4.4s) cubic-bezier(0.45, 0.05, 0.55, 0.95) var(--dsh-rs-p-delay, 0s) infinite alternate,
    ${ROOT}-twinkle calc(var(--dsh-rs-p-dur, 4.4s) * 0.42) ease-in-out var(--dsh-rs-p-delay, 0s) infinite alternate;
}
@keyframes ${ROOT}-drift {
  from { transform: translate3d(0, 0, 0); }
  to { transform: translate3d(var(--dsh-rs-p-dx, 0px), var(--dsh-rs-p-dy, 0px), 0); }
}
@keyframes ${ROOT}-drift-spin {
  from { transform: translate3d(0, 0, 0) rotate(0deg); }
  to { transform: translate3d(var(--dsh-rs-p-dx, 0px), var(--dsh-rs-p-dy, 0px), 0) rotate(var(--dsh-rs-p-rot, 360deg)); }
}
@keyframes ${ROOT}-twinkle {
  from { opacity: var(--dsh-rs-p-o, 0.9); }
  to { opacity: calc(var(--dsh-rs-p-o, 0.9) * 0.3); }
}
.${ROOT}-placeholder {
  display: flex; align-items: center; justify-content: center; min-height: 36px; padding: 0 12px;
  border-radius: 999px; text-align: center;
  background: color-mix(in srgb, var(--dsw-alias-label-secondary, #8a8f98) 14%, transparent);
  color: var(--dsw-alias-label-tertiary, #adb2b8); font-size: 12px; line-height: 17px;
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
  transition: color 120ms ease;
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
/* ---------- short warning toast (DSH 0.4 teamwork default) ---------- */
.${ROOT}-toast-layer {
  position: fixed; left: 0; right: 0; bottom: 28px; z-index: 1300; display: flex; justify-content: center;
  padding: 0 16px; box-sizing: border-box; pointer-events: none;
}
.${ROOT}-toast {
  pointer-events: auto; display: flex; align-items: center; gap: 10px; box-sizing: border-box;
  max-width: min(460px, 100%); padding: 9px 10px 9px 14px; border-radius: var(--dsw-radius-md, 12px);
  background: var(--dsw-alias-bg-layer-2, #232324); color: var(--dsw-alias-label-primary, #f9fafb);
  border: 1px solid var(--dsw-alias-border-l2, rgba(127,127,127,0.2));
  box-shadow: var(--dsw-elevation-prominent, 0 3px 8px rgba(0, 0, 0, 0.1));
  font-family: inherit; font-size: 13px; line-height: 20px; text-align: left; white-space: normal;
}
.${ROOT}-toast-text { flex: 1 1 auto; min-width: 0; overflow-wrap: anywhere; }
.${ROOT}-toast-close {
  flex: none; border: none; background: transparent; color: inherit; font: inherit; font-size: 15px; line-height: 20px;
  cursor: pointer; padding: 0 4px; opacity: 0.8; border-radius: 4px;
}
.${ROOT}-toast-close:focus-visible { outline: 2px solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary, #4176e6)); outline-offset: 1px; }

/* ---------- settings page section (settings.section) ---------- */
.${ROOT}-set {
  display: flex; flex-direction: column; gap: 24px; width: 100%; min-width: 0; padding: 8px 0;
  color: var(--dsw-alias-label-primary, #f9fafb); font-size: 13px; line-height: 20px; text-align: left;
}
.${ROOT}-set-title { margin: 0 0 -12px; font-size: 18px; line-height: 28px; font-weight: 500; }
.${ROOT}-set-lead { margin: 0; color: var(--dsw-alias-label-secondary, #cfd3d6); font-size: 13px; line-height: 20px; max-width: 640px; }
.${ROOT}-set-group { display: flex; flex-direction: column; gap: 10px; min-width: 0; }
.${ROOT}-set-group-title { margin: 0; font-size: 13px; font-weight: 500; line-height: 22px; color: var(--dsw-alias-label-primary, #f9fafb); }
.${ROOT}-set-card {
  display: flex; flex-direction: column; gap: 4px; box-sizing: border-box; min-width: 0; padding: 12px 16px;
  border: 0.5px solid var(--dsw-alias-settings-card-stroke, var(--dsw-alias-border-l2, rgba(127,127,127,0.2)));
  border-radius: var(--dsw-radius-xl, 20px);
  background: var(--dsw-alias-settings-card-fill, var(--dsw-alias-bg-layer-1, #232324));
}
.${ROOT}-set-row { display: flex; align-items: center; justify-content: space-between; gap: 16px; min-height: 44px; min-width: 0; }
.${ROOT}-set-row + .${ROOT}-set-row { border-top: 0.5px solid var(--dsw-alias-border-l1, rgba(127,127,127,0.12)); }
.${ROOT}-set-label { flex: 1 1 auto; min-width: 0; font-size: 13px; line-height: 20px; color: var(--dsw-alias-label-primary, #f9fafb); }
.${ROOT}-set-hint { margin: 0; color: var(--dsw-alias-label-secondary, #cfd3d6); font-size: 12px; line-height: 18px; overflow-wrap: anywhere; }
.${ROOT}-set-error { margin: 2px 0 0; color: var(--dsw-alias-state-error-primary, #e5484d); font-size: 12px; line-height: 18px; }
.${ROOT}-set-color-ctl { display: flex; align-items: center; gap: 8px; flex: none; }
.${ROOT}-set-color {
  box-sizing: border-box; width: 38px; height: 30px; padding: 0; margin: 0; flex: none; cursor: pointer;
  border: 1px solid var(--dsw-alias-border-l3, rgba(127,127,127,0.35)); border-radius: var(--dsw-radius-sm, 8px);
  background: transparent; appearance: none; -webkit-appearance: none; outline: none;
}
.${ROOT}-set-color::-webkit-color-swatch-wrapper { padding: 2px; }
.${ROOT}-set-color::-webkit-color-swatch { border: none; border-radius: 5px; }
.${ROOT}-set-color::-moz-color-swatch { border: none; border-radius: 5px; }
.${ROOT}-set-color:focus-visible { outline: 2px solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary, #4176e6)); outline-offset: 2px; }
.${ROOT}-set-hex {
  box-sizing: border-box; width: 92px; height: 30px; padding: 0 8px; margin: 0; flex: none;
  border: 1px solid var(--dsw-alias-border-l2, rgba(127,127,127,0.2)); border-radius: var(--dsw-radius-sm, 8px);
  background: transparent; color: var(--dsw-alias-label-primary, #f9fafb); outline: none;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 12.5px; line-height: 20px; letter-spacing: 0.01em;
}
.${ROOT}-set-hex:focus-visible { border-color: var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary, #4176e6)); box-shadow: 0 0 0 2px color-mix(in srgb, var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary, #4176e6)) 28%, transparent); }
.${ROOT}-set-hex[aria-invalid="true"] { border-color: var(--dsw-alias-state-error-primary, #e5484d); }
.${ROOT}-set-preview-wrap { display: flex; align-items: center; gap: 12px; margin-top: 10px; padding-top: 12px; border-top: 0.5px solid var(--dsw-alias-border-l1, rgba(127,127,127,0.12)); }
.${ROOT}-set-preview-label { flex: none; font-size: 12px; color: var(--dsw-alias-label-secondary, #cfd3d6); }
/* The preview is a working mini slider: the same geometry as the deck pill
   (13 px inset/thumb radius) so the drag feels the same, a 30 px tall hit area
   for comfortable grabbing, and a visible focus ring for keyboard use. */
.${ROOT}-set-preview {
  /* Same geometry tokens as the deck pill: the thumb radius is the inset and
     the fill width is computed from them, so the thumb stays under the pointer. */
  --dsh-rs-inset: 13px;
  --dsh-rs-thumb-r: 13px;
  position: relative; display: block; flex: 1 1 auto; max-width: 240px; height: 30px;
  container-type: inline-size; border-radius: 999px; corner-shape: round; cursor: pointer; outline: none;
  touch-action: none; user-select: none; -webkit-user-select: none; -webkit-tap-highlight-color: transparent;
}
.${ROOT}-set-preview.is-dragging { cursor: grabbing; }
.${ROOT}-set-preview:focus-visible { outline: 2px solid var(--dsh-rs-strength, var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary, #4176e6))); outline-offset: 3px; }
.${ROOT}-set-preview-rail { position: absolute; left: 0; right: 0; top: 50%; height: 20px; transform: translateY(-50%); border-radius: 999px; corner-shape: round; pointer-events: none; background: color-mix(in srgb, var(--dsw-alias-label-secondary, #8a8f98) 24%, transparent); box-shadow: inset 0 0 0 1px var(--dsw-alias-border-l2, rgba(127,127,127,0.18)); }
.${ROOT}-set-preview-fill { position: absolute; left: 0; top: 50%; height: 20px; transform: translateY(-50%); border-radius: 999px; corner-shape: round; overflow: hidden; pointer-events: none; }
.${ROOT}-set-preview-gradient { position: absolute; left: 0; top: 0; height: 100%; width: 100cqw; pointer-events: none; background: linear-gradient(90deg, var(--dsh-rs-low, #3b82f6) 0%, var(--dsh-rs-high, #8b5cf6) 100%); }
.${ROOT}-set-preview-thumb {
  position: absolute; top: 50%; box-sizing: border-box; width: 26px; height: 26px; margin: -13px 0 0 -13px;
  border-radius: 50%; corner-shape: round; pointer-events: none; user-select: none;
  background: var(--dsh-rs-thumb-face, #ffffff);
  box-shadow: 0 0 0 1.5px color-mix(in srgb, var(--dsh-rs-thumb-face, #ffffff) 92%, transparent), var(--dsw-shadow-lv1, 0 2px 4px rgba(0, 0, 0, 0.12));
  transition: transform 120ms ease;
}
.${ROOT}-set-preview:hover .${ROOT}-set-preview-thumb, .${ROOT}-set-preview.is-dragging .${ROOT}-set-preview-thumb { transform: scale(1.08); }
.${ROOT}-set-preview-readout { flex: none; min-width: 36px; text-align: right; font-size: 12px; line-height: 18px; font-variant-numeric: tabular-nums; color: var(--dsh-rs-strength, var(--dsw-alias-label-secondary, #cfd3d6)); transition: color 140ms ease; }
.${ROOT}-set-footer { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
.${ROOT}-set-status { min-width: 0; font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-secondary, #cfd3d6); overflow-wrap: anywhere; }
.${ROOT}-set-status[data-dsh-rs-settings-status="error"] { color: var(--dsw-alias-state-error-primary, #e5484d); }
.${ROOT}-set-status[data-dsh-rs-settings-status="saved"] { color: var(--dsw-alias-state-success-primary, #22c55e); }
.${ROOT}-set-reset {
  box-sizing: border-box; flex: none; min-height: 30px; padding: 0 12px; border-radius: var(--dsw-radius-sm, 8px);
  border: 1px solid var(--dsw-alias-border-l3, rgba(127,127,127,0.35)); background: transparent;
  color: var(--dsw-alias-label-primary, #f9fafb); font: inherit; font-size: 12.5px; line-height: 20px; cursor: pointer; outline: none;
}
.${ROOT}-set-reset:hover:not(:disabled) { background: var(--dsw-alias-interactive-bg-hover, rgba(127,127,127,0.12)); }
.${ROOT}-set-reset:focus-visible { box-shadow: 0 0 0 2px var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary, #4176e6)); }
.${ROOT}-set-reset:disabled { opacity: 0.55; cursor: default; }

@media (prefers-reduced-motion: reduce) {
  .${ROOT}-thumb, .${ROOT}-fill, .${ROOT}-tick, .${ROOT}-switch, .${ROOT}-switch-thumb, .${ROOT}-level-value, .${ROOT}-set-preview-thumb, .${ROOT}-set-preview-readout { transition: none; }
  .${ROOT}-spinner, .${ROOT}-switch-thumb { animation: none; }
  /* Particles stay as static specks where they are. */
  .${ROOT}-particle { animation: none; opacity: var(--dsh-rs-p-o, 0.9); }
}
@media (max-width: 360px) {
  [data-model-menu][data-dsh-rs-panel="root"] { padding-left: 12px; padding-right: 12px; }
}
`

  return {
    makeDeck, makeTeamOverlay, makeTeamConfirmStore, makeSettings,
    makePrefsSource, makeCatalogSource, STYLE,
  }
}
      return { createSliderPlugin }
    })()
    const { makeDeck, makeTeamOverlay, makeTeamConfirmStore, makeSettings, makePrefsSource, STYLE } = view.createSliderPlugin(React, require, core)
    return {
      inject: ['slots', 'locale', 'sessions', 'remote', 'remote:models', 'remote:session', 'remote:agentTeams'],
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
          setTeam(sessionId, enabled) {
            const remote = ctx.get('remote')
            if (typeof remote?.agentTeams?.setEnabled !== 'function') {
              return Promise.resolve({ ok: false, error: { code: 'agent-team/unavailable', message: 'Agent teamwork is not available in this DSH build.' } })
            }
            return Promise.resolve().then(() => remote.agentTeams.setEnabled(sessionId, enabled)).then((response) => {
              if (response === null || typeof response !== 'object' || response.ok !== true) return response
              // DSH 0.4: the teamwork switch also remembers its value as the default for new root sessions.
              // The shipped switch persists that through the configForms service; mirror it here (best effort).
              let form
              try { form = ctx.get('configForms')?.get?.('agent-team') } catch {}
              if (form === undefined || form === null || typeof form.set !== 'function') return response
              return Promise.resolve().then(() => form.set('defaultEnabled', enabled)).then((saved) => (saved === false ? { ...response, warning: 'agent-team/default-not-saved' } : response), () => ({ ...response, warning: 'agent-team/default-not-saved' }))
            })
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
          async readPrefs() {
            const response = await fetch(PREFS_ROUTE, { credentials: 'same-origin', headers: { accept: 'application/json' } })
            const body = await response.json().catch(() => null)
            if (!response.ok || body === null || body.ok !== true) throw new Error(body?.error?.message ?? `HTTP ${response.status}`)
            return body.prefs
          },
          async writePrefs(prefs) {
            const response = await fetch(PREFS_ROUTE, { method: 'PUT', credentials: 'same-origin', headers: { 'content-type': 'application/json', accept: 'application/json' }, body: JSON.stringify({ prefs }) })
            const body = await response.json().catch(() => null)
            if (body !== null && typeof body === 'object') return body
            return { ok: false, error: { code: 'bad-response', message: `HTTP ${response.status}` } }
          },
        }
        const prefs = makePrefsSource(ports.readPrefs, ports.writePrefs)
        const teamStore = makeTeamConfirmStore()
        const Deck = makeDeck(ctx, ports, teamStore, prefs)
        const TeamConfirm = makeTeamOverlay(ctx, ports, teamStore)
        const Settings = makeSettings(ctx, ports, prefs)
        const copy = () => (String(ctx.locale?.getLocale?.()?.active ?? '').toLowerCase().startsWith('zh') ? core.COPY.zh : core.COPY.en)
        ctx.slots.inject('conversation.input.model.options', () => ctx.slots.register({
          name: 'conversation.input.model.options',
          id: 'reasoning-deck',
          priority: -1,
          order: 0,
          label: () => copy().levelLabel,
        }, Deck))
        ctx.slots.inject('shell.overlay', () => ctx.slots.register({
          name: 'shell.overlay',
          id: 'reasoning-slider.team-confirm',
          order: 900,
        }, TeamConfirm))
        ctx.slots.inject('settings.section', () => ctx.slots.register({
          name: 'settings.section',
          id: 'reasoning-slider',
          order: 56,
          label: () => copy().settingsTitle,
        }, Settings))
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
