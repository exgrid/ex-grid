// A rule that gives a ground, or takes one away, says the colour of the text on it (ADR-1010; ADR-0029, ADR-0009,
// ADR-0130). A page styles its elements by their names, `button { background: …; color: #fff }`, `td { color: … }`, and
// such a rule reaches every button, label and table cell the family draws. A rule of the family's that sets the ground
// and leaves the colour to the page puts the page's letters on the family's ground: white on white, for "(Select All)"
// and the figures menu until 2026-12-26. Every stylesheet the family ships is read here, on every pull request.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');

/** Every stylesheet the family ships, by the name its rules are allowed under: the .NET packages' sources, and the npm Wrappers'. */
function shippedStylesheets(): Map<string, string> {
    const sheets = new Map<string, string>();
    const src = path.join(root, 'dotnet/src');
    for (const product of fs.readdirSync(src)) {
        const assets = path.join(src, product, 'Assets');
        if (!fs.existsSync(assets)) continue;
        for (const file of fs.readdirSync(assets).filter(name => name.endsWith('.css'))) sheets.set(file, path.join(assets, file));
    }
    for (const member of fs.readdirSync(path.join(root, 'packages'))) {
        const sheet = path.join(root, 'packages', member, 'styles.css');
        if (fs.existsSync(sheet)) sheets.set(`${member}/styles.css`, sheet);
    }
    return sheets;
}

const painted = 'it is painted beneath or beside the text and holds none';
const cells = 'its boxes are the grid\'s own `div`s, which take the colour the instance root states';

/**
 * The rules that set a ground and say no colour, each with the reason it needs none. A pseudo-element needs no line of its
 * own: no page's element rule reaches one, and it holds a mark, not letters.
 */
const allowed = new Map<string, ReadonlyMap<string, string>>([
    ['ex-grid.css', new Map([
        ['.ex-pinned-rows', cells],
        ['.ex-row-panel-slot, .ex-row-panel-empty', 'what stands there is the Consumer\'s own content, on the ground they gave it (ADR-0860)'],
        [':where(.ex-cell.ex-merged-rows, .ex-cell.ex-repeated)', cells],
        ['.ex-resize-guide, .ex-row-resize-guide', painted],
        ['.ex-drop-indicator', painted],
        ['.ex-header-group', cells],
        ['.ex-cell-bar', 'a Cell Bar is painted beneath its cell\'s text and holds none (ADR-0771)'],
        ['.ex-cell-bar[data-ex-fade="right"]', 'a Cell Bar is painted beneath its cell\'s text and holds none (ADR-0771)'],
        ['.ex-cell-bar[data-ex-fade="left"]', 'a Cell Bar is painted beneath its cell\'s text and holds none (ADR-0771)'],
        ['.ex-cell-mark', painted],
        ['.ex-hidden-mark-modified', painted],
        ['.ex-hidden-mark-generated', painted],
        ['.ex-hidden-mark-error', painted],
        ['.ex-hidden-mark-stale', painted],
        ['.ex-hidden-mark-missing', painted],
        ['.ex-pinned', cells],
        ['.ex-header .ex-pinned', cells],
        ['.ex-filter-row .ex-pinned', cells],
        ['.ex-column-panel-handle', 'the handle\'s dots, which are its ground and take the row\'s own colour'],
        ['.ex-range-tint', painted],
        ['.ex-focus-row', painted],
        ['.ex-focus-column', painted],
        ['.ex-hover-row', painted],
        ['.ex-header-cell.ex-heading-whole', cells],
        ['.ex-row:where(:has(+ .ex-heading-state.ex-heading-whole)) > .ex-row-heading', cells],
        ['.ex-fill-handle', painted],
        ['.ex-reference-outline', painted],
        ['.ex-reference-square', painted],
        ['.ex-copy-bar', painted],
        ['.ex-copy-bar-done', painted],
        ['.ex-reference-text + .ex-reference-text-shown', 'an editor\'s field over its coloured text, whose own letters are not shown (ADR-0057)'],
    ])],
    ['ex-sheet.css', new Map([
        [':where(.ex-sheet) .ex-row', cells],
        ['.ex-sheet .ex-fill-handle', painted],
        ['.ex-sheet .ex-range-tint', painted],
        ['.ex-sheet .ex-header-cell.ex-heading-whole, .ex-sheet .ex-row:where(:has(+ .ex-heading-state.ex-heading-whole)) > .ex-row-heading', cells],
        ['.ex-sheet-rule input[type="color"]', 'a colour field shows its colour and no letters'],
        ['.ex-sheet-rule-bar', 'a sample of a Data Bar, which holds no letters'],
        ['.ex-sheet-rule-icon', 'a sample of an icon, which holds no letters'],
        ['.ex-sheet-alert', 'what lies behind an Error Alert\'s box; the box states its own colour (ADR-0772)'],
        ['.ex-sheet-alert-picture', 'the alert\'s picture'],
        ['.ex-sheet-toolbar-swatch', 'a colour\'s own swatch'],
        ['.ex-sheet-toolbar-separator', painted],
        ['.ex-sheet-bar-picture', 'a picture of a Data Bar'],
        ['.ex-sheet-icons', 'a picture of an icon set'],
        ['.ex-popover .ex-sheet-swatch-choice', 'a button that holds a swatch and no letters'],
    ])],
    ['ex-pivot.css', new Map([
        ['.ex-pivot-dialog-backdrop', 'what lies behind a dialog, which states its own colour'],
        ['.ex-pivot-backdrop', 'what lies behind a menu, which states its own colour'],
    ])],
    ['mud-ex-sheet.css', new Map([
        ['.ex-sheet-tab-menu:has(> .mud-ex-sheet-tab-menu)', 'the paper drawn inside it is MudBlazor\'s, with the palette\'s ground and text'],
    ])],
]);

