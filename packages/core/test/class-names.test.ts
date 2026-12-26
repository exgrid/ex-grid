// Every class the core writes is one ADR-0029 names, and every name it gives is one the core writes (UX-4). Read from the
// source, so a class is named in the change that brings it, and a renamed one is met here first. UX-4's walk in a browser
// reads the same names (tests/browser/presentation.spec.mjs) and judges the classes its steps put on, those made as the grid
// runs among them; here such a class is held by its beginning alone.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const repository = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const read = (file: string): string => fs.readFileSync(path.join(repository, file), 'utf8');
const allIn = (text: string, pattern: RegExp): string[] => [...new Set(text.match(pattern))];

// A Visual Token (`--ex-…`) and an attribute (`data-ex-…`) are not classes: what stands before the name tells them apart.
/** A class given in full. */
const whole = /(?<![\w-])ex-[a-z][\w-]*\w(?![\w-]|\$\{)/gu;
/** The beginning of a class whose end is filled in: `ex-hidden-mark-${state}`, `ex-fill-<rgb>`, `ex-lt-…`. */
const beginning = /(?<![\w-])ex-[a-z][\w-]*(?:(?=\$\{)|(?<=-)(?![\w-]))/gu;
/** The beginning a family shares, as the document says it: "every class that begins `ex-find-`". */
const family = /(?<=begins `)ex-[\w-]+-(?=`)/gu;

const document = read('docs/adr/0029-the-presentation-surface-is-a-short-list-of-classes-and-tokens.md');
const given = { classes: allIn(document, whole), beginnings: allIn(document, beginning), families: allIn(document, family) };

const scripts = [
    ...fs.readdirSync(path.join(repository, 'packages/core/src'), { recursive: true, encoding: 'utf8' })
        .filter(file => file.endsWith('.ts'))
        .map(file => read(`packages/core/src/${file}`)),
    // The box a Blazor Chrome's fragment is drawn in is Blazor's own markup (ADR-0410).
    read('dotnet/src/Shared/Components/RazorSlotHolders.cs'),
].join('\n');
const stylesheet = read('dotnet/src/ExGrid/Assets/ex-grid.css').replaceAll(/\/\*[\s\S]*?\*\//gu, '');
const written = { classes: allIn(scripts, whole), beginnings: allIn(scripts, beginning) };
const inFamily = (name: string): boolean => given.families.some(each => name.startsWith(each));

/** The name that the two radios joining a column's conditions share, which is no class. */
const radioName = 'ex-join-';

describe('the classes the core writes, and the names ADR-0029 gives (UX-4)', () => {
    it('names every class the core writes', () => {
        const unnamed = [
            ...new Set([...written.classes, ...allIn(stylesheet, whole)].filter(name => !given.classes.includes(name) && !inFamily(name))),
            ...written.beginnings.filter(name => name !== radioName && !inFamily(name)
                && ![...given.classes, ...given.beginnings].some(each => each.startsWith(name))),
        ];
        expect(unnamed, 'classes the core writes and ADR-0029 does not name: say there what each is, stable or internal').toEqual([]);
    });

    it('gives no name the core does not write', () => {
        const gone = [
            ...given.classes.filter(name => !written.classes.includes(name) && !written.beginnings.includes(name)
                && !written.beginnings.some(each => each.endsWith('-') && name.startsWith(each))),
            ...given.beginnings.filter(name => !written.classes.some(each => each.startsWith(name))
                && !written.beginnings.some(each => each.startsWith(name) || name.startsWith(each))),
        ];
        expect(gone, 'names ADR-0029 gives and the core no longer writes: a stable one is a contract, an internal one leaves its list').toEqual([]);
    });
});
