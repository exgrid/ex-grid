// Bars that stand back to back (ADR-0955): the Amounts of a panel, some of them mirrored, so that their bars run the other way from zero while their values
// stay as they are. The port of the C# engine's `BackToBack`, held to it by the shared cases under tests/cases/chart/.
import { grouped } from './invariant-text';
import type { ChartSeries } from './model';
import { toNumber } from './values';

/** The series with what the others of their panels make of them: in a panel that has a mirrored Amount, every one stands back to back. */
export function backToBack(series: readonly ChartSeries[]): readonly ChartSeries[] {
    const panels = new Set(series.filter(s => s.mirrored).map(s => s.panel));
    return Object.freeze(panels.size === 0 ? [...series] : series.map(s => (panels.has(s.panel) ? Object.freeze({ ...s, backToBack: true }) : s)));
}

/** How far an Amount's value reaches from zero and which way, in the axis' own units; `undefined` for one that has no bar, a value below zero back to back. */
export function reachOfValue(s: ChartSeries, value: number): number | undefined {
    if (s.backToBack && value < 0) {
        return undefined;
    }
    // Never "-0".
    return s.mirrored ? 0 - value : value;
}

/** What an axis writes at a value: how long a bar is, on either side of zero, where its bars stand back to back. */
export const writtenOn = ({ backToBack: lengths }: { readonly backToBack: boolean }, value: number): number => (lengths ? Math.abs(value) : value);

/** Why bars cannot stand back to back, or `undefined`. */
export function backToBackRefusal(series: readonly ChartSeries[]): string | undefined {
    const wrong = series.find(s => s.mirrored && s.kind !== 'amount');
    if (wrong !== undefined) {
        return `'${wrong.name}' is mirrored, but is not an Amount: only bars run the other way from zero.`;
    }
    for (const s of series.filter(own => own.backToBack)) {
        const members = series.filter(o => o.panel === s.panel);
        const mirrored = members.find(o => o.mirrored);
        if (s.kind !== 'amount' && mirrored !== undefined) {
            return `'${s.name}' is not an Amount, and stands with '${mirrored.name}', which is mirrored: only bars stand back to back. Put it in a panel of its own.`;
        }
        const other = members.find(o => o.axis !== s.axis);
        if (other !== undefined) {
            const [left, right] = s.axis === 'left' ? [s, other] : [other, s];
            return `'${left.name}' is on the left axis and '${right.name}' on the right, and their bars stand back to back: both sides have one scale.`;
        }
        if (s.target !== undefined) {
            return `'${s.name}' is read against a target, ${s.target.name}, and stands back to back: a target is drawn on bars that all run one way.`;
        }
    }
    return undefined;
}

/** What a panel's Notes say of the values that have no bar because its bars stand back to back. */
export function belowZeroNotes(members: readonly ChartSeries[], inRange: (x: number) => boolean): string[] {
    return members.filter(s => s.backToBack).flatMap(s => {
        const count = s.points.filter(p => p.y !== null && toNumber(p.y) < 0 && inRange(p.x)).length;
        return count === 0 ? [] : [`${s.name}: ${count === 1 ? '1 value below zero is' : `${grouped(count)} values below zero are`} not drawn; ${count === 1 ? 'it' : 'they'} would lie on the other side.`];
    });
}
