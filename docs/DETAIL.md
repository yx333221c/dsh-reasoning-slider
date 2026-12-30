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

Version 0.3.1 is a small polish of 0.3: the particles are no longer fixed —
each drifts along its own slow path and twinkles, sparkles spin — and the
settings page's preview pill is now a draggable mini slider that tries the
gradient, particles and dots at any strength. Only the browser half changed;
preferences, the Host route and the reasoning-level behaviour are the same.

Version 0.4.0 is the DSH `0.4.0-rc.2` compatibility release. DSH refuses a
bundle or row whose declared `engines.dsh` range excludes the running version;
0.3.1 declared `^0.3.0-rc.2`, which ends before `0.4.0-rc.2`, so DSH 0.4
skipped the bundle and the plugin showed as disabled even though it was still
installed. The range is now `^0.4.0-rc.2` (verified against `0.4.0-rc.2`).
Two surface migrations from the bundled 0.4 upgrade guides are applied as
well: the client's associated Cordis service keys use `remote:<namespace>`
instead of `remote.<namespace>` (guide `v0.4.0-alpha.1/cordis-associate-colon`),
and the teamwork switch mirrors the new "also sets the default for new root
Sessions" behaviour through the client `configForms` service (guide
`v0.4.0-alpha.2/team-menu-default`). The picker DOM the deck styles, the slot
names, the projection shapes and the Host preferences route were checked
against the 0.4.0-rc.2 bundles and by running the plugin in a 0.4.0-rc.2 host.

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
- **The particles move (0.3.1).** Each particle carries its own motion
  parameters as inline custom properties on its element:
  `--dsh-rs-p-dx` / `--dsh-rs-p-dy` (drift distance in px; horizontal
  13–25 px, vertical 1.7–3.1 px, directions mixed, and the outermost particles
  drift inward so they stay inside the pill), `--dsh-rs-p-dur` (drift period,
  2.9–6.05 s, unique per particle), `--dsh-rs-p-delay` (a distinct **negative**
  delay per particle, −0.2 s to −5.8 s, so the field is already mid-motion on
  first paint and the particles never move in unison) and `--dsh-rs-p-rot`
  (360° for sparkles, 0° for dots). Two independent CSS animations run on each
  element, both `infinite alternate` so every particle floats out along its
  path and back:
  - `${ROOT}-drift` on dots: `translate3d(0,0,0)` → `translate3d(dx, dy, 0)`
    over `--dsh-rs-p-dur` with a symmetric ease (`cubic-bezier(0.45, 0.05,
    0.55, 0.95)`), giving a gentle slow-in/slow-out float;
  - `${ROOT}-drift-spin` on sparkles: the same translation plus
    `rotate(0deg)` → `rotate(360deg)`, so the stars also turn as they drift;
  - `${ROOT}-twinkle` on every particle: opacity from `--dsh-rs-p-o` to 30 %
    of it, with a period of `calc(var(--dsh-rs-p-dur) * 0.42)` (about
    1.2–2.5 s), so the twinkle is faster than the drift and its own alternation
    makes particles fade in and out rather than pulse in sync.
  The motion is pure CSS: no JavaScript timer, no requestAnimationFrame and no
  state update drives it, so it keeps running at rest, during a pointer drag,
  after release and while the picker stays open. Particles are `aria-hidden`
  and pointer-transparent. Because they sit in the crossed part, **the crossed
  dots are not rendered at all in this mode**: the particles replace them.
  Only dots ahead of the fill (fraction > current fraction) are drawn, as
  grey in-pill markers. A single-stop (disabled) track never shows particles.
- **Off** — no particle elements are rendered and no particle layer exists;
  the fill is only the gradient. Every offered stop then has its dot inside
  the pill, lit once the fill has reached it and neutral grey before.
