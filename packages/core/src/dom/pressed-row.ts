import type { OrderTaken } from './order-taken';

/** A row pressed on, as its element was painted: its row and its position, under the order and source it was painted
 * under (ADR-0142). */
export interface PressedRow<Row> extends OrderTaken {
    readonly row: Row;
    readonly index: number;
}

/** What a click on a row's button or checkbox does once earlier input has been answered: the row of its press, where one
 * came before it, and the act. */
export interface HeldClick<Row> {
    readonly pressed: PressedRow<Row> | undefined;
    readonly act: (pressed: PressedRow<Row>, left: boolean) => void;
}
