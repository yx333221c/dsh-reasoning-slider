# Reasoning slider — how it works

A Codex-style reasoning deck inside the DSH model picker. It reads the selected
model's advertised thinking levels from DSH's own model catalog and writes the
chosen level through DSH's own model selection (`session.selectModel` or, for
continuable subagents, `subagents.selectModelByUser`). It does not patch
prompts, tools or settings, and it does not replace the shipped model picker:
the trigger chip and the native model list are the shipped ones.

Version 0.3 refines the v0.2 deck: a slimmer pill with fully rounded ends and a
smaller plain white thumb (no `∞` glyph), level dots inside the pill, a
strength-driven gradient colour that the user can customize on a new settings
page, a switchable continuous particle field over the crossed part (which
replaces the dots there), and a short hover hint on the teamwork switch that is
drawn over the model name. The one-shot top-level celebration is removed. The
0.1 and 0.2 behaviour is summarised at the end for upgraders.

## What you see

Open the model picker (click the model chip at the bottom of the composer):

```
            推理等级                 ← level header (top, centred, strength colour)
            Extra high               ← adapter's own name

        Fixture three level  ›       ← the shipped model row, restyled: centred
                                     (click → native searchable model list)

   ╭───────────────────────────╮     ← slim pill, 22 px high, fully rounded ends
   │●· ✦ ·  · ✦ ·  · ✦ ·  · ✦ · ○│   ← particles over the crossed part (default);
   ╰───────────────────────────╯      dots ahead of the fill stay inside the pill

   智能体团队协作              (◉)     ← direct switch; hovering replaces the
                                        model name above with a short hint
```

- **Level header**: `推理等级` / `Reasoning level` above the current level's
  adapter name. The name is tinted with the strength colour (see *Colour*).
  While a save is in flight a small spinner appears before the name and the
  name stays readable. While the catalog is still loading, the level in effect
  is named when known.
- **Model name**: the shipped root-pane model row (`模型` label + value +
  chevron), restyled into a centred line. It is the same button: clicking it
  opens the shipped model pane with search, provider groups, check marks and
  keyboard handling untouched. While that pane is open our deck is not
  rendered and the menu is not marked, so nothing is restyled there.
- **Slider**: a pill track 22 px high (`--dsh-rs-pill-h`), centred vertically in
  a 36 px hit area, with `border-radius: 999px` and an explicit
  `corner-shape: round` (DSH sets a global superellipse corner shape on
  `:root`; without the override the ends would be squircle-shaped). The thumb
  is a plain 26 px white circle (`corner-shape: round`), 13 px radius. It
  carries **no glyph**: v0.2's `∞` at the top stop was removed because that
  mark is Codex's GPT-6.3-Astra "persistent" mode peculiarity, not a reasoning
  level of ours. The neutral rail is the secondary label colour at 24 % over
  the panel surface with a hairline inset stroke. Stops are the **current
  model's advertised efforts**, in the adapter's order (or the known ladder
  `off → low → medium → high → xhigh → max` when the adapter lists them
  inverted). Adapter-invented ids and names are shown as-is.
- **Dots inside the pill**: one per offered stop, on the pill's centre line at
  `calc(var(--dsh-rs-inset) + (100% - 2 * var(--dsh-rs-inset)) * fraction)`,
  6 px, `corner-shape: round`. A dot the fill has **crossed** (its fraction is
  ≤ the current fraction) is *lit*: white (`--dsh-rs-on-fill`, the theme's
  on-colour label) with a faint dark outline so it reads on the saturated
  gradient. A dot **ahead of the fill** is neutral grey (secondary label
  colour). Dots are inside the track's own box (`.dsh-rs-ticks { inset: 0 }`),
  not in a lane below it; the old external lane is gone. The thumb is drawn on
  top of the track and naturally covers whatever lies directly under it.
- **Teamwork row**: the label `智能体团队协作` / `Agent teamwork` and a real
  `role="switch"` button. No chevron, no detail pane.
- **Failure notice**: an inline alert inside the deck with the reason, a Retry
  button where retrying makes sense, and a dismiss button.

### Colour follows strength

- Two endpoints: **low-strength colour** `--dsh-rs-low` (default `#3b82f6`,
  blue) and **high-strength colour** `--dsh-rs-high` (default `#8b5cf6`,
  violet). They are stored in the preferences file (below) and written by the
  deck onto the marked picker surface as inline custom properties, because the
  deck root itself is `display: contents` and cannot carry inherited custom
  properties. Static defaults in the stylesheet are the same two hexes.