- The effect is independent of release: there is no burst, no celebration
  counter, no timer and no top-level special case. Under
  `prefers-reduced-motion: reduce` both particle animations are disabled with
  `animation: none` (the specks stay visible where they are, at their base
  positions with full opacity) and the thumb/fill/colour/preview transitions
  are removed.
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
- **DSH 0.4 new-session default.** In 0.4 the shipped picker's teamwork switch
  also stores its value as the default for new root Sessions
  (`agent-team.defaultEnabled`). The deck's switch mirrors this: `ports.setTeam`
  first awaits `remote.agentTeams.setEnabled(sessionId, enabled)`; only when
  the response is `ok` does it call
  `ctx.get('configForms')?.get?.('agent-team')?.set('defaultEnabled', enabled)`
  (best effort). If that form is missing (an older or reduced client) the
  switch works exactly as before and no warning is shown. If the form rejects
  or resolves `false`, the session value stays saved — the switch is not
  reverted — and the user is told the new-session default could not be
  confirmed as saved: the deck reports the localized `teamDefaultFailed`
  through the picker's toast, and when the change came from the confirmation
  dialog the overlay (which receives no slot props) closes the dialog and
  shows its own short `role="status"` toast, auto-clearing after 5 s and
  dismissable. The copy matches the shipped switch:
  `Team mode changed for this session. Could not confirm the default was saved for new sessions.` /
  `本次会话已切换，无法确认新会话的默认值是否已保存`.
- The `lastUsed` condition was rechecked against the 0.4 projection: the
  `modelSelection` state is `{ lastUsed, pending }`, the wire view is
  `{ lastUsed, next: pending ?? lastUsed }`, `lastUsed` is written by a
  `request/header` (after the first model request) and `next` by
  `model/selection`. The deck still reads `next ?? lastUsed` for the displayed
  and recorded selection and uses `lastUsed !== null` for the turn-off
  confirmation, exactly like the shipped 0.4 pane.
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
  blur restores the saved colour.
- **Draggable preview (0.3.1).** Under the colour rows sits a working mini
  slider (`PreviewTrack`, `role="slider"`, `aria-valuemin=0`,
  `aria-valuemax=100`, `aria-valuenow` = percentage, localized
  `aria-valuetext`, `aria-label` 「试一试强度渐变」 / "Try the strength
  gradient", title hint). It has the deck's geometry: the same 13 px
  inset/thumb radius tokens on the element (`.dsh-rs-set-preview {
  --dsh-rs-inset: 13px; --dsh-rs-thumb-r: 13px }`), a 30 px tall grab area for
  a 26 px white thumb, `touch-action: none`, pointer capture, and a visible
  focus ring in the current strength colour. Its position is local component
  state (`previewAt`, initial 0.62), not a preference: dragging, keyboard
  (←/→ or ↑/↓ step 10 %, PageUp/PageDown 25 %, Home/End the ends) or clicking
  only moves the preview. It never calls `prefs.save`, never changes the model
  selection and is not persisted; it is kept while the settings page stays
  mounted (it survives unrelated preference changes and a reset of colours)
  and returns to the default when the page is reopened.
  The preview mirrors the deck at any strength: the fill is the rounded clip
  whose width is `pointLeft(fraction) + thumb radius`, revealing the fixed
  low → high gradient spanning the pill; it shows 21 particles with the same
  drift/twinkle/spin animations (in the crossed part only, replacing the
  crossed dots) when the particle switch is on, and five in-pill dots (lit up
  to the thumb, grey ahead) when it is off; the thumb is plain white. A
  readout to its right shows the percentage in the strength colour blended at
  the preview position, and a short hint below explains that it is only a
  try-out. It uses the same pointer path as the deck, so touch works too.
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
- `ctx.get('configForms')?.get('agent-team').set('defaultEnabled', enabled)`
  (DSH 0.4 client service, `ConfigForms` from `dsh-client-ui-settings`,
  returning a promise of `true` on saved / `false` on rejected): persists the
  new-session default after a successful teamwork toggle. Optional; absent in
  older clients.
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
- The client plugin's `inject` list is
  `['slots', 'locale', 'sessions', 'remote', 'remote:models', 'remote:session', 'remote:agentTeams']`.
  The associated-namespace keys use the DSH 0.4 colon spelling; property access
  on the service stays dotted (`ctx.remote.models`, `ctx.remote.session`,
  `ctx.remote.agentTeams`). The 0.4 runtime silently normalises the old dotted
  keys, but that compatibility layer is temporary; the plugin no longer uses
  it. `dsh.client.inject` in the manifest still names only
  `@deepseek-ai/dsh-client-ui-conversation` and `@deepseek-ai/dsh-api-remotes`.
- Host side: the optional `webServer` service with `register({ kind, path,
  auth, handler })`, and the browser's same-origin `fetch` to the plugin's own
  preferences route.

No tools are registered. The plugin writes its own `reasoning-slider.json`
under the DSH home; the DSH 0.4 teamwork default is written by DSH's own
settings service when the client `configForms` form is asked to save
`agent-team.defaultEnabled` (the `agent-team` entry in the profile's
`cordis.patch.yml`). Disabling the plugin removes the slot entries, the
stylesheet and the store subscriptions; the Host route is disposed with its
effect.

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

- `node --test` from the package directory: **80 tests** across `core.test.mjs`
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
  cleared status, failed-save revert and inline error; for 0.3.1 also: every
  particle carries a non-zero drift distance, sparkles a spin, and all have
  distinct negative delays; the drift/spin/twinkle animations and the preview
  geometry tokens are present in the stylesheet; the preview is a real slider
  that follows a pointer drag and the keyboard continuously, shows moving
  particles when on and five in-pill dots when off, recolours with custom
  colours, keeps its local position across preference changes and reset, and
  never saves a preference, re-reads, or changes the deck or model
  selection; no JavaScript timers drive the motion; for 0.4.0 also: the client
  `inject` list uses the colon-associated keys and no dotted `remote.*` key;
  enabling teamwork saves the session value first and then
  `agent-team.defaultEnabled` through `configForms`; turning it off in a fresh
  session saves `defaultEnabled: false`; a default-save that resolves `false`
  or rejects keeps the session switch and reports the localized warning in
  both languages; a failed `setEnabled` never writes a default; a missing
  `configForms` service or missing form is tolerated silently; confirming the
  dialog also saves the default and a default-save failure there closes the
  dialog and shows the dismissable, auto-clearing toast), and `host.test.mjs`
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

