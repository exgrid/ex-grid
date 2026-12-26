// The Toolbar's rows as the options give them (ADR-0100): the default row, each item's KeyTip, and what a Consumer's
// rows are refused for.

import type { SheetToolbarCommand } from './sheet-words';
import type { SheetOptions, SheetToolbarRowOptions } from './sheet-options';

// Each Toolbar Item's KeyTip, Excel's Home tab's where Excel has one (ADR-0100; a reading until a Windows run reads them
// all). Strikethrough has none in Excel, and ExSheet's own is 4. Excel reaches Format Cells… through the Cells group's
// Format menu, O, then E: ExSheet has no such menu, so its letters are both, O narrowing to it and E running it.
export const toolbarKeyTips: Readonly<Record<SheetToolbarCommand, string>> = {
    fontName: 'FF', fontSize: 'FS', increaseFontSize: 'FG', decreaseFontSize: 'FK', bold: '1', italic: '2', underline: '3', strikethrough: '4', fontColour: 'FC', fill: 'H', borders: 'B',
    alignTop: 'AT', alignMiddle: 'AM', alignBottom: 'AB', alignLeft: 'AL', alignCenter: 'AC', alignRight: 'AR',
    decreaseIndent: '5', increaseIndent: '6', wrapText: 'W', mergeCells: 'M', numberFormat: 'N', percent: 'P', comma: 'K', formatCells: 'OE',
    // Excel's View tab's, reached by Alt, W, F (ADR-0730 section 4): a row of the Consumer's keyed W holds it.
    freezePanes: 'F',
    // Excel's Home tab's Sort & Filter, Alt, H, S (ADR-0732 section 5).
    sort: 'S',
    // Excel's Data tab's Filter, Alt, A, T (ADR-0733 section 4).
    filter: 'T',
    // Excel's Home tab's Conditional Formatting, Alt, H, L (ADR-0770 section 5).
    conditionalFormat: 'L',
    // Excel's Data tab's Data Validation, Alt, A, V (ADR-0773 section 7).
    dataValidation: 'V',
    // Excel's Review tab's New Comment, Alt, R, C (ADR-0776 section 4).
    comments: 'C',
};

// The default row: Excel's Home tab's commands in its order (ADR-0100).
export const defaultToolbarRow: readonly (SheetToolbarCommand | 'separator')[] = [
    'bold', 'italic', 'underline', 'strikethrough', 'separator', 'fontColour', 'fill', 'separator', 'borders', 'separator',
    'alignLeft', 'alignCenter', 'alignRight', 'separator', 'numberFormat', 'percent', 'comma', 'separator', 'formatCells',
];

// The Toolbar's rows as the options give them. The grid's height is laid out from their count without drawing them.
export const toolbarRowsOf = (options: SheetOptions): readonly (SheetToolbarRowOptions | 'default')[] => options.toolbar ?? ['default'];

