/**
 * Build the browser bundle `client.js` from the ESM sources in `core.js` and
 * `src/slider-view.js`.
 *
 * DSH serves a plugin's `./client` export as a classic script that registers a
 * factory with `window.__ModuleLoader__.load({ id, factory })`; it cannot
 * import sibling files, and the plugin ships without a build step for users.
 * This script is run by the maintainer (and by `test/build.test.mjs`) to
 * regenerate the committed artifact from the readable sources.
 *
 *   node scripts/build-client.mjs          # write client.js
 *   node scripts/build-client.mjs --check  # exit 1 when client.js is stale
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const root = join(here, '..')
export const PACKAGE = '@yx333221c/dsh-reasoning-slider'

/** Remove ESM `export ` keywords from top-level declarations and return the names exported. */
function inlineModule(source) {
  const names = []
  const body = source.replace(/^export (async )?(function|const|let|class) ([A-Za-z_$][\w$]*)/gm, (_, asyncKw, kind, name) => {
    names.push(name)
    return `${asyncKw ?? ''}${kind} ${name}`
  })
  return { body, names }
}

/**
 * Browser half. v0.3 keeps the v0.2 deck inside the shipped model picker and
 * adds:
 *  - `settings.section` id `reasoning-slider`: strength gradient colours and
 *    the particle-effect switch, persisted by the Host half (index.js) under
 *    `reasoning-slider.json` in DSH_HOME through `/reasoning-slider/api/prefs`.
 *  - `conversation.input.model.options` id `reasoning-deck` (priority -1):
 *    the level header, the slim pill slider with in-pill level dots and the
 *    particle field, and the inline agent-teamwork switch.
 *  - `shell.overlay` id `reasoning-slider.team-confirm`: the confirmation
 *    dialog shown when teamwork is switched off mid-conversation.
 * The shipped `conversation.input.model` trigger and model list stay untouched.
 */