### Real host (v0.3.1)

Verified against DSH `0.3.0-rc.2` on Windows with the bundled `dsh web` host
against a throwaway `DSH_HOME` whose scratch profile links the package
directory and the same disposable `fixture` adapter (three-level, five-level,
single-level and plain synthetic models). The page was driven with real Chrome
DevTools mouse and keyboard events in headless Chrome 159.

| Claim | How it was checked |
|---|---|
| Particles move at rest | With the deck open at High on the three-level model (particles on), 21 particle elements were present (17 `dot`, 4 `star`). Their bounding-box centres were sampled at three moments about 0.75 s apart: **all 21 changed position between every pair of samples** (per-particle movement of roughly 1–7 px per 0.75 s, e.g. particle #0 moved −2.32 px then −7.49 px horizontally). Computed `transform` of particle #0 went `matrix(1,0,0,1, 20.21, 3.09)` → `matrix(1,0,0,1, 17.88, 2.73)` → `matrix(1,0,0,1, 10.39, 1.59)`; its computed opacity changed `0.817 → 0.290 → 0.680`. **All 21 opacities changed** between samples. Computed animation on dots was `dsh-rs-drift, dsh-rs-twinkle` with per-particle durations from 2.90 s to 6.05 s and negative delays; on sparkles `dsh-rs-drift-spin, dsh-rs-twinkle`. Direction `alternate`, iteration `infinite`. Two screenshots 1.3 s apart show different particle positions and sparkle orientations |
| Motion continues while dragging and after release | Real-pointer drag from High to fraction 0.85 (thumb held at x=1098.27 px): particle #0's transform kept changing between two samples 0.52 s apart (`19.17 px → 15.42 px`), animation play-state `running`, 21 particles inside the fill, only the uncrossed top dot visible, strength `#7f62f6`. Released at 0.85 it snapped to Extra high (fraction 1, strength `#8b5cf6`, zero dots, 21 particles still inside the full pill); at rest there particle #0 moved `0.94 px → 0.16 px` between samples. Dragged back down to fraction 0.05: thumb at x=888.67, fill 39.09 px, strength `#3f80f6`, the two crossed dots replaced by particles; released → Light at fraction 0 (fill 26 px, strength `#3b82f6`), particles still animating (`3.27 px → 18.46 px` on a low particle), trigger caption `推理等级 Light`. The thumb stayed a plain white circle with no text at every stop |
| Reduced motion | Emulated `prefers-reduced-motion: reduce`: `animation-name: none` and `transform: none` on particles in both the deck and the preview while the 21 particles stayed visible as static specks; restored, animations resumed |
| The preview is draggable | In Settings → 思考强度滑块 the preview element had `role="slider"`, `tabIndex=0`, `aria-label="试一试强度渐变"`, `aria-valuemin=0`, `aria-valuemax=100`, `aria-valuenow=62`, `aria-valuetext="强度 62%"`, bounding box x=589, y=357, 240×30 px. At rest the thumb centre was at x=734.67 (= 589 + 13 + 214 × 0.62), the fill 158.67 px wide (= 132.68 + 26), strength `#6d6af6`, readout `62%`, 21 moving particles in the crossed part and two grey dots ahead. A real mouse drag pressed at 62 % and moved to 20 % → fraction 0.2, `aria-valuenow=20`, thumb centre 644.8, fill 68.8 px, strength `#4b7af6`, readout `20%`, `data-dsh-rs-preview-dragging="true"`, four dots remaining; to 80 % → thumb centre 773.19, fill 197.19 px, strength `#7b64f6`, readout `80%`, one dot; beyond the right end → clamped to 1.0, `aria-valuenow=100`, thumb centre 816, fill 240 px, strength `#8b5cf6`, readout `100%`, no dots. After release the thumb stayed at 100 % and the dragged style cleared. With keyboard focus on the preview, real keys: ArrowLeft → 90 % (`#8360f6`), Home → 0 % (`#3b82f6`, four uncrossed dots), End → 100 % (`#8b5cf6`) |
| The preview never changes settings or the model | `GET /reasoning-slider/api/prefs` before the drag, after the pointer drag and after the keyboard presses returned the identical defaults `{lowColor:#3b82f6, highColor:#8b5cf6, particles:true}`; the preview is local state only. With the particle switch turned off (real click) the preview showed zero particle elements and five dots in its pill (all lit at 100 %); turning it on again restored 21 moving particles and replaced the crossed dots; the preview position stayed where it was left. Dragging the preview during a drag produced running animations (`transform` 0.55 px → 2.75 px over 0.42 s). After typing custom colours `#ff5500` / `#00c896` the preview at 72 % showed strength `#47a86c`, readout `72%`, gradient `rgb(255,85,0) → rgb(0,200,150)` and 21 particles; 「恢复默认」 reset colours and particles to defaults while the preview thumb stayed at 72 % |
| Light palette and preview | Emulated `prefers-color-scheme: light`: settings dialog white (`rgb(255,255,255)`), preview rail grey, blue → violet gradient and particles visible, readout and thumb legible; screenshots in dark and light. Restored dark |

Observed during the live run and fixed before release:

- The preview's thumb and fill were first positioned against
  `--dsh-rs-inset` / `--dsh-rs-thumb-r`, which existed only on the deck's
  track element, so in the settings preview the custom-property lookups were
  invalid and the thumb/fill collapsed to the left edge. The preview root now
  declares both tokens itself; thumb centre, fill width and pointer mapping
  match the computed positions above.
- The first design showed preview particles only while the thumb was being
  dragged. It now mirrors the deck at rest too (moving particles when the
  effect is on, dots when off), which is what makes the preview useful for
  judging colours and the particle effect before returning to the picker.
- Backticks inside a CSS template-string comment and an apostrophe in an
  English copy string broke the generated bundle; both were caught by the
  syntax check/tests and corrected.

Not verified live for 0.3.1: touch dragging on a physical device (the preview
and the deck share the same pointer-event path), the English locale in the
real browser (covered by the unit harness), and a real provider account (the
fixture adapter stands in). The real desktop session was not modified.

### Real host (v0.4.0-rc.2)

Verified against DSH `0.4.0-rc.2` (Windows, the installed Desktop build's
bundled `dsh web` host run from the 0.4 CLI launcher) with a throwaway
`DSH_HOME` whose scratch profile links the package directory (manifest
`0.4.0`, `engines.dsh: ^0.4.0-rc.2`) and the same disposable in-process
fixture LLM adapter. Headless Chrome 159 drove the page with real mouse and
keyboard events. The bundled 0.4 upgrade-guide index was read for every step
from `v0.3.0-rc.2` through `v0.4.0-rc.2`: the two guides touching surfaces
this plugin uses were applied (`v0.4.0-alpha.1/cordis-associate-colon`,
`v0.4.0-alpha.2/team-menu-default`); the rest were checked and skipped as
unrelated (agent factories, compaction, CUA, forge/worktree, persistence
backends, tool registry, chat/transcript width, session search, workspace
identity, pi-ai catalog entries — the deck reads efforts dynamically from the
catalog — and POSIX file modes).

| Claim | How it was checked |
|---|---|
| The bundle loads on 0.4.0-rc.2 with the new declared range | Host stdout showed `[rs-fixture-llm] registered provider "fixture" with 4 models` and `dsh web: http://127.0.0.1:<port>/?token=…`; the page carried `style[data-dsh-reasoning-slider]` (one sheet), no page exceptions or slot errors, and the composer showed the native trigger `选择模型，当前 Fixture three level，推理等级 High`. (With the previous `^0.3.0-rc.2` range 0.4 refuses the bundle before any of this runs.) |
| Deck renders in the 0.4 picker | Opening the picker: `menu "模型与推理等级"` has `data-dsh-rs-panel="root"`, 320×202 px at (846.58, 262.5). Its direct children: material div; the shipped model row `button[role="menuitem"]` containing `[data-provider-id]` — 288×36 px at (862.58, 325.5), flex, centred, order 2, text `Fixture three level`; the native effort row `推理等级 High` — `display: none`; the deck root `display: contents`. `[data-model-menu-pane="agent-team"]` (the shipped summary button) is `display: none`. Header `推理等级` / `High`; menu custom properties `--dsh-rs-low: #3b82f6`, `--dsh-rs-high: #8b5cf6`, `--dsh-rs-strength: #636ff6`; gradient layer `linear-gradient(90deg, rgb(59,130,246) 0%, rgb(139,92,246) 100%)`. Track 288×36 at (862.58, 371.5); rail and fill both 288×22 px at y 378.5, `border-radius: 999px`; thumb 26×26 px at (993.58, 376.5), white, radius 50%, empty text; 21 particles (17 dots + 4 sparkles); one grey in-pill dot at (1137.58, 389.5) for the uncrossed top stop. Screenshot `v040-dsh040-deck-dark` captured. |
| Motion, drag, snap, save, keyboard | Particles at rest: `animation-name: dsh-rs-drift, dsh-rs-twinkle`; transform changed between samples (e.g. `matrix(1,0,0,1, 0.586, 0.089)` while held at fraction 0.68 and `18.457, 2.819` later at rest at the top). Real-pointer drag from High (0.5): at 0.68 the thumb centre was 1053.73 px (= 862.58 + 13 + 262 × 0.68), value still `High`, fraction 0.68, fill 204.16 px, strength `#7168f6`, 21 particles, one grey dot; at 0.90 preview `Extra high`, thumb centre 1111.38, fill 261.80, strength `#8360f6`; released at 0.90 → snapped to fraction 1, fill 288 px, strength `#8b5cf6`, zero dots, trigger caption `Fixture three level，推理等级 Extra high`, particles still animating. Dragged back to 0.05 (thumb 888.67, fill 39.09, strength `#3f80f6`, two uncrossed dots) and released → `Light`, fraction 0, fill 26 px, strength `#3b82f6`, trigger `…推理等级 Light`. After focusing the track, real `End` → `Extra high`, fraction 1, strength `#8b5cf6`, zero dots; `ArrowLeft` while at Light stayed Light. |
| Hover hint on the switch | Hovering the switch with a real mouse move set `data-dsh-rs-team-hint="shown"` and the centred model row's `::after` opacity to 1; moving away removed the attribute and returned opacity to 0. Screenshot `v040-hover-hint` shows `复杂任务表现更优，但 token 开销更高。` on the model-name line. The switch keeps `title`/`aria-description` `复杂任务表现更优，但 token 开销更高。`. |
| Settings page on 0.4 | Account menu → 设置 → nav row 「思考强度滑块」 at (406, 328) opened the section. Initial state: colours `#3b82f6` / `#8b5cf6`; preview `role="slider"`, `aria-label="试一试强度渐变"`, `aria-valuenow=62`, `aria-valuetext="强度 62%"`, thumb centre 734.67 px, fill 158.67 px, strength `#6d6af6`, readout `62%`, 21 preview particles, two grey dots ahead. Typing `#ff5500` and `#00c896` in the hex fields saved both (`GET /reasoning-slider/api/prefs` returned them), status showed 「已保存」, preview strength `#619c5d` and 21 particles, gradient layer `rgb(255,85,0) → rgb(0,200,150)`. Typing `#12` showed 「请输入 6 位十六进制颜色，例如 #3b82f6。」, set `aria-invalid="true"`, kept the colour input at `#ff5500` and did not change prefs; blur restored `#ff5500`. Real click on the particle switch saved `particles: false`, swapped to the off hint, and the preview then showed 0 particles with five dots (`true,true,true,false,false` at 62 %); switching back saved `true` with 21 particles and two grey dots. Screenshots captured (`v040-settings-default`, `v040-settings-custom-colors`, `v040-settings-particles-off`). |
| Draggable preview on 0.4 | Real mouse drag of the preview from 62 % to 20 %: `aria-valuenow=20`, fraction 0.2, `data-dsh-rs-preview-dragging="true"`, thumb centre 644.8 px (= 589 + 13 + 214 × 0.2), fill 68.8 px, strength `#cc6c1e`, readout `20%`, four grey dots ahead; to 80 %: thumb centre 773.19, fill 197.19, strength `#33b178`, one grey dot ahead; after release the thumb stays at 80 %, the dragged flag clears. Prefs before and after the preview drag were identical. Keyboard with the preview focused: `ArrowLeft` → 70 % (`#4ca669`, thumb 751.8), `Home` → 0 % (thumb 602, fill 26, strength `#ff5500`). 「恢复默认」 saved the default triple, restored colours and particles, status 「已保存」, and left the preview thumb at 0 % with the default strength `#3b82f6`. |
| Preferences persist across reload on 0.4 | `PUT` `{lowColor:'#22c55e', highColor:'#ec4899', particles:false}` → 200; an invalid PUT → 400 `invalid-prefs`; `POST` → 405 with `Allow: GET, PUT`. After a full `Page.reload`: the deck showed low `#22c55e`, high `#ec4899`, gradient `rgb(34,197,94) → rgb(236,72,153)`, strength `#87877c`, `data-dsh-rs-particles="off"`, 0 particles and the in-pill dots `true,true,false`. Restoring the default triple through the route and reloading left the file at `{lowColor:'#3b82f6', highColor:'#8b5cf6', particles:true}`. |
| Teamwork on also saves the new-session default (0.4) | Real click on the deck switch (session with no recorded request yet): `aria-checked` became `true` within 0.4 s and stayed `true` with no pending flag, no dialog and no toast. Reading the scratch profile's `cordis.patch.yml` afterwards showed DSH had written `- id: agent-team … config: { maxTasks: 256, defaultEnabled: true }` — the plugin's `configForms` call, not the shipped switch (which is hidden by our CSS). |
| Teamwork off with confirmation on 0.4 | Sent one prompt to the synthetic fixture model: reply `Fixture reply: reasoningEffort=xhigh`, host log `[rs-fixture-llm] stream {"model":"three-level","reasoningEffort":"xhigh","purpose":null}` — the effort chosen with the deck reached the model request on 0.4, and the request header populated `modelSelection.lastUsed`. Reopened picker: switch checked. Real click on the switch: the picker closed (`menuOpen=false`, trigger caption now includes `· Team`) and a native `role="alertdialog"` appeared with 「确认关闭智能体团队协作？」, the two explanatory paragraphs and buttons 取消 / 确认关闭. Real click on 确认关闭: within 0.4 s the dialog was gone, no toast appeared, the picker stayed closed; reopening showed the switch unchecked and the trigger caption back to `Fixture three level，推理等级 Extra high`; `cordis.patch.yml` now had `defaultEnabled: false`. Screenshot `v040-team-confirm-dialog`. |
| Native model list and five-level model on 0.4 | Real click on the centred model row: the marked panel was removed, the menu's role became `group`, a searchbox was present and options listed `DeepSeek-V4.1-Flash-1214`, `DeepSeek-V4-Pro`, the two provider groups and the four Fixture models; the deck was absent while the list was open. Choosing `Fixture five level` closed the picker (trigger `…Fixture five level，推理等级 Medium`); reopening gave `aria-valuemin 0 / max 4`, value `Medium`, fraction 0.25, strength `#4f79f6`, 21 particles and three grey uncrossed dots. Choosing `Fixture three level` again returned to `High`. |
| Light palette and reduced motion on 0.4 | Emulated `prefers-color-scheme: light` live: body `rgb(255,255,255)`, deck still `Medium` with same geometry/particles and strength `#4f79f6`; screenshot `v040-deck-light`. Emulated `prefers-reduced-motion: reduce`: particle `animation-name: none` while 21 particles stayed visible; restoring dark gave body `rgb(21,21,23)` and `dsh-rs-drift, dsh-rs-twinkle` again. |

Observed while preparing the 0.4 scratch run: the throwaway fixture adapter
needed its `prepareCall` model metadata to carry the provider route in 0.4
(`adapter returned invalid exact model metadata … INVALID_MODEL_INFO` until
`{ provider, …model }` was returned); that is a property of the scratch
fixture only and no plugin code was involved. Not verified live for 0.4.0:
the failure-toast path for the new-session default (covered by the unit
harness), touch dragging, and a real provider account. The real desktop
session was not modified by the scratch run.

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

After the desktop app updated to DSH `0.4.0-rc.2`, the desktop profile still
listed `@yx333221c/dsh-reasoning-slider@0.3.1` in its dependencies and
`dsh.profile.bundles`, and the package was present in the profile's
`node_modules`, but the running 0.4 host's active plugin rows did not contain
`reasoning-slider` at all (`list_plugins` reported 263 entries without it), and
the plugin showed as disabled. This matches the declared-range refusal: 0.3.1
declares `^0.3.0-rc.2`, which rejects `0.4.0-rc.2`. (DSH's own launcher line
for the refusal is not captured here; the runtime version was read through
`Runtime.getVersion` as `0.4.0-rc.2` and the declared range was read from the
installed manifest.)

For `0.4.0` the same manager route was used: `remove_bundle` removed the
installed `0.3.1` (`applied`), then `install_bundle` with
`@yx333221c/dsh-reasoning-slider@0.4.0` (resolved from npm; registry shasum
`a9dedc6c9a7b846f5450e57a74725f8abb6e2f48`, the tarball built from release
commit `c5fd23a`) returned `enabled: true`, `version: 0.4.0`,
`application: 'applied'`. The profile's `package.json` dependency now reads
`0.4.0`; the installed `package.json`, `client.js`, `index.js` and `core.js`
are byte-identical to the repository files, and the installed manifest
declares `engines.dsh: ^0.4.0-rc.2`. A fresh `list_plugins` from the running
desktop then reported
`include:reasoning-slider` → `moduleName: @yx333221c/dsh-reasoning-slider`,
`enabled: true`, `fiberPhase: active`, `patchId: reasoning-slider` (total 264
rows).

The running desktop window (DSH `0.4.0-rc.2`) was then inspected through
Windows UI Automation (PowerShell `UIAutomationClient`; the same information
the earlier CUA trees showed):

- the composer model seat read
  `选择模型，当前 DeepSeek-V4.1-Flash · x0.11，推理等级 Max`
  (`helpText: DeepSeek-V4.1-Flash · x0.11 · Max`);
- expanding that seat (read-only, via `ExpandCollapsePattern.Expand`) added
  the deck's rows to the window's automation tree:
  - `Menu` `模型与推理等级`;
  - `MenuItem` `DeepSeek-V4.1-Flash · x0.11 夜间折扣 复杂任务表现更优，但 token 开销更高。`
    — the centred model row (the trailing text is its `::after` hint content);
  - `Slider` `思考强度` with `value=2 min=0 max=2` and the drag hint as
    helpText — the plugin's slider, matching the seat's `Max`;
  - `Button` `智能体团队协作` with Toggle pattern `Off` and
    `helpText: 复杂任务表现更优，但 token 开销更高。`;
- the menu was collapsed again immediately; no value, switch or setting was
  changed in the real desktop window. The full pointer/keyboard/settings
  verification was done on the scratch 0.4.0-rc.2 host described above.

The Host half of `0.4.0` was also live in the running desktop without a
restart: an unauthenticated probe of
`http://127.0.0.1:49993/reasoning-slider/api/prefs` returned `401 Unauthorized`
while `/reasoning-slider/api/nonexistent` returned `404`. The desktop web port
was `49993` in this round (it changes per launch). The authenticated GET/PUT
flow and invalid-input 400/405 responses were exercised on the scratch host.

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
