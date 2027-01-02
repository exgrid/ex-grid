// Holds the links between the repository's documents to what is there: `npm test`, or
// `node --test tools/scripts/doc-links.test.mjs`. An ADR's file is named after what it decides, so a link to one is
// easily written from memory, and its number reads right in the text while the file it names does not exist.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

/** Documents whose links are not read from where they lie. */
const readElsewhere = [
    'docs/releases/', // addresses of the Docs Site, which shows the Release Notes and whose build checks them (EXDOCS009)
    'docs/agents/release-cut/', // passages of Release Notes
    'docs/agents/proposals/', // passages proposed for other documents
];

/** A run's folder is filed in the private repository exgrid/ex-grid-verification, under the same path (ADR-0205). */
const filedElsewhere = 'verification/';

const fenced = /^ *(`{3,}|~{3,})[^\n]*\n.*?^ *\1/gms;

/** The links of a document, its code left out. */
function linksOf(text) {
    const prose = text.replace(fenced, '').replace(/`[^`\n]*`/g, '');
    return [...prose.matchAll(/\]\(<?([^)\s>]+)>?(?: "[^"]*")?\)/g)].map(link => link[1]);
}

/** The names a link can give a place in a document: what GitHub makes of its headings, and the ones it writes itself. */
function anchorsOf(text) {
    const anchors = new Set([...text.matchAll(/<a (?:id|name)="([^"]+)"/g)].map(anchor => anchor[1]));
    const names = [];
    for (const [, heading] of text.replace(fenced, '').matchAll(/^#{1,6} +(.*?)[ #]*$/gm)) {
        const name = heading.toLowerCase().replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/[^\p{L}\p{N}\p{M}\- _]/gu, '').replaceAll(' ', '-');
        const earlier = names.filter(one => one === name).length;
        names.push(name);
        anchors.add(earlier === 0 ? name : `${name}-${earlier}`);
    }
    return anchors;
}

/** Why a link of the document at `from` leads nowhere, or undefined. `read` gives a document's text by its path, and `there` says whether a path is kept. */
function whyBroken(from, link, there, read) {
    if (/^(?:[a-z][a-z+.-]*:|\/)/i.test(link)) return undefined;
    const [file, anchor] = link.split('#');
    const to = file === '' ? from : path.posix.join(path.posix.dirname(from), decodeURIComponent(file)).replace(/\/$/, '');
    if (to.startsWith(filedElsewhere)) return undefined;
    if (!there(to)) return `there is no ${to}`;
    if (anchor && to.endsWith('.md') && !anchorsOf(read(to)).has(anchor)) return `${to} has no heading #${anchor}`;
    return undefined;
}

await test('A link between the documents leads to a file, and to a heading, that is there', () => {
    const files = execFileSync('git', ['ls-files', '-z'], { cwd: root, encoding: 'utf8', maxBuffer: 2 ** 26 }).split('\0').filter(file => file !== '');
    const kept = new Set(files);
    for (const file of files) for (let folder = path.posix.dirname(file); folder !== '.'; folder = path.posix.dirname(folder)) kept.add(folder);
    const read = file => fs.readFileSync(path.join(root, file), 'utf8');
    const documents = files.filter(file => file.endsWith('.md') && !readElsewhere.some(folder => file.startsWith(folder)) && fs.existsSync(path.join(root, file)));
    assert.ok(documents.length > 400, `only ${documents.length} documents were found`);

    const broken = [];
    for (const document of documents) {
        for (const link of linksOf(read(document))) {
            const why = whyBroken(document, link, to => kept.has(to), read);
            if (why !== undefined) broken.push(`${document}: (${link}) ${why}`);
        }
    }
    assert.deepEqual(broken, [], 'name the file as it is; an ADR keeps its number when it is renamed, so look for it by that');
});

await test('It sees a file that is not there, a heading that is not there, and nothing in code', () => {
    const documents = new Map([
        ['docs/adr/0001-one.md', '# One\n\n## What it `costs`, and why\n\n## Again\n\n## Again\n\n```\n## Not a heading\n```\n'],
        ['docs/plan.md', '# Plan\n'],
    ]);
    const broken = link => whyBroken('docs/plan.md', link, to => documents.has(to) || to === 'docs/adr', file => documents.get(file)) !== undefined;
    for (const link of ['adr/0001-one.md', './adr/0001-one.md#what-it-costs-and-why', 'adr/0001-one.md#again-1', 'adr/', '#plan', 'https://example.com/x.md', '/exgrid', '../verification/2026-09-27-run/results.md']) {
        assert.equal(broken(link), false, link);
    }
    for (const link of ['adr/0001-uno.md', '0001-one.md', 'adr/0001-one.md#what-it-costs', 'adr/0001-one.md#not-a-heading', '#planned']) {
        assert.equal(broken(link), true, link);
    }
    assert.deepEqual(linksOf('See [one](a.md), `[two](b.md)` and [three](<c.md> "C").\n\n```md\n[four](d.md)\n```\n'), ['a.md', 'c.md']);
});
