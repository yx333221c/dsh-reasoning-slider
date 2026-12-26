# Reasoning slider — how it works

A Codex-style reasoning effort slider in the DSH composer. It reads the
selected model's advertised thinking levels from DSH's own model catalog and
writes the chosen level through DSH's own model selection (`session.selectModel`
or, for continuable subagents, `subagents.selectModelByUser`). It does not
patch prompts, tools, settings, or the shipped model picker.

## What you see

A compact control in the composer tool row, immediately before the model seat:

```
思考  ━━━●──  High
```

- Label: `思考` / `Reasoning`.
- Track: one stop per effort the **current model actually advertises**, in the
  adapter's order (or the known ladder `off → low → medium → high → xhigh → max`
  when the adapter lists them inverted). Ticks fill up to the thumb.
- Value caption: the adapter's own name for the level (`High`, `Extra high`, …).
  While a save is in flight it reads `正在应用…` / `Applying…`.
- A hover/focus tooltip explains when a change takes effect.

### Interaction

| Input | Behaviour |
|---|---|
| Press / drag on the track | Live preview of the nearest stop; nothing is sent while dragging |
| Release | One `selectModel` for the stop under the pointer; releasing on the stop the drag started from sends nothing |
| `←` `→` `↑` `↓` | Move one stop; saves on each keypress |
| `Home` / `End` | Jump to the lowest / highest offered level |
| `PageUp` / `PageDown` | Jump a third of the track |
| Pointer cancel | Preview reverts, nothing saved |

The control is a real `role="slider"` with `aria-valuemin`, `aria-valuemax`,
`aria-valuenow`, `aria-valuetext` (localised) and an accessible label; it is
keyboard reachable with Tab. Disabled while the composer is locked, while a
save is in flight, or when the model offers fewer than two levels.

### States

- **Ready**: the model advertises at least two efforts. The thumb sits on the
  explicit effort from the session's `modelSelection` projection, else the
  adapter's `defaultEffort`, else the highest offered level.
- **Saving**: the track is disabled, the caption says `Applying…`, a small
  spinner sits at the edge of the control.
- **Rejected**: the thumb reverts to the durable value and an inline alert
  appears above the control with the reason and a **Retry** button. A
  `session/writer-held` failure explains that another DSH instance holds the
  session.
- **Single level**: the track shows but is disabled; the tooltip says the model
  offers only one reasoning level. Nothing is ever saved.
- **Unsupported**: the model advertises no reasoning metadata (or the catalog
  load failed). A muted placeholder with a tooltip holds the row.
- **No session yet**: nothing renders.

### Persistence

Nothing is stored by the plugin. The choice is written through DSH's model
selection, which records a `model/selection` session event and updates the
default model in the background exactly as the built-in picker does. The
slider is therefore durable across reloads and shared with the model picker.

### Limits

- **No arbitrary levels.** Only effort ids the selected model advertises are
  offered; an effort that is not in the catalog is never sent.
- **No token budgets.** DSH exposes categorical effort ids, not numeric
  reasoning budgets; the slider adjusts the former.
- **Running steps are untouched.** The Host snapshots the selection at step
  preparation; a change applies to the next model request, and a running step
  keeps the effort it started with (this is DSH's own semantics, shown in the
  tooltip).
- **No `off` hiding.** Unlike the shipped picker, the slider does not hide the
  `off` level for DeepSeek providers; it offers every advertised level.
- **Catalog lag.** The slider reads the catalog once per page and refreshes it
  on `llm/models-updated`, `llm/adapters-updated` and
  `settings/document-updated` events, and again after the Host rejects an
  effort as unsupported. A model the catalog cannot resolve shows the
  unsupported state until the catalog refreshes.
- **Addressed (non-continuable) subagents** are read-only, as with the shipped
  picker; the slider reverts and saves nothing.

## Architecture

```
plugin/dsh-reasoning-slider/
  package.json            dsh.bundle.patch + dsh.client (immediately; inject conversation + api-remotes)
  cordis.patch.yml        inserts one row: id reasoning-slider
  index.js                Host half: empty apply(); exists so the bundle is a real Loader row
  core.js                 pure logic: effort sorting, ladder projection, pointer/keyboard maths, copy
  src/slider-view.js      React control factory (no loader; testable with a fake React)
  scripts/build-client.mjs  inlines core.js + src/slider-view.js into the browser artifact
  client.js               GENERATED browser bundle (window.__ModuleLoader__.load)
  locale/{en,zh}.json     plugin-page metadata, identical key sets
  icon.svg                original slider mark
  docs/DETAIL.md          this file
  test/*.test.mjs         node --test: pure logic, real client bundle via a hooks runtime, build freshness
```

### Why a generated `client.js`

