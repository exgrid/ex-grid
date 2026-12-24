// A figure's size is worked out from how wide its text can be, and nothing measures it (ADR-0760, section 8): charged short,
// it breaks its last digit onto a second line while it has room left to shrink in. The painted widths are the records of
// tests/GlyphWidths, at the weight a figure is drawn at.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { emsOf } from '../src/figure';

interface GlyphWidthRecord {
    readonly glyphs: readonly string[];
    readonly sizes: Readonly<Record<string, { readonly glyphs: Readonly<Record<string, readonly number[]>>; readonly strings: Readonly<Record<string, readonly number[]>> }>>;
}

const folder = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../tests/GlyphWidths');
const read = (file: string): unknown => JSON.parse(fs.readFileSync(path.join(folder, file), 'utf8'));
const files = fs.readdirSync(folder).filter(name => /^(?:system-ui|roboto|dejavu-sans|liberation-sans)\..*\.json$/u.test(name)).toSorted();
// The JSON as its file holds it: measure.mjs writes it, and the C# reader takes the same shape.
const corpus = read('corpus.json') as readonly string[];

describe('how wide a figure\'s text can be (ADR-0760)', () => {
    it('is held to every face the repository has measured', () => {
        expect(files).toEqual(expect.arrayContaining(['dejavu-sans.macos.json', 'liberation-sans.linux.json', 'roboto.macos.json', 'system-ui.macos.json', 'system-ui.windows.chrome.json']));
    });

    for (const file of files) {
        it(`ADR-0760: in ${file}, no text a Number Format paints is wider than it is charged`, () => {
            const record = read(file) as GlyphWidthRecord;
            const size = 14;
            const widths = record.sizes[String(size)];
            if (widths === undefined) throw new Error(`${file} holds nothing at ${size}px.`);
            const wider = (texts: readonly string[], painted: readonly number[] | undefined): string[] => {
                if (painted?.length !== texts.length) throw new Error(`${file} holds ${String(painted?.length)} widths for ${texts.length} texts.`);
                return texts.flatMap((text, at) => {
                    const ems = Number(painted.at(at)) / 64 / size;
                    // Written so that a width missing from the record, NaN here, is not let through.
                    return emsOf(text) >= ems ? [] : [`"${text}" paints ${ems.toFixed(3)} and is charged ${emsOf(text).toFixed(3)}`];
                });
            };
            expect([...wider(record.glyphs, widths.glyphs['600']), ...wider(corpus, widths.strings['600'])].slice(0, 40)).toEqual([]);
        });
    }
});
