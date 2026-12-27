import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'
import { test } from 'node:test'
import {
  EFFORT_ORDER, COPY, DEFAULT_PREFS, sortEfforts, ladderOf, resolveValue, clamp,
  indexFromFraction, fractionOfIndex, nextIndexForKey, selectionForStop,
  selectionFromProjection, normalizeSelection, reasoningFor,
  isHexColor, mixColor, normalizePrefs, mergePrefs, strengthColor,
} from '../core.js'

const effort = (id, name = id[0].toUpperCase() + id.slice(1)) => ({ id, name })

test('EFFORT_ORDER runs from no thinking to the most', () => {
  assert.equal(EFFORT_ORDER[0], 'off')
  assert.ok(EFFORT_ORDER.indexOf('low') < EFFORT_ORDER.indexOf('high'))
  assert.ok(EFFORT_ORDER.indexOf('high') < EFFORT_ORDER.indexOf('xhigh'))
  assert.ok(EFFORT_ORDER.indexOf('xhigh') < EFFORT_ORDER.indexOf('max'))
})

test('sortEfforts keeps the adapter order when it is already ascending', () => {
  const list = [effort('low'), effort('high'), effort('xhigh')]
  assert.deepEqual(sortEfforts(list).map(e => e.id), ['low', 'high', 'xhigh'])
})

test('sortEfforts preserves adapter-invented ids and their order', () => {
  const list = [effort('light', 'Light'), effort('heavy', 'Heavy'), effort('turbo', 'Turbo')]
  assert.deepEqual(sortEfforts(list).map(e => e.id), ['light', 'heavy', 'turbo'])
  assert.deepEqual(sortEfforts(list).map(e => e.name), ['Light', 'Heavy', 'Turbo'])
})

test('sortEfforts repairs a strictly inverted known ladder', () => {
  const list = [effort('high'), effort('low'), effort('medium')]
  assert.deepEqual(sortEfforts(list).map(e => e.id), ['low', 'medium', 'high'])
})

test('sortEfforts does not reorder on a guess when ids are unknown', () => {
  const list = [effort('zebra'), effort('alpha'), effort('mike')]
  assert.deepEqual(sortEfforts(list).map(e => e.id), ['zebra', 'alpha', 'mike'])
})

test('sortEfforts tolerates malformed input and fills a missing name from the id', () => {
  assert.deepEqual(sortEfforts(undefined), [])
  assert.deepEqual(sortEfforts(null), [])
  assert.deepEqual(sortEfforts([null, { id: '' }, { id: 'low' }]), [{ id: 'low', name: 'low' }])
  const withDescription = sortEfforts([{ id: 'low', name: 'Low', description: 'quick' }])
  assert.equal(withDescription[0].description, 'quick')
})

test('sortEfforts returns detached objects', () => {
  const input = [effort('low')]
  const out = sortEfforts(input)
  out[0].name = 'changed'
  assert.equal(input[0].name, 'Low')
})

test('ladderOf reports stops, default and adjustability', () => {
  const ladder = ladderOf({ efforts: [effort('low'), effort('high'), effort('xhigh')], defaultEffort: 'high' })
  assert.equal(ladder.adjustable, true)
  assert.deepEqual(ladder.stops.map(s => s.id), ['low', 'high', 'xhigh'])
  assert.equal(ladder.defaultEffort, 'high')
  assert.equal(ladder.defaultValue, 1)
})

test('ladderOf ignores a default that is not offered and survives absent metadata', () => {
  assert.equal(ladderOf({ efforts: [effort('low')], defaultEffort: 'max' }).defaultEffort, undefined)
  const none = ladderOf(undefined)
  assert.equal(none.adjustable, false)
  assert.deepEqual(none.stops, [])
  assert.equal(none.defaultValue, undefined)
})

test('resolveValue prefers an explicit effort, then the adapter default, then the top', () => {
  const ladder = ladderOf({ efforts: [effort('low'), effort('high'), effort('xhigh')], defaultEffort: 'high' })
  assert.deepEqual(resolveValue(ladder, 'xhigh'), { value: 2, explicit: true, effectiveEffort: 'xhigh', label: 'Xhigh' })
  assert.deepEqual(resolveValue(ladder, 'low'), { value: 0, explicit: true, effectiveEffort: 'low', label: 'Low' })
  const fallback = resolveValue(ladder, undefined)
  assert.equal(fallback.value, 1)
  assert.equal(fallback.explicit, false)
  assert.equal(fallback.effectiveEffort, 'high')
  const noDefault = ladderOf({ efforts: [effort('low'), effort('high')] })
  assert.equal(resolveValue(noDefault, undefined).value, 1)
  const none = ladderOf(undefined)
  assert.deepEqual(resolveValue(none, 'high'), { value: 0, explicit: false, effectiveEffort: undefined, label: '' })
})

