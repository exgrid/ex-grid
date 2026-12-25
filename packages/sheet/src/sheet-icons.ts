// The icons ExSheet shows for an Icon Set (ADR-0772 section 4), the drawings `@ex-grid/core` holds for every product. Each is
// one drawing under one name, though several sets hold it; a cell paints it as a Cell Icon (ADR-0771), and a menu shows it
// beside its name.

import { cellIconDrawings as drawings, cellIconSets as icons, type CellIcon } from '@ex-grid/core';
import { iconSetNames, type IconSet, type IconSetName, type SetIcon } from '@ex-grid/sheet-engine';
import { elementAt } from './must';
import type { SheetIconName, SheetWords } from './sheet-words';

/** The four headings Excel lists the sets under, each with its sets in Excel's order. */
export const iconSetGroups: readonly (readonly ['directional' | 'shapes' | 'indicators' | 'ratings', readonly IconSetName[]])[] = Object.freeze([
    ['directional', ['3Arrows', '3ArrowsGray', '3Triangles', '4ArrowsGray', '4Arrows', '5ArrowsGray', '5Arrows']],
    ['shapes', ['3TrafficLights1', '3TrafficLights2', '3Signs', '4TrafficLights', '4RedToBlack']],
    ['indicators', ['3Symbols', '3Symbols2', '3Flags']],
    ['ratings', ['3Stars', '4Rating', '5Quarters', '5Rating', '5Boxes']],
]);

/** The name of the drawing an icon of a set is. */
export function iconName({ set, index }: SetIcon): SheetIconName {
    return elementAt(icons[set], index);
}

/** The icons of a set, the lowest numbers' first. */
export function iconsOf(set: IconSetName): readonly SetIcon[] {
    return icons[set].map((_, index) => ({ set, index }));
}

/** Every drawing once, as the first set that holds it gives it: what the rule dialog offers in exchange for an icon. */
export const everyIcon: readonly SetIcon[] = Object.freeze([...new Map(
    iconSetNames.flatMap(set => iconsOf(set)).toReversed().map(icon => [iconName(icon), icon] as const),
).values()].toReversed());

/** The icons as cells paint them, each one object, named in `words`. */
export class SheetIcons {
    readonly #words: SheetWords;
    readonly #made = new Map<SheetIconName, CellIcon>();

    constructor(words: SheetWords) {
        this.#words = words;
    }

    /** The Cell Icon of `icon`. */
    of(icon: SetIcon): CellIcon {
        const name = iconName(icon);
        const made = this.#made.get(name) ?? Object.freeze({ label: this.#words.iconName(name), paths: drawings[name] });
        this.#made.set(name, made);
        return made;
    }
}

const svgNamespace = 'http://www.w3.org/2000/svg';
const hex = (rgb: number): string => `#${rgb.toString(16).padStart(6, '0')}`;

/** The drawing of `icon` for a menu or a dialog, told to no reader: its name is said beside it. */
export function iconPicture(doc: Document, icon: SetIcon): SVGSVGElement {
    const picture = doc.createElementNS(svgNamespace, 'svg');
    picture.setAttribute('class', 'ex-sheet-icon');
    picture.setAttribute('viewBox', '0 0 16 16');
    picture.setAttribute('aria-hidden', 'true');
    for (const { d, fill, stroke, strokeWidth = 1 } of drawings[iconName(icon)]) {
        const path = doc.createElementNS(svgNamespace, 'path');
        path.setAttribute('d', d);
        path.setAttribute('fill', fill === undefined ? 'none' : hex(fill));
        if (stroke !== undefined) {
            path.setAttribute('stroke', hex(stroke));
            path.setAttribute('stroke-width', String(strokeWidth));
        }
        picture.append(path);
    }
    return picture;
}

/** A set's own drawings, the highest numbers' first, as the Icon Sets list shows it. */
export function iconSetPicture(doc: Document, set: IconSetName): HTMLElement {
    const picture = doc.createElement('span');
    picture.className = 'ex-sheet-icons';
    picture.setAttribute('aria-hidden', 'true');
    picture.append(...iconsOf(set).toReversed().map(icon => iconPicture(doc, icon)));
    return picture;
}

/** The drawings of an Icon Set, the highest numbers' first, as Excel lists a set; an icon taken away leaves its place out. */
export function iconPictures(doc: Document, shown: IconSet): SVGSVGElement[] {
    return iconsOf(shown.set).map((_, step) => shown.iconAt(step)).toReversed().filter(icon => icon !== undefined).map(icon => iconPicture(doc, icon));
}
