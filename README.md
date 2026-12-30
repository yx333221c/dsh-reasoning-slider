# Reasoning slider

A Codex-style reasoning deck **inside the DeepSeek Harness model picker**. Open
the model picker as usual: the popup becomes a rounded panel with the current
model name centred in the middle, the reasoning level above it, and a slim,
fully rounded pill slider below. Dragging the white thumb replaces the native
reasoning-level row, and agent teamwork is a direct switch at the bottom.

- **The model list is unchanged.** The centred model name is the shipped model
  row, restyled: click it (or the chevron) and the native searchable, grouped
  model list opens exactly as before. The shipped trigger chip keeps its model
  name and effort caption.
- **Model-aware stops.** Stops come from the selected model's catalog metadata
  (`model.reasoning.efforts`): a model advertising `low / high / xhigh` gets
  three stops, one advertising five gets five. Adapter-invented ids and names
  are shown as-is. A model with a single level shows a disabled track; one
  without reasoning metadata shows a muted placeholder.
- **The slider replaces the native effort selector.** The old "Reasoning
  level ›" row is hidden while the deck is open and keyboard focus skips it.
  The slider drives DSH's own session model selection (`session.selectModel` /
  `subagents.selectModelByUser`), so the trigger caption and the next request
  use the chosen level.
- **Slim pill, level dots inside it.** The track is a thin capsule (22 px high,
  fully rounded ends) with a smaller 26 px plain white thumb — no `∞` mark; the
  infinity glyph belonged to another product's "persistent" mode and is not
  shown here. A dot for every offered level sits **inside the pill** on its
  centre line. Crossed dots are lit; dots ahead of the fill are neutral grey.
- **Colour follows strength.** The fill is a blue → violet gradient by default
  (`#3b82f6` → `#8b5cf6`). The fill is revealed progressively as strength
  rises and the level header takes the blended colour at the current strength,
  so the bar and the heading visibly move from blue at the lowest level to
  violet at the highest.
- **Free drag, snap on release.** The thumb follows the pointer continuously
  and is not pulled to a stop while moving. On release it snaps to the nearest
  stop and saves once; releasing on the stop where the drag began saves
  nothing. Arrow keys step a stop, Home/End jump to the ends, PageUp/PageDown
  jump a third.
- **Particle effect — on by default, switchable.** When on, the part of the
  pill the slider has crossed shows a field of **drifting**, twinkling dots
  and four-point sparkles (17 dots + 4 sparkles) **instead of** the level dots
  in that region. The particles are not fixed: each one slowly floats back and
  forth along its own path (different direction, distance and period; the
  sparkles also spin a full turn) while fading in and out, clipped to the
  crossed part of the pill. They are present at rest, grow with the fill while
  you drag, and cover the crossed dots; only the uncrossed dots ahead of the
  fill remain visible. When off, there are no particles at all: only the
  strength colours and one dot per level inside the pill. The effect is no
  longer tied to releasing at the top; there is no one-shot celebration. The
  motion is pure CSS animation (no timers) and honours
  `prefers-reduced-motion` (particles remain as static specks).
- **Settings page: 「思考强度滑块」 / "Reasoning slider".** Open **Settings** and
  pick the plugin's section in the left navigation (between Remote connection
  and the footer). It offers:
  - **Strength colours** — a native colour picker and a hex text field for the
    **low-strength colour** and the **high-strength colour**, with a live
    preview pill that is itself a **draggable mini slider**: grab its white
    thumb and drag it (or focus it and use ←/→, PageUp/PageDown, Home/End) to
    try the gradient, particles and dots at any strength from 0 % to 100 %.
    The preview shows the current colours and the particle switch's state
    (moving particles when on, in-pill dots when off) and displays the
    strength colour and percentage for the position you drag to. It is only a
    preview: moving it changes no preference and never changes the model's
    reasoning level; its position is kept while the settings page stays open.
    Hex values are validated (`#rrggbb`); an invalid entry shows an inline
    message and restores the saved colour on blur.
  - **Particle effect** — a switch to show or hide the particle field, with a
    short explanation that changes with the state.
  - **Restore defaults** — back to blue → violet with particles on.

  Changes apply immediately to an open deck and are saved for the current DSH
  home (`reasoning-slider.json` under `DSH_HOME`, default `~/.dsh`). The
  settings page shows "Saving…" while writing and "Saved" briefly on success.
- **Agent teamwork as a switch, with a hover hint.** The bottom row is a real
  `role="switch"` inline; no detail pane. While the pointer rests on the switch
  (or it has keyboard focus), the centred model name is temporarily replaced
  **in place** by the short hint `复杂任务表现更优，但 token 开销更高。`
  (English: "Better on complex tasks, but uses more tokens."). Moving away or
  blurring restores the model name; nothing shifts. The same text is the
  switch's accessible description and tooltip. Turning teamwork on saves
  immediately. Turning it off in a conversation that already recorded a model
  selection closes the picker and asks for confirmation first (same wording
  and warning as the native flow) before calling `agentTeams.setEnabled`.
  Subagent sessions hide the switch, as before. Failures leave the switch on
  the durable value and report through the picker's toast or the dialog.
  On DSH 0.4 the switch also remembers the choice as the default for new root
  sessions, exactly like the shipped teamwork switch: after the session value
  is saved the plugin writes `agent-team.defaultEnabled` through the client
  `configForms` service. If that second save cannot be confirmed, the session
  value still stands and a short warning toast says the new-session default
  may not have been saved (the same wording as the shipped switch).
- **Session-scoped.** Changes apply to the session the picker belongs to. The
  next model request uses the new effort; a running step keeps the one it
  started with. A fresh session shows the deployment's saved default effort
  until you change it.
