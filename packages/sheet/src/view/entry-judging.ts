// An entry judged by its cell's Data Validation as it is committed (ADR-0773 section 3): refused, or asked about in an
// Error Alert the entry waits behind.

import type { GridHandle, EditVerdict } from '@ex-grid/core';
import { CellAddress, type DataValidation } from '@ex-grid/sheet-engine';
import type { SheetRow } from '../sheet-row';
import { SheetAlert } from '../sheet-alert';
import { alertOf, alertSentence } from '../sheet-validation';
import type { SheetHost } from './sheet-host';

/** What the judging of an entry asks of the Sheet. */
export type EntryJudgingHost = Pick<SheetHost,
    'element' | 'grid' | 'words' | 'workbook'>;

/** Judges the entry of a validated cell, and asks where its rule lets the user decide. */
export class EntryJudging {
    readonly #sheet: EntryJudgingHost;
    // The question an Error Alert asks, while an entry waits behind it (ADR-0773 section 3).
    #alert: SheetAlert | undefined;

    constructor(sheet: EntryJudgingHost) {
        this.#sheet = sheet;
    }

    /** The verdict on what is entered (ADR-0034): a Formula the engine cannot read is held with its reason, and an
     * entry that breaks its cell's Data Validation is held, or asked about, as its Error Alert says. Only typing is
     * judged so: a Replace asks too, with no edit open. */
    readonly judge = (row: SheetRow, column: number, typed: string, signal: AbortSignal): EditVerdict | Promise<EditVerdict> => {
        const read = row.judge(typed, column, error => this.#sheet.words.formulaUnreadable(error));
        const { sheet } = row;
        const grid = this.#sheet.grid;
        // A Sheet deleted under its open edit refuses the entry itself, as it is written.
        if (read.kind !== 'accept' || grid?.readEditText() === undefined || !this.#sheet.workbook.sheets.includes(sheet)) return read;
        const broken = this.#sheet.workbook.judgeEntry(sheet.name, new CellAddress(row.index, column), typed);
        if (broken?.raisesErrorAlert !== true) return read;
        const { style } = broken.errorAlert;
        return style === 'stop' ? { kind: 'reject', message: alertSentence(broken, this.#sheet.words) } : this.#ask(grid, broken, style, signal);
    };

    /** What an Error Alert asks about is gone: the question goes with it. */
    withdraw(): void {
        this.#alert?.withdraw();
    }

    // Asks whether an entry that breaks `broken` goes in (ADR-0773 section 3). The keyboard is on the question before this returns,
    // so the key after the one that committed answers it, however fast it comes; and back on the editor before the answer is
    // given, where what the grid held meanwhile is taken again.
    #ask(grid: GridHandle<SheetRow>, broken: DataValidation, style: 'warning' | 'information', signal: AbortSignal): Promise<EditVerdict> {
        const words = this.#sheet.words;
        const { title, text } = alertOf(broken, words);
        const drop = { label: words.rule('label.cancel'), answer: 'drop' } as const;
        const buttons = style === 'warning'
            ? [{ label: words.validation('yes'), answer: 'enter' }, { label: words.validation('no'), answer: 'edit' }, drop] as const
            : [{ label: words.rule('label.ok'), answer: 'enter' }, drop] as const;
        return new Promise(resolve => {
            const settle = (verdict: EditVerdict): void => {
                signal.removeEventListener('abort', gone);
                if (this.#alert === alert) this.#alert = undefined;
                grid.returnKeyboard(alert.element);
                alert.element.remove();
                resolve(verdict);
            };
            // The commit was called off, as another document opened calls it off: nobody waits for the answer.
            const gone = (): void => { settle({ kind: 'discard' }); };
            const alert: SheetAlert = new SheetAlert(this.#sheet.element.ownerDocument, {
                name: words.validation('title'), title, text: style === 'warning' ? `${text}\n\n${words.validation('continue')}` : text, style,
            }, buttons, style === 'warning' ? 1 : 0, answer => {
                settle(answer === 'enter' ? { kind: 'accept' } : answer === 'edit' ? { kind: 'reject', message: alertSentence(broken, words) } : { kind: 'discard' });
            });
            signal.addEventListener('abort', gone);
            this.#alert = alert;
            this.#sheet.element.append(alert.element);
            grid.handKeyboardTo(alert.first, { preventScroll: true });
            // Typed in the Formula Bar, the entry left the keyboard on a field the grid takes no keyboard from.
            const active = this.#sheet.element.ownerDocument.activeElement;
            if (active !== alert.first && this.#sheet.element.contains(active)) alert.first.focus({ preventScroll: true });
        });
    }
}