// The Toolbar's rows as an untyped caller may hand them (CONVENTIONS.md): refused by what is wrong, before anything changes.
export function checkToolbar(given: unknown): void {
    if (given === undefined) return;
    if (!Array.isArray(given) || given.length === 0) throw new TypeError("A Sheet Toolbar's rows are a list of one row or more; a toolbar of none is not shown: leave showToolbar off.");
    const rows: readonly unknown[] = given;
    if (rows.filter(row => row === 'default').length > 1) throw new RangeError("ExSheet's default row stands once on a toolbar (ADR-0100).");
    for (const row of rows) {
        if (row === 'default') continue;
        if (typeof row !== 'object' || row === null) throw new TypeError("A Toolbar Row is 'default' or { label, keyTip?, items }.");
        const { label, keyTip, items }: { readonly label?: unknown; readonly keyTip?: unknown; readonly items?: unknown } = row;
        if (typeof label !== 'string' || label === '') throw new TypeError("A Toolbar Row's label, its accessible name, is a string that is not empty.");
        checkKeyTip(keyTip, `the Toolbar Row '${label}'`);
        // A row of nothing would take a band off the Sheet's height and show nothing in it.
        if (!Array.isArray(items) || items.length === 0) throw new TypeError(`The items of the Toolbar Row '${label}' are a list of one item or more.`);
        const entries: readonly unknown[] = items;
        for (const entry of entries) {
            if (entry === 'separator') continue;
            if (typeof entry === 'string') {
                if (!Object.hasOwn(toolbarKeyTips, entry)) throw new RangeError(`'${entry}' is not one of ExSheet's toolbar commands: ${Object.keys(toolbarKeyTips).join(', ')}.`);
                continue;
            }
            if (typeof entry !== 'object' || entry === null) throw new TypeError("A Toolbar Row's item is one of ExSheet's commands, 'separator', or a button { text, onPress, keyTip?, disabledReason?, content? }.");
            const { text, onPress, keyTip: letters, disabledReason, content }: {
                readonly text?: unknown; readonly onPress?: unknown; readonly keyTip?: unknown; readonly disabledReason?: unknown; readonly content?: unknown;
            } = entry;
            if (typeof text !== 'string' || text === '') throw new TypeError("A toolbar button's text, its name, is a string that is not empty.");
            if (typeof onPress !== 'function') throw new TypeError(`The toolbar button '${text}' has an onPress, which is a function.`);
            checkKeyTip(letters, `the button '${text}'`);
            if (disabledReason !== undefined && typeof disabledReason !== 'string') throw new TypeError(`The disabledReason of the toolbar button '${text}' is a string, or undefined where it can be pressed.`);
            if (content !== undefined && typeof content !== 'function') throw new TypeError(`The content of the toolbar button '${text}' is a function that mounts it into the element it is handed.`);
        }
    }
    refuseCollidingKeyTips(given);
}

// The KeyTips of one level, refused where one begins another.
export function refuseCollidingAtOneLevel(tips: readonly { readonly letters: string; readonly name: string }[]): void {
    tips.forEach((tip, i) => {
        for (const other of tips.slice(0, i)) {
            if (tip.letters.startsWith(other.letters) || other.letters.startsWith(tip.letters)) {
                throw new RangeError(`The KeyTips '${other.letters}' of ${other.name} and '${tip.letters}' of ${tip.name} collide at one level: typed, one would be taken for the other. Give one of them other letters (ADR-0100).`);
            }
        }
    });
}

// KeyTip letters are typed: letters or digits, one or more, read without case.
export function checkKeyTip(letters: unknown, name: string): void {
    if (letters !== undefined && (typeof letters !== 'string' || !/^[\p{L}\p{N}]+$/u.test(letters))) {
        throw new TypeError(`The KeyTip of ${name} is letters or digits that can be typed, such as 'R'.`);
    }
}

// The KeyTip letters of a toolbar's rows, and of each row's items, which may not be taken for one another at one level
// (ADR-0100): one that begins another would be typed as it. Refused by name.
export function refuseCollidingKeyTips(rows: readonly (SheetToolbarRowOptions | 'default')[]): void {
    refuseCollidingAtOneLevel(rows.flatMap(row => {
        if (row === 'default') return [{ letters: 'H', name: "ExSheet's default row" }];
        return row.keyTip === undefined ? [] : [{ letters: row.keyTip.toUpperCase(), name: `the Toolbar Row '${row.label}'` }];
    }));
    for (const row of rows) {
        if (row === 'default') continue;
        refuseCollidingAtOneLevel(row.items.flatMap(item => {
            if (item === 'separator') return [];
            if (typeof item === 'string') return [{ letters: toolbarKeyTips[item], name: `the item '${item}'` }];
            return item.keyTip === undefined ? [] : [{ letters: item.keyTip.toUpperCase(), name: `the button '${item.text}'` }];
        }));
    }
}
