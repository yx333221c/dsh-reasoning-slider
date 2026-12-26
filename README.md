# Reasoning slider

A Codex-style reasoning deck **inside the DeepSeek Harness model picker**. Open
the model picker as usual: the popup becomes a rounded dark panel with the
current model name centred in the middle, the reasoning level above it, and a
purple gradient pill slider below. Dragging the white thumb replaces the native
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
- **Free drag, snap on release.** The thumb follows the pointer continuously
  and is not pulled to a stop while moving. A dot for every offered level sits
  in a lane under the pill, so all stops stay visible in both states: filled
  (accent violet) once the coloured fill has reached them, unfilled (neutral
  grey) before that. On release the thumb snaps to the nearest stop and saves
  once; releasing on the stop where the drag began saves nothing. Arrow keys
  step a stop, Home/End jump to the ends, PageUp/PageDown jump a third.
- **Brief highest-level celebration.** Committing the highest stop (release or
  keyboard) and having the Host accept it plays a short glow, sheen and sparkle
  burst around the thumb, then the thumb keeps an `∞` mark. It never plays on
  open, on a model that merely loads at its top level, or on failure, and it
  honours `prefers-reduced-motion`.
- **Agent teamwork as a switch.** The bottom row is a real `role="switch"`
  inline; no detail pane. Turning it on saves immediately. Turning it off in a
  conversation that already recorded a model selection closes the picker and
  asks for confirmation first (same wording and warning as the native flow)
  before calling `agentTeams.setEnabled`. Subagent sessions hide the switch, as
  before. Failures leave the switch on the durable value and report through
  the picker's toast or the dialog.
- **Session-scoped.** Changes apply to the session the picker belongs to. The
  next model request uses the new effort; a running step keeps the one it
  started with. A fresh session shows the deployment's saved default effort
  until you change it.
- **Theme-aware.** Panel surfaces, text, borders and focus rings use
  `--dsw-alias-*` tokens, so light and dark themes and the active language
  (English / 中文) are followed. The purple pill uses the theme's static violet
  palette because the alias set has no accent-purple token.

中文说明见 [README.zh.md](README.zh.md)。

## Install

**Prerequisites:** DSH `0.3.0-rc.2` or a later `0.3.x` (`engines.dsh` is
`^0.3.0-rc.2`). The plugin is plain ESM: there is no build step at install time and no runtime
dependencies; the committed `client.js` is ready to serve.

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

### Uninstall

```sh
dsh plugin --profile <name> remove @yx333221c/dsh-reasoning-slider
```

Without the CLI, remove the dependency and the bundle entry from the profile's
`package.json`, run `pnpm install` in the profile directory, and restart.

## Verify it is working

Open any session and click the model chip at the bottom of the composer. The
picker should show the reasoning level on top, the model name centred with a
chevron, the purple pill slider with a dot per offered level under it, and the
agent teamwork switch at the bottom. Drag the thumb slowly: it should move
freely and snap to the nearest stop only when you let go; dots under the filled
part are violet, the rest grey. Drag to the top and release: a brief sparkle
and glow plays and the thumb shows `∞`. The trigger caption updates to the same
level, and the next request uses it. Click the centred model name: the native
model list opens unchanged.

## Limitations

- Only levels the selected model advertises are offered; there is no arbitrary
  effort or numeric token budget (DSH exposes categorical effort ids).
- A model without reasoning metadata shows a disabled placeholder.
- Changes apply to the next model request; a running step is not interrupted.
- Addressed (non-continuable) subagents are read-only.
- The deck styles itself inside the shipped picker's DOM (hiding the native
  effort row and the shipped teamwork summary while open). A future DSH
  release that changes those internals may need a matching update; the model
  list and trigger are not replaced.

More detail: [docs/DETAIL.md](docs/DETAIL.md).

## License

MIT