- The fill is a rounded clip whose width grows with the thumb
  (`pointLeft(fraction) + thumb radius`). Inside it a gradient layer spans the
  **whole pill** (`width: 100cqw` inside a `container-type: inline-size`
  track), `linear-gradient(90deg, low 0%, high 100%)`. Revealing that fixed
  gradient as strength rises means the colour at any position is stable: blue
  at the left end, violet at the right, and the visible bar at Low is blue, at
  High is blue-through-mid-blend, at the top is the full blue-to-violet ramp.
  During a free drag the clip edge follows the pointer continuously.
- The **current strength colour** is computed in `core.js`:
  `strengthColor(prefs, fraction)` linearly blends the two sRGB endpoints at
  the current fraction (0..1 along the stops; free thumb fraction while
  dragging, the settled stop's fraction otherwise). It is written as
  `--dsh-rs-strength` on the marked surface and colours the level header
  (with a small `color-mix` toward the secondary label when the effort is not
  yet an explicit recorded selection). A refused or failed save reverts the
  colour with the thumb.
- During a save the thumb animates to its stop with a 170 ms ease; while
  dragging it has no transition and stays under the pointer.

### Particle effect (switchable, on by default)

- One preference boolean `particles` (default `true`).
- **On** — `.dsh-rs-fill` additionally contains a `.dsh-rs-particles` layer,
  clipped by the fill's `overflow: hidden`, holding 21 deterministic elements:
  17 round dots (2–3.5 px) and 4 four-point sparkles (`clip-path` star, 6.5–8
  px), placed across the whole pill width at varied heights. They are always
  present for a usable track: at rest they fill the crossed part, and while
  dragging the fill's clip edge reveals more or fewer of them continuously.
  Each twinkles with its own duration (1.6–2.8 s) and delay via the
  `dsh-rs-twinkle` keyframes (opacity and scale). They are `aria-hidden` and
  pointer-transparent. Because they sit in the crossed part, **the crossed
  dots are not rendered at all in this mode**: the particles replace them.
  Only dots ahead of the fill (fraction > current fraction) are drawn, as
  grey in-pill markers. A single-stop (disabled) track never shows particles.
- **Off** — no particle elements are rendered and no particle layer exists;
  the fill is only the gradient. Every offered stop then has its dot inside
  the pill, lit once the fill has reached it and neutral grey before.
- The effect is independent of release: there is no burst, no celebration
  counter, no timer and no top-level special case. Under
  `prefers-reduced-motion: reduce` the twinkle animation is disabled (static
  specks remain) and the thumb/fill/colour transitions are removed.

### Interaction

| Input | Behaviour |
|---|---|
| Press on the track | Thumb jumps to the pointer position (clamped to the 13 px inset track) and takes keyboard focus; the previewed level follows the nearest stop |
| Drag | Thumb centre stays under the pointer continuously (no snapping while dragging); the level name previews the nearest stop; the fill, particles and strength colour follow the free fraction; nothing is sent |
| Release | Thumb snaps to the nearest stop; one `selectModel` is sent for it; releasing on the stop the interaction started from sends nothing |
| Pointer cancel | Preview reverts, nothing saved |
| `←` `→` `↑` `↓` | Move one stop; saves on each keypress |
| `Home` / `End` | Jump to the lowest / highest offered level |
| `PageUp` / `PageDown` | Jump a third of the track |
| Tab from trigger | Focus the centred model row |
| Tab / Shift+Tab in the deck | Model row → slider → switch → dismiss (reverse with Shift) |
| Arrow Up/Down from the model row or the switch | Move between model row, slider and switch; on the slider the arrows belong to the slider itself |

The pointer-to-fraction inset is `Math.min(rect.width / 2, 13)` px and must
match `--dsh-rs-inset: 13px` / `--dsh-rs-thumb-r: 13px` in the stylesheet; the
thumb centre then stays exactly under the pointer at both ends.

The slider is a real `role="slider"` with `aria-valuemin`, `aria-valuemax`,
`aria-valuenow`, `aria-valuetext` (localised), `aria-orientation="horizontal"`
and a localised label; the thumb, dots and particles are `aria-hidden`.
Disabled while the composer is locked, while a save is in flight, or when the
model offers fewer than two levels. The `title` attribute carries the hint
(drag to adjust; thumb follows freely and snaps on release; changes apply to
the next model request; a running step keeps its effort).

### Agent teamwork switch and hover hint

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

**Hover hint.** While the pointer is over the switch button (`onMouseEnter`),
or the switch has keyboard focus (`onFocus`), the deck root gets
`data-dsh-rs-team-hint="shown"`. The marked picker surface then applies a CSS
rule to the shipped model row:

- the row's native value text and chevron fade to `opacity: 0` (they remain in
  place, so nothing moves);
- the row's `::after` pseudo-element, `position: absolute; inset: 0` inside
  the row's own relative box, draws the localized hint in its place, centred,
  12 px, primary label colour, single line. The text arrives as
  `data-dsh-rs-hint` on the row, set by a deck effect from `copy.teamHint` and
  removed on cleanup;
