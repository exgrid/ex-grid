// ADR-0776: what is an Annotation and what is not, where a case of tests/cases cannot say it. C#'s AnnotationTests.cs.
import { describe, expect, it } from 'vitest';
import { annotationTextLimit, sameAnnotation, sameCommentAuthor, type CellAnnotation, type CommentThread } from '../src/annotation';
import { CellAddress } from '../src/cell-address';
import { Culture } from '../src/culture';
import { SheetEdit } from '../src/sheet-edit';
import { Workbook } from '../src/workbook';

const at = CellAddress.parse('B2');
const lee = { name: 'Lee' };
const thread = (posted: string, text = 'a', resolved = false): CommentThread => ({ kind: 'thread', comments: [{ author: lee, posted, text }], resolved });

function kept(annotation: CellAnnotation): CellAnnotation | undefined {
    const workbook = new Workbook(Culture.of('en-US'));
    workbook.do('Sheet1', SheetEdit.annotate(at, annotation));
    return workbook.shown.annotationAt(at);
}

describe('ADR-0776 / SH-170: an Annotation', () => {
    it('is kept as given, frozen, and is not on the cell beside', () => {
        const workbook = new Workbook(Culture.of('en-US'));
        workbook.do('Sheet1', SheetEdit.annotate(at, { kind: 'note', author: 'Kim', text: 'one' }));
        const note = workbook.shown.annotationAt(at);
        expect(note).toEqual({ kind: 'note', author: 'Kim', text: 'one' });
        expect(Object.isFrozen(note)).toBe(true);
        expect(workbook.shown.annotationAt(CellAddress.parse('B3'))).toBeUndefined();
    });

    it('refuses a text past what a cell holds, a thread of no Comment and a moment that is none', () => {
        expect(kept({ kind: 'note', author: '', text: 'x'.repeat(annotationTextLimit) })).toBeDefined();
        expect(() => kept({ kind: 'note', author: '', text: 'x'.repeat(annotationTextLimit + 1) })).toThrow('A Note holds at most 32767 characters, not 32768.');
        expect(() => kept(thread('2026-12-24T10:30:00Z', 'x'.repeat(annotationTextLimit + 1)))).toThrow('A Comment holds at most');
        expect(() => kept({ kind: 'thread', comments: [], resolved: false })).toThrow('A Comment Thread has a Comment at least.');
        for (const none of ['', 'soon', '2026-12-24', '2026-12-24T10:30:00', '2026-12-24T10:30:00.Z', '2026-12-24T10:30:00.12345678Z', '2025-02-29T10:30:00Z', '2026-12-24T10:60:00Z']) {
            expect(() => kept(thread(none)), none).toThrow(/moment/u);
        }
    });

    it('takes the moment a browser writes', () => {
        expect(kept(thread(new Date(Date.UTC(2026, 11, 24, 10, 30, 5, 120)).toISOString()))).toEqual(thread('2026-12-24T10:30:05.12Z'));
    });

    it('is the same as another that says the same, by the same account at the same moment', () => {
        const said = thread('2026-12-24T10:30:00Z');
        expect(sameAnnotation(said, thread('2026-12-24T10:30:00Z'))).toBe(true);
        expect(sameAnnotation(said, thread('2026-12-24T10:30:01Z'))).toBe(false);
        expect(sameAnnotation(said, thread('2026-12-24T10:30:00Z', 'b'))).toBe(false);
        expect(sameAnnotation(said, thread('2026-12-24T10:30:00Z', 'a', true))).toBe(false);
        expect(sameAnnotation(said, { kind: 'note', author: 'Lee', text: 'a' })).toBe(false);
        expect(sameCommentAuthor(lee, { name: 'Lee', userId: '1' })).toBe(false);
    });

    it('put again as it is changes nothing the Sheet says', () => {
        const workbook = new Workbook(Culture.of('en-US'));
        workbook.do('Sheet1', SheetEdit.annotate(at, thread('2026-12-24T10:30:00Z')));
        const before = workbook.shown.annotations;
        workbook.do('Sheet1', SheetEdit.annotate(at, thread('2026-12-24T10:30:00.0Z')));
        expect(workbook.shown.annotations).toBe(before);
    });
});
