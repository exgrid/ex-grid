import type { CellPosition } from '../selection/cell';
import type { EditDiscardReason } from '../cells/edit-intent';

/** A Selection the rows or the source dropped: where the typing aimed at it was going, why it went, and whether
 * the Consumer has heard of typing thrown away with it (ADR-0142). */
export interface DroppedAim {
    readonly focus: CellPosition | undefined;
    readonly reason: EditDiscardReason;
    /** The action chosen in the Focus's cell while it was Interactive (ADR-0037). */
    readonly chosenAction: number | undefined;
    told: boolean;
}

/** What typing was aimed at as it began: how many Selections had been dropped by then, and the one dropped before it that no
 * paint had shown yet (ADR-0142). */
export interface TypingAim {
    readonly drops: number;
    readonly dropped: DroppedAim | undefined;
}
