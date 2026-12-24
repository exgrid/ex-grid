// @vitest-environment happy-dom
// The user goes through what an AI changed of a sheet (ADR-0890), over a Sheet that takes what it is given; the marks as painted, and a
// real Sheet's undo, are layer 3's.
import { describe, expect, it } from 'vitest';
import type { SheetCellMark, SheetHandle } from '@ex-grid/sheet';
import { WorkbookDocument } from '@ex-grid/sheet-engine';
import { SheetReview } from '../src/sheet-review';

const doc = (cells: Readonly<Record<string, number | string>>, more: readonly string[] = []): WorkbookDocument => WorkbookDocument.fromJson(JSON.stringify({
    workbookVersion: 1, culture: '', shown: 'Plan', sheets: [
        { name: 'Plan', cells: Object.entries(cells).map(([at, held]) => ({ at, ...(typeof held === 'number' ? { number: held } : { text: held }) })) },
        ...more.map(name => ({ name, cells: [{ at: 'A1', text: name }] })),
    ],
}));

const made = <K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text = ''): HTMLElementTagNameMap[K] => {
    const element = document.createElement(tag);
    element.className = className;
    element.textContent = text;
    return element;
};

function reviewed(now: WorkbookDocument) {
    const state = { marks: [] as readonly SheetCellMark[], shown: '', now, editing: false };
    const sheet: Partial<SheetHandle> = {
        focus: () => { state.shown = 'focused'; },
        markCells: marks => { state.marks = marks; },
        showCell: (name, at) => { state.shown = `${name}!${at}`; return true; },
        revise: next => {
            if (state.editing) return false;
            state.now = next;
            review.edited(next, false);
            return true;
        },
    };
    const review = new SheetReview(sheet as SheetHandle, 'plan', now, made);
    const said = () => [...review.element.querySelectorAll('span')].map(span => span.textContent).join(' | ');
    const press = (label: string) => {
        const button = [...review.element.querySelectorAll('button')].find(one => one.textContent === label);
        if (button === undefined) throw new Error(`No button '${label}'.`);
        button.click();
    };
    return { review, state, said, press, marks: () => state.marks.map(({ at, message }) => `${at} ${message}`), isShown: () => review.element.style.display !== 'none' };
}

const before = doc({ A1: 'Rates', B1: 100, B2: 90 });
const after = doc({ A1: 'Rates', B1: 120, B2: 95, B3: 7 });

describe('a review of what a Board changed of a sheet (ADR-0890)', () => {
    it('marks each cell with what it was, and says the first of them', () => {
        const { review, marks, said, isShown } = reviewed(before);
        expect(isShown()).toBe(false);
        review.changed(before, after);
        expect(marks()).toEqual(['B1 Was 100', 'B2 Was 90', 'B3 Was empty.']);
        expect(said()).toBe('3 cells changed. | 1 of 3, B1: 100 → 120');
        expect(isShown()).toBe(true);
    });

    it('walks them round, showing each', () => {
        const { review, press, state, said } = reviewed(before);
        review.changed(before, after);
        press('Previous');
        expect(state.shown).toBe('Plan!B3');
        expect(said()).toContain('3 of 3, B3: empty → 7');
        press('Next');
        expect(state.shown).toBe('Plan!B1');
    });

    it('keeps one, puts one back, and then has one left', () => {
        const { review, press, state, marks, said } = reviewed(before);
        review.changed(before, after);
        press('Keep');
        expect(marks()).toEqual(['B2 Was 90', 'B3 Was empty.']);
        expect(state.shown).toBe('Plan!B2');
        press('Put back');
        expect(state.now.toJson()).toBe(doc({ A1: 'Rates', B1: 120, B2: 90, B3: 7 }).toJson());
        expect(said()).toBe('1 cell changed. | B3: empty → 7');
    });

    it('puts all back at once, and keeps all', () => {
        const back = reviewed(before);
        back.review.changed(before, after);
        back.press('Put all back');
        expect(back.state.now.toJson()).toBe(before.toJson());
        expect(back.isShown()).toBe(false);
        expect(back.state.shown).toBe('focused');
        const kept = reviewed(before);
        kept.review.changed(before, after);
        kept.press('Keep all');
        expect(kept.marks()).toEqual([]);
        expect(kept.isShown()).toBe(false);
    });

    it('takes a value the user types over a changed cell as theirs, and an undo as the cell put back', () => {
        const { review, marks } = reviewed(before);
        review.changed(before, after);
        review.edited(doc({ A1: 'Rates', B1: 130, B2: 95, B3: 7 }), false);
        expect(marks()).toEqual(['B2 Was 90', 'B3 Was empty.']);
        review.edited(doc({ A1: 'Rates', B1: 130, B2: 90 }), false);
        expect(marks()).toEqual([]);
    });

    it('adds a second call to what is left, each cell to go back to what it was before the first', () => {
        const { review, marks, press, state } = reviewed(before);
        review.changed(before, after);
        press('Keep');
        review.changed(after, doc({ A1: 'Rates', B1: 125, B2: 99, B3: 7 }));
        expect(marks()).toEqual(['B1 Was 120', 'B2 Was 90', 'B3 Was empty.']);
        press('Put all back');
        expect(state.now.toJson()).toBe(doc({ A1: 'Rates', B1: 120, B2: 90 }).toJson());
    });

    it('ends when the user moves cells, and leaves a Sheet the Board adds to its tab', () => {
        const { review, marks } = reviewed(before);
        review.changed(before, doc({ A1: 'Rates', B1: 100, B2: 95 }, ['More']));
        expect(marks()).toEqual(['B2 Was 90']);
        review.edited(doc({ A1: 'New', A2: 'Rates', B2: 100, B3: 95 }, ['More']), true);
        expect(marks()).toEqual([]);
    });

    it('says that an edit is open, and changes nothing', () => {
        const { review, press, state, said, marks } = reviewed(before);
        review.changed(before, after);
        state.editing = true;
        press('Put back');
        expect(said()).toContain('An edit is open in the sheet');
        expect(marks()).toHaveLength(3);
    });
});
