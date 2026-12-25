import { elementAt } from '../must';
import { invariantMarker, markAttribute } from './clipboard-data';

// Turns what the `paste` event handed over into a rectangular block of cell values, or `undefined` when the
// clipboard holds nothing tabular: the paste rules are never consulted then (ADR-0014).
//
// The HTML flavour is preferred when it holds a table: Excel puts one on the clipboard when copying, and
// its `x:num` attribute carries the raw value at full precision, so reading it preserves what the TSV's
// display format has already rounded (ADR-0005). Anything else falls back to the plain text, read as
// Excel's TSV: tab-separated cells, lines as rows, quotes around a cell that holds a tab or a line break.

/**
 * Where one pasted field came from, which says how it is read (ADR-0050, item 10).
 *
 * - `shownText`: text as it was shown where it was copied, the plain-text flavour or an HTML cell's text
 *   content. Its numbers are written in the source's culture (`1.234,5` under `de-DE`), so a Consumer reads
 *   it as typed under its own culture.
 * - `invariant`: Excel's `x:num` attribute, the raw value at full precision in invariant notation, or a
 *   field of ExGrid's own unformatted HTML, which is locale-free throughout (ADR-0005). A Consumer reads it
 *   under the invariant culture, never its own: otherwise `1234.5` from Excel would be misread under
 *   `de-DE`.
 */
export type PasteFieldOrigin = 'shownText' | 'invariant';

/** A parsed clipboard block (ADR-0005, ADR-0050): the values, rectangular by construction, and beside
 * each one where it came from. */
export interface ClipboardBlock {
    /**
     * Whether the block was read from a table in the `text/html` flavour (a copy from the grid, from
     * ExSheet or from Excel) rather than from plain text alone. HTML that holds no table counts as plain
     * text, since the block was read from the text flavour. It decides where a single value goes over a
     * range (ADR-0014, amended 2026-09-29): from a table it fills the range; as plain text it goes into one
     * cell alone.
     */
    readonly isFromTable: boolean;
    /** The fields, row by row; every row is as wide as the widest. */
    readonly values: readonly (readonly string[])[];
    /** Where each field of `values` came from, at the same position. */
    readonly origins: readonly (readonly PasteFieldOrigin[])[];
    /** Each field's {@link markAttribute}, at the same position, or `undefined` when no field carries one. */
    readonly marks: readonly (readonly (string | undefined)[])[] | undefined;
}

interface Field {
    readonly value: string;
    readonly origin: PasteFieldOrigin;
    readonly mark: string | undefined;
}

/** The parsed block's values, rectangular by construction: a short line is padded with empty cells, as
 * Excel pads. `undefined` when neither flavour holds anything. */
export function parseClipboard(html: string | undefined, text: string | undefined): readonly (readonly string[])[] | undefined {
    return parseClipboardBlock(html, text)?.values;
}

/**
 * The parsed block with where each field came from (ADR-0050, item 10): a field is `invariant` when
 * Excel's `x:num="…"` supplied it, or when the whole table is ExGrid's own unformatted HTML (marked by
 * {@link invariantMarker}); every other field (the text flavour, a cell's text content, Excel's bare
 * `x:num`) is `shownText`, written in the source's culture. `undefined` when neither flavour holds
 * anything.
 */
export function parseClipboardBlock(html: string | undefined, text: string | undefined): ClipboardBlock | undefined {
    // What the browser's clipboard hands over is checked here, where it arrives untyped.
    for (const [name, flavour] of [['html', html], ['text', text]] as const) {
        if (flavour !== undefined && typeof flavour !== 'string') {
            throw new TypeError(`A clipboard flavour is text or absent. (${name}: ${typeof flavour})`);
        }
    }
    if (html !== undefined && html !== '') {
        const table = parseHtmlTable(html);
        if (table !== undefined && table.length > 0) return rectangular(table, true);
    }
    if (text !== undefined && text !== '') {
        const block = parseTsv(text);
        if (block.length > 0) {
            return rectangular(block.map(row => row.map(value => ({ value, origin: 'shownText' as const, mark: undefined }))), false);
        }
    }
    return undefined;
}