- **Theme-aware.** Panel surfaces, text, borders, focus rings and the settings
  page use `--dsw-alias-*` tokens, so light and dark themes and the active
  language (English / 中文) are followed. The gradient endpoints are the user's
  colours (or the blue/violet defaults) carried as CSS custom properties; all
  other colours are token references.

中文说明见 [README.zh.md](README.zh.md)。

## Install

**Prerequisites:** DSH `0.4.0-rc.2` or a later `0.4.x` (`engines.dsh` is
`^0.4.0-rc.2`; verified against `0.4.0-rc.2`). DSH `0.3.x` needs plugin release `0.3.1`, which
declares `^0.3.0-rc.2`; DSH refuses to load a release whose declared range excludes the running
version. The plugin is plain ESM: there is no build step at install time and no runtime
dependencies; the committed `client.js` is ready to serve. The Host half (`index.js`) needs the
bundled web server for the settings route; on a DSH build without it the deck still works with the
default appearance and the settings page reports that it could not save.

### With the DSH CLI

From npm:

```sh
dsh plugin --profile <name> add @yx333221c/dsh-reasoning-slider
```

From source, or for a pinned version:

```sh
dsh plugin --profile <name> add github:yx333221c/dsh-reasoning-slider
```

From a local checkout (development):

```sh
dsh plugin --profile <name> add <path-to-checkout>
```

### Without a CLI (DSH Desktop)

DSH Desktop has no `dsh` command on PATH. Either open **Plugins → Add plugin**
in the app and point it at the package, or edit the profile by hand:

1. Add the package to the `dependencies` of the desktop profile's
   `package.json` (`%USERPROFILE%\.dsh\profiles\desktop\package.json`):

   ```json
   "@yx333221c/dsh-reasoning-slider": "<version>"
   ```

   or, from a local checkout, `"link:<path-to-checkout>"`.
2. Add `@yx333221c/dsh-reasoning-slider` to the same file's
   `dsh.profile.bundles` array.
3. Install the profile's dependencies:
   `pnpm install --dir "%USERPROFILE%\.dsh\profiles\desktop"`.
4. Restart DSH Desktop.

### Upgrading

Replace the installed package with the new version (or run the add command
again with the new version) and reload the window; restart DSH Desktop if the
Host half changed. Upgrading from 0.2 to 0.3 added the Host preferences route
(restart once if the settings page reports that it cannot save). The 0.3.1
tweak only changes the browser half: moving particles and a draggable settings
preview. **0.4.0** is the DSH `0.4.0-rc.2` compatibility release: the declared
range is now `^0.4.0-rc.2`, the client's associated service keys use the 0.4
`remote:<namespace>` spelling, and the teamwork switch mirrors the 0.4
new-session default behaviour. Install `0.4.0` on DSH `0.4.x`; stay on
`0.3.1` for DSH `0.3.x`. On DSH `0.4.0-rc.2` the plugin reloads into the
running window after the upgrade; restart DSH Desktop once if the window does
not pick up the re-enabled plugin.

### Uninstall

```sh
dsh plugin --profile <name> remove @yx333221c/dsh-reasoning-slider
```

Without the CLI, remove the dependency and the bundle entry from the profile's
`package.json`, run `pnpm install` in the profile directory, and restart.
Appearance preferences live in `reasoning-slider.json` under the DSH home and
can be deleted; they are ignored when the plugin is not installed.

## Verify it is working

Open any session and click the model chip at the bottom of the composer. The
picker should show the reasoning level on top, the model name centred with a
chevron, the slim pill slider with a small plain white thumb and no `∞`, and
  the agent teamwork switch at the bottom. By default the crossed part of the
  pill is filled with a blue → violet gradient and particles that drift and
  twinkle instead of dots, while dots ahead of the fill sit inside the pill.
  Drag the thumb slowly:
it should move freely and snap to the nearest stop only when you let go; the
heading colour shifts with the fill. Switch particles off in Settings →
Reasoning slider: every stop now shows as a dot inside the pill, lit where the
  fill has passed and grey ahead of it. Change the two colours in the same
  section: the preview, the open deck and the deck after a reload use them.
  Drag the preview's own white thumb: the fill follows it, the readout shows
  the percentage and blended colour, and the deck's reasoning level stays
  untouched.
Hover the teamwork switch: the model name is replaced in place by the short
hint and returns when the pointer leaves. The trigger caption updates to the
same level, and the next request uses it. Click the centred model name: the
native model list opens unchanged.

## Limitations

- Only levels the selected model advertises are offered; there is no arbitrary
  effort or numeric token budget (DSH exposes categorical effort ids).
- A model without reasoning metadata shows a disabled placeholder.
- A single-level model shows a disabled pill with its one dot and no
  particles (nothing can be crossed).
- Changes apply to the next model request; a running step is not interrupted.
- Addressed (non-continuable) subagents are read-only.
- Appearance preferences are global to the DSH home, not per profile or per
  session; the reasoning level itself remains per session.
- The colour values are plain sRGB hex (`#rrggbb`); the gradient blends
  linearly between the two chosen endpoints. The level header uses the colour
  blended at the current strength; an explicit selection is shown at full
  strength, a not-yet-explicit default slightly muted.
- The deck styles itself inside the shipped picker's DOM (hiding the native
  effort row and the shipped teamwork summary while open) and draws the hover
  hint as a pseudo-element on the shipped model row. A future DSH release that
  changes those internals may need a matching update; the model list and
  trigger are not replaced.
- Saving preferences requires the Host route; if it is unreachable the deck
  still works with the defaults and the settings page shows the error inline.

More detail: [docs/DETAIL.md](docs/DETAIL.md).

## License

MIT
