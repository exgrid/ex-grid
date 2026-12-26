import { expect, circuitQuiet } from './fixtures.mjs';
import { expectActiveDescendant } from './keyboard.mjs';

// What the Sheet's specs share — sheet, declarations, sheets, edit-stands and pointing-scope:
// opening /sheet, finding an ExSheet's grid, a cell of it by its A1 address, and the surfaces
// ADR-0051 adds — the Cell Editor, the Formula Bar's text and the Name Box. An ExSheet is the ExGrid
// that has a Formula Bar; the positions grid beside it on /sheet has none.

/** The index-th ExSheet on the page: the grid that paints a Formula Bar. */
export function sheet(page, index = 0) {
    return page.locator('.ex-grid:has(> .ex-formula-bar)').nth(index);
}

/**
 * The positions grid beside the Sheet on /sheet: an ExGrid that declares nothing of a Sheet's (DC-25),
 * registered in the Sheet's Pointing Scope (ADR-0058).
 */
export function positions(page) {
    return page.locator('#sheet-positions .ex-grid');
}

/**
 * Opens /sheet, under ExGrid.MudBlazor's Chrome when `chrome` is 'mud', and waits for the Sheet
 * and its Linked Table. `page.goto` (fixtures.mjs) returns once the page is interactive: the
 * file's first navigation boots the app at the index, and every later one is an in-app
 * navigation (ADR-0056). The page pushes the Linked Table's first snapshot 1.5 s after the Sheet
 * opens, and every change to the Sheet clears ExSheet's notice, a Consumer's push included
 * (ExSheet.ChangedAsync), so a refusal read before the push lands can be wiped by it: B12 shows
 * its value once the push has landed.
 */
export async function openSheet(page, chrome = 'builtin') {
    await page.goto(chrome === 'builtin' ? '/sheet' : `/sheet?chrome=${chrome}`);
    await expect(cell(sheet(page), 'A1')).toHaveText('Item');
    if (chrome !== 'builtin') {
        await expect(page.locator('.mud-ex-formula-bar-text, .mud-ex-name-box').first()).toBeAttached();
    }
    await expect(cell(sheet(page), 'B12')).toHaveText('318.25', { timeout: 10_000 });
}

/** 'B7' → { row: 6, column: 1 }, zero-based, as the grid's cell ids count. */
export function at(address) {
    const match = /^([A-Z]+)(\d+)$/.exec(address);
    if (!match) {
        throw new Error(`not an A1 address: ${address}`);
    }
    let column = 0;
    for (const letter of match[1]) {
        column = column * 26 + (letter.charCodeAt(0) - 64);
    }
    return { row: Number(match[2]) - 1, column: column - 1 };
}

/** The painted cell at an A1 address. The id ends in -r{row}c{column} (CellIds). */
export function cell(grid, address) {
    const { row, column } = at(address);
    return grid.locator(`[id$='-r${row}c${column}']`);
}

/**
 * Presses a cell. Cells are pointer-events: none by design — the Viewport is the delegated
 * target (ADR-0004) — so the press is made where the cell is painted, and the browser hit-tests
 * it through to the Viewport, as a user's is (pressAt).
 */
export async function clickCell(grid, address, options = {}) {
    await pressAt(cell(grid, address), options);
}

/**
 * Presses where an element is painted, as a user does, never on the element itself. A row of a
 * Sheet is a new element whenever its Row is a new one (RowKey: an edit, a paste or a format in
 * it), so a cell resolved before such a render can be detached by the press. Clicked as an
 * element with `force`, Playwright then fails it as "not visible" at once (format-cells-mud's
 * More Colours, CI on the Server host, 2026-10-02: C2's row was replaced 100 to 200 ms after OK,
 * in every run sampled). The element is found, brought into view and its place read in one step
 * in the page, so no render comes between; what lies at that place takes the press, as it would
 * a user's. Not scrollIntoViewIfNeeded and then boundingBox: each resolves the element again, and
 * the first waits two frames for it to be stable, which only widened the window (3 of 30 runs).
 * `options` takes `button`, `modifiers`, `position` (within the element, as Playwright's) and
 * `double`.
 */
