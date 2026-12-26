// @vitest-environment happy-dom
// No pixel is only a stylesheet value (ADR-0027/0028; UX-1). Every length literal the core stylesheet writes is one
// of three things, and this test says which:
// - the fallback of a Geometry Token the grid writes inline on its root, and then it is the number the grid writes
//   under the core default, Compact, so a fallback is never a second opinion;
// - the default of a Visual Token, named in visualTokenDefaults with its reason;
// - a bare literal, named by its rule, property and value in bareLengths with its reason: something painted that no
//   arithmetic reads.
// Comments are not CSS and are not read. A length is a number with a length unit; zero, a percentage and a
// resolution (dppx, in a media query's prelude) are not lengths. Ported from the C# core's StylesheetLengthTests as
// the C# core left (ADR-0370 section 6, step 3): the root the lengths are held to is the Script Core's.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { columns, mount, painted, trades } from './grid-harness';

const source = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../dotnet/src/ExGrid/Assets/ex-grid.css');

const lengthPattern = /(?<![\w.#-])-?(?:\d+\.?\d*|\.\d+)(?:px|em|rem|ex|ch|lh|rlh|vh|vw|vmin|vmax|vi|vb|svh|lvh|dvh|svw|lvw|dvw|pt|pc|cm|mm|in|q)\b/giu;

const outline = 'an outline is painted outside layout and moves no box the arithmetic reads (ADR-0028: painted, never laid out)';
const rule = 'a rule\'s width is a Visual Token: a gradient or a shadow, painted, never laid out (ADR-0028/0029)';
const devicePixelSteps = 'the --ex-dp fallback table, one Device Pixel per resolution step until the browser tells it (ADR-0090)';
const popover = 'spacing inside a popover or menu, which stands outside the row flow and whose box no arithmetic reads (ADR-0018/0034)';
const notice = 'the Copy Notice\'s spacing and edges: it stands over the rows, outside their flow, and no arithmetic reads its box (ADR-0980)';
const strip = 'the pager\'s and status line\'s padding: a strip outside the scroller, whose height no arithmetic reads (ADR-0015)';
const em = 'a glyph\'s box in the em of the emitted font size (--ex-font-size), so it follows that Geometry Token';
const mark = 'a painted mark on a pseudo-element or a placeholder bar, positioned over its box and laid out nowhere (ADR-0006/0013)';
const visuallyHidden = 'the live region\'s visually-hidden clip, present to assistive technology only (ADR-0033)';
const scrollbar = 'the grid\'s own scrollbar, which the browser lays out and reports as the Scrollbar Gutter (ADR-0013/0021/0029)';
const touchFrame = 'the editing dialog a touch opens, a frame placed in the visual viewport outside the row flow, whose box no arithmetic reads; its targets are 44px for touch and its field at least 16px so that iOS does not zoom (ADR-0700 section 9)';
const groupPanel = 'a chip in the Group Panel, whose band has the header row\'s height and whose chips no arithmetic reads (ADR-0862)';
const calendar = 'painted inside a day of the calendar under a date\'s editor, whose box is the row height\'s token and which no arithmetic reads (ADR-0851)';
const searchBox = 'a button inside the Search Box\'s band, whose height is the header row\'s token and which no arithmetic reads (ADR-0852)';
const filterField = 'painted inside a cell of the Filter Row, whose box is the header row\'s height and the column\'s width and which no arithmetic reads (ADR-0853)';
const emptyMessage = 'inside the box that says no row is there, which stands where the rows would and which no arithmetic reads (ADR-0859)';
const referenceInset = 'a Reference outline\'s painted inset inside a box the grid places (ADR-0058)';

/** The Visual Tokens whose default is a length, as `token literal`, with the reason it is appearance and not geometry. */
const visualTokenDefaults = new Map<string, string>([
    ['--ex-rule-width 1px', rule],
    ['--ex-rule-dp 1px', rule],
    ['--ex-editor-outline 2px', outline],
    ['--ex-grid-focus-outline 1px', outline],
    ['--ex-grid-focus-outline 2px', outline],
    ['--ex-size-tip-outline 1px', outline],
    ['--ex-message-outline 1px', outline],
    ['--ex-scrollbar-width 12px', scrollbar],
    ['--ex-row-panel-padding 8px', 'the room inside a Row Panel\'s own box, round what the Consumer put there: the source says the panel\'s height, and no arithmetic reads what is in it (ADR-0876)'],
    ['--ex-pasting-bar-height 3px', 'the bar a paste under way paints over the root\'s top edge, absolutely placed: a painted mark, never a box the arithmetic reads (ADR-0240 section 12)'],
    ['--ex-group-chip-radius 4px', 'a Group Panel chip\'s painted corner (ADR-0862)'],
    ['--ex-filter-field-radius 3px', filterField],
    ['--ex-dp 1px', 'the Device Pixel\'s own default before the browser\'s resolution is read: a painted line\'s width and inset, never a box the arithmetic reads (ADR-0090)'],
]);

/** The bare length literals, each as `selectors | property | literal`, with the reason it is no geometry.
 * `.ex-resize-grip`'s width is not here: it comes from Grid Metrics (UX-1). */
const bareLengths = new Map<string, string>([
    ['.ex-hashes | max-height | 1lh', 'the first line of a run of #, clipped where the browser broke it, in a row of any height: the text\'s own line, never a box the arithmetic reads (ADR-0016, ADR-0870)'],
    ['.ex-filled-run | max-height | 1lh', 'the first line of a Filled Text\'s repeated character, clipped where the browser broke it: the text\'s own line, never a box the arithmetic reads (ADR-0830)'],
    ['.ex-cell-button | border-radius | 2px', 'a Cell Button\'s painted corner, inside the box the menu button\'s Geometry Tokens give it (ADR-0734)'],
    ['.ex-cell-button | box-shadow | 1px', 'a Cell Button\'s painted edge, an inset shadow that moves no box (ADR-0734)'],
    ['.ex-cell-button::after | inset | 2px', mark],
    ['.ex-cell-bar, .ex-cell-bar-axis | --ex-cell-bar-inset | 2px', 'a Cell Bar\'s painted inset in its cell, absolutely placed: it moves no box and takes no room from the text (ADR-0771)'],
    ['.ex-cell-sparkline | --ex-cell-sparkline-inset | 4px', 'a Cell Sparkline\'s painted inset in its cell, which keeps a dot at its edge whole: absolutely placed, it moves no box, and the room its width takes is the core\'s own sum (ADR-0956)'],
    ['.ex-cell-mark | width | 0.5em', 'a Cell Mark\'s side, half its cell\'s text: absolutely placed, it moves no box and takes no room (ADR-0775)'],
    ['.ex-cell-mark | height | 0.5em', 'a Cell Mark\'s side, half its cell\'s text: absolutely placed, it moves no box and takes no room (ADR-0775)'],
    ['.ex-cell.ex-cell-mark-cell:is(.ex-state-modified, .ex-state-generated)::after | right | 0.5em', 'a state\'s painted mark beside a Cell Mark, by the mark\'s own width and a gap: absolutely placed, it moves no box and takes no room (ADR-0775)'],
    ['.ex-cell.ex-cell-mark-cell:is(.ex-state-modified, .ex-state-generated)::after | right | 3px', 'a state\'s painted mark beside a Cell Mark, by the mark\'s own width and a gap: absolutely placed, it moves no box and takes no room (ADR-0775)'],
    ['.ex-cell-icon-alone > .ex-cell-icon | top | 0.5ex', 'half the height of the text a Cell Icon stands in place of, which it is centred on: it moves the drawing and no box (ADR-0771)'],
    ['.ex-menu-button::before | left | 24px', 'WCAG 2.5.8\'s minimum target: the band a press on the ▾ takes, inside the header cell\'s padding, which no arithmetic reads (ADR-0583)'],
    ['.ex-grid:has(> .ex-scroller > .ex-spacer > .ex-table:focus-visible), .ex-grid[data-ex-focus-visible] | outline-offset | 1px', outline],
    ['.ex-formula-bar > .ex-editor:focus, .ex-formula-bar > .ex-editor:focus-within | outline-offset | -2px', outline],
    ['.ex-focus, .ex-range, .ex-point, .ex-action-chosen | outline-width | 2px', outline],
    ['.ex-focus, .ex-range, .ex-point, .ex-action-chosen | outline-offset | -2px', outline],
    ['.ex-fill-target | outline | 1px', outline],
    ['.ex-fill-target | outline-offset | -1px', outline],
    ['.ex-reference-outline | outline | 2px', outline],
    ['.ex-reference-outline | outline-offset | -2px', outline],
    ['.ex-point.ex-point-on-reference | outline-offset | -4px', outline],
    ['.ex-row-panel-slot:focus-visible | outline-offset | -4px', outline],
    ['.ex-point-dashes | outline | 2px', outline],
    ['.ex-point-dashes | outline-offset | -4px', outline],
    ['.ex-completion-selected | outline | 2px', outline],
    ['.ex-completion-selected | outline-offset | -2px', outline],
    ['.ex-message.ex-message-error | outline | 1px', outline],
    ['[data-ex-notice] | outline | 1px', outline],
    ['[data-ex-notice] | outline-offset | -1px', outline],
    ['.ex-size-tip | outline-offset | -1px', outline],
    ['.ex-editor | outline-offset | -1px', outline],
    ['.ex-grid:not(:focus-within) :is(.ex-viewport, .ex-pinned-rows) .ex-editor | outline-width | 1px', outline],
    ['.ex-key-field.ex-key-field-composing | outline-offset | -1px', outline],
    // The forced-colors block restates states and bands as outlines (ADR-0027).
    ['.ex-cell.ex-changed | outline | 2px', outline],
    ['.ex-cell.ex-changed | outline-offset | -2px', outline],
    ['.ex-cell.ex-match-mark::before | inset | 3px', mark],
    ['.ex-cell.ex-match-mark::before | border | 2px', mark],
    ['.ex-header-cell.ex-match-mark::before, .ex-header-group.ex-match-mark::before | inset | 3px', mark],
    ['.ex-header-cell.ex-match-mark::before, .ex-header-group.ex-match-mark::before | border | 2px', mark],
    ['.ex-cell.ex-state-missing | outline | 1px', outline],
    ['.ex-cell.ex-state-missing | outline-offset | -2px', outline],
    ['.ex-cell.ex-state-modified | outline | 1px', outline],
    ['.ex-cell.ex-state-modified | outline-offset | -2px', outline],
    ['.ex-focus-row | outline | 1px', outline],
    ['.ex-focus-row | outline-offset | -1px', outline],
    ['.ex-focus-column | outline | 1px', outline],
    ['.ex-focus-column | outline-offset | -1px', outline],
    ['.ex-hover-row | outline | 1px', outline],
    ['.ex-hover-row | outline-offset | -1px', outline],
    ['.ex-find-all-list | outline-offset | -1px', outline],

    ['.ex-row-total, .ex-row-total .ex-cell | --ex-tint | 1px', rule],

    ['.ex-grid | --ex-dp | 1px', devicePixelSteps],
    ['.ex-grid | --ex-dp | 0.8px', devicePixelSteps],
    ['.ex-grid | --ex-dp | 0.5px', devicePixelSteps],
    ['.ex-grid | --ex-dp | 0.4px', devicePixelSteps],

    ['.ex-popover | padding | 4px', popover],
    ['.ex-popover | gap | 4px', popover],
    ['.ex-message | padding | 4px', popover],
    ['.ex-popover-filter | gap | 4px', popover],
    ['.ex-popover-filter | padding-top | 4px', popover],
    ['.ex-popover button | padding | 2px', popover],
    ['.ex-popover-list | max-height | 240px', popover],
    ['.ex-popover-list | min-height | 48px', popover],
    ['.ex-popover-actions | gap | 4px', popover],
    ['.ex-popover-join | gap | 12px', popover],
    ['.ex-popover-find-body | gap | 4px', popover],
    ['.ex-width-form | gap | 4px', popover],
    ['.ex-width-form | max-width | 16em', popover],
    ['.ex-width-form-field | width | 8em', popover],
    ['.ex-width-form-field | padding | 2px', popover],
    ['.ex-width-form-field | padding | 4px', popover],
    ['.ex-width-form-field | border | 1px', popover],
    ['.ex-width-form-actions | gap | 4px', popover],
    ['.ex-computed-form | width | 22em', popover],
    ['.ex-computed-form-columns | gap | 4px', popover],
    ['.ex-computed-form-columns | max-height | 7em', popover],
    ['.ex-popover .ex-computed-form-columns button | padding | 1px', popover],
    ['.ex-popover .ex-computed-form-columns button | padding | 8px', popover],
    ['.ex-popover .ex-computed-form-columns button | border | 1px', popover],
    ['.ex-popover .ex-computed-form-columns button | border-radius | 999px', popover],
    ['.ex-find-outcome | min-height | 1.2em', popover],
    ['.ex-find-all | gap | 2px', popover],
    ['.ex-find-all-count | min-height | 1.2em', popover],
    ['.ex-find-all-list | border | 1px', popover],
    ['.ex-select-all::before | width | 1.2em', popover],
    ['.ex-summary-menu | min-width | 12em', popover],
    ['.ex-summary-menu-item | padding | 2px', popover],
    ['.ex-summary-menu-tick | width | 1.4em', popover],

    ['.ex-group-chip | height | 6px', groupPanel],
    ['.ex-group-chip | padding-left | 0.6em', groupPanel],
    ['.ex-group-chip + .ex-group-chip | margin-left | 1.5em', groupPanel],
    ['.ex-group-chip + .ex-group-chip::before | left | -1.1em', mark],
    ['.ex-group-chip + .ex-group-chip::before | width | 0.4em', mark],
    ['.ex-group-chip + .ex-group-chip::before | height | 0.4em', mark],
    ['.ex-group-chip + .ex-group-chip::before | border-width | 0.1em', mark],
    ['.ex-group-chip-remove | width | 24px', 'WCAG 2.5.8\'s minimum target, in a chip no arithmetic reads (ADR-0862)'],
    ['.ex-group-chip-remove::before, .ex-group-chip-remove::after | width | 0.65em', mark],
    ['.ex-group-chip-remove::before, .ex-group-chip-remove::after | border-top | 0.1em', mark],
    ['.ex-group-panel-drop | outline | 2px', outline],
    ['.ex-group-panel-drop | outline-offset | -2px', outline],
    ['.ex-group-chip-before | box-shadow | -3px', mark],
    ['.ex-group-chip-after | box-shadow | 3px', mark],

    ['.ex-search-glass | width | 1em', em],
    ['.ex-search-glass | height | 1em', em],
    ['.ex-search-glass | margin-right | 0.5em', em],
    ['.ex-search-glass::before | border | 0.12em', em],
    ['.ex-search-glass::after | border-top | 0.14em', em],
    ['.ex-cross | width | 24px', searchBox],
    ['.ex-empty | gap | 8px', emptyMessage],
    ['.ex-empty | padding | 8px', emptyMessage],
    ['.ex-empty-clear | border-radius | 4px', emptyMessage],
    ['.ex-empty-clear | padding | 2px', emptyMessage],
    ['.ex-empty-clear | padding | 12px', emptyMessage],
    ['.ex-builder-band | gap | 0.5em', em],
    ['.ex-builder-open:focus-visible | outline-offset | -2px', outline],
    ['.ex-builder | gap | 8px', popover],
    ['.ex-builder | padding | 4px', popover],
    ['.ex-builder-tree | min-height | 48px', popover],
    ['.ex-builder-group | gap | 6px', popover],
    ['.ex-builder-group .ex-builder-group | padding-left | 10px', popover],
    ['.ex-builder-group .ex-builder-group | border-left | 2px', popover],
    ['.ex-builder-head, .ex-builder-condition | gap | 6px', popover],
    ['.ex-builder select, .ex-builder input, .ex-builder button:not(.ex-cross) | padding | 2px', popover],
    ['.ex-builder select, .ex-builder input, .ex-builder button:not(.ex-cross) | padding | 6px', popover],
    ['.ex-builder select, .ex-builder input, .ex-builder button:not(.ex-cross) | border | 1px', popover],
    ['.ex-builder select | padding | 2px', popover],
    ['.ex-builder :is(select, input, button):focus-visible | outline-offset | -1px', outline],
    ['.ex-builder .ex-builder-value | flex | 8em', popover],
    ['.ex-column-panel | gap | 6px', popover],
    ['.ex-column-panel | padding | 4px', popover],
    ['.ex-column-panel | width | 20em', popover],
    ['.ex-column-panel-search, .ex-column-panel .ex-popover-actions button | padding | 2px', popover],
    ['.ex-column-panel-search, .ex-column-panel .ex-popover-actions button | padding | 6px', popover],
    ['.ex-column-panel-search, .ex-column-panel .ex-popover-actions button | border | 1px', popover],
    ['.ex-column-panel :is(input, button):focus-visible | outline-offset | -1px', outline],
    ['.ex-column-panel-all | gap | 6px', popover],
    ['.ex-column-panel-all | padding | 6px', popover],
    ['.ex-column-panel-list | min-height | 48px', popover],
    ['.ex-column-panel-list | border-top | 1px', popover],
    ['.ex-column-panel-list | border-bottom | 1px', popover],
    ['.ex-column-panel-head | padding | 4px', popover],
    ['.ex-column-panel-head | padding | 6px', popover],
    ['.ex-column-panel-head | font-size | 0.85em', popover],
    ['.ex-column-panel-none | padding | 8px', popover],
    ['.ex-column-panel-none | padding | 6px', popover],
    ['.ex-column-panel-row | padding | 1px', popover],
    ['.ex-column-panel-row | padding | 1.25em', popover],
    ['.ex-column-panel-label | gap | 6px', popover],
    ['.ex-column-panel-label | padding | 2px', popover],
    ['.ex-column-panel-handle | width | 18px', popover],
    ['.ex-column-panel-handle | background | 1px', popover],
    ['.ex-column-panel-handle | background | 1.5px', popover],
    ['.ex-column-panel-handle | background | 5px', popover],
    ['.ex-column-panel-handle | padding | 6px', popover],
    ['.ex-column-panel-handle | padding | 4px', popover],
    ['.ex-column-panel .ex-column-panel-move | width | 24px', popover],
    ['.ex-column-panel .ex-column-panel-move | height | 24px', popover],
    ['.ex-column-panel-move::before | width | 6px', popover],
    ['.ex-column-panel-move::before | height | 6px', popover],
    ['.ex-column-panel-move::before | border-width | 1.5px', popover],
    ['.ex-column-panel-move::before | transform | 2px', popover],
    ['.ex-column-panel-down::before | transform | -2px', popover],
    ['.ex-column-panel-before::after, .ex-column-panel-after::after | height | 2px', popover],
    ['.ex-column-panel-before::after | top | -1px', popover],
    ['.ex-column-panel-after::after | bottom | -1px', popover],
    ['.ex-builder .ex-cross | height | 1.6em', popover],
    ['.ex-cross::before, .ex-cross::after | width | 0.8em', em],
    ['.ex-cross::before, .ex-cross::after | border-top | 0.12em', em],
    ['.ex-filter-cell | padding | 3px', filterField],
    ['.ex-filter-cell | padding | 4px', filterField],
    ['.ex-filter-field | padding | 4px', filterField],
    ['.ex-filter-field | border | 1px', filterField],
    ['.ex-filter-field:focus | outline-offset | -1px', outline],
    ['.ex-filter-field[aria-invalid] | outline | 1px', outline],
    ['.ex-filter-field[aria-invalid] | outline-offset | -1px', outline],
    ['.ex-search-box:focus-within | outline-offset | -2px', outline],

    ['.ex-pager, .ex-status | padding | 4px', strip],
    ['.ex-summary | min-height | 1lh', strip],

    ['.ex-mark | width | 1em', em],
    ['.ex-mark | height | 1em', em],

    ['.ex-header-group-toggle::before, .ex-row-toggle::before | width | 1em', em],
    ['.ex-header-group-toggle::before, .ex-row-toggle::before | height | 1em', em],
    ['.ex-hidden-mark | width | 6px', mark],
    ['.ex-hidden-mark | height | 6px', mark],
    ['.ex-cell.ex-state-modified::after | width | 6px', mark],
    ['.ex-cell.ex-state-modified::after | height | 6px', mark],
    ['.ex-cell.ex-state-generated::after | top | 1px', mark],
    ['.ex-cell.ex-state-generated::after | right | 1px', mark],
    ['.ex-cell.ex-state-generated::after | width | 9px', mark],
    ['.ex-cell.ex-state-generated::after | height | 9px', mark],
    ['.ex-placeholder::after | border-radius | 2px', mark],

    ['.ex-announce | width | 1px', visuallyHidden],
    ['.ex-announce | height | 1px', visuallyHidden],
    ['.ex-announce | margin | -1px', visuallyHidden],

    ['.ex-scroller::-webkit-scrollbar-thumb | border | 2px', scrollbar],

    ['.ex-reference-outline | padding | 3px', referenceInset],

    ['.ex-copy-notice | padding | 16px', notice],
    ['.ex-copy-notice-box | gap | 12px', notice],
    ['.ex-copy-notice-box | padding | 6px', notice],
    ['.ex-copy-notice-box | padding | 12px', notice],
    ['.ex-copy-notice-box | outline | 1px', outline],
    ['.ex-copy-notice-box | border-radius | 4px', notice],
    ['.ex-copy-notice-box | box-shadow | 2px', notice],
    ['.ex-copy-notice-box | box-shadow | 8px', notice],
    ['.ex-copy-notice-cancel | gap | 6px', notice],
    ['.ex-copy-notice-cancel | border | 1px', notice],
    ['.ex-copy-notice-cancel | border-radius | 3px', notice],
    ['.ex-copy-notice-cancel | padding | 1px', notice],
    ['.ex-copy-notice-cancel | padding | 8px', notice],
    ['.ex-copy-notice-cancel > kbd | font-size | 0.85em', notice],
    ['.ex-copy-notice-cancel | min-height | 44px', touchFrame],
    ['.ex-copy-notice-cancel | min-width | 44px', touchFrame],
    ['.ex-copy-notice-cancel | padding-left | 16px', touchFrame],
    ['.ex-copy-notice-cancel | padding-right | 16px', touchFrame],
    ['.ex-edit-dialog | padding | 12px', touchFrame],
    ['.ex-edit-dialog | gap | 8px', touchFrame],
    ['.ex-edit-dialog | box-shadow | 4px', touchFrame],
    ['.ex-edit-dialog | box-shadow | 16px', touchFrame],
    ['.ex-edit-dialog .ex-editor.ex-editor-framed | min-height | 44px', touchFrame],
    ['.ex-edit-dialog .ex-editor.ex-editor-framed | font-size | 16px', touchFrame],
    ['.ex-edit-dialog .ex-editor.ex-editor-framed | font-size | 1em', touchFrame],
    ['.ex-completion.ex-completion-framed | min-height | 44px', touchFrame],
    ['.ex-completion.ex-completion-framed | max-height | 176px', touchFrame],
    ['.ex-completion-framed .ex-completion-item | line-height | 44px', touchFrame],
    ['.ex-completion-framed .ex-completion-item | font-size | 16px', touchFrame],
    ['.ex-completion-framed .ex-completion-item | font-size | 1em', touchFrame],
    ['.ex-completion.ex-completion-framed.ex-calendar | --ex-calendar-day | 44px', touchFrame],
    ['.ex-calendar-name | font-size | 0.8em', calendar],
    ['.ex-calendar-day[aria-current="date"] | outline | 1px', calendar],
    ['.ex-calendar-day[aria-current="date"] | outline-offset | -3px', calendar],
    ['.ex-edit-dialog .ex-editor.ex-editor-framed.ex-editor-lines | height | 7.5em', touchFrame],
    ['.ex-edit-dialog .ex-editor.ex-editor-framed.ex-editor-lines | padding-block | 8px', touchFrame],
    ['.ex-edit-dialog-actions | gap | 8px', touchFrame],
    ['.ex-edit-dialog-button | min-height | 44px', touchFrame],
    ['.ex-edit-dialog-button | min-width | 88px', touchFrame],
    ['.ex-edit-dialog-button | padding | 16px', touchFrame],
]);

interface Found {
    readonly selectors: string;
    readonly property: string;
    readonly literal: string;
    readonly fallbackOf: string | undefined;
}

const nameOf = (found: Found): string =>
    `${found.selectors} { ${found.property}: … ${found.literal} … }${found.fallbackOf === undefined ? '' : ` (fallback of ${found.fallbackOf})`}`;

/** The token of the innermost `var()` whose fallback holds the position, if any. */
function fallbackOf(value: string, position: number): string | undefined {
    let innermost: string | undefined;
    for (const read of value.matchAll(/var\(\s*(?<token>--[\w-]+)\s*,/gu)) {
        let depth = 1;
        let end = read.index + read[0].length;
        for (; end < value.length && depth > 0; end++) {
            if (value[end] === '(') depth++;
            else if (value[end] === ')') depth--;
        }
        if (position >= read.index + read[0].length && position < end) innermost = read.groups?.['token'];
    }
    return innermost;
}

/** Every non-zero length in a stylesheet's declarations, with the token whose fallback it stands in, if any. */
function lengths(css: string): Found[] {
    const found: Found[] = [];
    for (const ruleMatch of css.matchAll(/(?<selectors>[^{}]+)\{(?<body>[^{}]*)\}/gu)) {
        const selectors = (ruleMatch.groups?.['selectors'] ?? '').replace(/\s+/gu, ' ').trim(); // oxlint-disable-line ex-grid/no-stand-in-default -- the pattern's groups are always set when it matches
        for (const declaration of (ruleMatch.groups?.['body'] ?? '').split(';')) { // oxlint-disable-line ex-grid/no-stand-in-default -- the pattern's groups are always set when it matches
            const colon = declaration.indexOf(':');
            if (colon < 0) continue;
            const property = declaration.slice(0, colon).trim();
            const flat = declaration.slice(colon + 1).trim().replace(/\s+/gu, ' ');
            for (const length of flat.matchAll(lengthPattern)) {
                if (Number.parseFloat(length[0]) === 0) continue;
                found.push({ selectors, property, literal: length[0], fallbackOf: fallbackOf(flat, length.index) });
            }
        }
    }
    return found;
}

/** The core stylesheet's source, its comments taken out. */
const coreStylesheet = (): string => fs.readFileSync(source, 'utf8').replace(/\/\*[\s\S]*?\*\//gu, '');

/** The Geometry Tokens an untouched grid writes inline on its root, Compact's. */
async function emittedGeometryTokens(): Promise<Map<string, string>> {
    const { root } = mount({ columns, rows: trades(5), viewportHeight: 200 });
    await painted();
    return new Map([...(root.getAttribute('style') ?? '').matchAll(/(?<token>--ex-[\w-]+)\s*:\s*(?<value>[^;]+)/gu)] // oxlint-disable-line ex-grid/no-stand-in-default -- a root with no style emits no token, which the checks below then refuse by name
        .map(token => [token.groups?.['token'] ?? '', (token.groups?.['value'] ?? '').trim()])); // oxlint-disable-line ex-grid/no-stand-in-default -- the pattern's groups are always set when it matches
}

describe('the core stylesheet\'s lengths', () => {
    it('ADR-0027/0028, UX-1: every length in ex-grid.css is a Geometry Token\'s own fallback, a Visual Token\'s default, or a named painted value', async () => {
        const css = coreStylesheet();
        const found = lengths(css);
        const emitted = await emittedGeometryTokens();

        // Nothing escapes the reading: a length outside a declaration, in a selector or an at-rule's prelude, would
        // be counted here and not above.
        expect([...css.replace(/\s+/gu, ' ').matchAll(lengthPattern)].filter(m => !/^-?[0.]+[a-z]+$/iu.test(m[0]))).toHaveLength(found.length);

        const offenders: string[] = [];
        for (const length of found) {
            const token = length.fallbackOf;
            const value = token === undefined ? undefined : emitted.get(token);
            if (token !== undefined && value !== undefined) {
                // A Geometry Token's fallback stands only where the root's inline value does not reach; it may only
                // repeat that value, never hold a number of its own.
                if (value !== length.literal) offenders.push(`${nameOf(length)}: the root emits ${token}: ${value}`);
            } else if (token !== undefined) {
                if (!visualTokenDefaults.has(`${token} ${length.literal}`)) offenders.push(`${nameOf(length)}: a length default of a token neither emitted by the grid nor a listed Visual Token`);
            } else if (!bareLengths.has(`${length.selectors} | ${length.property} | ${length.literal}`)) {
                offenders.push(`${nameOf(length)}: a bare length — geometry comes from Grid Metrics (ADR-0027/0028)`);
            }
        }
        expect(offenders).toEqual([]);

        // An allowance nothing uses any more is removed, so the list stays what the sheet holds.
        expect([...bareLengths.keys()].filter(key => !found.some(l => l.fallbackOf === undefined && `${l.selectors} | ${l.property} | ${l.literal}` === key))).toEqual([]);
        expect([...visualTokenDefaults.keys()].filter(key => !found.some(l => `${l.fallbackOf} ${l.literal}` === key))).toEqual([]);
    });

    it('ADR-0027, UX-1: the check above refuses the grip\'s old bare width, and a geometry fallback that differs from what the grid emits', async () => {
        const emitted = await emittedGeometryTokens();
        expect(emitted.get('--ex-resize-grip-width')).toBe('5px');
        expect(emitted.get('--ex-column-guide-width')).toBe('2px');

        const bare = lengths('.ex-resize-grip { position: absolute; width: 5px; }');
        expect(bare).toHaveLength(1);
        expect(bare[0]?.fallbackOf).toBeUndefined();
        expect(bareLengths.has('.ex-resize-grip | width | 5px')).toBe(false);

        const fallback = lengths('.ex-resize-grip { width: var(--ex-resize-grip-width, 6px); }');
        expect(fallback.map(l => [l.fallbackOf, l.literal])).toEqual([['--ex-resize-grip-width', '6px']]);
        expect(emitted.get('--ex-resize-grip-width')).not.toBe('6px');

        // A length in a nested function inside the fallback is still that token's fallback.
        expect(lengths('.x { top: calc(var(--ex-outline-width, calc(2px + 0px)) * 2); }').map(l => l.fallbackOf)).toEqual(['--ex-outline-width']);
    });
});
