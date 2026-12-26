// A whole report as CSV (ADR-0886 section 2), laid out as the .xlsx sheet lays it out (ADR-0640 section 4): the report
// filters and an empty row, the header's tiers, the leaf headers, the rows. The C# engine's PivotReportTable.ToCsv.

import type { PivotReportTable } from './report-table';

/** What separates a CSV's fields: an Excel under a locale with a decimal comma opens semicolons. */
export type PivotCsvDelimiter = ',' | ';' | '\t';

/** How a report's CSV is written. A key left out takes the default its comment names. */
export interface PivotCsvOptions {
    /** What a value cell holds: a `number` in full, in invariant digits, or the `text` the report shows. `number` when left
     * out. */
    readonly values?: 'number' | 'text';
    /** Whether the report filters stand above the report, a row each and an empty row after them. True when left out. */
    readonly filters?: boolean;
    /** What separates the fields; a comma when left out. */
    readonly delimiter?: PivotCsvDelimiter;
    /**
     * Puts a single quote (`'`) before every field a spreadsheet would read as a formula: one that begins with `=`,
     * `+`, `-` or `@`, their full-width forms, a tab, a carriage return or a line feed, and is not a number in invariant
     * digits, so `-5` is written as it is (ADR-0591). Off unless asked: it changes the text the file carries, and a file
     * read back by a program keeps the quote.
     */
    readonly sanitizeFormulas?: boolean;
}

const delimiters: readonly string[] = [',', ';', '\t'];

/** A report read whole as CSV: a byte-order mark, so Excel reads it as UTF-8, and rows ended by CR LF. */
export function pivotReportCsv(table: PivotReportTable, options: PivotCsvOptions = {}): string {
    const { values = 'number', filters = true, delimiter = ',', sanitizeFormulas = false } = options;
    if (!delimiters.includes(delimiter)) throw new RangeError(`'${delimiter}' is not a comma, a semicolon or a tab, which are what separates a report's fields.`);
    const field = (text: string): string => {
        const safe = sanitizeFormulas && formulaStart.test(text) && !plainNumber.test(text) ? `'${text}` : text;
        return safe.includes(delimiter) || /["\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
    };
    const lines: string[] = [];
    const line = (fields: readonly string[]): void => { lines.push(fields.map(field).join(delimiter)); };
    if (filters && table.filters.length > 0) {
        for (const filter of table.filters) line([filter.caption, filter.shows]);
        lines.push('');
    }
    const labelCount = table.labelHeaders.length;
    for (const tier of table.headerTiers) {
        const cells = Array.from({ length: labelCount + table.valueHeaders.length }, () => '');
        // A header stands in the first cell of its span, as in the .xlsx.
        for (const header of tier) cells[labelCount + header.firstColumn] = header.label;
        line(cells);
    }
    line([...table.labelHeaders, ...table.valueHeaders]);
    for (const row of table.rows) {
        line([...row.labels.map(cell => cell.text), ...row.values.map(cell => (values === 'text' ? cell.text : cell.raw))]);
    }
    return `\uFEFF${lines.map(text => `${text}\r\n`).join('')}`;
}

// What a spreadsheet reads as the start of a formula, as AG Grid's sanitizeFormulas and OWASP list it, and what is a value
// whatever its sign: ExChart's CSV has the same two (ADR-0591).
const formulaStart = /^[=+\-@\uFF1D\uFF0B\uFF0D\uFF20\t\r\n]/;
const plainNumber = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/;
