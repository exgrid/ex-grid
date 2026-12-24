// An Icon Set (C#'s IconSetCondition.cs; CONTEXT.md; ADR-0772): the condition of a Conditional Format that shows one of three to five
// icons on each number of its ranges, by the step the number has reached, held as Excel's dialog and file hold it.
import { checkedPlace, mappedPlace, samePlace } from './data-bar';
import { elementAt } from './must';

/** One of Excel's icon sets, by the name its file gives it (`ST_IconSetType`); the name begins with how many icons it has. */
export type IconSetName =
    | '3Arrows' | '3ArrowsGray' | '3Flags' | '3TrafficLights1' | '3TrafficLights2' | '3Signs' | '3Symbols' | '3Symbols2'
    | '4Arrows' | '4ArrowsGray' | '4RedToBlack' | '4Rating' | '4TrafficLights'
    | '5Arrows' | '5ArrowsGray' | '5Rating' | '5Quarters'
    | '3Stars' | '3Triangles' | '5Boxes';

/** The icon sets, the seventeen of Excel 2007 first and then the three of 2010. */
export const iconSetNames: readonly IconSetName[] = Object.freeze([
    '3Arrows', '3ArrowsGray', '3Flags', '3TrafficLights1', '3TrafficLights2', '3Signs', '3Symbols', '3Symbols2',
    '4Arrows', '4ArrowsGray', '4RedToBlack', '4Rating', '4TrafficLights',
    '5Arrows', '5ArrowsGray', '5Rating', '5Quarters',
    '3Stars', '3Triangles', '5Boxes',
]);

/** One icon of an icon set: `index` 0 is the icon of its lowest numbers. */
export interface SetIcon {
    /** The set it is of. */
    readonly set: IconSetName;
    /** Which of the set's icons, from 0. */
    readonly index: number;
}

/**
 * Where an icon after the first begins (ADR-0772): a number, that many percent of the way from the lowest number of the ranges
 * to the highest, a percentile, or what a Formula answers; reached at it, or only above it where `orEqual` is `false`.
 */
export type IconStep =
    | { readonly at: 'number' | 'percent' | 'percentile'; readonly value: number; readonly orEqual?: boolean }
    | { readonly at: 'formula'; readonly formula: string; readonly orEqual?: boolean };

/** The parts an Icon Set is made of. */
export interface IconSetParts {
    /** The icon set, which says how many icons there are. */
    readonly set: IconSetName;
    /** Where each icon after the first begins, the second's first; equal parts of 100 percent unless given, as Excel starts. */
    readonly steps?: readonly IconStep[] | undefined;
    /** Whether the highest numbers take the set's first icon; not unless `true`. */
    readonly reversed?: boolean | undefined;
    /** Whether the number is shown beside the icon; it is unless `false`. */
    readonly showsValue?: boolean | undefined;
    /** The icons in place of the set's own, the lowest numbers' first and one for each: `undefined` shows none. The order is then these icons', never reversed. */
    readonly icons?: readonly (SetIcon | undefined)[] | undefined;
}

/** An Icon Set (CONTEXT.md; ADR-0772). Immutable. */
export class IconSet {
    /** The icon set. */
    readonly set: IconSetName;
    /** Where each icon after the first begins, the second's first. */
    readonly steps: readonly IconStep[];
    /** Whether the highest numbers take the set's first icon. */
    readonly reversed: boolean;
    /** Whether the number is shown beside the icon. */
    readonly showsValue: boolean;
    /** The icons in place of the set's own, the lowest numbers' first, or `undefined` for the set's own. */
    readonly icons: readonly (SetIcon | undefined)[] | undefined;