/** The selectors of every rule in `css` that sets the ground of an element and says no colour, outside forced colours, where the browser gives both. */
function groundsWithoutColour(css: string): string[] {
    const found: string[] = [];
    // The conditions a rule stands under, and where the text of the block being read began.
    const under: string[] = [];
    let from = 0;
    const text = css.replace(/\/\*[\s\S]*?\*\//gu, '');
    for (let at = 0; at < text.length; at += 1) {
        if (text[at] === '{') {
            under.push(text.slice(from, at).replace(/\s+/gu, ' ').trim());
            from = at + 1;
        } else if (text[at] === '}') {
            const selectors = under.pop();
            const body = text.slice(from, at);
            from = at + 1;
            if (selectors === undefined) throw new Error('a brace closes no rule');
            if (!/(?:^|[;\s])background(?:-color)?:/u.test(body) || /(?:^|[;\s])color:/u.test(body)) continue;
            if (under.some(condition => condition.includes('forced-colors: active'))) continue;
            // A comma inside `:is(…)` parts no selectors, so the list is read with every bracket's content taken out.
            const list = selectors.replace(/\([^()]*\)/gu, '').replace(/\([^()]*\)/gu, '');
            if (list.split(',').every(one => one.includes('::'))) continue;
            found.push(selectors);
        }
    }
    return found;
}

describe('a ground and the colour on it', () => {
    it('ADR-1010: every rule of the family\'s stylesheets that sets a ground says the colour of the text on it', () => {
        const sheets = shippedStylesheets();
        // Eight for Blazor, which the Script Core puts on its own pages too, and a Wrapper's for each product under Mantine and MUI.
        expect(sheets.size).toBeGreaterThanOrEqual(14);
        for (const [name, file] of sheets) {
            const found = groundsWithoutColour(fs.readFileSync(file, 'utf8'));
            const reasons = allowed.get(name) ?? new Map<string, string>();
            expect(found.filter(selectors => !reasons.has(selectors)), name).toEqual([]);

            // An allowance nothing uses any more is removed, so the list stays what the sheets hold.
            expect([...reasons.keys()].filter(selectors => !found.includes(selectors)), `${name}: allowed and gone`).toEqual([]);
        }
        expect([...allowed.keys()].filter(name => !sheets.has(name))).toEqual([]);
    });

    it('ADR-1010: the check above refuses "(Select All)" as it was, and takes it with a colour', () => {
        expect(groundsWithoutColour('.ex-popover .ex-select-all { padding-left: 0; background: none; border: 0; }')).toEqual(['.ex-popover .ex-select-all']);
        expect(groundsWithoutColour('.ex-popover .ex-select-all { background: none; color: inherit; }')).toEqual([]);
        // A colour of something else is not the text's.
        expect(groundsWithoutColour('.x { background: transparent; border-color: red; }')).toEqual(['.x']);
        // A rule is read wherever it stands, and forced colours alone are the browser's.
        expect(groundsWithoutColour('@media (pointer: coarse) { .x:hover, .y { background-color: Canvas; } }')).toEqual(['.x:hover, .y']);
        expect(groundsWithoutColour('@media (forced-colors: active) { .x { background: Highlight; } }')).toEqual([]);
        expect(groundsWithoutColour('.x::before { background: currentColor; }')).toEqual([]);
    });
});