- the switch label brightens to the primary label colour while shown.

The hint is `复杂任务表现更优，但 token 开销更高。` in Chinese and
`Better on complex tasks, but uses more tokens.` in English. It is also the
switch's `title` and `aria-description`, so it is reachable without a pointer.
Leaving the switch (`onMouseLeave`) or blurring (`onBlur`) removes the
attribute and the model name is visible again. Because the hint is drawn in
the model row's own box with no size change, the popup does not shift and the
model row stays clickable. It does not change any stored value.

### States

- **Ready**: the model advertises at least two efforts. The thumb sits on the
  explicit effort from the session's `modelSelection` projection, else the
  adapter's `defaultEffort`, else the highest offered level.
- **Saving**: track disabled, small spinner before the level name, state
  `saving`. The optimistic thumb stays where it was dropped until the Host
  answers or the durable projection catches up.
- **Rejected / failed**: thumb reverts to the durable value (and colour with
  it); inline alert with a localised reason (session held elsewhere, level no
  longer offered, transport failure, generic) and Retry where applicable; raw
  diagnostics go to the browser console only.
- **Single level**: the track shows but is disabled, with its one lit dot and
  no particles; a live-region note says the model offers only one reasoning
  level. Nothing is ever saved.
- **Unsupported**: the model advertises no reasoning metadata (or the catalog
  load failed). A muted placeholder holds the slider slot.
- **Loading**: header shows the level in effect when known; track appears once
  the catalog is ready.
- **No session**: the deck renders nothing.

### Settings page

The plugin registers a `settings.section` entry: id `reasoning-slider`, order
56 (after the shipped sections; in the observed desktop build it appears after
「远程连接」), label `思考强度滑块` / `Reasoning slider` resolved from the
active locale. DSH's settings dialog renders it through its own
`SettingsSectionView`; the component needs no slot props.

The section is a single column following the shipped settings look (title
18 px, groups with 13 px headings, rounded cards on
`--dsw-alias-settings-card-fill` / `-stroke`):

- **Strength colours** card: hint, then a row for the low-strength colour and
  one for the high-strength colour. Each row has a native
  `<input type="color">` (value bound to the saved preference) and a
  `<input type="text">` for the `#rrggbb` hex (value bound to a local draft so
  typing is not fought). A valid hex in either control saves at once
  (normalized to lower case); an invalid draft sets `aria-invalid`, shows the
  inline error `请输入 6 位十六进制颜色，例如 #3b82f6。` and saves nothing;
  blur restores the saved colour. A live preview pill (gradient at 62 %) sits
  under the rows and follows the saved colours immediately.
