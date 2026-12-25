// The icons ExSheet draws for an Icon Set (ADR-0772 section 4): ExSheet's own drawings, in the shapes and the colours
// Microsoft's documents give each set (`ST_IconSetType`, `XlIcon`), none of them Excel's artwork. Each is one drawing under
// one name, though several sets hold it; a cell paints it as a Cell Icon (ADR-0771), and a menu shows it beside its name.

import type { CellIcon, CellIconPath } from '@ex-grid/core';
import { iconSetNames, type IconSet, type IconSetName, type SetIcon } from '@ex-grid/sheet-engine';
import { elementAt } from './must';
import type { SheetIconName, SheetWords } from './sheet-words';

const green = 0x3F_9C_54;
const yellow = 0xF0_B0_2C;
const red = 0xD6_48_3E;
const grey = 0x77_77_77;
const pink = 0xEE_A3_9C;
const black = 0x3A_3A_3A;
const gold = 0xF2_B7_32;
const goldLine = 0xB9_82_12;
const silver = 0xE3_E3_E3;
const silverLine = 0x8C_8C_8C;
const blue = 0x3B_74_C4;
const pale = 0xCB_CB_CB;
const white = 0xFF_FF_FF;

// Each in the Cell Icon's box of 16 by 16.
const upArrow = 'M8 1.5 14 8h-3.5v6.5h-5V8H2z';
const downArrow = 'M8 14.5 2 8h3.5V1.5h5V8H14z';
const sideArrow = 'M14.5 8 8 14v-3.5H1.5v-5H8V2z';
const upInclineArrow = 'M13.5 2.5 13.1 11.3 10.7 8.9 6.1 13.5 2.5 9.9 7.1 5.3 4.7 2.9z';
const downInclineArrow = 'M13.5 13.5 13.1 4.7 10.7 7.1 6.1 2.5 2.5 6.1 7.1 10.7 4.7 13.1z';
const circle = 'M8 1.5a6.5 6.5 0 1 1 0 13a6.5 6.5 0 1 1 0-13z';
const star = 'M8 1.5 9.7 6.15 14.66 6.34 10.76 9.4 12.11 14.16 8 11.4 3.89 14.16 5.24 9.4 1.34 6.34 6.3 6.15z';
const starHalf = 'M8 1.5V11.4L3.89 14.16 5.24 9.4 1.34 6.34 6.3 6.15z';
const check = 'M4.6 8.3 7.1 10.8 11.5 5.4';
const cross = 'M5.4 5.4 10.6 10.6M10.6 5.4 5.4 10.6';
const exclamation = 'M8 3.8V9M8 10.5V12.3';

const flag = (fill: number): readonly CellIconPath[] => [{ d: 'M3 1.5h1.5v13H3z', fill: grey }, { d: 'M4.5 2h9L11 5.5 13.5 9h-9z', fill }];
const disc = (fill: number): readonly CellIconPath[] => [{ d: circle, fill }];
const light = (fill: number): readonly CellIconPath[] => [
    { d: 'M3 1h10a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V3a2 2 0 0 1 2-2z', fill: black },
    { d: 'M8 3a5 5 0 1 1 0 10a5 5 0 1 1 0-10z', fill },
];
const symbol = (fill: number, mark: string): readonly CellIconPath[] => [{ d: circle, fill }, { d: mark, stroke: white, strokeWidth: 1.8 }];
const bars = (filled: number): readonly CellIconPath[] =>
    [4, 7, 10, 13].map((height, at) => ({ d: `M${String(1.5 + at * 3.5)} 14.5v-${String(height)}h2.5v${String(height)}z`, fill: at < filled ? blue : pale }));
const boxes = (filled: number): readonly CellIconPath[] =>
    ['M1.5 8.5h6v6h-6z', 'M8.5 8.5h6v6h-6z', 'M1.5 1.5h6v6h-6z', 'M8.5 1.5h6v6h-6z'].map((d, at) => ({ d, fill: at < filled ? blue : pale }));
const quarters = (sector: string): readonly CellIconPath[] => [{ d: 'M8 2a6 6 0 1 1 0 12a6 6 0 1 1 0-12z', fill: white, stroke: grey }, { d: sector, fill: black }];

