// A drag on a chart selects none of the page's text. The stylesheet says so of what is pressed (`user-select: none`), which
// Chrome, Edge and Firefox take for the whole drag. WebKit, Safari's engine, begins a selection from it all the same, and
// selects the page's text as soon as the pointer is over it. Text of the chart's own that can be selected, a note's or its
// table's, is selected as ever.

const takesNoText = (target: EventTarget | null): boolean =>
    target instanceof Element && getComputedStyle(target).getPropertyValue('-webkit-user-select') === 'none';

/** Hears `selectstart`: a selection that begins where none may is refused. */
export function refuseSelection(event: Event): void {
    if (takesNoText(event.target)) event.preventDefault();
}

/** Hears `mousedown`: a press with Shift held would extend the page's selection, or the caret a click left in it, from
 * where that stands, which is no `selectstart` of the chart's. So it is let go of first. */
export function dropSelection(event: MouseEvent): void {
    if (event.shiftKey && takesNoText(event.target) && event.target instanceof Element) event.target.ownerDocument.getSelection()?.removeAllRanges();
}
