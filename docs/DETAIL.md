# Reasoning slider — how it works

A Codex-style reasoning deck inside the DSH model picker. It reads the selected
model's advertised thinking levels from DSH's own model catalog and writes the
chosen level through DSH's own model selection (`session.selectModel` or, for
continuable subagents, `subagents.selectModelByUser`). It does not patch
prompts, tools, settings, or replace the shipped model picker: the trigger chip
and the native model list are the shipped ones.

Version 0.2 replaces the 0.1 inline composer chip with a deck rendered inside
the model picker's root pane. The 0.1 behaviour is summarised at the end for
upgraders.

## What you see

Open the model picker (click the model chip at the bottom of the composer):

```
            推理等级                ← level header (top, centred)
           Extra high              ← accent violet, adapter's own name

       Fixture three level  ›      ← the shipped model row, restyled: centred
                                    (click → native searchable model list)

  ████████████████████████●∞      ← purple gradient pill, white round thumb
  ●━━━━━━━━━●━━━━━━━━━●            ← one dot per offered level, under the pill

  智能体团队协作              (◉)   ← direct switch (native-style)
```

- **Level header**: `推理等级` / `Reasoning level` above the current level's
  adapter name. While a save is in flight a small spinner appears before the
  name and the name stays readable.
- **Model name**: the shipped root-pane model row (`模型` label + value +
  chevron), restyled into a centred line. It is the same button: clicking it
  opens the shipped model pane with search, provider groups, check marks and
  keyboard handling untouched. While that pane is open our deck is not
  rendered and the menu is not marked, so nothing is restyled there.