DSH serves a plugin's `./client` export as a classic script that calls
`window.__ModuleLoader__.load({ id, factory })`; the factory cannot `import`
sibling files. To keep the pure logic testable in Node and the control readable
in one file, the readable sources live in `core.js` and `src/slider-view.js`,
and `scripts/build-client.mjs` inlines them into `client.js`. The committed
`client.js` is the artifact DSH loads; no build runs on install. After editing
either source, run `node scripts/build-client.mjs`; `test/build.test.mjs` fails
when the artifact is stale.

### Host seam used

- `ctx.remote.models.catalog()` → `{ ok, value: { groups, failures, default } }`
  — the same catalog the shipped picker reads. Each model may carry
  `reasoning: { efforts: [{ id, name, description? }], defaultEffort? }`.
- `ctx.remote.session.selectModel({ sessionId, provider, model, reasoningEffort })`
  → `{ ok: true, value: { selected } }` or `{ ok: false, error: { code, message } }`.
- `ctx.remote.subagents.selectModelByUser({ childSessionId, provider, model, reasoningEffort })`
  for local continuable subagents.
- `props.useProjection('modelSelection', selector)` gives the wire view
  `{ lastUsed, next }`; the slider reads `next ?? lastUsed`.
- `props.sessionId`, `props.locked` come from the slot's standard props.
- `ctx.locale.getLocale()/subscribe()` for live language switching.
- `ctx.slots.inject('conversation.input.right', () => ctx.slots.register(...))`
  with `id: 'reasoning-slider'`, `order: 7` (after the existing chips at 4–6,
  before the model seat).

Nothing else is touched: no tools are registered, no routes are added, no
files are written, and disabling the plugin removes the slot entry, its
stylesheet and its store subscriptions.

## Verification

- `node --test` from the package directory: 57 tests covering `core.js`, the
  generated `client.js` driven through a stateful hooks runtime (drag preview,
  single save on release, release-without-change, pointer cancel, keyboard,
  rejection + retry + catalog refresh, sync throw, stale notice cleared by a
  later success, Retry re-sending the failed level, pending caption layout,
  unsupported/single-level/locked states, subagent routing, language switch,
  projection update, stale save after a model switch, catalog-default
  fallback, unmount), and build freshness / manifest checks.
- Real-host verification is recorded below.

### Real host

Verified against DSH `0.3.0-rc.2` on Windows (the bundled `dsh web` host, run
against a throwaway `DSH_HOME` with a scratch profile; the desktop profile was
not touched during verification). Because the scratch profile has no provider
credentials, a disposable in-process LLM adapter named `fixture` was added to
that scratch profile only. It advertises four synthetic models — three levels
(`low`, `high`, `xhigh`; default `high`), five levels (`low` … `max`; default
`medium`), one level (`high` only) and one without reasoning metadata — and
echoes the `reasoningEffort` each stream call receives. The page was driven
with real Chrome DevTools mouse and keyboard events in a headless Chrome 159
against the scratch host; the plugin under test was the linked package
directory, not a copy.

| Claim | How it was checked |
|---|---|
| The control renders in the composer tool row | Headless Chrome against the scratch host: the slider root sits between the permission chip and the model seat at the same 28 px height / 13 px type / 8 px radius as the host chips; screenshots in dark and light palettes |
| The ladder follows the selected model | Selecting the fixture models through the built-in model picker: three-level model → 3 ticks, `aria-valuemax=2`, value `High` (adapter default) and not explicit; five-level model → 5 ticks, `aria-valuemax=4`, value `Medium`; single-level model → 1 tick, track disabled, tooltip says only one level is offered; plain model → no track, muted placeholder |
| Drag previews and commits once on release | Real mouse drag from the thumb to the left end: during the drag the caption read `Light` while the model seat still read `High`; after release the model seat read `Light` and the session log gained one `model/selection` event with `reasoningEffort: "low"` |
| The shipped model picker stays in sync | After each slider commit the built-in model seat's effort caption changed to the same level (`Light`, then `Extra high`) |
| The choice reaches the model request | A prompt sent after the drag produced `[rs-fixture-llm] stream {"model":"three-level","reasoningEffort":"xhigh"}` in the Host log and the reply `Fixture reply: reasoningEffort=xhigh` in the transcript |
| Keyboard works | Real `Home`, `ArrowRight`, `End`, `ArrowRight` key events on the focused slider moved the value `Extra high → Light → High → Extra high`, the seat caption followed each time, and the extra `ArrowRight` at the top sent no duplicate request |
| The choice persists across reload | After a page reload the slider and the model seat both showed `Extra high`, and the scratch profile's `cordis.patch.yml` carried the saved default (`provider: fixture`, `model: three-level`, `reasoningEffort: low` at that point) |
| Language switches live | Through the host's own Settings dialog: 中文 → English changed the label to `Reasoning`, `aria-label` to `Reasoning effort`, `aria-valuetext` to `High reasoning effort`, and the tooltip to English without a reload; switching back restored Chinese. The control stayed mounted throughout |
| A Host rejection reverts and offers Retry | The fixture withdrew `xhigh` for one exact-model lookup: the slider reverted to `Light`, showed the Host's message (`does not support reasoning effort "xhigh"`) with 重试 and ×, and no tooltip overlapped the notice. The failure triggered a catalog refresh; Retry then succeeded (`Extra high`) |
| A session with no recorded selection uses the catalog default | After restarting the scratch host, a fresh session showed the catalog default selection's saved effort (`Light`) as not explicit; a subagent session never uses that fallback |
| Light/dark and narrow viewport | Emulated `prefers-color-scheme: light` and dark; computed colours came from the theme tokens (`--dsw-alias-brand-primary` is `rgb(15,17,21)` in light and near-white in dark). At 390 px the track shrinks to 76 px, the label is hidden, and there is no horizontal overflow |