// What ends an unquoted cell's run of text.
const cellEnds = /[\t\r\n]/g;

/**
 * Excel-shaped TSV: cells split on tabs, rows on line breaks, and a cell that was quoted (because it holds
 * a tab, a break or a quote) read back as one cell with inner doubled quotes undone. One trailing line
 * break, which Excel always appends, does not become an extra empty row.
 */
function parseTsv(text: string): string[][] {
    const rows: string[][] = [];
    let row: string[] = [];
    let cell = '';
    let quoted = false;
    let cellStart = true;

    for (let i = 0; i < text.length; i++) {
        const c = text[i];
        if (quoted) {
            if (c === '"') {
                if (text[i + 1] === '"') {
                    cell += '"';
                    i++;
                } else {
                    quoted = false;
                }
            } else {
                // Up to the next quote in one append: a paste of megabytes is read in runs, not a character
                // at a time (PST-5).
                const quote = text.indexOf('"', i);
                const end = quote < 0 ? text.length : quote;
                cell += text.slice(i, end);
                i = end - 1;
            }
            continue;
        }

        if (c === '"' && cellStart) {
            quoted = true;
            cellStart = false;
        } else if (c === '\t') {
            row.push(cell);
            cell = '';
            cellStart = true;
        } else if (c === '\n' || c === '\r') {
            if (c === '\r' && text[i + 1] === '\n') i++;
            row.push(cell);
            cell = '';
            cellStart = true;
            rows.push(row);
            row = [];
        } else {
            // Past a cell's first character a quote is only text, so the run goes on to the next tab or
            // break, appended at once (PST-5).
            cellEnds.lastIndex = i + 1;
            const next = cellEnds.exec(text);
            const end = next === null ? text.length : next.index;
            cell += text.slice(i, end);
            i = end - 1;
            cellStart = false;
        }
    }

    // Whatever follows the last break is a final row, unless it is nothing at all, which is the trailing
    // break Excel appends, not an empty row the user copied.
    if (cell.length > 0 || row.length > 0) {
        row.push(cell);
        rows.push(row);
    }
    return rows;
}

/** A character's code, an ASCII capital folded to its small letter. */
function foldedAt(text: string, at: number): number {
    const code = text.charCodeAt(at);
    return code >= 65 && code <= 90 ? code + 32 : code;
}

/**
 * Where `needle`, ASCII and in small letters, first starts in `text` at or after `from` and before `until`,
 * in any case, or -1. A scan, not a regular expression made on every call, and never past `until`: a row
 * looking for a tag it lacks would otherwise read the rest of the document, row after row. Lower-casing
 * the whole text instead would move the indexes wherever a character's small letter is longer than itself.
 */
function indexOfIgnoringCase(text: string, needle: string, from: number, until: number = text.length): number {
    const last = Math.min(until, text.length - needle.length + 1);
    const first = needle.charCodeAt(0);
    for (let i = from; i < last; i++) {
        if (foldedAt(text, i) !== first) continue;
        let matched = 1;
        while (matched < needle.length && foldedAt(text, i + matched) === needle.charCodeAt(matched)) matched++;
        if (matched === needle.length) return i;
    }
    return -1;
}

/** Whether the character after a tag's name ends the name: whitespace, `>` or `/`. */
function endsTagName(html: string, at: number): boolean {
    const after = html.charAt(at);
    return /\s/.test(after) || after === '>' || after === '/';
}

/**
 * A deliberately small scan for the one shape that matters (the table Excel and this grid put on the
 * clipboard), not an HTML parser. A cell's value is its `x:num` attribute when Excel supplied one (the raw
 * number, full precision), otherwise its text content with tags stripped and entities decoded. In ExGrid's
 * own table ({@link invariantMarker}) a cell's {@link markAttribute} is read beside its value.
 *
 * A cell that spans columns or rows, as a merged one does in every spreadsheet's table, takes the places it covers: they are
 * read as empty, so the fields after them stand in their own columns (ADR-0005's note of 2026-12-24).
 */
