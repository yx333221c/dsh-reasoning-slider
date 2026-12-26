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
    '    const core = (() => {',
  ].join('\n')
  const between = [
    '      return { ' + core.names.join(', ') + ' }',
    '    })()',
    '    const view = (() => {',
  ].join('\n')
  const after = [
    '      return { createSliderPlugin }',
    '    })()',
    '    const { makeControl, STYLE } = view.createSliderPlugin(React, require, core)',
    '    const COPY = core.COPY',
    '    function copyFor(locale) { return String(locale ?? \'\').toLowerCase().startsWith(\'zh\') ? COPY.zh : COPY.en }',
    '    return {',
    "      inject: ['slots', 'locale', 'sessions', 'remote', 'remote.models', 'remote.session', 'remote.subagents'],",
    '      apply(ctx) {',
    '        const ports = {',
    '          async readCatalog() {',
    "            const remote = ctx.get('remote')",
    '            if (typeof remote?.models?.catalog !== \'function\') throw new Error(\'The model catalog is unavailable.\')',
    '            const response = await remote.models.catalog()',
    '            if (response === null || typeof response !== \'object\' || response.ok !== true) {',
    '              const error = response?.error',
    '              throw new Error(error?.message !== undefined ? `${error.code}: ${error.message}` : \'The model catalog request failed.\')',
    '            }',
    '            return response.value',
    '          },',
    '          select(sessionId, selection) {',
    "            const remote = ctx.get('remote')",
    "            const sessions = ctx.get('sessions')",
    '            const address = typeof sessions?.subagentAddress === \'function\' ? sessions.subagentAddress(sessionId) : undefined',
    '            if (address !== undefined) {',
    '              if (address.mode !== \'continuable\' || typeof remote?.subagents?.selectModelByUser !== \'function\') return Promise.resolve(undefined)',
    '              return remote.subagents.selectModelByUser({ childSessionId: sessionId, ...selection })',
    '            }',
    '            if (typeof remote?.session?.selectModel !== \'function\') return Promise.resolve(undefined)',
    '            return remote.session.selectModel({ sessionId, ...selection })',
    '          },',
    '          isSubagent(sessionId) {',
    "            const sessions = ctx.get('sessions')",
    "            return typeof sessions?.subagentAddress === 'function' && sessions.subagentAddress(sessionId) !== undefined",
    '          },',
    '          subscribeCatalog(listener) {',
    "            const remote = ctx.get('remote')",
    '            if (typeof remote?.$on !== \'function\') return () => {}',
    '            const offs = []',
    "            for (const event of ['llm/models-updated', 'llm/adapters-updated', 'settings/document-updated']) {",
    '              try { const off = remote.$on(event, listener); if (typeof off === \'function\') offs.push(off) } catch {}',
    '            }',
    '            return () => { for (const off of offs) { try { off() } catch {} } }',
    '          },',
    '        }',
    '        const Control = makeControl(ctx, ports)',
    '        ctx.slots.inject(\'conversation.input.right\', () => ctx.slots.register({',
    "          name: 'conversation.input.right',",
    "          id: 'reasoning-slider',",
    '          order: 7,',
    "          label: () => copyFor(ctx.locale?.getLocale?.()?.active).label,",
    '        }, Control))',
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
  return [header, core.body.trimEnd(), between, view.body.trimEnd(), after].join('\n')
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
