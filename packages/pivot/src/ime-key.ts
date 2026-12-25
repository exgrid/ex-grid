// Which keys are an input method's own.

/**
 * Whether a keydown is an input method's: one typed while it composes, or the one that ends a composition. Safari
 * tells that one after `compositionend`, no longer composing, and 229 as its code is all that says whose it was
 * (ADR-0080's note of 2026-12-25). Its Enter confirms a candidate and its Escape lets one go, and neither is this
 * package's to answer.
 */
export function isImeKey(event: KeyboardEvent): boolean {
    return event.isComposing || event.keyCode === 229;
}