function parseHtmlTable(html: string): Field[][] | undefined {
    const tableStart = indexOfIgnoringCase(html, '<table', 0);
    if (tableStart < 0) return undefined;
    let tableEnd = indexOfIgnoringCase(html, '</table', tableStart);
    if (tableEnd < 0) tableEnd = html.length;
    // ExGrid's own flavour is raw and locale-free throughout (ADR-0005), so every field of it is invariant;
    // it says so on the table, and nothing else on a clipboard does.
    const tableOpenEnd = html.indexOf('>', tableStart);
    const ownInvariant = tableOpenEnd > 0 && tableOpenEnd < tableEnd
        && indexOfIgnoringCase(html, invariantMarker, tableStart, tableOpenEnd - invariantMarker.length + 1) >= 0;

    const rows: Field[][] = [];
    const covered: Field = { value: '', origin: ownInvariant ? 'invariant' : 'shownText', mark: undefined };
    // By column, how many of the rows to come a cell above still covers.
    const spanned: number[] = [];
    let position = tableStart;
    for (;;) {
        const rowStart = indexOfTag(html, 'tr', position, tableEnd);
        if (rowStart < 0) break;
        let rowEnd = indexOfIgnoringCase(html, '</tr', rowStart);
        if (rowEnd < 0 || rowEnd > tableEnd) rowEnd = tableEnd;

        const cells: Field[] = [];
        const passCovered = (): void => {
            for (let left = spanned[cells.length]; left !== undefined && left > 0; left = spanned[cells.length]) {
                spanned[cells.length] = left - 1;
                cells.push(covered);
            }
        };
        let cellPosition = rowStart;
        for (;;) {
            const cellStart = indexOfCell(html, cellPosition, rowEnd);
            if (cellStart < 0) break;
            const openEnd = html.indexOf('>', cellStart);
            if (openEnd < 0 || openEnd > rowEnd) break;
            let closeStart = indexOfIgnoringCase(html, '</t', openEnd);
            if (closeStart < 0 || closeStart > rowEnd) closeStart = rowEnd;

            const attributes = html.slice(cellStart, openEnd);
            const content = html.slice(openEnd + 1, closeStart);
            const mark = ownInvariant ? quotedAttribute(attributes, markAttribute) : undefined;
            // Excel's x:num="…" is the raw number behind the displayed text. The bare form (x:num with no
            // value) says only "this is a number", so the text content stands.
            const number = quotedAttribute(attributes, 'x:num');
            passCovered();
            const across = spanOf(attributes, 'colspan', mostColumnsSpanned);
            const down = spanOf(attributes, 'rowspan', mostRowsSpanned);
            for (let c = 0; c < across; c++) {
                while (spanned.length < cells.length) spanned.push(0);
                spanned[cells.length] = down - 1;
                cells.push(c > 0 ? covered : number === undefined
                    ? { value: decodeText(content), origin: ownInvariant ? 'invariant' : 'shownText', mark }
                    : { value: number, origin: 'invariant', mark });
            }
            cellPosition = closeStart + 1;
        }
        // What is covered past the row's last cell too, the whole of a row that holds no cell of its own included.
        const last = spanned.findLastIndex(left => left > 0);
        while (cells.length <= last) {
            passCovered();
            if (cells.length <= last) cells.push(covered);
        }
        if (cells.length > 0) rows.push(cells);
        position = rowEnd + 1;
    }
    return rows;
}

// The most a browser lets one cell span, whatever the markup says.
const mostColumnsSpanned = 1000;
const mostRowsSpanned = 65_534;

