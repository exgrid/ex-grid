// A button the grid draws without a ground says its own colour (ADR-0029; ADR-0009, ADR-0130). A page styles its
// buttons by the element, `button { background: …; color: #fff }`, and such a rule reaches every button of the built-in
// Chrome. A rule of the grid's that takes the ground away and leaves the colour to the page puts the page's letters on
// the grid's ground: white on white, for "(Select All)" and the figures menu until 2026-12-26.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const source = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../dotnet/src/ExGrid/Assets/ex-grid.css');

/** The rules that take a ground away and say no colour, each with the reason it needs none: it paints no text of a button. */
const noButtonsText = new Map<string, string>([
    ['.ex-cell-bar[data-ex-fade="right"]', 'a Cell Bar is painted beneath its cell\'s text and holds none (ADR-0771)'],
    ['.ex-cell-bar[data-ex-fade="left"]', 'a Cell Bar is painted beneath its cell\'s text and holds none (ADR-0771)'],
    ['.ex-cell-bar, .ex-cell-bar[data-ex-fade]', 'a Cell Bar is painted beneath its cell\'s text and holds none (ADR-0771)'],
    ['.ex-scroller::-webkit-scrollbar', 'the scrollbar\'s own box (ADR-0029)'],
    ['.ex-scroller::-webkit-scrollbar-corner', 'the scrollbar\'s own box (ADR-0029)'],
    ['.ex-reference-text + .ex-reference-text-shown', 'an editor\'s field over its coloured text, which is no button (ADR-0057)'],
    ['.ex-cell.ex-match-mark::before', 'a Match Mark\'s painted box, which holds no text (ADR-0333)'],
    ['.ex-cell.ex-match-mark-current::before', 'a Match Mark\'s painted box, which holds no text (ADR-0333)'],
    ['.ex-header-cell.ex-match-mark::before, .ex-header-group.ex-match-mark::before', 'a Match Mark\'s painted box, which holds no text (ADR-0333)'],
    ['.ex-header-cell.ex-match-mark-current::before, .ex-header-group.ex-match-mark-current::before', 'a Match Mark\'s painted box, which holds no text (ADR-0333)'],
]);

/** The selectors of every rule in `css` that takes the ground away and says no colour. */
function groundsWithoutColour(css: string): string[] {
    return [...css.replace(/\/\*[\s\S]*?\*\//gu, '').matchAll(/(?<selectors>[^{}]+)\{(?<body>[^{}]*)\}/gu)]
        .map(({ groups }) => ({ selectors: groups?.['selectors'], body: groups?.['body'] }))
        .filter(({ body }) => body !== undefined && /(?:^|[;\s])background(?:-color)?:\s*(?:none|transparent)/u.test(body) && !/(?:^|[;\s])color:/u.test(body))
        .map(({ selectors }) => String(selectors).replace(/\s+/gu, ' ').trim());
}

describe('the core stylesheet\'s buttons without a ground', () => {
    it('ADR-0029: every rule of ex-grid.css that takes a button\'s ground away says the colour of its text', () => {
        const found = groundsWithoutColour(fs.readFileSync(source, 'utf8'));
        expect(found.filter(selectors => !noButtonsText.has(selectors))).toEqual([]);

        // An allowance nothing uses any more is removed, so the list stays what the sheet holds.
        expect([...noButtonsText.keys()].filter(selectors => !found.includes(selectors))).toEqual([]);
    });

    it('ADR-0029: the check above refuses "(Select All)" as it was, and takes it with a colour', () => {
        expect(groundsWithoutColour('.ex-popover .ex-select-all { padding-left: 0; background: none; border: 0; }')).toEqual(['.ex-popover .ex-select-all']);
        expect(groundsWithoutColour('.ex-popover .ex-select-all { background: none; color: inherit; }')).toEqual([]);
        // A colour of something else is not the text's.
        expect(groundsWithoutColour('.x { background: transparent; border-color: red; }')).toEqual(['.x']);
    });
});