    /**
     * An Icon Set of the parts given. Throws a RangeError for steps or icons that are not as many as the set has, a percent
     * outside 0 to 100, icons of its own in a reversed order; a TypeError for a set or a step that is not one.
     */
    constructor(parts: IconSetParts) {
        const { set, icons } = parts;
        const count = iconCount(set);
        const steps = parts.steps ?? startingSteps(count);
        if (steps.length !== count - 1) throw new RangeError(`An Icon Set of ${String(count)} icons has ${String(count - 1)} steps.`);
        this.set = set;
        this.steps = Object.freeze(steps.map(checkedStep));
        this.reversed = parts.reversed === true;
        this.showsValue = parts.showsValue !== false;
        if (icons !== undefined) {
            if (icons.length !== count) throw new RangeError(`An Icon Set of ${String(count)} icons exchanges ${String(count)}.`);
            if (this.reversed) throw new RangeError('An Icon Set with icons of its own has them in its own order.');
        }
        const own = icons?.map(icon => (icon === undefined ? undefined : checkedIcon(icon)));
        // The set's own icons given one by one are the set.
        const isOwn = own === undefined || own.every((icon, index) => icon?.set === set && icon.index === index);
        this.icons = isOwn ? undefined : Object.freeze(own);
        Object.freeze(this);
    }

    /** This Icon Set with the parts given in place of its own. */
    with(parts: Partial<IconSetParts>): IconSet {
        const { set, steps, reversed, showsValue, icons } = this;
        return new IconSet({ set, steps, reversed, showsValue, icons, ...parts });
    }

    /** The icon a number shows that has reached `step` of the steps, 0 for one below them all; `undefined` for none. Throws a RangeError for a step it does not have. */
    iconAt(step: number): SetIcon | undefined {
        if (!Number.isInteger(step) || step < 0 || step > this.steps.length) throw new RangeError(`An Icon Set of ${String(this.steps.length + 1)} icons has no icon ${String(step)}.`);
        if (this.icons !== undefined) return this.icons[step];
        return Object.freeze({ set: this.set, index: this.reversed ? this.steps.length - step : step });
    }

    /** This Icon Set with the Formulas its steps stand at mapped; this instance where none changed. @internal */
    mapFormulas(map: (formula: string) => string): IconSet {
        const steps = this.steps.map(step => mappedPlace(step, map));
        return steps.every((step, i) => step === this.steps[i]) ? this : this.with({ steps });
    }

    /** Whether two are the same in every part. */
    equals(other: IconSet): boolean {
        return this.set === other.set && this.reversed === other.reversed && this.showsValue === other.showsValue
            && this.steps.length === other.steps.length
            && this.steps.every((step, i) => samePlace(step, elementAt(other.steps, i)) && step.orEqual === elementAt(other.steps, i).orEqual)
            && (this.icons === undefined || other.icons === undefined ? this.icons === other.icons
                : this.icons.every((icon, i) => sameIcon(icon, other.icons?.[i])));
    }
}

/** How many icons a set has: three, four or five. */
export function iconCount(set: IconSetName): number {
    if (!iconSetNames.includes(set)) throw new TypeError(`${JSON.stringify(set)} is no icon set.`);
    return Number(set.charAt(0));
}

/** The steps Excel starts a set of `count` icons with. @internal */
export function startingSteps(count: number): readonly IconStep[] {
    return Array.from({ length: count - 1 }, (_, i) => ({ at: 'percent', value: Math.round((100 * (i + 1)) / count) }));
}

function checkedStep(step: IconStep): IconStep {
    const place = checkedPlace(step, 'An Icon Set\'s step');
    if (!('value' in place) && !('formula' in place)) throw new TypeError('An Icon Set\'s step stands at a number, a percent, a percentile or a Formula.');
    return Object.freeze({ ...place, orEqual: step.orEqual !== false });
}

function checkedIcon(icon: SetIcon): SetIcon {
    const count = iconCount(icon.set);
    if (!Number.isInteger(icon.index) || icon.index < 0 || icon.index >= count) throw new RangeError(`'${icon.set}' has the icons 0 to ${String(count - 1)}.`);
    return Object.freeze({ set: icon.set, index: icon.index });
}

function sameIcon(a: SetIcon | undefined, b: SetIcon | undefined): boolean {
    return a?.set === b?.set && a?.index === b?.index;
}