export async function pressAt(locator, options = {}) {
    const { button = 'left', modifiers = [], position = null, double = false } = options;
    let box = null;
    await expect.poll(async () => {
        box = await locator.evaluate((element) => {
            element.scrollIntoView({ block: 'nearest', inline: 'nearest' });
            const rect = element.getBoundingClientRect();
            return { x: rect.x, y: rect.y, width: rect.width, height: rect.height };
        });
        return box.width > 0 && box.height > 0;
    }).toBe(true);
    const x = box.x + (position ? position.x : box.width / 2);
    const y = box.y + (position ? position.y : box.height / 2);
    const page = locator.page();
    const keys = modifiers.map((key) => (key === 'ControlOrMeta'
        ? (process.platform === 'darwin' ? 'Meta' : 'Control')
        : key));
    for (const key of keys) {
        await page.keyboard.down(key);
    }
    if (double) {
        await page.mouse.dblclick(x, y, { button });
    } else {
        await page.mouse.click(x, y, { button });
    }
    for (const key of keys.reverse()) {
        await page.keyboard.up(key);
    }
}

/**
 * Presses a cell and waits until the grid has answered: the Focus is there, and the Name Box
 * and the Formula Bar — painted in the same render — show that cell. For a test that goes on to
 * read what the bar shows or to press into it. On the Server host the answer is a round trip
 * away: read before it lands, the bar still shows the cell the Focus left, and a test that takes
 * that text as the start of what it types expects text the user never saw (found on Windows,
 * 2026-09-27: DC-19/DC-34 and SH-18/DC-22 expected `=B2*C2=` and `*`, where the grid rightly
 * held `=` and `=B3+1*`).
 */
export async function pressCell(grid, address) {
    await clickCell(grid, address);
    await expectFocusAt(grid, address);
}

// Each field is the core's box: the built-in Chrome's input wears the class itself, a
// substituted Chrome's control sits inside it (ADR-0010/0051), so both are looked for.

/** The Cell Editor's field: the one .ex-editor over the rows (the Formula Bar's is the other). */
export function editor(grid) {
    return grid.locator('.ex-viewport input.ex-editor, .ex-viewport .ex-editor input');
}

/** The Formula Bar's text field — the Cell Editor's second surface (ADR-0051). */
export function bar(grid) {
    return grid.locator('input.ex-formula-bar-text, .ex-formula-bar-text input');
}

/**
 * Presses the Formula Bar's text past its end, so the caret lands after the last character —
 * where a user who clicks into the bar to add to a Formula clicks. A press keeps the caret where
 * it lands (ADR-0051, third round), and no key is needed to put it there: End would be the
 * grid's own key in Overwrite (ADR-0012).
 */
export async function clickBarEnd(grid) {
    const field = bar(grid);
    const box = await field.boundingBox();
    await field.click({ position: { x: box.width - 4, y: box.height / 2 } });
}

/** The Name Box. */
export function nameBox(grid) {
    return grid.locator('input.ex-name-box, .ex-name-box input');
}

/**
 * Where the Focus is, read from aria-activedescendant on the element that carries it: a Sheet's
 * Keyboard Field, since a Sheet edits (ADR-0033, ADR-0080).
 */
export async function expectFocusAt(grid, address) {
    const { row, column } = at(address);
    await expectActiveDescendant(grid, new RegExp(`-r${row}c${column}$`));
    await expect(nameBox(grid)).toHaveValue(address);
}

/** The completion list's candidates, as either Chrome paints them (ADR-0051). */
export function candidates(grid) {
    return grid.locator('.ex-completion [role=option]');
}

/** Moves the Focus with the Name Box, as a user does: press it, type, Enter (DC-11). */
export async function goTo(grid, address) {
    await typeIntoNameBox(grid, address);
    await nameBox(grid).press('Enter');
    await expectFocusAt(grid, address);
}

