/**
 * Reasoning slider — Host half.
 *
 * This is a pure UI plugin: the slider lives in the composer tool row and
 * writes through DSH's own model selection, so nothing here changes a prompt,
 * a tool, or a stored setting. The Host entry exists so the bundle appears in
 * the Loader tree and its client declaration is discovered.
 */

/** Cordis plugin name. */
export const name = 'reasoning-slider'

/** Host plugin body: no host-side behavior for this surface plugin. */
export function apply() {}