const drawings: Readonly<Record<SheetIconName, readonly CellIconPath[]>> = {
    greenUpArrow: [{ d: upArrow, fill: green }],
    yellowSideArrow: [{ d: sideArrow, fill: yellow }],
    redDownArrow: [{ d: downArrow, fill: red }],
    yellowUpInclineArrow: [{ d: upInclineArrow, fill: yellow }],
    yellowDownInclineArrow: [{ d: downInclineArrow, fill: yellow }],
    greyUpArrow: [{ d: upArrow, fill: grey }],
    greySideArrow: [{ d: sideArrow, fill: grey }],
    greyDownArrow: [{ d: downArrow, fill: grey }],
    greyUpInclineArrow: [{ d: upInclineArrow, fill: grey }],
    greyDownInclineArrow: [{ d: downInclineArrow, fill: grey }],
    greenUpTriangle: [{ d: 'M8 3 14.5 13h-13z', fill: green }],
    yellowDash: [{ d: 'M2 6.3h12v3.4H2z', fill: yellow }],
    redDownTriangle: [{ d: 'M8 13 1.5 3h13z', fill: red }],
    greenCircle: disc(green),
    yellowCircle: disc(yellow),
    redCircle: disc(red),
    pinkCircle: disc(pink),
    greyCircle: disc(grey),
    blackCircle: disc(black),
    greenTrafficLight: light(0x5C_C2_70),
    yellowTrafficLight: light(yellow),
    redTrafficLight: light(0xEE_5A_4E),
    yellowTriangle: [{ d: 'M8 1.5 15 14H1z', fill: yellow }],
    redDiamond: [{ d: 'M8 1 15 8 8 15 1 8z', fill: red }],
    greenCheckSymbol: symbol(green, check),
    yellowExclamationSymbol: symbol(yellow, exclamation),
    redCrossSymbol: symbol(red, cross),
    greenCheck: [{ d: 'M2.3 8.6 6.2 12.5 13.7 3.8', stroke: green, strokeWidth: 2.6 }],
    yellowExclamation: [{ d: 'M8 1.8V9.4M8 11.4V14.2', stroke: yellow, strokeWidth: 3 }],
    redCross: [{ d: 'M3.2 3.2 12.8 12.8M12.8 3.2 3.2 12.8', stroke: red, strokeWidth: 2.6 }],
    greenFlag: flag(green),
    yellowFlag: flag(yellow),
    redFlag: flag(red),
    goldStar: [{ d: star, fill: gold, stroke: goldLine }],
    halfGoldStar: [{ d: star, fill: silver }, { d: starHalf, fill: gold }, { d: star, stroke: goldLine }],
    silverStar: [{ d: star, fill: silver, stroke: silverLine }],
    noQuarters: quarters('M8 8z'),
    oneQuarter: quarters('M8 8V1.5A6.5 6.5 0 0 1 14.5 8z'),
    twoQuarters: quarters('M8 1.5A6.5 6.5 0 0 1 8 14.5z'),
    threeQuarters: quarters('M8 8V1.5A6.5 6.5 0 1 1 1.5 8z'),
    noBars: bars(0),
    oneBar: bars(1),
    twoBars: bars(2),
    threeBars: bars(3),
    fourBars: bars(4),
    noBoxes: boxes(0),
    oneBox: boxes(1),
    twoBoxes: boxes(2),
    threeBoxes: boxes(3),
    fourBoxes: boxes(4),
};

// Each set's icons, the lowest numbers' first.
const icons: Readonly<Record<IconSetName, readonly SheetIconName[]>> = {
    '3Arrows': ['redDownArrow', 'yellowSideArrow', 'greenUpArrow'],
    '3ArrowsGray': ['greyDownArrow', 'greySideArrow', 'greyUpArrow'],
    '3Flags': ['redFlag', 'yellowFlag', 'greenFlag'],
    '3TrafficLights1': ['redCircle', 'yellowCircle', 'greenCircle'],
    '3TrafficLights2': ['redTrafficLight', 'yellowTrafficLight', 'greenTrafficLight'],
    '3Signs': ['redDiamond', 'yellowTriangle', 'greenCircle'],
    '3Symbols': ['redCrossSymbol', 'yellowExclamationSymbol', 'greenCheckSymbol'],
    '3Symbols2': ['redCross', 'yellowExclamation', 'greenCheck'],
    '3Stars': ['silverStar', 'halfGoldStar', 'goldStar'],
    '3Triangles': ['redDownTriangle', 'yellowDash', 'greenUpTriangle'],
    '4Arrows': ['redDownArrow', 'yellowDownInclineArrow', 'yellowUpInclineArrow', 'greenUpArrow'],
    '4ArrowsGray': ['greyDownArrow', 'greyDownInclineArrow', 'greyUpInclineArrow', 'greyUpArrow'],
    '4RedToBlack': ['blackCircle', 'greyCircle', 'pinkCircle', 'redCircle'],
    '4Rating': ['oneBar', 'twoBars', 'threeBars', 'fourBars'],
    '4TrafficLights': ['blackCircle', 'redCircle', 'yellowCircle', 'greenCircle'],
    '5Arrows': ['redDownArrow', 'yellowDownInclineArrow', 'yellowSideArrow', 'yellowUpInclineArrow', 'greenUpArrow'],
    '5ArrowsGray': ['greyDownArrow', 'greyDownInclineArrow', 'greySideArrow', 'greyUpInclineArrow', 'greyUpArrow'],
    '5Rating': ['noBars', 'oneBar', 'twoBars', 'threeBars', 'fourBars'],
    '5Quarters': ['noQuarters', 'oneQuarter', 'twoQuarters', 'threeQuarters', 'blackCircle'],
    '5Boxes': ['noBoxes', 'oneBox', 'twoBoxes', 'threeBoxes', 'fourBoxes'],
};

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