/** Presses the Name Box, empties it and types into it, steadily (see typeSteadily). */
export async function typeIntoNameBox(grid, text) {
    const page = grid.page();
    // The Name Box names the Focus as the host last said. A render renaming it that lands after
    // Ctrl+A writes over the selection, and Backspace then took only the last character: a press
    // on A1 straight before left "A" (CI, Server host, chrome, SH-2, 2026-10-02). So the box is
    // pressed once the host has said all it will (ADR-0056, note of 2026-10-02).
    await circuitQuiet();
    await nameBox(grid).click();
    await nameBox(grid).press('ControlOrMeta+A');
    await nameBox(grid).press('Backspace');
    await expect(nameBox(grid)).toHaveValue('');
    await typeSteadily(page, nameBox(grid), text);
}

/**
 * Types into the field that holds DOM focus one character at a time, each one waited for in the
 * field before the next. For a test whose subject is not typing speed: on the Server host a
 * render answering one input writes its text back over characters typed since (the SRV-5 test
 * in declarations.spec.mjs pins that defect by name), and a test about the Name Box or the
 * Formula Bar should not fail for it at random.
 */
export async function typeSteadily(page, field, text) {
    const start = await field.inputValue();
    const caretAt = await field.evaluate((input) => input.selectionStart ?? input.value.length);
    for (let i = 1; i <= text.length; i++) {
        await page.keyboard.type(text[i - 1]);
        await expect(field).toHaveValue(start.slice(0, caretAt) + text.slice(0, i) + start.slice(caretAt));
    }
}

/**
 * The /sheet toolbar's commands that change the Sheet: the ones the page greys out while an edit
 * is open, from ExSheet's notification (ADR-0048, SH-29). Revalue, a Linked Table push, is not
 * among them.
 */
export function sheetCommands(page) {
    return ['#sheet-undo', '#sheet-redo', '#sheet-format-cells', '#sheet-insert-row'].map((id) => page.locator(id));
}

/**
 * A Toolbar Item of the Sheet Toolbar by its name, under either Chrome (ADR-0100): the control that
 * carries the name, and for a split control its face. Its list's arrow is `toolbarArrow`.
 */
export function toolbarItem(page, name, index = 0) {
    return page.locator('.ex-sheet-toolbar').nth(index)
        .locator(`button[aria-label="${name}"], .ex-sheet-toolbar-split[aria-label="${name}"] .ex-sheet-toolbar-face`).first();
}

/** The arrow that opens a split control's list, under either Chrome. */
export function toolbarArrow(page, name, index = 0) {
    return page.locator('.ex-sheet-toolbar').nth(index).locator(`[aria-label="${name}, more"]`).first();
}

/**
 * Chooses `choice` from the Number Format's list on the Sheet Toolbar (ADR-0100): the built-in
 * Chrome's in the grid's popover, MudBlazor's in its menu.
 */
export async function chooseNumberFormat(page, choice) {
    await toolbarItem(page, 'Number Format').click();
    const item = page.locator('.ex-sheet-choice, .mud-menu-item').filter({ hasText: new RegExp(`^${choice}`) }).first();
    await item.click();
}

/** Every command that changes the Sheet is greyed out: an edit is open. */
export async function expectCommandsGreyedOut(page) {
    for (const button of sheetCommands(page)) {
        await expect(button).toBeDisabled();
    }
}

/** Every command that changes the Sheet is offered again: no edit is open. */
export async function expectCommandsOffered(page) {
    for (const button of sheetCommands(page)) {
        await expect(button).toBeEnabled();
    }
}

/**
 * Types an Entry into a cell and commits it with Enter. The cell is pressed first so the grid
 * holds the keyboard. Answers once the host has heard the edit open and close: on the Server host a
 * page greys its commands out from ExSheet's `EditingChanged` a round trip after the editor opened
 * and offers them again a round trip after it closed, so a command pressed as soon as the editor was
 * gone was aimed at a button the page then greyed out under the press, and nothing ran (script-sheet's
 * Undo, the Hunt of 2026-11-06; the harness says such a press, PRESSED_DISABLED).
 */
