import { useState, type ReactElement } from 'react';
import { GridSource, type GridColumn, type GridEditIntent, type GridRowHeightChange, type InMemoryGridSource } from '@ex-grid/core';
import { ExGrid } from '@ex-grid/react';
import { DemoNav } from '../demo-nav';

/** A review of a trade: its number, what was written about it, and a word on what is next. */
interface Review {
    readonly id: number;
    readonly note: string;
    readonly next: string;
}

const sentences = [
    'Delivery moved to the Rotterdam hub after the counterparty asked for it.',
    'Confirmed by phone.',
    '相手先の都合により、受渡日を翌営業日に変更しました。契約書の再送は不要です。',
    'The limit check passed at 09:14, but the second approver has not signed; see desk-note 2026-12-24/7.',
    'Rebooked under the follow-the-sun desk (「東京」→「ロンドン」), fees unchanged at €1,250.00.',
    'https://intranet.example.com/desks/rates/reviews/2026/12/24/confirmation-and-settlement-instructions',
    'フォローアップのミーティングはきのうおわりました。つぎのレビューはあしたのごごです 🎉✅ ﾖﾛｼｸ。',
    'Line one said by the desk.\nLine two said by operations.',
    'Zero-coupon leg re-struck; well-known mid-market quote used, WWWWWW and iiiiii alike.',
] as const;

const count = 2000;

/** The reviews' texts: the same few sentences in other orders and lengths, each its own from its number. */
function reviews(): Review[] {
    return Array.from({ length: count }, (_, at): Review => {
        const parts = Array.from({ length: (at * 7) % 4 }, (_none, i) => sentences[(at + i * 3) % sentences.length]);
        return { id: at, note: parts.join(' '), next: at % 5 === 0 ? 'Chase the second approver, then release the payment.' : 'None' };
    });
}

function held(): { readonly source: InMemoryGridSource<Review>; readonly setHeight: (change: GridRowHeightChange) => void; readonly write: (edit: GridEditIntent<Review>) => void } {
    const given = new Map<number, number>();
    const source = GridSource.from(reviews(), { rowHeightOf: review => given.get(review.id) });
    return {
        source,
        // The page never sorts, so a row's position is its review's number.
        setHeight: ({ rows, heightPx }) => {
            for (const { start, count: length } of rows) {
                for (let review = start; review < start + length; review++) {
                    if (heightPx === undefined) given.delete(review);
                    else given.set(review, heightPx);
                }
            }
            source.rowHeightsChanged();
        },
        write: ({ row, value }) => { source.replaceRow(row, { ...row, note: value }); },
    };
}

const columnsAt = (notePx: number): readonly GridColumn<Review>[] => Object.freeze([
    { name: 'Id', type: 'number', value: (r: Review) => r.id, width: 60 },
    { name: 'Note', type: 'text', value: (r: Review) => r.note, width: notePx, wrap: true, editable: true },
    { name: 'Next', type: 'text', value: (r: Review) => r.next, width: 130, wrap: { maxLines: 2 } },
] satisfies GridColumn<Review>[]);

// Held once each, never rebuilt per render: a new array would paint every row again (ADR-0003).
const wide = columnsAt(320);
const narrow = columnsAt(160);

/** Text wrapped in its column, the rows as tall as it takes (ADR-0872). */
export function WrappedTextPage(): ReactElement {
    const [{ source, setHeight, write }] = useState(held);
    const [columns, setColumns] = useState(wide);
    return (
        <>
            <DemoNav route="wrapped-text" />
            <h1>Wrapped text</h1>
            <p>
                Two thousand reviews. The Note column wraps, and a row is as tall as its note takes; Next wraps too and asks its row
                for two lines at most (ADR-0872). Drag a row heading&apos;s edge to set a height, and double-click it to have the row
                fitted to its text again. A note is edited on its lines, in its cell or in the Formula Bar, and Alt+Enter breaks one
                (ADR-0879).
            </p>
            <p className="demo-status">
                <button id="narrow" type="button" onClick={() => { setColumns(narrow); }}>Notes 160 px wide</button>
                <button id="wide" type="button" onClick={() => { setColumns(wide); }}>Notes 320 px wide</button>
            </p>
            <ExGrid source={source} columns={columns} rowHeadings={at => String(at + 1)} onRowHeightChanged={setHeight} onEdit={write} showFormulaBar viewportHeight={420} viewportWidth={600} />
        </>
    );
}