test('resolveValue ignores an explicit effort the model no longer offers', () => {
  const ladder = ladderOf({ efforts: [effort('low'), effort('high')], defaultEffort: 'high' })
  const value = resolveValue(ladder, 'xhigh')
  assert.equal(value.value, 1)
  assert.equal(value.explicit, false)
  assert.equal(value.effectiveEffort, 'high')
})

test('resolveValue returns an empty value for a model without reasoning levels', () => {
  const value = resolveValue(ladderOf(undefined), 'high')
  assert.equal(value.value, 0)
  assert.equal(value.label, '')
})

test('clamp bounds both ends', () => {
  assert.equal(clamp(-3, 0, 2), 0)
  assert.equal(clamp(5, 0, 2), 2)
  assert.equal(clamp(1, 0, 2), 1)
  assert.equal(clamp(NaN, 0, 2), 0)
})

test('indexFromFraction rounds to the nearest stop and tolerates bad input', () => {
  assert.equal(indexFromFraction(0, 3), 0)
  assert.equal(indexFromFraction(0.24, 3), 0)
  assert.equal(indexFromFraction(0.26, 3), 1)
  assert.equal(indexFromFraction(0.5, 3), 1)
  assert.equal(indexFromFraction(0.74, 3), 1)
  assert.equal(indexFromFraction(0.76, 3), 2)
  assert.equal(indexFromFraction(1, 3), 2)
  assert.equal(indexFromFraction(2, 3), 2)
  assert.equal(indexFromFraction(-1, 3), 0)
  assert.equal(indexFromFraction(0.5, 1), 0)
  assert.equal(indexFromFraction(0.5, 0), 0)
  assert.equal(indexFromFraction(NaN, 3), 0)
  assert.equal(indexFromFraction(0.5, 5), 2)
})

test('fractionOfIndex is the inverse of indexFromFraction at the stops', () => {
  for (const count of [2, 3, 5]) {
    for (let i = 0; i < count; i += 1) {
      const f = fractionOfIndex(i, count)
      assert.equal(f, i / (count - 1))
      assert.equal(indexFromFraction(f, count), i)
    }
  }
  assert.equal(fractionOfIndex(0, 1), 0)
  assert.equal(fractionOfIndex(0, 0), 0)
})

test('nextIndexForKey moves one stop and clamps at both ends', () => {
  assert.equal(nextIndexForKey(1, 'ArrowRight', 3), 2)
  assert.equal(nextIndexForKey(1, 'ArrowLeft', 3), 0)
  assert.equal(nextIndexForKey(0, 'ArrowLeft', 3), 0)
  assert.equal(nextIndexForKey(2, 'ArrowRight', 3), 2)
  assert.equal(nextIndexForKey(1, 'ArrowUp', 3), 2)
  assert.equal(nextIndexForKey(1, 'ArrowDown', 3), 0)
  assert.equal(nextIndexForKey(0, 'Home', 3), 0)
  assert.equal(nextIndexForKey(1, 'End', 3), 2)
  assert.equal(nextIndexForKey(0, 'PageUp', 5), 1)
  assert.equal(nextIndexForKey(4, 'PageDown', 5), 3)
  assert.equal(nextIndexForKey(1, 'a', 3), undefined)
  assert.equal(nextIndexForKey(1, 'ArrowRight', 1), 0, 'a single-stop ladder cannot move')
})

test('selectionForStop builds the complete selection for an offered stop only', () => {
  const ladder = ladderOf({ efforts: [effort('low'), effort('high'), effort('xhigh')], defaultEffort: 'high' })
  const current = { provider: 'trae', model: 'deepseek-v4.1-flash-1214', reasoningEffort: 'high' }
  assert.deepEqual(selectionForStop(current, 2, ladder.stops), { ok: true, value: { provider: 'trae', model: 'deepseek-v4.1-flash-1214', reasoningEffort: 'xhigh' } })
  assert.equal(selectionForStop(current, -1, ladder.stops).ok, false)
  assert.equal(selectionForStop(current, 3, ladder.stops).ok, false)
  assert.equal(selectionForStop(null, 1, ladder.stops).ok, false)
  const custom = [{ id: 'turbo', name: 'Turbo' }]
  assert.deepEqual(selectionForStop(current, 0, custom).value.reasoningEffort, 'turbo')
})

