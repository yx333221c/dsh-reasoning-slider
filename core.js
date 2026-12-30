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
export const EFFORT_ORDER = Object.freeze([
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
export function sortEfforts(efforts) {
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
export function ladderOf(reasoning) {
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
export function resolveValue(ladder, explicitEffort) {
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
export function clamp(value, min, max) {
  if (!Number.isFinite(value)) return min
  return Math.min(max, Math.max(min, value))
}

/**
 * Map a pointer fraction on the track to the nearest stop index.
 * @param {number} fraction - 0..1 position along the usable track
 * @param {number} count - number of stops (>= 1)
 * @returns {number} stop index in [0, count-1]
 */
export function indexFromFraction(fraction, count) {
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
export function fractionOfIndex(index, count) {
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
export function nextIndexForKey(index, key, count) {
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
export function selectionForStop(selection, index, stops) {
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
export function selectionFromProjection(projected) {
  if (projected === null || typeof projected !== 'object') return null
  const candidate = projected.next ?? projected.lastUsed ?? projected.current ?? null
  return normalizeSelection(candidate)
}

/**
 * Keep only the fields a selection needs, or return null for an unusable value.
 * @param {unknown} value
 */
export function normalizeSelection(value) {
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
export function reasoningFor(groups, selection) {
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
export const DEFAULT_PREFS = Object.freeze({
  lowColor: '#3b82f6',
  highColor: '#8b5cf6',
  particles: true,
})

const HEX_COLOR = /^#[0-9a-fA-F]{6}$/

/** Whether a value is a `#rrggbb` colour literal. */
export function isHexColor(value) {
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
export function mixColor(from, to, t) {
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
export function normalizePrefs(raw) {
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
export function mergePrefs(current, patch) {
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
export function strengthColor(prefs, fraction) {
  const p = normalizePrefs(prefs)
  return mixColor(p.lowColor, p.highColor, fraction)
}

/**
 * Bilingual slider labels. The same table serves the client and is checked by
 * the unit tests for key parity with the package's locale files.
 */
export const COPY = Object.freeze({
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
