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
  `settings/document-updated` events. A model the catalog cannot resolve shows
  the unsupported state until the catalog refreshes.
- **Addressed (non-continuable) subagents** are read-only, as with the shipped
  picker; the slider reverts and saves nothing.

## Architecture

```
plugin/dsh-reasoning-slider/
  package.json            dsh.bundle.patch + dsh.client (immediately, inject conversation)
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

- `node --test` from the package directory: 46 tests covering `core.js`, the
  generated `client.js` driven through a stateful hooks runtime (drag preview,
  single save on release, release-without-change, pointer cancel, keyboard,
  rejection + retry, sync throw, unsupported/single-level/locked states,
  subagent routing, language switch, projection update, unmount), and build
  freshness / manifest checks.
- Real-host verification is recorded below once performed.

### Real host

_Pending: the first live run against a separate test profile._
