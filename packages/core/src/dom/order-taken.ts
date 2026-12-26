/** An order and the source it is of, which something that names rows by their positions was taken against (ADR-0011, MK-9):
 * a press, a drag, a menu. Once either is another, the positions name other rows. */
export interface OrderTaken {
    readonly sequence: number;
    readonly source: unknown;
}