test('selectionFromProjection reads the wire view the way the Host writes it', () => {
  const view = { lastUsed: { provider: 'p', model: 'm', reasoningEffort: 'high' }, next: { provider: 'p', model: 'm', reasoningEffort: 'low' } }
  assert.deepEqual(selectionFromProjection(view), { provider: 'p', model: 'm', reasoningEffort: 'low' })
  assert.deepEqual(selectionFromProjection({ lastUsed: { provider: 'p', model: 'm' }, next: null }), { provider: 'p', model: 'm' })
  assert.equal(selectionFromProjection(null), null)
  assert.equal(selectionFromProjection(undefined), null)
  assert.equal(selectionFromProjection({ lastUsed: null, next: null }), null)
  assert.equal(selectionFromProjection({ lastUsed: { provider: 'p' } }), null)
})

test('normalizeSelection keeps only the three selection fields', () => {
  assert.deepEqual(normalizeSelection({ provider: 'p', model: 'm', reasoningEffort: 'high', extra: 1 }), { provider: 'p', model: 'm', reasoningEffort: 'high' })
  assert.deepEqual(normalizeSelection({ provider: 'p', model: 'm' }), { provider: 'p', model: 'm' })
  assert.equal(normalizeSelection(null), null)
  assert.equal(normalizeSelection({ provider: 'p' }), null)
})

test('reasoningFor finds the exact provider and model route', () => {
  const reasoning = { efforts: [effort('low'), effort('high')], defaultEffort: 'high' }
  const groups = [{ id: 'trae', models: [{ id: 'm1', name: 'M1' }, { id: 'm2', name: 'M2', reasoning }] }]
  assert.equal(reasoningFor(groups, { provider: 'trae', model: 'm2' }), reasoning)
  assert.equal(reasoningFor(groups, { provider: 'trae', model: 'm1' }), undefined)
  assert.equal(reasoningFor(groups, { provider: 'other', model: 'm2' }), undefined)
  assert.equal(reasoningFor(groups, { provider: 'trae', model: 'missing' }), undefined)
  assert.equal(reasoningFor(undefined, { provider: 'trae', model: 'm2' }), undefined)
  assert.equal(reasoningFor(groups, null), undefined)
})

// --- appearance preferences ---------------------------------------------------

test('default appearance: blue low end, violet high end, particles on', () => {
  assert.deepEqual(DEFAULT_PREFS, { lowColor: '#3b82f6', highColor: '#8b5cf6', particles: true })
  assert.equal(Object.isFrozen(DEFAULT_PREFS), true)
})

test('isHexColor accepts only six-digit hex colours', () => {
  assert.equal(isHexColor('#3b82f6'), true)
  assert.equal(isHexColor('#ABCDEF'), true)
  assert.equal(isHexColor('#abc'), false)
  assert.equal(isHexColor('3b82f6'), false)
  assert.equal(isHexColor('#3b82f6ff'), false)
  assert.equal(isHexColor('rgb(1,2,3)'), false)
  assert.equal(isHexColor(null), false)
  assert.equal(isHexColor(123), false)
})

test('mixColor blends linearly in sRGB from the low colour to the high colour', () => {
  assert.equal(mixColor('#3b82f6', '#8b5cf6', 0), '#3b82f6')
  assert.equal(mixColor('#3b82f6', '#8b5cf6', 1), '#8b5cf6')
  assert.equal(mixColor('#3b82f6', '#8b5cf6', 0.5), '#636ff6')
  assert.equal(mixColor('#000000', '#ffffff', 0.5), '#808080')
  assert.equal(mixColor('#ff0000', '#0000ff', 0.25), '#bf0040')
  assert.equal(mixColor('#FF0000', '#0000FF', 0.25), '#bf0040', 'case-insensitive')
  assert.equal(mixColor('#3b82f6', '#8b5cf6', -1), '#3b82f6', 'clamped low')
  assert.equal(mixColor('#3b82f6', '#8b5cf6', 2), '#8b5cf6', 'clamped high')
  assert.equal(mixColor('bad', '#8b5cf6', 0), '#3b82f6', 'invalid inputs fall back to the default endpoints')
  assert.equal(mixColor('#3b82f6', 'nope', 1), '#8b5cf6')
  assert.equal(mixColor('#3b82f6', '#8b5cf6', NaN), '#3b82f6')
})

