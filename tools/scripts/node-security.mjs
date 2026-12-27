// The Upstream Watch's word on Node (ADR-0530). Node moves by hand, on a security release, and no bot says that one is
// out: 26.13.1 and 26.15.0 were, for weeks, before anybody looked. This asks nodejs.org once a week:
//
//     node tools/scripts/node-security.mjs
//
// It holds the Node that .node-version names, and the version at which each line of the root manifest's `engines` range
// begins, to their own line's last security release, and is red while one is older. What nodejs.org does not say, or a
// range written in a form this does not read, refuses the run.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readJson } from './read-json.mjs';

const workspace = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const RELEASES = 'https://nodejs.org/dist/index.json';

/** @typedef {{ version: string, date: string, security: boolean }} Release a line of nodejs.org's index, its version as v26.15.1 */

/** @param {string} text @returns {[number, number, number]} */
function parse(text) {
    const match = /^v?(\d+)\.(\d+)\.(\d+)$/.exec(text);
    if (match === null) throw new Error(`'${text}' is not a version of Node this reads, as 26.15.1.`);
    return [Number(match[1]), Number(match[2]), Number(match[3])];
}

/** @param {string} a @param {string} b @returns {number} */
function compare(a, b) {
    const x = parse(a);
    const y = parse(b);
    return x[0] - y[0] || x[1] - y[1] || x[2] - y[2];
}

/** The version at which each line of a range begins: 22.24.0 and 26.15.0 of `>=22.24.0 <23 || >=26.15.0`. @param {string} range @returns {string[]} */
function floors(range) {
    return range.split(' || ').map((line) => {
        const match = /^>=(\d+\.\d+\.\d+)(?: <\d+)?$/.exec(line);
        if (match === null) throw new Error(`The range '${range}' is not written '>=a.b.c <d || >=e.f.g', the one form this reads.`);
        return match[1];
    });
}

/**
 * What is older than its line's last security release, a sentence for each. The index names prereleases too, as
 * v27.0.0-alpha.0.5.0, and none of them is a version to move to.
 * @param {string} node what .node-version names @param {string} engines the range @param {Release[]} releases
 * @returns {string[]}
 */
export function behind(node, engines, releases) {
    const named = [{ where: '.node-version names', version: node }, ...floors(engines).map((version) => ({ where: 'a line of `engines` begins at', version }))];
    const security = releases.filter((release) => release.security && !release.version.includes('-'));
    return named.flatMap(({ where, version }) => {
        const [line] = parse(version);
        const last = security.filter((release) => parse(release.version)[0] === line).toSorted((a, b) => compare(a.version, b.version)).at(-1);
        if (last === undefined) throw new Error(`nodejs.org names no security release of Node ${line}, and ${where} ${version}.`);
        return compare(version, last.version) < 0 ? [`Node ${last.version.slice(1)} of ${last.date} is a security release, and ${where} ${version}.`] : [];
    });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
    const node = fs.readFileSync(path.join(workspace, '.node-version'), 'utf8').trim();
    const engines = JSON.parse(fs.readFileSync(path.join(workspace, 'package.json'), 'utf8')).engines.node;
    const found = behind(node, engines, await readJson(RELEASES));
    if (found.length === 0) {
        console.log(`Node ${node}, and each line of '${engines}', hold their line's last security release.`);
    } else {
        for (const sentence of found) console.log(`::error::${sentence}`);
        console.log("Move .node-version, the flake's nixpkgs-node and the `engines` ranges together (AGENTS.md, Toolchain).");
        process.exitCode = 1;
    }
}
