import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'
import { test } from 'node:test'
import {
  EFFORT_ORDER, COPY, sortEfforts, ladderOf, resolveValue, clamp,
  indexFromFraction, fractionOfIndex, nextIndexForKey, selectionForStop,
  selectionFromProjection, normalizeSelection, reasoningFor,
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
})

test('resolveValue ignores an explicit effort the model no longer offers', () => {
  const ladder = ladderOf({ efforts: [effort('low'), effort('high')], defaultEffort: 'low' })
  const value = resolveValue(ladder, 'xhigh')
  assert.equal(value.explicit, false)
  assert.equal(value.effectiveEffort, 'low')
})

test('resolveValue falls back to the highest offered level when the adapter names no default', () => {
  const ladder = ladderOf({ efforts: [effort('low'), effort('high')] })
  const value = resolveValue(ladder, undefined)
  assert.equal(value.value, 1)
  assert.equal(value.explicit, false)
})

test('resolveValue returns an empty value for a model without reasoning levels', () => {
  const value = resolveValue(ladderOf(undefined), 'high')
  assert.deepEqual(value, { value: 0, explicit: false, effectiveEffort: undefined, label: '' })
})

test('clamp bounds both ends', () => {
  assert.equal(clamp(-3, 0, 4), 0)
  assert.equal(clamp(9, 0, 4), 4)
  assert.equal(clamp(2, 0, 4), 2)
})

test('indexFromFraction rounds to the nearest stop and tolerates bad input', () => {
  assert.equal(indexFromFraction(0, 3), 0)
  assert.equal(indexFromFraction(0.5, 3), 1)
  assert.equal(indexFromFraction(1, 3), 2)
  assert.equal(indexFromFraction(0.49, 3), 1)
  assert.equal(indexFromFraction(0.2, 3), 0)
  assert.equal(indexFromFraction(-1, 3), 0)
  assert.equal(indexFromFraction(2, 3), 2)
  assert.equal(indexFromFraction(NaN, 3), 0)
  assert.equal(indexFromFraction(0.5, 1), 0)
  assert.equal(indexFromFraction(0.5, 0), 0)
})

test('fractionOfIndex is the inverse of indexFromFraction at the stops', () => {
  for (const count of [1, 2, 3, 4, 5]) {
    for (let i = 0; i < count; i += 1) {
      const f = fractionOfIndex(i, count)
      assert.equal(indexFromFraction(f, count), i)
      assert.ok(f >= 0 && f <= 1)
    }
  }
  assert.equal(fractionOfIndex(0, 1), 0)
  assert.equal(fractionOfIndex(99, 3), 1)
})

test('nextIndexForKey moves one stop and clamps at both ends', () => {
  assert.equal(nextIndexForKey(0, 'ArrowRight', 4), 1)
  assert.equal(nextIndexForKey(1, 'ArrowUp', 4), 2)
  assert.equal(nextIndexForKey(3, 'ArrowRight', 4), 3)
  assert.equal(nextIndexForKey(0, 'ArrowLeft', 4), 0)
  assert.equal(nextIndexForKey(2, 'ArrowDown', 4), 1)
  assert.equal(nextIndexForKey(2, 'PageUp', 4), 3)
  assert.equal(nextIndexForKey(2, 'PageDown', 4), 1)
  assert.equal(nextIndexForKey(2, 'Home', 4), 0)
  assert.equal(nextIndexForKey(1, 'End', 4), 3)
  assert.equal(nextIndexForKey(1, 'Tab', 4), undefined)
  assert.equal(nextIndexForKey(1, 'Enter', 4), undefined)
  assert.equal(nextIndexForKey(0, 'ArrowRight', 0), undefined)
})

test('selectionForStop builds the complete selection for an offered stop only', () => {
  const stops = [effort('low'), effort('high')]
  const selection = { provider: 'trae', model: 'deepseek-v4.1-flash-1214', reasoningEffort: 'high' }
  assert.deepEqual(selectionForStop(selection, 0, stops), { ok: true, value: { provider: 'trae', model: 'deepseek-v4.1-flash-1214', reasoningEffort: 'low' } })
  assert.equal(selectionForStop(selection, 2, stops).ok, false)
  assert.equal(selectionForStop(selection, -1, stops).ok, false)
  assert.equal(selectionForStop(selection, 0.5, stops).ok, false)
  assert.equal(selectionForStop(selection, 0, []).ok, false)
  assert.equal(selectionForStop(null, 0, stops).ok, false)
  assert.equal(selectionForStop({ provider: '', model: 'm' }, 0, stops).ok, false)
  assert.equal(selectionForStop({ provider: 'p', model: 'm' }, 0, [null]).ok, false)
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
  assert.deepEqual(normalizeSelection({ provider: 'p', model: 'm', reasoningEffort: '' }), { provider: 'p', model: 'm' })
  assert.equal(normalizeSelection('p/m'), null)
})

test('reasoningFor finds the exact provider and model route', () => {
  const reasoning = { efforts: [effort('low'), effort('high')], defaultEffort: 'high' }
  const groups = [
    { id: 'other', models: [{ id: 'm1', reasoning: { efforts: [effort('off')] } }] },
    { id: 'trae', models: [{ id: 'm1' }, { id: 'm2', reasoning }] },
  ]
  assert.equal(reasoningFor(groups, { provider: 'trae', model: 'm2' }), reasoning)
  assert.equal(reasoningFor(groups, { provider: 'trae', model: 'm1' }), undefined)
  assert.equal(reasoningFor(groups, { provider: 'other', model: 'm2' }), undefined)
  assert.equal(reasoningFor(groups, { provider: 'trae', model: 'missing' }), undefined)
  assert.equal(reasoningFor(undefined, { provider: 'trae', model: 'm2' }), undefined)
  assert.equal(reasoningFor(groups, null), undefined)
})

test('both languages carry the same copy keys and every label is non-empty', () => {
  assert.deepEqual(Object.keys(COPY.en).sort(), Object.keys(COPY.zh).sort())
  for (const lang of ['en', 'zh']) {
    for (const [key, value] of Object.entries(COPY[lang])) {
      if (typeof value === 'function') assert.ok(value('High').includes('High'), `${lang}.${key}`)
      else assert.ok(typeof value === 'string' && value.length > 0, `${lang}.${key}`)
    }
  }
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