- **Particle effect** card: a `role="switch"` button bound to
  `prefs.particles`; the explanatory paragraph switches between the on text
  (particles cover the crossed part's dots; uncrossed dots stay) and the off
  text (only colours and level dots).
- Footer: a status line and **Restore defaults**. Status shows `正在保存…` /
  `Saving…` while a write is in flight (controls disabled), then `已保存` /
  `Saved` for 1.8 s after success and clears itself; a failed save shows
  `无法保存设置：<reason>` in the error colour until the next attempt.
  Restoring defaults saves `{ lowColor: '#3b82f6', highColor: '#8b5cf6',
  particles: true }`.

### Appearance preferences: storage and route

- **Host half** (`index.js`). `apply(ctx)` waits for the optional `webServer`
  lifecycle with `ctx.inject(['webServer'], …)` and registers, inside
  `ctx.effect`, an exact route `GET/PUT /reasoning-slider/api/prefs` with
  `auth: 'required'` (the bundled WebServer enforces the session/loopback
  authentication before the handler runs; the route itself never decides who
  may call). `inject` (Cordis) is `[]`: there is no required Host seam, so a
  Host without a web server still loads the plugin.
  - `GET` → `200 { ok: true, prefs: { lowColor, highColor, particles } }`.
  - `PUT` with JSON `{ prefs: { …partial } }` (or the bare patch object) →
    validated by `mergePrefs` in `core.js` against the current file: colours
    must be `#rrggbb`, `particles` a boolean, unknown keys are dropped, a
    missing field keeps its stored value. Invalid → `400 { ok: false, error:
    { code: 'invalid-prefs', … } }` and nothing is written. Malformed JSON or
    a body over 8 KiB → `400 { code: 'invalid-body' }`. Other methods → `405`
    with `Allow: GET, PUT`. Write errors → `500 { code: 'write-failed' }`.
  - Responses are `application/json; charset=utf-8` with
    `cache-control: no-store`.
  - Storage: `reasoning-slider.json` in `dshHome()` — `DSH_HOME` when it is a
    non-blank string, otherwise `~/.dsh` — as `{ "version": 1, "prefs": {
    "lowColor": "#3b82f6", "highColor": "#8b5cf6", "particles": true } }`.
    Writes create the directory if needed, write a temp file in the same
    directory and rename it over the target (atomic on the same volume).
    Reads treat an absent, unparsable or wrongly typed file as defaults /
    field-by-field fallback. Operations are serialized through a promise
    queue so concurrent PUTs cannot interleave read-modify-write.
- **Browser half** (`src/slider-view.js`, inlined into `client.js`).
  `makePrefsSource(read, write)` is one shared external store per page used
  by both the deck and the settings page. State: `{ status, value, error,
  saving }`, starting at the defaults so the deck renders immediately. The
  first mounted component calls `load()` (one GET, shared). `save(patch)`
  merges optimistically, sets `saving`, sends the full normalized object with
  `PUT` (`credentials: 'same-origin'`), and serializes writes through a queue
  so rapid colour-picker input cannot land out of order. On success the
  confirmed value is the Host's response and the latest write clears
  `saving`; on failure the value reverts to the last confirmed one and the
  error text is exposed. A read failure is logged to the console and keeps
  the defaults; the settings page can still attempt a save. The client only
  ever fetches its own route path.

The deck subscribes to the same store, so a colour or particle change made on
the settings page updates an open deck without a reload, and a reload reads
the persisted file through the Host.

### Persistence summary

- Reasoning effort: nothing stored by the plugin; written through DSH's model
  selection (`model/selection` session event and default model update),
  durable across reloads and shared with the trigger caption.
- Teamwork: written through the Host's own `team/mode` event.
- Appearance: `reasoning-slider.json` in the DSH home, owned by this plugin,
  global to the home. It is not a DSH settings-document entry.

## Architecture

```
plugin/dsh-reasoning-slider/
  package.json            dsh.bundle.patch + dsh.client (immediately; inject conversation + api-remotes)
  cordis.patch.yml        inserts one row: id reasoning-slider
  index.js                Host half: preferences route + JSON store under dshHome()
  core.js                 pure logic: effort sorting, ladder projection, pointer/keyboard maths, colour maths, prefs normalisation, copy
  src/slider-view.js      React factories: the deck, the teamwork overlay, the settings section, prefs/catalog stores, stylesheet
  scripts/build-client.mjs  inlines core.js + src/slider-view.js into the browser artifact
  client.js               GENERATED browser bundle (window.__ModuleLoader__.load)
  locale/{en,zh}.json     plugin-page metadata, identical key sets
  icon.svg                original slider mark
  docs/DETAIL.md          this file
  test/*.test.mjs         node --test: pure logic (core), real client bundle via a hooks runtime (client), Host route (host), build freshness + manifest (build)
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
when the artifact is stale. `index.js` imports `./core.js` directly (plain
ESM), so the Host and the browser share the same validation and colour maths.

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
- An effect writes onto the marked surface `--dsh-rs-low`, `--dsh-rs-high` and
  `--dsh-rs-strength` (plus `data-dsh-rs-strength`) from the shared prefs store
  and the current fraction, and sets `data-dsh-rs-hint` on the model row. A
  separate effect removes the hint attribute on cleanup.
- CSS, scoped to `[data-model-menu][data-dsh-rs-panel="root"]`:
  - widens the surface to `min(320px, 100vw - 24px)` with `14px 16px 12px`
    padding, column layout, `gap: 0`, `overflow: visible`;
  - orders the deck's children: level header, model row, slider block, team
    row, notice, live region;
  - hides the native reasoning row (`> button[role="menuitem"]:not(:has(
    [data-provider-id]))`) — this is how the slider replaces the native effort
    selector — and hides `[data-model-menu-pane="agent-team"]`;
  - restyles the model row (`:has([data-provider-id])`) into a centred 36 px
    button with a chevron, hiding the native `模型` label; its `::after`
    pseudo-element carries the teamwork hover hint as described above.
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
- The settings section is registered in `settings.section` (`id:
  'reasoning-slider'`, `order: 56`, localized `label`).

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
- `ctx.slots.inject('conversation.input.model.options', …)`,
  `ctx.slots.inject('shell.overlay', …)` and `ctx.slots.inject('settings.section', …)`
  as described above.
- Host side: the optional `webServer` service with `register({ kind, path,
  auth, handler })`, and the browser's same-origin `fetch` to the plugin's own
  preferences route.

No tools are registered. The only file written is the plugin's own
`reasoning-slider.json` under the DSH home. Disabling the plugin removes the
slot entries, the stylesheet and the store subscriptions; the Host route is
disposed with its effect.

### Theme tokens and colours

Panel surfaces and text use alias tokens (`--dsw-alias-bg-*`, `label-*`,
`border-*`, `interactive-bg-hover`, `state-error-primary`,
`state-success-primary`, `state-business-primary`, `focus-ring-color`,
`shadow-lv1`, `radius-*`, `elevation-prominent`, `settings-card-fill`,
`settings-card-stroke`), so light and dark palettes switch automatically. The
settings page uses the same alias tokens and radius tokens. The only literal
colours in the stylesheet are `var()` fallbacks and the two defaults of the
user-customizable gradient endpoints (`--dsh-rs-low: #3b82f6`,
`--dsh-rs-high: #8b5cf6`); a test strips `var()` fallbacks and those two
declarations and asserts no other hex/rgb literal remains. Particles and lit
dots use `--dsh-rs-on-fill` (the theme's label-on-colour), the thumb face is
the theme's white surface token, and the gradient itself is built from the
user's colours at runtime.

## Verification

- `node --test` from the package directory: **70 tests** across `core.test.mjs`
  (pure logic: effort sorting, ladder, pointer/keyboard maths, selection
  validation, `isHexColor` / `mixColor` / `normalizePrefs` / `mergePrefs` /
  `strengthColor`, bilingual copy parity and the short hint wording, locale
  metadata), `build.test.mjs` (artifact freshness, self-contained classic
  bundle, no machine paths, manifest), `client.test.mjs` (the generated
  `client.js` driven through the stateful hooks runtime in
  `test-support/harness.mjs` with a fake `/reasoning-slider/api/prefs` route:
  three registration seats and order; theme-token rule; default deck with no
  `∞`, plain thumb, one remaining in-pill dot and 21 particles at High;
  particles off showing all three in-pill dots lit/neutral; custom colours and
  particle flag from Host prefs; menu marking, colour custom properties, hint
  attribute and cleanup; unsupported and single-level states; catalog-default
  fallback; free drag with continuous thumb fraction, continuous colour and
  fill-driven dots; no save during drag; release-on-start saves nothing; one
  save on release; snap to top with no glyph, no burst and no timer; refusal,
  transport failure, undefined selection, stale-catalog refresh, optimistic
  preview hand-over; keyboard stepping with colour; disabled input; live
  language switch including the hint; hover/focus hint shown and hidden;
  teamwork on/off/confirm/cancel/failure/dialog-Escape; subagent hiding;
  root-pane keyboard focus order; unmount safety; settings page controls,
  colour picker and hex input saving, invalid hex rejection and blur restore,
  particle switch saving and deck update, restore defaults, Saving → Saved →
  cleared status, failed-save revert and inline error), and `host.test.mjs`
  (route registration contract `exact` / path / `auth: 'required'` / disposal
  shape, no-web-server tolerance, `DSH_HOME` path resolution, GET defaults,
  PUT persistence to a temp directory, partial merge, fresh-handler read-back,
  rejection of invalid colours/flags/bodies with the file untouched, 405,
  damaged-file fallback, oversized body, serialized concurrent PUTs).
- Real-host verification is recorded below.

### Real host (v0.3)

Verified against DSH `0.3.0-rc.2` on Windows using the bundled `dsh web` host
(`--no-open --port 0 --host 127.0.0.1`) against a throwaway `DSH_HOME` with a
scratch profile that links the package directory, plus the same disposable
in-process `fixture` LLM adapter used for v0.2 (three-level, five-level,
single-level and plain synthetic models). The page was driven with real Chrome
DevTools mouse and keyboard events in headless Chrome 159. The Host route was
exercised by the page's own same-origin `fetch` and the resulting file was
read from the scratch home.

| Claim | How it was checked |
|---|---|
| Slim pill, rounded ends, no `∞` | Computed styles on the deck: track 288×36 hit area, rail/fill 288×22 px with `border-radius: 999px`, fill starts at the rail's top and spans its height; thumb 26×26 px, `border-radius: 50%`, `background: rgb(255,255,255)`, no text and no children at High, at Extra high and after reaching the top. Screenshots in dark and light palettes |
| Dots are inside the pill | `[data-dsh-rs-tick]` boxes: with particles off at High (three-level model, track x=862.58, w=288) three 6 px dots centred at x=875.58 / 1006.58 / 1137.58 and y=389.5 — exactly the pill's vertical centre (rail top 379, height 22). Lit dots `rgb(255,255,255)`, uncrossed dot `rgb(207,211,214)` in dark and `rgb(97,102,107)` in light. During a free drag at fraction 0.08 only the first dot is lit, the others neutral. Five-level model at Medium: three uncrossed dots visible (crossed ones replaced by particles), at Max none |
| Colour follows strength | Defaults on the marked menu: `--dsh-rs-low: #3b82f6`, `--dsh-rs-high: #8b5cf6`; gradient layer `linear-gradient(90deg, rgb(59,130,246) 0%, rgb(139,92,246) 100%)` spanning the whole pill. Level header colour and `--dsh-rs-strength` at Light `#3b82f6` (`rgb(59,130,246)`), at Medium on five levels (fraction 0.25) `#4f79f6`, at High (0.5) `#636ff6`, at Max/Extra high `#8b5cf6` (`rgb(139,92,246)`). During a drag the strength colour changes with the free fraction: 0.20 `#4b7af6`, 0.62 `#6d6af6`, 0.90 `#8360f6`; on release it settles to the stop's colour. Refusal/failure revert is covered by unit tests |
| Particles are continuous and replace crossed dots | With particles on (three-level model at High): 21 elements — 17 `dot` + 4 `star` — inside `.dsh-rs-fill`, 11 of them inside the crossed region at rest; `animation-name: dsh-rs-twinkle`, duration 2.1 s on the first; one grey dot remains (the uncrossed Extra high stop). Real-pointer drag from Light: at fraction 0.20 particles in the crossed region 5 and dots visible only at stops 1 and 2; at 0.62, 13 particles and only the top dot; at 0.90, 19 particles and only the top dot; released at the top the fill covers all 21 and zero dots are rendered. Screenshots during the drag show the particles extending under the pointer. No burst element, no `∞`, no timer |
| Particles off shows only colours and dots | Settings switch turned off (saved to disk): reopening the deck gave `data-dsh-rs-particles="off"`, zero `[data-dsh-rs-particle]` elements, and all three in-pill dots (two lit, one neutral). A drag at 0.08 lit only the first dot. Re-enabling brought the 21 particles back |
| Settings page | Account menu → 设置 → left-nav row 「思考强度滑块」. Rendered section text includes title, colour group with 低强度颜色 / 高强度颜色, preview, 粒子特效 with switch `aria-checked="true"` and the on hint. Typing `#ff5500` / `#00c896` in the hex fields saved immediately, the colour inputs and preview followed, and `#ff2d95` through the colour input saved as well. Typing `#12` showed the inline hex error and `aria-invalid="true"` with nothing saved; blur restored `#ff5500`. The particle switch saved `false`, changed its hint text, and the deck's particles disappeared. 「恢复默认」 saved the default triple, restored the two colours and the switch, and the status line showed 「已保存」 then cleared itself after about 1.8 s (observed through a MutationObserver: `saving` → `saved` → `idle`); a write is too fast to catch by polling |
| Persistence across reload | After customizing to low `#22c55e`, high `#ec4899`, particles off, the scratch home's `reasoning-slider.json` held those values; after a full page reload and reopening the settings section the controls and preview showed the same values, and the deck carried `--dsh-rs-low: #22c55e`, `--dsh-rs-high: #ec4899`, the gradient `linear-gradient(90deg, rgb(34,197,94) 0%, rgb(236,72,153) 100%)`, `data-dsh-rs-particles="off"`, zero particles and the lit/neutral in-pill dots. Reset earlier wrote the default triple to disk |
| Host route contract | From the authenticated page: `GET /reasoning-slider/api/prefs` → 200, `cache-control: no-store`, `{ ok: true, prefs: { lowColor: '#3b82f6', highColor: '#8b5cf6', particles: true } }`; `PUT` with `lowColor: 'not-a-colour'` → 400 `invalid-prefs`; `POST` → 405 with `Allow: GET, PUT`; a valid `PUT` → 200 and the following `GET` returned the normalized values. The file after each run matched. Unauthenticated access is rejected by the bundled WebServer's `auth: 'required'` policy (unit-tested contract; the scratch browser always carried the session cookie) |
| Teamwork hover hint over the model name | With the picker open and the pointer away from the switch: `data-dsh-rs-team-hint` absent, the model row's `::after` opacity 0, name and chevron opacity 1. A real mouse move onto the switch set `data-dsh-rs-team-hint="shown"`, the row's `::after` `content` to `复杂任务表现更优，但 token 开销更高。` at opacity 1, the name and chevron to opacity 0; the row box stayed 288×36 px at the same position (no layout shift). Moving away restored opacity 0 / name and chevron 1. Focusing the switch by keyboard also showed it; blur hid it. The same text is the switch's `title` and `aria-description`. Screenshots in dark and light palettes show the hint on the model-name line between the level header and the slider. Switching to English in the unit harness yields `Better on complex tasks, but uses more tokens.` |
| Keyboard, colour and trigger | Real keys with the slider focused: `ArrowLeft` from High → `Light`, `aria-valuenow=0`, `--dsh-rs-strength #3b82f6`, two uncrossed dots visible, trigger caption `推理等级 Light`; `End` → `Extra high`, `aria-valuenow=2`, `#8b5cf6`, zero dots, trigger caption `Extra high` |
| Shipped model list still opens | A real click on the centred model row removed `data-dsh-rs-panel`, hid the deck and showed the native grouped list (DeepSeek groups plus Fixture's four models). Choosing `Fixture five level` gave `aria-valuemax=4`, `Medium` at fraction 0.25 with strength `#4f79f6`; a real click at fraction 0.95 snapped to `Max` (`#8b5cf6`, zero dots, 21 particles). Choosing `Fixture three level` again restored `High` at 0.5 |
| Teamwork switch still saves | Real hover then click on the switch at rest flipped `aria-checked` to `true` with no confirmation dialog in a fresh session, and the deck stayed open |
| Light and dark palettes | `Emulation.setEmulatedMedia` `prefers-color-scheme: light`: body `rgb(255,255,255)`, settings dialog and cards `rgb(255,255,255)`, title `rgb(15,17,21)`, rail grey from the light secondary label, header strength colour unchanged (`rgb(99,111,246)` at High), grey dot `rgb(97,102,107)`, hint readable in dark text on the light row; screenshots of the deck (particles on, hover hint) and settings page captured. Restored dark: body `rgb(21,21,23)`. `prefers-reduced-motion: reduce`: particle `animation-name: none` while particles stayed visible |
| Appearance on a fresh Host | Restarting the scratch Host and reloading with no settings file showed the defaults (`#3b82f6` / `#8b5cf6`, particles on) and the settings page wrote the file on first change |

Observed during the live run and fixed before release:

- The colour tokens were first placed on the deck root, which is
  `display: contents` and therefore has no box from which custom properties
  inherit; they are now written to the marked picker surface instead.
- The first hover-hint attempt rendered a sibling inside the deck, which put
  it in the wrong place; it is now drawn by the model row's own `::after`
  pseudo-element from an attribute set on that row.
- The settings component crashed on its first render because the colour rows
  read a draft field by the wrong key; rows now map `low`/`high` to the saved
  `lowColor`/`highColor` explicitly.
- The `Saved` confirmation was initially invisible (it was tied to a reset
  ref that had been cleared before the effect ran); it is now derived from
  the store's saving transition and cleared by its own short timer, with the
  timer cleaned up on unmount.
- A single-stop track showed the particle field because the particle flag
  ignored the stop count; it now requires more than one stop.
- `clamp` returned `NaN` for a non-finite value; it now returns the lower
  bound, so keyboard and pointer maths degrade safely.

Not verified in a live host for v0.3: a real provider account (the fixture
adapter stands in for one), touch dragging on a physical device, the settings
route with the web server absent (covered by unit tests), the save-failure
banner in the real browser (covered by unit tests), and the English locale in
the real browser (covered by unit tests and the identical copy table). The
real desktop window was not modified during the scratch run.

### Real host (v0.2, historical)

Verified against DSH `0.3.0-rc.2` on Windows using the bundled `dsh web` host
against a throwaway `DSH_HOME` with a scratch profile. A disposable in-process
LLM adapter named `fixture` advertised four synthetic models and echoed the
`reasoningEffort` each stream call received.

| Claim | How it was checked |
|---|---|
| The deck renders inside the shipped picker | Opening the picker gave `role="menu"` marked `data-dsh-rs-panel="root"`, text order `Fixture three level | 推理等级 | High | 智能体团队协作`; native reasoning row and shipped `agent-team` summary hidden; shipped model row visible and centred |
| Model name centred; list unchanged | A real click on the shipped model row opened the native grouped, searchable list; while open the menu carried no `data-dsh-rs-panel` and the deck was absent |
| Slider replaces the native effort row | Hidden native row never appeared; real keys walked trigger → model row → slider; End reached `Extra high`, chip changed, next request used it |
| Free drag, snap on release, one save | Real drag at 0.68/0.8/0.9 kept the thumb under the pointer with no save; release at 0.7 snapped back to High without saving; release at 0.2 snapped to Light and saved once |
| Dots visible filled and unfilled | Filled `rgb(167,139,250)` (dark) / `rgb(124,58,237)` (light), unfilled `rgb(173,178,184)`, in a lane below the pill (v0.3 moved them inside) |
| Five-level model | Selected through the native list: five dots, `aria-valuemax=4`, catalog default Medium at fraction 0.25; drag and release at 0.93 snapped to Max |
| Brief highest-level celebration | Release at the top showed `is-burst`, seven sparks, `∞`, then cleared after ~0.9 s (removed in v0.3) |
| Keyboard and dismissal | Escape closed and returned focus; Tab/arrows walked the deck as designed; Tab from the switch dismissed |
| Teamwork is a direct switch | Real clicks flipped it; turning off with a recorded selection opened the `alertdialog`; Cancel left it on, Confirm saved off and it persisted after reload |
| Unsupported and single-level models | `Fixture plain`: `unsupported`, header `—`, placeholder; `Fixture single level`: one dot, disabled track, live-region note |
| The choice reaches the model request | The fixture stream log recorded `{"model":"three-level","reasoningEffort":"xhigh","purpose":null}` and the reply echoed it |
| Light and dark palettes | Emulated light and restored dark; screenshots in both |

### Installed desktop confirmation

Version `0.1.0` was the first package installed into the running DSH Desktop
profile through the plugin manager (`install_bundle`); the live window then
exposed the inline composer chip `Slider "思考强度"` beside the model seat.

For `0.2.0` the same manager route was used: the installed bundle was removed
and `@yx333221c/dsh-reasoning-slider@0.2.0` (resolved from npm; registry
shasum `c49eebe4822c11eca9a8f46f8b0c70ef52a3e88a`) was installed again. The
running desktop window then exposed the model seat, the centred model row, the
v0.2 `Slider "思考强度"` and the teamwork toggle; the native effort row and
the old summary row were absent. That session was mid-turn, so no value was
changed in the real desktop window.

For `0.3.0` the installed bundle was again replaced through the plugin manager:
the installed `0.2.0` was removed (`remove_bundle`, applied) and
`@yx333221c/dsh-reasoning-slider@0.3.0` was installed (`install_bundle`,
applied, resolved from npm; registry shasum
`bf92eb278c290f553c2ad6e6783ecb370610fc35`, the tarball built from the release
commit `61fccf7`). The desktop profile's `node_modules` copy reports version
`0.3.0`, and its `client.js`, `index.js` and `core.js` are byte-identical to
the repository files; the installed `client.js` contains `'settings.section'`
and `/reasoning-slider/api/prefs`, and no longer contains the `∞` glyph or
`data-dsh-rs-sparks`. The running desktop window (DSH `0.3.0-rc.2`, real
DeepSeek provider model, no profile file edited by hand, no restart needed for
the browser half) then exposed through the Windows accessibility tree, after
expanding the model seat:

- the composer model seat still reads
  `选择模型，当前 DeepSeek-V4.1-Flash-1214 · x0.12→x0.06，推理等级 Extra High`
  and carries no plugin slider;
- `Menu "模型与推理等级"` contains:
  - `MenuItem "DeepSeek-V4.1-Flash-1214 · x0.12→x0.06 复杂任务表现更优，但 token 开销更高。"`
    — the centred model row. The trailing hint is the row's `::after`
    generated content (the hint is transparent until the teamwork switch is
    hovered or focused; the generated text is nevertheless part of the row's
    accessible name, which also makes the hint discoverable to screen readers);
  - `Slider "思考强度" = "Extra High 思考强度"` with the same drag hint as
    before — the v0.3 slider, reporting the same `Extra High` as the seat;
  - `Text "智能体团队协作"` and `Button "智能体团队协作"` with the Toggle
    pattern and `helpText="复杂任务表现更优，但 token 开销更高。"` — the inline
    switch now carrying the short hint as its accessible description/tooltip;
- the native `推理等级` row is absent from the tree; Escape closed the picker
  and returned focus to the seat.

As in the earlier rounds, that session was mid-turn, so no value was changed
in the real desktop window; value changes, colours, particles, the settings
page, persistence and the hover hint were exercised on the scratch host
described above, not on the user's account.

The Host half also came up in the running desktop without a restart: an
unauthenticated loopback probe of `http://127.0.0.1:52687/reasoning-slider/api/prefs`
returned `401 Unauthorized` with `cache-control: no-store`, while
`/reasoning-slider/api/nonexistent` and another unknown path returned `404` —
so the route is registered and the bundled WebServer enforces its `auth:
'required'` gate before the handler runs. The authenticated `GET`/`PUT` flow
through that route was exercised on the scratch host only.

## History

### 0.2 deck inside the model picker

Version 0.2 moved the slider from the 0.1 inline composer chip into the model
picker's root pane: the purple gradient pill with a 28 px thumb showing `∞` at
the top, level dots in a lane under the pill, a one-shot glow/sheen/spark
celebration on an accepted top-level commit, and the teamwork row as an inline
switch. Its pure logic (sorting, ladder, pointer/keyboard maths, selection
validation) is unchanged in 0.3 apart from new colour/prefs helpers, the
tolerant `clamp`, and new copy keys.

### 0.1 inline composer chip

Version 0.1 registered `conversation.input.right` id `reasoning-slider`
(order 7): a compact chip (`思考 ━━━●── High`) before the model seat with its
own tooltip, inline failure notice, Retry and catalog refresh. It used the
same catalog, projection and selection seams described above. The shipped
model picker was untouched. Version 0.2 removed that registration.