export async function enter(page, grid, address, typed) {
    await clickCell(grid, address);
    await expectFocusAt(grid, address);
    await page.keyboard.type(typed);
    await expect(editor(grid)).toHaveValue(typed);
    await page.keyboard.press('Enter');
    await expect(editor(grid)).toHaveCount(0);
    await circuitQuiet();
}

/** A Column Heading of the Sheet by its letters. */
export function columnHeader(grid, name) {
    return grid.locator('.ex-header-cell', { hasText: new RegExp(`^${name}$`) });
}

/**
 * The seventeenth Windows run's h7 set-up, for what widens a column over #### (ADR-0071): E1 and F1
 * hold 123456789.12 in `#,##0.00`, which shows #### at the standard width, and nothing has widened
 * either column. Each reads C9, so the number arrives by recalculation, which widens nothing, as
 * Excel's set through COM did: typed into E1 it would have widened E. While C9 is empty each shows
 * 89.12, which fits, so neither the Formulas nor the format widens. F is sized narrower first, by its
 * grip as a user sizes it, to about h7's width 5. E1:F1 is selected at the end. Answers the
 * standard width and F's sized one, in CSS pixels.
 */
export async function hashesAtTheStandardWidth(page, grid) {
    await enter(page, grid, 'E1', '=C9*100+89.12');
    await enter(page, grid, 'F1', '=E1');
    await pressCell(grid, 'E1');
    await page.keyboard.press('Shift+ArrowRight');
    await page.keyboard.press('ControlOrMeta+Shift+Digit1');
    await expect(page.locator('#sheet-focus-number-format')).toHaveText('#,##0.00');
    await expect(cell(grid, 'F1')).toHaveText('89.12');
    const standard = (await boxOf(columnHeader(grid, 'E'))).width;

    const grip = await boxOf(columnHeader(grid, 'F').locator('.ex-resize-grip'));
    await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2);
    await page.mouse.down();
    await page.mouse.move(grip.x + grip.width / 2 - 40, grip.y + grip.height / 2, { steps: 6 });
    await page.mouse.up();
    await expect.poll(async () => Math.round(standard - (await boxOf(columnHeader(grid, 'F'))).width)).toBeGreaterThanOrEqual(35);
    const sized = (await boxOf(columnHeader(grid, 'F'))).width;

    // 1234567 fits C in General, so C stays; E1 and F1 now hold 123456789.12, which shows ####.
    await enter(page, grid, 'C9', '1234567');
    await expect(cell(grid, 'E1')).toHaveText(/^#+$/);
    await expect(cell(grid, 'F1')).toHaveText(/^#+$/);
    expect((await boxOf(columnHeader(grid, 'E'))).width).toBeCloseTo(standard, 0);
    await pressCell(grid, 'E1');
    await page.keyboard.press('Shift+ArrowRight');
    return { standard, sized };
}

/**
 * The painted rectangles of a layer of the selection overlay, as boxes in cell units relative
 * to a cell's box: what the Selection, the pointing outline or the fill target covers.
 */
export async function boxOf(locator) {
    const box = await locator.boundingBox();
    if (!box) {
        throw new Error('the element is not painted');
    }
    return box;
}

/** The union of the painted boxes of a set of cells — what a range over them should cover. */
export async function spanOf(grid, from, to) {
    const a = await boxOf(cell(grid, from));
    const b = await boxOf(cell(grid, to));
    return { x: a.x, y: a.y, width: b.x + b.width - a.x, height: b.y + b.height - a.y };
}

/**
 * Asserts one painted rectangle covers exactly the cells from..to, to within a pixel. The cells are
 * measured inside the poll, beside the rectangle: a render in flight after a commit can replace a
 * row's cells between the locator finding one and its box being read, and a box measured once,
 * before the poll, then read as not painted (f4-enter-mode's answer 7 on the Server host, 3 runs in
 * 25 on main as on #134, 2026-10-16; ADR-0220: an early read is fixed where the test reads).
 */
export async function expectCovers(locator, grid, from, to) {
    await expect.poll(async () => {
        const [a, b, box] = await Promise.all([
            cell(grid, from).boundingBox(), cell(grid, to).boundingBox(), locator.boundingBox(),
        ]);
        if (!a || !b) {
            return 'the cells are not painted';
        }
        if (!box) {
            return 'not painted';
        }
        const want = { x: a.x, y: a.y, width: b.x + b.width - a.x, height: b.y + b.height - a.y };
        const near = (p, q) => Math.abs(p - q) <= 1.5;
        return near(box.x, want.x) && near(box.y, want.y) && near(box.width, want.width) && near(box.height, want.height)
            ? 'covers'
            : JSON.stringify({ box, want });
    }).toBe('covers');
}

/**
 * Asserts the Selection is the one cell at an A1 address: no range is tinted, and the Focus outline
 * lies over that cell alone. One cell selected is the Focus alone (ADR-0008, 2026-09-29).
 */
export async function expectSelectionIsCell(grid, address) {
    await expect(grid.locator('.ex-range')).toHaveCount(0);
    await expectCovers(grid.locator('.ex-focus'), grid, address, address);
}

/**
 * Where an editor field's caret stands across its visible width, and how far the field and the
 * line of its coloured layer (ADR-0057) are scrolled. `x` is the caret's distance from the left of
 * the field's content box, in CSS px, and `width` is that box's width, so the caret can be seen
 * while 0 ≤ x ≤ width. Measured here, by a copy of the text before the caret set in the field's own
 * font: the grid itself measures nothing (ADR-0021). The copy is gone before the call returns.
 */
export function caretInField(field) {
    return field.evaluate((input) => {
        const style = getComputedStyle(input);
        const copy = document.createElement('span');
        for (const property of ['fontFamily', 'fontSize', 'fontWeight', 'fontStyle', 'fontStretch', 'fontVariant',
            'fontFeatureSettings', 'fontKerning', 'letterSpacing', 'wordSpacing', 'textTransform']) {
            copy.style[property] = style[property];
        }
        copy.style.whiteSpace = 'pre';
        copy.style.position = 'absolute';
        copy.style.visibility = 'hidden';
        copy.textContent = input.value.slice(0, input.selectionEnd);
        document.body.append(copy);
        const before = copy.getBoundingClientRect().width;
        copy.remove();
        const layer = input.previousElementSibling;
        // The content box from the field's own box, its borders and its padding, never from `clientWidth`:
        // what a text field reports there is not one thing across browsers. Chrome 156 gave an `<input>`'s
        // padding box, 70 for a content box of 54 with 8 px of padding each side; Chrome 157 gives the
        // box its text scrolls in, 54, with `scrollWidth` 16 less too, while `scrollLeft` and the caret
        // are where they were (measured 2026-11-13, 157.0.8103.50 against 153). Read from `clientWidth`,
        // the box came out 16 px narrow there and a caret at its right edge read as hidden.
        const box = input.getBoundingClientRect().width
            - parseFloat(style.borderLeftWidth) - parseFloat(style.borderRightWidth);
        return {
            x: before - input.scrollLeft,
            width: box - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight),
            scrolled: input.scrollLeft,
            layer: layer !== null && layer.classList.contains('ex-reference-text') ? layer.firstElementChild.scrollLeft : null,
        };
    });
}