- **Slider**: a pill track with a gradient fill that reaches the thumb centre.
  The thumb is a white circle; at the highest offered level it shows `∞`
  instead of a glyph. Stops are the **current model's advertised efforts**, in
  the adapter's order (or the known ladder `off → low → medium → high → xhigh →
  max` when the adapter lists them inverted). Adapter-invented ids and names
  are shown as-is.
- **Dots**: one per offered stop, in a lane directly under the pill so the
  thumb never hides the dot of the level it sits on. A dot is **filled**
  (accent violet, slightly enlarged with a soft halo) once the coloured fill
  has reached its position, and **unfilled** (neutral grey) before that. Both
  states are always visible; while dragging freely between stops the dots
  follow the fill edge, not the previewed stop, so no filled dot sits on the
  grey rail.
- **Teamwork row**: the label `智能体团队协作` / `Agent teamwork` and a real
  `role="switch"` button. No chevron, no detail pane.
- **Failure notice**: an inline alert inside the deck with the reason, a Retry
  button where retrying makes sense, and a dismiss button.

### Interaction

| Input | Behaviour |
|---|---|
| Press on the track | Thumb jumps to the pointer position (clamped to the inset track) and takes keyboard focus; the previewed level follows the nearest stop |
| Drag | Thumb centre stays under the pointer continuously (no snapping while dragging); the level name previews the nearest stop; nothing is sent |
| Release | Thumb snaps to the nearest stop; one `selectModel` is sent for it; releasing on the stop the interaction started from sends nothing |
| Pointer cancel | Preview reverts, nothing saved |
| `←` `→` `↑` `↓` | Move one stop; saves on each keypress |
| `Home` / `End` | Jump to the lowest / highest offered level |
| `PageUp` / `PageDown` | Jump a third of the track |
| Tab from trigger | Focus the centred model row |
| Tab / Shift+Tab in the deck | Model row → slider → switch → dismiss (reverse with Shift) |
| Arrow Up/Down from the model row or the switch | Move between model row, slider and switch; on the slider the arrows belong to the slider itself |

The slider is a real `role="slider"` with `aria-valuemin`, `aria-valuemax`,
`aria-valuenow`, `aria-valuetext` (localised), `aria-orientation="horizontal"`
and a localised label; the thumb is `aria-hidden`. Disabled while the composer
is locked, while a save is in flight, or when the model offers fewer than two
levels. The `title` attribute carries the hint (drag to adjust; thumb follows
freely and snaps on release; changes apply to the next model request; a running
step keeps its effort).

### Highest-level celebration

When the **highest stop is committed** (released on, or selected by keyboard)
and the Host accepts the change, the track plays a short animation for about
0.9 s:

- the thumb pulses outward with a violet halo ring,
- a light sheen sweeps across the gradient fill,
- seven small sparks drift upward from the fill.

Then the glow and sparks are removed; the thumb keeps its `∞` mark while it
rests at the top. The celebration is keyed on an accepted commit, not on the
thumb being at the top, so it does **not** play when the deck opens on a
session already at its top level, when a model's default is its top level,
when a drag merely passes through the top zone and is released lower, when a
save is refused or fails, or when a durable projection update arrives on its
own. Leaving the top clears any running celebration immediately. Under
`prefers-reduced-motion: reduce` the pulse, sheen and sparks are not animated
(no movement); state changes remain.

### Agent teamwork switch

The switch replaces the shipped `agent-team` summary row (which opened a
detail pane containing a switch). Behaviour mirrors the shipped pane:

- Turning **on**: saves immediately via `remote.agentTeams.setEnabled(sessionId,
  true)`; the switch flips optimistically and stays disabled until the call
  settles.
- Turning **off** when the session's `modelSelection` projection has a
  non-null `lastUsed` (a model was already recorded in this conversation):
  the picker is dismissed and the confirmation dialog opens first. Confirming
  calls `setEnabled(sessionId, false)`; cancelling changes nothing. The dialog
  uses the same title, description, warning and button wording as the shipped
  one, in English and Chinese.
- Turning **off** in a session with no recorded selection saves immediately.
- Failure: the switch returns to the durable projection value and the message
  is reported through the picker's `reportFailure` (toast) or, inside the
  dialog, shown inline with the buttons re-enabled for retry.
- Hidden for addressed and listed subagent sessions and when the Host exposes
  no `agentTeam` projection — the same conditions as the shipped option.
- The shipped `agent-team` command row, shared-task board and activity view are
  not touched; only the picker rows are replaced.

### States

- **Ready**: the model advertises at least two efforts. The thumb sits on the
  explicit effort from the session's `modelSelection` projection, else the
  adapter's `defaultEffort`, else the highest offered level.
- **Saving**: track disabled, small spinner before the level name, state
  `saving`. The optimistic thumb stays where it was dropped until the Host
  answers or the durable projection catches up.
- **Rejected / failed**: thumb reverts to the durable value; inline alert with
  a localised reason (session held elsewhere, level no longer offered,
  transport failure, generic) and Retry where applicable; raw diagnostics go
  to the browser console only.
- **Single level**: the track shows but is disabled; a live-region note says
  the model offers only one reasoning level. Nothing is ever saved.
- **Unsupported**: the model advertises no reasoning metadata (or the catalog
  load failed). A muted placeholder holds the slider slot.
- **Loading**: header shows the level in effect when known; track appears once
  the catalog is ready.
- **No session**: the deck renders nothing.

### Persistence

Nothing is stored by the plugin. The choice is written through DSH's model
selection, which records a `model/selection` session event and updates the
default model in the background exactly as the built-in picker does. The deck
is therefore durable across reloads and shared with the model picker trigger.
Teamwork is written through the Host's own `team/mode` event.

## Architecture

```
plugin/dsh-reasoning-slider/
  package.json            dsh.bundle.patch + dsh.client (immediately; inject conversation + api-remotes)
  cordis.patch.yml        inserts one row: id reasoning-slider
  index.js                Host half: empty apply(); exists so the bundle is a real Loader row
  core.js                 pure logic: effort sorting, ladder projection, pointer/keyboard maths, copy
  src/slider-view.js      React factories: the deck, the teamwork overlay, stylesheet (no loader)
  scripts/build-client.mjs  inlines core.js + src/slider-view.js into the browser artifact
  client.js               GENERATED browser bundle (window.__ModuleLoader__.load)
  locale/{en,zh}.json     plugin-page metadata, identical key sets
  icon.svg                original slider mark
  docs/DETAIL.md          this file
  test/*.test.mjs         node --test: pure logic, real client bundle via a hooks runtime, build freshness
  test-support/harness.mjs  tiny stateful hooks runtime used by the client tests (not a test file)
```

### Why a generated `client.js`

DSH serves a plugin's `./client` export as a classic script that calls
`window.__ModuleLoader__.load({ id, factory })`; the factory cannot `import`
sibling files. To keep the pure logic testable in Node and the view readable
in one file, the readable sources live in `core.js` and `src/slider-view.js`,
and `scripts/build-client.mjs` inlines them into `client.js`. The committed
`client.js` is the artifact DSH loads; no build runs on install. After editing
either source, run `node scripts/build-client.mjs`; `test/build.test.mjs` fails
when the artifact is stale.

### How the deck attaches to the shipped picker

The shipped `ModelSelect` (in `dsh-client-ui-model-selection`) renders its
popup as a portal into `document.body`:

```
<div data-model-menu role="menu" class="_9r0rkG_menu _9r0rkG_settingsMenu">   ← MenuSurface
  <div class="_4xPJAW_material"></div>
  <button role="menuitem"> 模型 + value + chevron        ← opens the model pane
  <button role="menuitem"> 推理等级 + value + chevron     ← only when the model has reasoning metadata
  renderSlot('conversation.input.model.options', { locked, dismiss, reportFailure, openPane, ...standardProps })
</div>
```

- `conversation.input.model.options` is a **list** slot. Entries are ordered by
  `(priority, order)` and the first entry per `id` is rendered. The deck is
  registered there with `id: 'reasoning-deck'`, `priority: -1`, `order: 0`, so
  it renders before the shipped `agent-team` entry. `priority: -1` is
  deliberately used rather than replacing the shipped id: the built-in entry
  stays registered (and the plugin manager can still disable us cleanly), while
  our stylesheet hides its summary row in the root pane.
- The deck's root element is `div.dsh-rs-deck` with `display: contents`, so its
  children become flex items of the menu surface. Its layout effect finds the
  enclosing `[data-model-menu]`, sets `data-dsh-rs-panel="root"` on it and
  removes both the attribute and the capture-phase keydown listener on
  unmount. The attribute exists only while the root pane is mounted; the
  native model pane and detail panes are never marked or restyled.
- CSS, scoped to `[data-model-menu][data-dsh-rs-panel="root"]`:
  - widens the surface to `min(320px, 100vw - 24px)` with `14px 16px 12px`
    padding and column layout;
  - orders the deck's children: level header, model row, slider block, team
    row, notice, live region;
  - hides the native reasoning row (`> button[role="menuitem"]:not(:has(
    [data-provider-id]))`) — this is how the slider replaces the native effort
    selector — and hides `[data-model-menu-pane="agent-team"]`;
  - restyles the model row (`:has([data-provider-id])`) into a centred button
    with a chevron, hiding the native `模型` label.
- Keyboard: the shipped root handler focuses only `button[role="menuitem"]`
  etc., so the slider (`div[role=slider]`) and the switch are reached through
  our own capture-phase listener on the menu surface while the root pane is
  marked. Arrow Up/Down walk model row → slider → switch and wrap; arrows on
  the slider are left to the slider; Tab from the slider goes to the switch,
  Shift+Tab to the model row; Tab from the switch calls `dismiss()` (the
  picker closes and returns focus to the trigger); Shift+Tab from the switch
  goes back to the slider. Escape, Tab from the trigger, and all keys in the
  model pane stay with the shipped handler.
- The confirmation dialog is registered in `shell.overlay` (`id:
  'reasoning-slider.team-confirm'`, `order: 900`) and portaled into
  `document.body` with `react-dom`'s `createPortal` (available in the page
  module table). A small external store (`makeTeamConfirmStore`) carries the
  pending `{ sessionId }`; the dialog is a native `alertdialog` with
  `aria-modal`, labelled title/description, autofocus on Cancel, Escape to
  cancel, backdrop click to cancel, and a saving/failed state.

### Host seams used

- `ctx.remote.models.catalog()` → `{ ok, value: { groups, failures, default } }`
  — the same catalog the shipped picker reads. Each model may carry
  `reasoning: { efforts: [{ id, name, description? }], defaultEffort? }`.
- `ctx.remote.session.selectModel({ sessionId, provider, model, reasoningEffort })`
  → `{ ok: true, value: { selected } }` or `{ ok: false, error: { code, message } }`.
- `ctx.remote.subagents.selectModelByUser({ childSessionId, provider, model, reasoningEffort })`
  for local continuable subagents.
- `ctx.remote.agentTeams.setEnabled(sessionId, enabled)` → `{ ok: true, … }` or
  `{ ok: false, error: { code, message } }`.
- `props.useProjection('modelSelection')` gives `{ lastUsed, next }`; the deck
  reads `next ?? lastUsed`. `props.useProjection('agentTeam')` gives
  `{ enabled, … }`.
- `props.sessionId`, `props.locked`, `props.dismiss`, `props.reportFailure`,
  `props.useSession`, `props.useSessions` come from the slot's standard and
  owner props.
- `ctx.locale.getLocale()/subscribe()` for live language switching.
- `ctx.slots.inject('conversation.input.model.options', …)` and
  `ctx.slots.inject('shell.overlay', …)` as described above.

Nothing else is touched: no tools are registered, no routes are added, no
files are written, and disabling the plugin removes both slot entries, the
stylesheet and the store subscriptions.

### Theme tokens

Panel surfaces and text use alias tokens (`--dsw-alias-bg-*`, `label-*`,
`border-*`, `interactive-bg-hover`, `state-error-primary`,
`state-business-primary`, `focus-ring-color`, `shadow-lv1`, `radius-*`,
`elevation-prominent`), so light and dark palettes switch automatically. The
reference's purple pill has no alias token; the fill uses the theme's static
palette tokens: `--dsw-static-violet-600` at the filled end deepening via
`color-mix` toward the darkest neutral for the right end, with
`--dsw-alias-label-on-color` for the sheen/sparks and the white
`--dsw-static-neutral-bluish-00` thumb face with `--dsw-static-neutral-bluish-1000`
ink, so the thumb reads in both palettes. Every colour in the stylesheet is a
token reference with a literal only as a `var()` fallback; a test enforces that.

## Verification

- `node --test` from the package directory: 48 tests. `core.js` pure logic;
  build freshness and manifest; and the generated `client.js` driven through
  the stateful hooks runtime in `test-support/harness.mjs` (registration seats
  and priorities, stylesheet token rules, header/slider/dots, root-pane
  marking and cleanup, unsupported and single-level states, catalog-default
  fallback, free drag with continuous thumb fraction and fill-driven dots,
  no save during drag, release-on-start saves nothing, one save on release,
  snap to top on release and celebration only after acceptance and only for
  900 ms, refusal/failure revert with notice and Retry, transport failure,
  undefined selection for listed subagents, stale-catalog refresh after a
  refusal, optimistic preview hand-over to the durable projection, keyboard
  stepping and celebration clearing when leaving the top, disabled input,
  live language switch, teamwork on/off/confirm/cancel/failure/dialog-Escape,
  subagent hiding, root-pane keyboard focus order, unmount safety).
- Real-host verification is recorded below.

### Real host (v0.2)

Verified against DSH `0.3.0-rc.2` on Windows using the bundled `dsh web` host
against a throwaway `DSH_HOME` with a scratch profile (the desktop profile was
not edited by hand). A disposable in-process LLM adapter named `fixture` was
added to that scratch profile only. It advertises four synthetic models —
three levels (`low` Light, `high` High, `xhigh` Extra high; default `high`),
five levels (`low` … `max`; default `medium`), one level (`high` only) and one
without reasoning metadata — and echoes the `reasoningEffort` each stream call
receives. The page was driven with real Chrome DevTools mouse and keyboard
events in headless Chrome 159 against the scratch host; the plugin under test
was the linked package directory, not a copy.

| Claim | How it was checked |
|---|---|
| The deck renders inside the shipped picker | After reload the composer shows only the native chip (`Fixture three level · High`); no inline slider remains. Opening the picker gives `role="menu"` marked `data-dsh-rs-panel="root"`, 320×221 px, text order `Fixture three level | 推理等级 | High | 智能体团队协作`; the native reasoning row and the shipped `agent-team` summary are hidden (`display:none`), while the shipped model row is visible and centred. Screenshots in dark and light palettes |
| Model name is centred; the list is unchanged | The centred model row is the shipped button containing `[data-provider-id]`; a real click opens `role="group"` with the search box focused and the native groups/options (`DeepSeek 账号`, `DeepSeek API`, `Fixture` …) with check marks. While it is open the menu carries no `data-dsh-rs-panel`, the deck and slider are absent, and the list's own keys handle search/selection |
| Slider replaces the native effort row | The hidden native row's `推理等级 High` never appears; the header shows `推理等级` + level name. Arrows/Tab skip the hidden rows: real keys walked trigger → model row → slider; End on the slider reached `Extra high`, the chip changed to `推理等级 Extra high`, and the session's next request used it |
| Free drag, snap on release, one save | Real mouse drag on the three-level model (track x=717, w=288, inset 14): pressed at High (fraction 0.5), moved to 0.68 → `data-dsh-rs-fraction=0.68`, thumb centre 1039 px (= 717+14+260×0.68) while the header still previewed `High` and the chip still read `High`; moved to 0.8/0.9 → preview `Extra high`, thumb at the pointer (not on the stop), no save; released at 0.7 → thumb snapped back to fraction 0.5, chip `High`, no burst. A second drag released at 0.2 snapped to fraction 0 and saved `Light` once (chip updated). Another run from the top down to 0.70 snapped to `High` without celebration; from `Light` up to 0.9 released to `Extra high` |
| Dots are visible filled and unfilled | Computed colours on the dark palette: filled dots `rgb(167,139,250)` (violet-400), unfilled `rgb(173,178,184)` (neutral-bluish-400), each 7×7 px (6×6 after the lane change), radius 50%, laid out in a lane below the pill so none is covered by the thumb. At Medium on the five-level model: first two filled, last three unfilled; mid-drag at 0.68 the third dot was still unfilled because the fill edge had not reached it; at the top all five filled. Light palette: filled `rgb(124,58,237)`, unfilled `rgb(173,178,184)` |
| Five-level model | Selected `Fixture five level` through the native model list: deck shows five dots at x = 731, 796, 861, 926, 991, `aria-valuemax=4`, catalog default `Medium` (not explicit, fraction 0.25). Drag from Medium to 0.93 previewed `Max` with the thumb at the pointer; release snapped to fraction 1, saved `Max`, chip read `推理等级 Max` |
| Brief highest-level celebration | On release at the top the track gained `is-burst`/`data-dsh-rs-burst="true"`, seven sparks appeared, the `∞` thumb glyph showed, and a screenshot captured the violet halo and sheen. About 1.1 s later the burst attribute and sparks were gone while `∞` remained. No burst on open (even with `xhigh` explicit), none during the drag at 0.9, none when released at 0.7, none on keyboard `Home` (low), burst on keyboard `End`/`ArrowRight` to the top |
| Keyboard and dismissal | Real keys: Escape closes the picker and returns focus to the trigger; reopening puts focus on the trigger; Tab focuses the model row; ArrowDown focuses the slider; ArrowLeft → `Light` and chip `Light`; ArrowRight → `High`; Home → `Light`; End → `Extra high` with burst; Tab from the slider focuses the switch; Tab from the switch dismisses the picker. `prefers-reduced-motion` handling is in the stylesheet (not exercised by an OS setting in the scratch run) |
| Teamwork is a direct switch | Real clicks: clicking the switch at rest flipped it to `aria-checked=true` immediately and stayed `true` after the Host call (enabled); with a recorded selection, clicking it again dismissed the picker and opened `role="alertdialog"` in `document.body` with title `确认关闭智能体团队协作？`, the two explanatory paragraphs and buttons 取消 (focused) / 确认关闭. Cancel left the dialog closed and teamwork still `true` on reopening. Confirming sent `setEnabled(sessionId,false)`, closed the dialog; after reload the Host's persisted value was `false` and the switch showed off |
| Unsupported and single-level models | `Fixture plain`: state `unsupported`, header `—`, muted placeholder `当前模型没有提供可调的思考档位。`, switch still present. `Fixture single level`: one dot, track `aria-disabled=true`, `aria-valuemax=0`, live region `当前模型只提供一个思考档位。` |
| The choice reaches the model request | The fixture stream log recorded `{"model":"three-level","reasoningEffort":"xhigh","purpose":null}` for the prompt sent after choosing Extra high, and the transcript reply echoed `reasoningEffort=xhigh` |
| Light and dark palettes | Emulated `prefers-color-scheme: light` (body `rgb(255,255,255)`, material `rgba(252,253,254,0.7)`, label `rgb(97,102,107)`, accent `rgb(124,58,237)`, thumb white with dark ink) and restored dark (`rgb(21,21,23)` body, label `rgb(207,211,214)`, accent `rgb(167,139,250)`); screenshots captured in both |

Observed during the live run and fixed before release:

- The shipped DSH `0.3.0-rc.2` CSS sets `corner-shape: superellipse(...)` on
  rounded elements by default; without an explicit `corner-shape: round` the
  circular thumb and dots rendered as squircles. They now declare it.
- The deck's children sit behind slot wrappers with `display: contents`, so
  the initial child-combinator selectors (`> .dsh-rs-level`) did not match;
  the rules now use descendant selectors under the marked root pane.
- The celebration first fired when the thumb entered the top zone during a
  drag. It now fires only on an accepted commit of the highest stop, and is
  cleared when leaving the top.
- The level header briefly showed only a spinner while saving (it looked
  empty); the new level's name now stays visible with the spinner before it.
- The pointer-to-fraction inset (16 px) did not match the thumb radius
  (14 px), so the thumb centre lagged the pointer by up to 2 px at the ends;
  both use 14 px now.
- Dots were first drawn on the pill itself, where the thumb covered the dot of
  the current level; they moved to a dedicated lane under the pill so every
  stop is always visible.
- The teamwork switch briefly did not flip until the projection arrived; it
  is now optimistic and reverts on failure.

Not verified in a live host: a real provider account (the fixture adapter
stands in for one), touch dragging on a physical device (pointer events are
the same code path as mouse drags), and the dialog's failure path in the
browser (covered by the unit tests only). The confirmation dialog's wording is
the plugin's own copy, matching the shipped Chinese and English strings.

### Installed desktop confirmation

Version `0.1.0` was the first package installed into the running DSH Desktop
profile through the plugin manager (`install_bundle`); the live window then
exposed the inline composer chip `Slider "思考强度"` beside the model seat.

For `0.2.0` the same manager route was used: the installed bundle was removed
and `@yx333221c/dsh-reasoning-slider@0.2.0` (resolved from npm; registry
shasum `c49eebe4822c11eca9a8f46f8b0c70ef52a3e88a`, the tarball built from the
release commit) was installed again. The installed `package.json` reports
`0.2.0` and the installed `client.js` carries `id: 'reasoning-deck'`. The
running desktop window (DSH `0.3.0-rc.2`, real DeepSeek provider model, no
profile file edited by hand) then exposed through the Windows accessibility
tree:

- the composer no longer contains any `Slider` from the plugin — the 0.1
  inline chip is gone; the model seat still reads
  `选择模型，当前 DeepSeek-V4.1-Flash-1214 · x0.12→x0.06，推理等级 Extra High`;
- expanding the model seat opens `Menu "模型与推理等级"` whose contents are:
  - `MenuItem "DeepSeek-V4.1-Flash-1214 · x0.12→x0.06"` — the shipped model
    row, now the centred model name;
  - `Slider "思考强度" = "Extra High 思考强度"` with helpText
    `拖动调整模型的思考强度：拖动时滑块自由跟手，松开后吸附到最近的档位。修改将在下一次模型请求时生效；正在进行的步骤仍使用开始时的强度。`
    — the v0.2 slider in the picker, reporting the same `Extra High` as the
    seat;
  - `Button "智能体团队协作"` with the Toggle pattern (the inline switch).
- the native `推理等级` row and the old `智能体团队协作 关闭 ›` summary row are
  absent from the tree; Escape closed the picker and returned focus to the
  seat.

That session was mid-turn, so no value was changed in the real desktop
window; value changes, the teamwork confirmation flow and the celebration were
exercised on the scratch host described above, not on the user's account.

## History: 0.1 inline composer chip

Version 0.1 registered `conversation.input.right` id `reasoning-slider`
(order 7): a compact chip (`思考 ━━━●── High`) before the model seat with its
own tooltip, inline failure notice, Retry and catalog refresh. It used the
same catalog, projection and selection seams described above. The shipped
model picker was untouched. Version 0.2 removes that registration; the pure
logic in `core.js` (sorting, ladder, pointer/keyboard maths, selection
validation) is unchanged apart from new copy keys.
