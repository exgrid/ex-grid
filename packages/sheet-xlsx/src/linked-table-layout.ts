import type { XlsxColumnInput } from '@ex-grid/data-xlsx';
import { CellAddress, CellFormat, Entry, NumberFormat, Sheet, SheetEdit, Value, Workbook, type Culture, type LinkedTable } from '@ex-grid/sheet-engine';
import { widthToFile } from './column-width-unit';
import { defaultFormat } from './format-parts';
import { elementAt } from './must';
import type { StyleTable } from './style-table';

// How a Linked Table's worksheet shows its columns (ADR-0891), as ExSheet.Xlsx's LinkedTableLayout: the style of each one's numbers,
// by the Number Format the caller names for it, and each one's width, so that a figure is shown whole and never as #### or as 1.23E+09.

export interface LinkedTableLayout {
    /** The index of the cell format each column's numbers are written with. */
    readonly styles: readonly number[];
    /** The columns wider than the default, each with its width. */
    readonly columns: readonly XlsxColumnInput[];
}

/** The widest a column is made for what it holds, in characters: text past it is cut, and read in the formula bar. */
const widest = 60;
/** What the button Excel's filter puts in a header takes, in characters. */
const filterButton = 3;
const scratchName = 'Scratch';

export function layoutOf(
    table: LinkedTable, columns: readonly (readonly (Value | undefined)[])[],
    formatOf: ((table: string, column: string) => NumberFormat | undefined) | undefined, styles: StyleTable, culture: Culture,
): LinkedTableLayout {
    // The engine says how a number is shown, from a cell of a Sheet of its own.
    const scratch = new Workbook(culture, [scratchName]);
    const wide: XlsxColumnInput[] = [];
    const indices = columns.map((values, c) => {
        const name = elementAt(table.columns, c);
        const named = formatOf?.(table.name, name);
        const format = named === undefined ? NumberFormat.general : named;
        let characters = charactersIn(name) + filterButton;
        // The widest of a format's numbers is its least or its greatest, so the rows between are not written out twice; one more
        // character keeps it off the column to its left.
        let [least, most] = [Infinity, -Infinity];
        for (const value of values) {
            if (value === undefined) continue;
            if (value.kind === 'number') [least, most] = [Math.min(least, value.number), Math.max(most, value.number)];
            else characters = Math.max(characters, charactersIn(value.toString()));
        }
        if (least <= most) characters = Math.max(characters, 1 + shown(scratch, least, format), 1 + shown(scratch, most, format));
        if (characters > Sheet.defaultColumnWidth) wide.push({ first: c, last: c, width: widthToFile(Math.min(characters, widest)) });
        return styles.index(new CellFormat(format, defaultFormat.alignment, defaultFormat.font, defaultFormat.fill, defaultFormat.borders));
    });
    return { styles: indices, columns: wide };
}

function shown(scratch: Workbook, number: number, format: NumberFormat): number {
    const at = new CellAddress(0, 0);
    scratch.do(scratchName, SheetEdit.setEntries([[at, Entry.fromValue(Value.fromNumber(number))]]));
    scratch.do(scratchName, SheetEdit.setNumberFormatOf([at], format));
    return charactersIn(elementAt(scratch.sheets, 0).getDisplay(at, widest).text);
}

// A full-width character of Chinese, Japanese or Korean text is a little over two digits wide in Excel's font.
function charactersIn(text: string): number {
    let characters = 0;
    for (let i = 0; i < text.length; i++) characters += text.charCodeAt(i) >= 0x1100 ? 2.1 : 1;
    return characters;
}