/**
 * Enters a text longer than its field in one input, as a paste does. Playwright's own insertion does not bring the
 * caret into view in WebKit, as a key and a paste do there, so there it is typed.
 */
export async function enterText(page, text) {
    await (page.context().browser().browserType().name() === 'webkit' ? page.keyboard.type(text) : page.keyboard.insertText(text));
}

/**
 * Asserts an editor field shows its caret, within a pixel either side, and that the line of its
 * coloured layer is scrolled as the field is (DC-48). `scrolled` says whether the field must be
 * scrolled past its start to show it — text wider than the field, with the caret beyond its first
 * width — so that a field that never moved cannot pass by showing its start.
 */
export async function expectCaretShown(field, { scrolled }, what) {
    await expect.poll(async () => {
        const at = await caretInField(field);
        const shown = at.x >= -1 && at.x <= at.width + 1 && (at.scrolled > 0) === scrolled && at.layer === at.scrolled;
        return shown ? 'shown' : JSON.stringify(at);
    }, { message: what }).toBe('shown');
}

/** Reads what the clipboard holds, both flavours; an overlapping write reads as nothing yet. */
export function readClipboard(page) {
    return page.evaluate(async () => {
        try {
            const items = await navigator.clipboard.read();
            const result = {};
            for (const item of items) {
                for (const type of item.types) {
                    result[type] = await (await item.getType(type)).text();
                }
            }
            return result;
        } catch (error) {
            // The clipboard was written between the two: a DOMException in Chromium, an exception of its own in Firefox.
            if ((error instanceof DOMException && error.name === 'InvalidStateError') || error?.name === 'NS_ERROR_NOT_AVAILABLE') {
                return {};
            }
            throw error;
        }
    });
}

