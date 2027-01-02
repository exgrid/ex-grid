// Finds a function that two packages each write for themselves, word for word. Two copies of one rule are mended one at a
// time: the day they part, the same number, date or text reads one way in one product and another in the next, and nothing
// says so. What more than one package needs is written once in packages/shared/src, which each takes by its relative path,
// or in a package the others depend on (packages/README.md).
//
// It reads text, not TypeScript: a function declared at the left margin, closed by a brace there, its comments and its
// indentation taken off. Two that differ in the name of a variable are two to it.

/** The shortest body that counts, in characters: below it a function is a line or two that says less than its import. */
export const leastBody = 100;

/** The Wrappers draw with their UI library's own components; what Mantine's and MUI's write alike is not read here. */
const isWrapper = packageName => /(?:^|-)(?:mantine|mui)$/.test(packageName);

/** The functions `text` declares at its left margin: each one's name, and its body as it is compared. */
export function functionsOf(text) {
    const lines = text.split('\n');
    const functions = [];
    for (let at = 0; at < lines.length; at++) {
        const name = /^(?:export )?(?:async )?function\*? (\w+)/.exec(lines[at])?.[1];
        if (name === undefined) continue;
        // The parameters may stand on lines of their own; the body opens at the first line that ends in a brace.
        const opens = lines.findIndex((line, index) => index >= at && line.endsWith('{'));
        const closes = lines.indexOf('}', at);
        if (opens < 0 || closes < opens) throw new Error(`The function ${name} is not written as this reads one: it opens with a line that ends in '{' and closes with a line that is '}'.`);
        functions.push({ name, body: lines.slice(opens + 1, closes).map(line => line.replace(/(^|\s)\/\/.*$/, '').trim()).filter(line => line !== '').join(' ') });
        at = closes;
    }
    return functions;
}

/** The functions more than one package writes with one body, each group as `package/src/file.ts#name` in order, from
 * `sources`, each source's text by its path under packages/. */
export function writtenTwice(sources) {
    const places = new Map();
    for (const [file, text] of sources) {
        if (isWrapper(file.split('/')[0])) continue;
        for (const { name, body } of functionsOf(text)) {
            if (body.length < leastBody) continue;
            const group = places.get(body);
            if (group === undefined) places.set(body, [`${file}#${name}`]);
            else group.push(`${file}#${name}`);
        }
    }
    return [...places.values()].filter(group => new Set(group.map(place => place.split('/')[0])).size > 1).map(group => group.toSorted());
}
