import type { CsvKeptAsText, CsvOpenOptions } from '@ex-grid/sheet-xlsx';
import { CellAddress } from '@ex-grid/sheet-engine';

/** A CSV as a program sends it: its name, its text, and what an application knows of how it is written. */
export interface CsvFile {
    readonly name: string;
    readonly text: string;
    readonly options: CsvOpenOptions;
}

/** The files the Example opens: a custodian's, with codes a spreadsheet likes to read as numbers, and a German branch's. */
export const csvFiles: readonly CsvFile[] = [
    {
        name: 'settlements.csv',
        text: [
            'Account,Reference,Lot,Settles,Quantity,Price,Amount',
            '0012345,4000123412341234,3-4,2026-12-30,1500,98.75,148125.00',
            '0012346,4000123412341235,10-12,2027-01-04,-250,101.125,-25281.25',
            '0071200,4000123412341236,1-2,2027-01-04,900,99.4,89460.00',
            '',
        ].join('\r\n'),
        options: { sheetName: 'settlements' },
    },
    {
        name: 'umsatz.csv',
        text: ['Konto;Kunde;Datum;Betrag', '4711;Müller GmbH;30.12.2026;1.234,56', '4712;Weber AG;04.01.2027;-980,40', ''].join('\r\n'),
        // The branch writes 1.234,56 and 30.12.2026. No file says which country's numbers it holds.
        options: { sheetName: 'umsatz', culture: 'de-DE' },
    },
];

const why: Readonly<Record<CsvKeptAsText['reason'], string>> = {
    leadingZeros: 'a number would lose the zeros before it',
    tooManyDigits: 'a number holds no more than 15 digits',
    exponent: 'it would be read as a power of ten',
    plusSign: 'a number would lose its plus sign',
    date: 'it does not say all of a date',
    offset: 'a cell holds no time zone',
    anotherCulture: 'it is written as a number of another country',
    formula: 'the text of a file is never a Formula',
};

/** What stayed text, one line for each column and reason, for the reader to see. */
export function keptLines(kept: readonly CsvKeptAsText[]): string[] {
    return kept.map(({ column, reason, count, firstCell, firstText }) =>
        `Column ${new CellAddress(0, column).toString().slice(0, -1)}, ${count === 1 ? '1 field' : `${String(count)} fields`} kept as text (${firstCell} holds ${firstText}): ${why[reason]}.`);
}