/**
 * What the highlights over the layer beneath a field paint (ADR-0057, note of 2026-10-01), in the
 * order of the text. The layer's text is one run, and the editor listener colours its References with
 * the CSS Custom Highlight API, under names of the grid's own; this reads the ranges it registered
 * over that run, so a stretch is here only if the listener coloured it. Each Reference: its text,
 * `pointed: false`, its `place` in the palette, the `colour` of that place, the `ink` it is painted
 * in (its pointed shade on the grey) and the `ground` under it. The stretch Point wrote, on the grey
 * ground: `pointed: true`, its text and its `ground`, and the `colour` and `ink` of a Reference that
 * stands exactly there. `name` is the highlight's name past the grid's `prefix`. Nothing while the
 * layer is hidden.
 */
export function stretchesOf(field) {
    return field.evaluate((input) => {
        const line = input.previousElementSibling?.firstElementChild;
        const run = line?.firstChild;
        if (!(run instanceof Text)) {
            return [];
        }
        const ranges = [];
        CSS.highlights.forEach((highlight, name) => {
            const named = /^(ex\d+-reference-)(.+)$/.exec(name);
            if (named === null) {
                return;
            }
            for (const range of highlight) {
                if (range.startContainer === run) {
                    ranges.push({ start: range.startOffset, end: range.endOffset, prefix: named[1], name: named[2] });
                }
            }
        });
        const paint = (name) => getComputedStyle(line, `::highlight(${name})`);
        const grounds = ranges.filter((range) => range.name === 'pointed');
        const groundUnder = (range) => grounds.find((ground) => ground.start <= range.start && range.end <= ground.end);
        const references = ranges.filter((range) => range.name !== 'pointed').map((range) => {
            const place = Number(/^\d+/.exec(range.name)[0]);
            const ground = groundUnder(range);
            return {
                start: range.start,
                end: range.end,
                text: run.data.slice(range.start, range.end),
                prefix: range.prefix,
                name: range.name,
                pointed: false,
                place,
                colour: paint(`${range.prefix}${place}`).color,
                ink: paint(`${range.prefix}${range.name}`).color,
                ground: ground === undefined ? 'rgba(0, 0, 0, 0)' : paint(`${ground.prefix}pointed`).backgroundColor,
            };
        });
        const pointed = grounds.map((range) => {
            const exact = references.find((reference) => reference.start === range.start && reference.end === range.end);
            return {
                start: range.start,
                end: range.end,
                text: run.data.slice(range.start, range.end),
                prefix: range.prefix,
                name: range.name,
                pointed: true,
                place: exact?.place ?? null,
                colour: exact?.colour ?? null,
                ink: exact?.ink ?? null,
                ground: paint(`${range.prefix}pointed`).backgroundColor,
            };
        });
        return [...pointed, ...references].sort((a, b) => a.start - b.start || Number(b.pointed) - Number(a.pointed));
    });
}