const AFTER = [
  '      return { createSliderPlugin }',
  '    })()',
  '    const { makeDeck, makeTeamOverlay, makeTeamConfirmStore, makeSettings, makePrefsSource, STYLE } = view.createSliderPlugin(React, require, core)',
  '    return {',
  "      inject: ['slots', 'locale', 'sessions', 'remote', 'remote:models', 'remote:session', 'remote:agentTeams'],",
  '      apply(ctx) {',
  '        const ports = {',
  '          async readCatalog() {',
  "            const remote = ctx.get('remote')",
  "            if (typeof remote?.models?.catalog !== 'function') throw new Error('The model catalog is unavailable.')",
  '            const response = await remote.models.catalog()',
  "            if (response === null || typeof response !== 'object' || response.ok !== true) {",
  '              const error = response?.error',
  '              throw new Error(error?.message !== undefined ? `${error.code}: ${error.message}` : \'The model catalog request failed.\')',
  '            }',
  '            return response.value',
  '          },',
  '          select(sessionId, selection) {',
  "            const remote = ctx.get('remote')",
  "            const sessions = ctx.get('sessions')",
  "            const address = typeof sessions?.subagentAddress === 'function' ? sessions.subagentAddress(sessionId) : undefined",
  '            if (address !== undefined) {',
  "              if (address.mode !== 'continuable' || typeof remote?.subagents?.selectModelByUser !== 'function') return Promise.resolve(undefined)",
  '              return remote.subagents.selectModelByUser({ childSessionId: sessionId, ...selection })',
  '            }',
  "            if (typeof remote?.session?.selectModel !== 'function') return Promise.resolve(undefined)",
  '            return remote.session.selectModel({ sessionId, ...selection })',
  '          },',
  '          setTeam(sessionId, enabled) {',
  "            const remote = ctx.get('remote')",
  "            if (typeof remote?.agentTeams?.setEnabled !== 'function') {",
  "              return Promise.resolve({ ok: false, error: { code: 'agent-team/unavailable', message: 'Agent teamwork is not available in this DSH build.' } })",
  '            }',
  '            return Promise.resolve().then(() => remote.agentTeams.setEnabled(sessionId, enabled)).then((response) => {',
  "              if (response === null || typeof response !== 'object' || response.ok !== true) return response",
  '              // DSH 0.4: the teamwork switch also remembers its value as the default for new root sessions.',
  "              // The shipped switch persists that through the configForms service; mirror it here (best effort).",
  "              let form",
  "              try { form = ctx.get('configForms')?.get?.('agent-team') } catch {}",
  "              if (form === undefined || form === null || typeof form.set !== 'function') return response",
  "              return Promise.resolve().then(() => form.set('defaultEnabled', enabled)).then((saved) => (saved === false ? { ...response, warning: 'agent-team/default-not-saved' } : response), () => ({ ...response, warning: 'agent-team/default-not-saved' }))",
  '            })',
  '          },',
  '          isSubagent(sessionId) {',
  "            const sessions = ctx.get('sessions')",
  "            return typeof sessions?.subagentAddress === 'function' && sessions.subagentAddress(sessionId) !== undefined",
  '          },',
  '          subscribeCatalog(listener) {',
  "            const remote = ctx.get('remote')",
  "            if (typeof remote?.$on !== 'function') return () => {}",
  '            const offs = []',
  "            for (const event of ['llm/models-updated', 'llm/adapters-updated', 'settings/document-updated']) {",
  "              try { const off = remote.$on(event, listener); if (typeof off === 'function') offs.push(off) } catch {}",
  '            }',
  '            return () => { for (const off of offs) { try { off() } catch {} } }',
  '          },',
  '          async readPrefs() {',
  "            const response = await fetch(PREFS_ROUTE, { credentials: 'same-origin', headers: { accept: 'application/json' } })",
  "            const body = await response.json().catch(() => null)",
  "            if (!response.ok || body === null || body.ok !== true) throw new Error(body?.error?.message ?? `HTTP ${response.status}`)",
  '            return body.prefs',
  '          },',
  '          async writePrefs(prefs) {',
  "            const response = await fetch(PREFS_ROUTE, { method: 'PUT', credentials: 'same-origin', headers: { 'content-type': 'application/json', accept: 'application/json' }, body: JSON.stringify({ prefs }) })",
  '            const body = await response.json().catch(() => null)',
  "            if (body !== null && typeof body === 'object') return body",
  "            return { ok: false, error: { code: 'bad-response', message: `HTTP ${response.status}` } }",
  '          },',
  '        }',
  '        const prefs = makePrefsSource(ports.readPrefs, ports.writePrefs)',
  '        const teamStore = makeTeamConfirmStore()',
  '        const Deck = makeDeck(ctx, ports, teamStore, prefs)',
  '        const TeamConfirm = makeTeamOverlay(ctx, ports, teamStore)',
  '        const Settings = makeSettings(ctx, ports, prefs)',
  '        const copy = () => (String(ctx.locale?.getLocale?.()?.active ?? \'\').toLowerCase().startsWith(\'zh\') ? core.COPY.zh : core.COPY.en)',
  '        ctx.slots.inject(\'conversation.input.model.options\', () => ctx.slots.register({',
  "          name: 'conversation.input.model.options',",
  "          id: 'reasoning-deck',",
  '          priority: -1,',
  '          order: 0,',
  "          label: () => copy().levelLabel,",
  '        }, Deck))',
  '        ctx.slots.inject(\'shell.overlay\', () => ctx.slots.register({',
  "          name: 'shell.overlay',",
  "          id: 'reasoning-slider.team-confirm',",
  '          order: 900,',
  '        }, TeamConfirm))',
  '        ctx.slots.inject(\'settings.section\', () => ctx.slots.register({',
  "          name: 'settings.section',",
  "          id: 'reasoning-slider',",
  '          order: 56,',
  "          label: () => copy().settingsTitle,",
  '        }, Settings))',
  '        ctx.effect(() => {',
  "          const style = document.createElement('style')",
  "          style.dataset.dshReasoningSlider = ''",
  '          style.textContent = STYLE',
  '          document.head.append(style)',
  '          return () => { style.remove() }',
  "        }, 'reasoning-slider: styles')",
  '      },',
  '    }',
  '  },',
  '})',
  '',
].join('\n')

export function buildClientSource() {
  const coreSource = readFileSync(join(root, 'core.js'), 'utf8')
  const viewSource = readFileSync(join(root, 'src/slider-view.js'), 'utf8')
  const core = inlineModule(coreSource)
  const view = inlineModule(viewSource)
  const header = [
    '/**',
    ' * Reasoning slider — browser half. GENERATED FILE: do not edit by hand.',
    ' * Edit core.js or src/slider-view.js, then run `node scripts/build-client.mjs`.',
    ' */',
    '',
    'window.__ModuleLoader__.load({',
    `  id: '${PACKAGE}',`,
    '  factory(require) {',
    "    const React = require('react')",
    "    const PREFS_ROUTE = '/reasoning-slider/api/prefs'",
    '    const core = (() => {',
  ].join('\n')
  const between = [
    '      return { ' + core.names.join(', ') + ' }',
    '    })()',
    '    const view = (() => {',
  ].join('\n')
  return [header, core.body.trimEnd(), between, view.body.trimEnd(), AFTER].join('\n')
}

const invokedDirectly = process.argv[1] !== undefined && fileURLToPath(import.meta.url) === process.argv[1]
if (invokedDirectly) {
  const target = join(root, 'client.js')
  const next = buildClientSource()
  const check = process.argv.includes('--check')
  let current = ''
  try { current = readFileSync(target, 'utf8') } catch {}
  if (check) {
    if (current !== next) {
      console.error('client.js is stale: run `node scripts/build-client.mjs`')
      process.exit(1)
    }
    console.log('client.js is up to date')
  } else if (current !== next) {
    writeFileSync(target, next, 'utf8')
    console.log('wrote client.js (' + next.length + ' bytes)')
  } else {
    console.log('client.js already up to date')
  }
}
