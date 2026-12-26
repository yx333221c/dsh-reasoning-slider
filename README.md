# Reasoning slider

A Codex-style reasoning effort slider for the DeepSeek Harness composer. The
slider sits in the composer tool row right before the model picker, shows the
current model's advertised thinking levels from least to most effort, and
applies the chosen level to the current session through DSH's own model
selection.

- **Model-aware.** Stops come from the selected model's catalog metadata
  (`model.reasoning.efforts`); a model that advertises `low / high / xhigh`
  gets three stops, one that advertises five gets five. Adapter-invented ids
  and names are shown as-is. A model with a single level shows a disabled
  track; one without reasoning metadata shows a muted placeholder.
- **Session-scoped.** Changes apply to the session the slider is in and follow
  DSH's own rules: the next model request uses the new effort, a running step
  keeps the one it started with. The shipped model picker stays in sync, and a
  fresh session shows the deployment's saved default effort until you change
  it.
- **Codex-style feel.** Drag with live preview, release to commit one change;
  arrow keys step, Home/End jump; a hover/focus tooltip says what the slider does;
  failures revert the thumb, show the Host's reason with Retry, and refresh
  the model's offered stops.
- **Theme-aware.** Uses `--dsw-alias-*` tokens and the host's focus ring, so it
  follows light and dark themes and the active language (English / 中文).

中文说明见 [README.zh.md](README.zh.md)。

## Install

**Prerequisites:** DSH `0.3.0-rc.2` or a later `0.3.x` (`engines.dsh` is
`^0.3.0-rc.2`). The plugin is plain ESM: there is no build step at install time and no runtime
dependencies; the committed `client.js` is ready to serve.

### With the DSH CLI

Once published to npm:

```sh
dsh plugin --profile <name> add @yx333221c/dsh-reasoning-slider
```

Before npm publication, or for a pinned source install:

```sh
dsh plugin --profile <name> add github:yx333221c/dsh-reasoning-slider
```

From a local checkout (development):

```sh
dsh plugin --profile <name> add <path-to-checkout>
```

### Without a CLI (DSH Desktop)

DSH Desktop has no `dsh` command on PATH. Install the bundle into the desktop
profile by hand:

1. Add the package to the `dependencies` of the desktop profile's
   `package.json` (`%USERPROFILE%\.dsh\profiles\desktop\package.json`):

   ```json
   "@yx333221c/dsh-reasoning-slider": "link:<path-to-checkout>"
   ```

   or, from a packed tarball, `"file:<path-to-tarball>"`.

2. Add `@yx333221c/dsh-reasoning-slider` to the same file's
   `dsh.profile.bundles` array.
3. Install the profile's dependencies:
   `pnpm install --dir "%USERPROFILE%\.dsh\profiles\desktop"` (or run
   `dsh plugin --profile desktop add <path-to-checkout>` if you do have the
   CLI).
4. Restart DSH Desktop.

Alternatively, open **Plugins → Add plugin** in the app and choose the local
package directory; the Plugin Manager adds both the dependency and the bundle
row.

### Uninstall

```sh
dsh plugin --profile <name> remove @yx333221c/dsh-reasoning-slider
```

Without the CLI, remove the dependency and the bundle entry from the profile's
`package.json`, run `pnpm install` in the profile directory, and restart.

## Verify it is working

Open any session. Immediately left of the model picker in the composer tool row
you should see a small chip with a label (`思考` / `Reasoning`), a track with a
thumb and tick marks, and the current level's name (`High`, `Extra high`, …).
Drag the thumb: the value caption follows the pointer and saves on release. The
model picker's own effort caption updates to the same level. Switch the
language in Settings and the label changes without a reload.

## Limitations

- Only levels the selected model advertises are offered; there is no arbitrary
  effort or numeric token budget (DSH exposes categorical effort ids).
- A model without reasoning metadata shows a disabled placeholder.
- Changes apply to the next model request; a running step is not interrupted.
- Addressed (non-continuable) subagents are read-only.

More detail: [docs/DETAIL.md](docs/DETAIL.md).

## License

MIT
