// The parts of a Cell Format a Sheet Document writes the same wherever one stands: a colour and a line (C#'s
// CellFormatJson.cs; ADR-0071, ADR-0770).
import { BorderLine, borderLineStyles, CellColour, type BorderLineStyle } from './cell-format';
import { hex } from './dotnet';
import { jsonText, type JsonElement, type JsonWriter } from './json-element';
import { SheetDocumentError } from './sheet-document-parts';

/** A cell's line on `side`, by its style in Excel's file's name for it, and its colour where it is not Automatic; nothing for no line. @internal */
export function writeSide(json: JsonWriter, side: string, line: BorderLine): void {
    if (line.isNone) return;
    json.startObject(side);
    json.string('style', lineStyleName(line.style));
    if (!line.colour.isAutomatic) json.string('color', colourText(line.colour));
    json.endObject();
}

/** A colour as `#RRGGBB`. @internal */
export function colourText(colour: CellColour): string {
    return `#${hex(colour.rgb, 6)}`;
}

/**
 * A colour as version 8 records it: `"automatic"` or `"#RRGGBB"`. Any other kind — an `.xlsx` theme colour, a colour's
 * name — is refused by name, never guessed at (ADR-0048, 2026-09-30). @internal
 */
export function readColour(value: JsonElement): CellColour {
    if (value.kind === 'string') {
        if (value.value === 'automatic') return CellColour.automatic;
        const rgb = CellColour.fromHex(value.value);
        if (rgb !== undefined) return rgb;
    }
    throw new SheetDocumentError(`'${jsonText(value)}' is not a colour a Sheet Document records: a colour is "automatic" or "#RRGGBB", and no other kind is read.`);
}

/** Reads what `writeSide` writes. @internal */
export function readSide(side: string, value: JsonElement): BorderLine {
    if (value.kind !== 'object') throw new SheetDocumentError(`'${jsonText(value)}' is not the line on a cell's ${side} side.`);
    let style: BorderLineStyle | undefined;
    let colour = CellColour.automatic;
    for (const [key, element] of value.properties) {
        if (key === 'style') {
            style = element.kind === 'string' ? lineStyleOf(element.value) : undefined;
            if (style === undefined) throw new SheetDocumentError(`'${jsonText(element)}' is not one of Excel's thirteen line styles.`);
        } else if (key === 'color') {
            colour = readColour(element);
        } else {
            throw new SheetDocumentError(`'${key}' is not part of a Border: its line style and its colour.`);
        }
    }
    if (style === undefined) throw new SheetDocumentError(`The line on a cell's ${side} side says no line style.`);
    return new BorderLine(style, colour);
}

/** The names Excel's own file gives the thirteen line styles (`ST_BorderStyle`), where they differ from the style's own. */
const fileNames: Partial<Record<BorderLineStyle, string>> = { slantedDashDot: 'slantDashDot' };

function lineStyleName(style: BorderLineStyle): string {
    return fileNames[style] ?? style;
}

function lineStyleOf(name: string): BorderLineStyle | undefined {
    return borderLineStyles.find(s => s !== 'none' && lineStyleName(s) === name);
}
