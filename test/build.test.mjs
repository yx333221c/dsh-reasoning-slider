import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { buildClientSource } from '../scripts/build-client.mjs'

test('the committed client.js is generated from the current sources', () => {
  const committed = readFileSync(new URL('../client.js', import.meta.url), 'utf8')
  assert.equal(committed, buildClientSource(), 'run `node scripts/build-client.mjs` after editing core.js or src/slider-view.js')
})

test('the bundle registers one module-loader factory and uses no bare imports', () => {
  const source = readFileSync(new URL('../client.js', import.meta.url), 'utf8')
  assert.match(source, /^window\.__ModuleLoader__\.load\(\{/m)
  assert.match(source, /id: '@yx333221c\/dsh-reasoning-slider'/)
  assert.doesNotMatch(source, /^\s*import\s/m, 'classic script: no static imports')
  assert.doesNotMatch(source, /\bexport\s+(function|const|let|class)\b/, 'classic script: no exports')
  assert.doesNotMatch(source, /@deepseek-ai\//, 'requires only the baseline React runtime')
  assert.match(source, /require\('react'\)/)
})

test('no machine paths or account names leak into runtime code', () => {
  for (const file of ['../index.js', '../core.js', '../client.js', '../src/slider-view.js', '../scripts/build-client.mjs']) {
    const text = readFileSync(new URL(file, import.meta.url), 'utf8')
    assert.doesNotMatch(text, /\b[A-Za-z]:\\/, `${file} contains a drive-letter path`)
    assert.doesNotMatch(text, /Administrator|J:\\DSH-workspace/i, `${file} names this machine`)
  }
})

test('the manifest declares both halves and an allowlisted file set', () => {
  const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))
  assert.equal(pkg.name, '@yx333221c/dsh-reasoning-slider')
  assert.equal(pkg.type, 'module')
  assert.equal(pkg.exports['.'], './index.js')
  assert.equal(pkg.exports['./client'], './client.js')
  assert.equal(pkg.exports['./icon'], './icon.svg')
  assert.equal(pkg.dsh.bundle.patch, './cordis.patch.yml')
  assert.equal(pkg.dsh.client.platform, 'web')
  assert.equal(pkg.dsh.client.immediately, true)
  for (const needed of ['index.js', 'client.js', 'core.js', 'cordis.patch.yml', 'locale/*.json', 'docs', 'icon.svg']) {
    assert.ok(pkg.files.includes(needed), `files lists ${needed}`)
  }
  assert.equal(pkg.engines.dsh, '^0.4.0-rc.2', 'declares the DSH 0.4 runtime this release is verified against')
  assert.equal(pkg.license, 'MIT')
})