test('normalizePrefs keeps valid fields, lowercases colours, and defaults the rest', () => {
  assert.deepEqual(normalizePrefs(undefined), DEFAULT_PREFS)
  assert.deepEqual(normalizePrefs(null), DEFAULT_PREFS)
  assert.deepEqual(normalizePrefs('nonsense'), DEFAULT_PREFS)
  assert.deepEqual(normalizePrefs([1, 2]), DEFAULT_PREFS)
  assert.deepEqual(normalizePrefs({ lowColor: '#FF5500', highColor: '#00C896', particles: false }), { lowColor: '#ff5500', highColor: '#00c896', particles: false })
  assert.deepEqual(normalizePrefs({ lowColor: 'red', highColor: '#12345', particles: 'yes', extra: 1 }), DEFAULT_PREFS)
  assert.deepEqual(normalizePrefs({ particles: true }), DEFAULT_PREFS)
})

test('mergePrefs merges a partial patch and refuses invalid values', () => {
  const start = { lowColor: '#ff5500', highColor: '#00c896', particles: false }
  assert.deepEqual(mergePrefs(start, { highColor: '#FF2D95' }), { lowColor: '#ff5500', highColor: '#ff2d95', particles: false })
  assert.deepEqual(mergePrefs(start, { particles: true }), { lowColor: '#ff5500', highColor: '#00c896', particles: true })
  assert.deepEqual(mergePrefs(start, {}), start)
  assert.deepEqual(mergePrefs(start, { ...DEFAULT_PREFS }), DEFAULT_PREFS)
  assert.equal(mergePrefs(start, { lowColor: '#12' }), null)
  assert.equal(mergePrefs(start, { highColor: 'rgb(0,0,0)' }), null)
  assert.equal(mergePrefs(start, { particles: 'on' }), null)
  assert.equal(mergePrefs(start, null), null)
  assert.equal(mergePrefs(start, []), null)
  assert.deepEqual(start, { lowColor: '#ff5500', highColor: '#00c896', particles: false }, 'input is not mutated')
})

test('strengthColor follows the strength fraction from the low colour to the high colour', () => {
  const prefs = { lowColor: '#ff5500', highColor: '#00c896', particles: false }
  assert.equal(strengthColor(prefs, 0), '#ff5500')
  assert.equal(strengthColor(prefs, 0.25), mixColor('#ff5500', '#00c896', 0.25))
  assert.equal(strengthColor(prefs, 0.5), mixColor('#ff5500', '#00c896', 0.5))
  assert.equal(strengthColor(prefs, 1), '#00c896')
  assert.equal(strengthColor(undefined, 0.5), '#636ff6', 'defaults blue -> violet')
  assert.equal(strengthColor({ lowColor: 'bad', highColor: 'bad' }, 0.5), '#636ff6')
})

test('both languages carry the same copy keys and every label is non-empty', () => {
  assert.deepEqual(Object.keys(COPY.en).sort(), Object.keys(COPY.zh).sort())
  for (const lang of ['en', 'zh']) {
    for (const [key, value] of Object.entries(COPY[lang])) {
      if (typeof value === 'function') assert.ok(value('High').includes('High'), `${lang}.${key}`)
      else assert.ok(typeof value === 'string' && value.length > 0, `${lang}.${key}`)
    }
  }
  // The teamwork hover hint is the short, user-approved wording.
  assert.equal(COPY.zh.teamHint, '复杂任务表现更优，但 token 开销更高。')
  assert.equal(COPY.en.teamHint, 'Better on complex tasks, but uses more tokens.')
  assert.ok(COPY.zh.teamHint.length <= 22)
})

test('package locale files have identical key sets and name an existing detail document', () => {
  const en = JSON.parse(readFileSync(new URL('../locale/en.json', import.meta.url), 'utf8'))
  const zh = JSON.parse(readFileSync(new URL('../locale/zh.json', import.meta.url), 'utf8'))
  assert.deepEqual(Object.keys(en.meta).sort(), Object.keys(zh.meta).sort())
  for (const meta of [en.meta, zh.meta]) {
    assert.equal(typeof meta.title, 'string')
    assert.ok(meta.title.length > 0)
    assert.equal(typeof meta.description, 'string')
    assert.ok(meta.description.length > 20)
    assert.equal(meta.detail, 'docs/DETAIL.md')
    assert.ok(existsSync(new URL('../' + meta.detail, import.meta.url)), 'detail document exists')
  }
})