/** How many columns or rows a cell spans by its `name` attribute, quoted or not: one where it says nothing readable. */
function spanOf(attributes: string, name: 'colspan' | 'rowspan', most: number): number {
    const digits = (name === 'colspan' ? /\scolspan\s*=\s*["']?\s*(\d+)/iu : /\srowspan\s*=\s*["']?\s*(\d+)/iu).exec(attributes)?.[1];
    return digits === undefined ? 1 : Math.min(most, Math.max(1, Number(digits)));
}

/** Finds `<tag` as a real tag open, followed by whitespace, `>` or `/`, between `from` and `until`. */
function indexOfTag(html: string, tag: string, from: number, until: number): number {
    const needle = `<${tag}`;
    for (let i = indexOfIgnoringCase(html, needle, from, until); i >= 0; i = indexOfIgnoringCase(html, needle, i + needle.length, until)) {
        if (endsTagName(html, i + needle.length)) return i;
    }
    return -1;
}

/** Finds the next cell's open, `<td` or `<th`, whichever comes first, between `from` and `until`: in one
 * scan, so a row of heading and data cells keeps its order (a web table's row headings), and a row with
 * no heading cell is not searched again for one. */
function indexOfCell(html: string, from: number, until: number): number {
    for (let i = indexOfIgnoringCase(html, '<t', from, until); i >= 0; i = indexOfIgnoringCase(html, '<t', i + 2, until)) {
        const name = foldedAt(html, i + 2);
        if ((name === 100 || name === 104) && endsTagName(html, i + 3)) return i;
    }
    return -1;
}

/** The value of `name="…"` among a tag's attributes, as written, or `undefined`. */
function quotedAttribute(attributes: string, name: string): string | undefined {
    const needle = `${name}="`;
    const i = indexOfIgnoringCase(attributes, needle, 0);
    if (i < 0) return undefined;
    const start = i + needle.length;
    const end = attributes.indexOf('"', start);
    return end < 0 ? undefined : attributes.slice(start, end);
}

const entities: Readonly<Record<string, string>> = {
    amp: '&',
    lt: '<',
    gt: '>',
    quot: '"',
    apos: "'",
    '#39': "'",
    // Kept distinct from a plain space until after the trim below: &nbsp; is how Excel's HTML flavour
    // preserves a value's own leading and trailing spaces, so trimming it would silently alter the copied
    // value (ADR-0005's principle).
    nbsp: ' ',
    '#160': ' ',
};

function decodeText(content: string): string {
    let text = '';
    for (let i = 0; i < content.length; i++) {
        const c = content.charAt(i);
        if (c === '<') {
            const end = content.indexOf('>', i);
            if (end < 0) break;
            // A break inside a cell is part of its value; every other tag only wraps.
            const tag = content.slice(i + 1, end).replace(/^\/+/, '').replace(/\/+$/, '').trim();
            if (tag.slice(0, 2).toLowerCase() === 'br') text += '\n';
            i = end;
            continue;
        }
        if (c === '&') {
            const end = content.indexOf(';', i);
            if (end > i && end - i <= 8) {
                const entity = content.slice(i + 1, end);
                const decoded = Object.hasOwn(entities, entity) ? entities[entity] : undefined;
                if (decoded !== undefined) {
                    text += decoded;
                    i = end;
                    continue;
                }
            }
        }
        text += c;
    }
    // Trim only the markup's own pretty-printing whitespace; a no-break space is value, not markup, and
    // becomes an ordinary space only once it is safe.
    return text.replace(/^[ \t\n\r]+|[ \t\n\r]+$/g, '').replaceAll(' ', ' ');
}

function rectangular(rows: readonly (readonly Field[])[], isFromTable: boolean): ClipboardBlock {
    // Not Math.max(...rows): a paste of a hundred thousand lines would pass as many arguments.
    const width = rows.reduce((widest, row) => Math.max(widest, row.length), 0);
    const marked = rows.some(row => row.some(field => field.mark !== undefined));
    // A short line is padded with empty cells, as Excel pads; an empty field reads the same under any
    // culture.
    const padded = rows.map(row => Array.from({ length: width }, (_, c): Field =>
        c < row.length ? elementAt(row, c) : { value: '', origin: 'shownText', mark: undefined }));
    return Object.freeze({
        isFromTable,
        values: Object.freeze(padded.map(row => Object.freeze(row.map(field => field.value)))),
        origins: Object.freeze(padded.map(row => Object.freeze(row.map(field => field.origin)))),
        marks: marked ? Object.freeze(padded.map(row => Object.freeze(row.map(field => field.mark)))) : undefined,
    });
}