Observed during the live run and fixed in the plugin before release:

- `ctx.remote.models` read without a matching Cordis `inject` threw
  `cannot get property "remote.models" without inject`; the client now
  injects `sessions`, `remote`, `remote.models`, `remote.session` and
  `remote.subagents`, and the package's `dsh.client.inject` names
  `@deepseek-ai/dsh-api-remotes`.
- A fresh session with no `modelSelection` projection showed the unsupported
  placeholder; the slider now falls back to the catalog's `default` selection
  for ordinary sessions (never for subagents).
- An accepted save whose projection update had not yet arrived could be
  re-sent when the thumb was pressed again; commit now compares against the
  value the interaction started from.
- A save that settled after the model or session changed could show its
  failure against the new model; such results are now ignored.
- The hint tooltip and a failure notice occupied the same spot above the
  control; the tooltip is suppressed while a notice is shown.

Not verified in a live host: a real provider account (the fixture adapter
stands in for one) and mobile touch dragging (pointer events are the same code
path as mouse drags).

### Installed desktop confirmation

The published package was installed into a running DSH Desktop profile through
the plugin manager (`install_bundle`, resolved from npm as version `0.1.0`).
The live desktop window then exposed, through the Windows accessibility tree,
the registered control inside the composer of a real session with a real
provider model:

- `Slider "思考强度" = "Extra High 思考强度"`, followed by the hint
  `拖动调整模型的思考强度。修改将在下一次模型请求时生效；正在进行的步骤仍使用开始时的强度。`
- Immediately beside it the host's own model seat read
  `选择模型，当前 DeepSeek-V4.1-Flash-1214 · x0.12→x0.06，推理等级 Extra High`,
  so the slider's value and the shipped picker agreed in the running app.

That session was mid-turn, so no value was changed there; the desktop
confirmation covers mounting, the model's advertised ladder, the localized
label and hint, and agreement with the built-in seat. Changing values was
exercised on the scratch host described above, not on the user's account.

### What the independent UX review changed

A separate review of the first build (screenshots plus live checks on the
scratch host) found real defects. Fixed and re-verified in the scratch host:

| Finding | Fix |
|---|---|
| The failure notice was anchored to the chip's right edge and ran off the left of a 390 px phone screen, cutting off the opening sentence | The notice is now measured and placed in fixed viewport coordinates, clamped to `12 px` from both sides and limited to the viewport width; below the control when there is no room above. At 390 px it measured `x=12 … right=372` inside the 390 px viewport, no horizontal overflow |
| A successful save after an earlier failure left the stale red notice up (with the tooltip still suppressed) | Every new save clears the previous notice, and a successful result clears both notice and tooltip suppression |
| The `Applying…` caption was wider than the stop names, so the right-anchored chip, track and thumb jumped while saving; the absolutely placed spinner overlapped the last glyph | The value column reserves one width for every stop name and the pending text; the spinner is an in-flow element before the pending text. Measured: the chip and track stayed at the same x through saving, and the spinner sat fully left of the caption |
| Raw mixed-language Host diagnostics (`provider "…" does not support reasoning effort "…"`, `client api: … Failed to fetch`) leaked into the notice | Short localized messages for the known cases (session held elsewhere, level no longer offered, transport failure, generic); the raw detail goes to the browser console only |
| Retry re-used whatever the thumb showed at click time as its baseline | The failed attempt's starting stop is remembered with the failure and Retry asks for the level that failed; a later success clears the notice |
| The tooltip only stated timing, and the single-level tooltip was two sentences | The hint now says what the control does (`Drag to adjust how hard the model thinks…` / `拖动调整模型的思考强度…`); the single-level state has one sentence and its own live-region text |
| Clicking or dragging the track did not focus it, so arrow keys needed a Tab first | Pointer-down focuses the track without scrolling; verified `document.activeElement` is the slider after a real mouse press |
| Track height 20 px was a small touch target | The track is 28 px high; the visual rail is unchanged |
| Drag preview shifted the chip when the stop name changed width (`Light` → `Extra high`) | The reserved value column absorbs the difference; measured `controlX`, `trackX` and `valueW` constant across previews |
| README said "no build step" next to a maintainer build script | README now says no build step at install time and points to this document for the maintainer rebuild |
