// The Upstream Watch's npm trials (ADR-0530): the workspace installed with an upstream at a version other than the one
// it pins, and built, type-checked and tested there. The pin is one version; what the packages declare is a range, and
// what the upstream publishes next is outside it. Three kinds of trial, each for one upstream:
//
//     floor   every peer a family declares, at the lowest version its range admits
//     newest  every peer a family declares, at the newest stable version its range admits
//     next    the upstream ahead of what is declared: a prerelease it tags above its latest, or a latest the range
//             does not admit
//
//     node tools/scripts/upstream.mjs plan                 the trials there are today, as JSON for CI's matrix, and
//                                                          beside it which there are and which there are not, said
//     node tools/scripts/upstream.mjs apply next:mantine   pin every manifest of the workspace to the trial and install
//     node tools/scripts/upstream.mjs judge next:mantine   type-check, build and test, and say what held
//
// A family is the packages under packages/ that declare one upstream as a peer: the React adapters, the Mantine
// Wrappers, the MUI Wrappers. Its ranges are read from its packages' own manifests, never restated here, and a family
// whose packages declare different ranges refuses the run. Anything the registry does not say, or says in a form this
// does not read, refuses the run too, rather than letting a version go untried: a trial left out reads as a trial passed.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readJson } from './read-json.mjs';

const workspace = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const REGISTRY = 'https://registry.npmjs.org';

/**
 * The upstreams watched. `packages` move together; `ahead` names the dist-tags the upstream puts its next version on;
 * `peer` says the packages under packages/ declare it as a peer, so it has a floor and a newest. A family belongs to the
 * first upstream here, other than react, that its peers name, and to react when they name no other. `specs` is what
 * layer 3 runs on the React host under a trial: the spec files that open a page under that upstream, '' for every one,
 * and undefined where a browser would see nothing a trial changes (TypeScript emits declarations, not the scripts).
 * @type {Record<string, { packages: string[], ahead: string[], peer: boolean, specs?: string }>}
 */
const UPSTREAMS = {
    mantine: { packages: ['@mantine/core', '@mantine/hooks'], ahead: ['next'], peer: true, specs: 'mantine.spec.mjs' },
    mui: { packages: ['@mui/material'], ahead: ['next'], peer: true, specs: 'mui.spec.mjs' },
    react: { packages: ['react', 'react-dom'], ahead: ['rc', 'beta'], peer: true, specs: '' },
    typescript: { packages: ['typescript'], ahead: ['rc', 'beta'], peer: false },
};
const KINDS = ['floor', 'newest', 'next'];
/** Where apply leaves what it installed, for judge. Under node_modules, which git does not see. */
const APPLIED = 'node_modules/.upstream-trial.json';

/** @param {string} file @returns {any} */
const json = (file) => JSON.parse(fs.readFileSync(path.join(workspace, file), 'utf8'));

/** @template T @param {T | undefined} value @param {string} what @returns {T} */
function defined(value, what) {
    if (value === undefined) throw new Error(`Internal: no ${what}.`);
    return value;
}

// --- Versions ---------------------------------------------------------------------------------------------------

/** @typedef {{ numbers: number[], pre: string[] }} Version */

/** @param {string} text @returns {Version} */
function parse(text) {
    const match = /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/.exec(text);
    if (match === null) throw new Error(`'${text}' is not a version this reads.`);
    const pre = match.at(4);
    return { numbers: [Number(match[1]), Number(match[2]), Number(match[3])], pre: pre === undefined ? [] : pre.split('.') };
}

/** SemVer's precedence. @param {string} a @param {string} b @returns {number} */
function compare(a, b) {
    const x = parse(a);
    const y = parse(b);
    for (let i = 0; i < 3; i++) {
        const difference = x.numbers[i] - y.numbers[i];
        if (difference !== 0) return difference;
    }
    if (x.pre.length === 0 || y.pre.length === 0) return y.pre.length - x.pre.length; // a prerelease precedes its release
    for (let i = 0; i < Math.min(x.pre.length, y.pre.length); i++) {
        const p = x.pre[i];
        const q = y.pre[i];
        if (p === q) continue;
        const pn = /^\d+$/.test(p);
        const qn = /^\d+$/.test(q);
        if (pn && qn) return Number(p) - Number(q);
        if (pn !== qn) return pn ? -1 : 1; // a number precedes a word
        return p < q ? -1 : 1;
    }
    return x.pre.length - y.pre.length;
}

/** @param {string} version @returns {boolean} */
const stable = (version) => parse(version).pre.length === 0;

/**
 * The one form of range the packages declare: ^a.b.c with a above 0, which admits a.b.c and every stable version
 * above it below (a+1).0.0.
 * @param {string} range @returns {{ floor: string, admits: (version: string) => boolean }}
 */
function caret(range) {
    const match = /^\^(\d+)\.(\d+)\.(\d+)$/.exec(range);
    if (match === null || match[1] === '0') throw new Error(`The range '${range}' is not written ^a.b.c with a above 0, the one form this reads.`);
    const floor = range.slice(1);
    const ceiling = `${Number(match[1]) + 1}.0.0`;
    return { floor, admits: (version) => stable(version) && compare(version, floor) >= 0 && compare(version, ceiling) < 0 };
}

// --- The workspace ----------------------------------------------------------------------------------------------

/** Every manifest of the workspace, the root's first. @returns {string[]} */
function manifests() {
    const root = json('package.json');
    if (!Array.isArray(root.workspaces)) throw new Error("The root package.json lists no 'workspaces'.");
    return ['package.json', ...root.workspaces.map((/** @type {string} */ folder) => `${folder}/package.json`)];
}

/** @param {any} manifest @returns {Record<string, string>} */
function peersOf(manifest) {
    const peers = manifest.peerDependencies;
    return peers === undefined ? {} : peers;
}

/** The upstream whose family a package with these peers belongs to, if any. @param {Record<string, string>} peers @returns {string | undefined} */
function upstreamOf(peers) {
    for (const [name, upstream] of Object.entries(UPSTREAMS)) {
        if (upstream.peer && name !== 'react' && upstream.packages.some(dependency => dependency in peers)) return name;
    }
    return UPSTREAMS.react.packages.some(dependency => dependency in peers) ? 'react' : undefined;
}

/**
 * An upstream's family: the packages under packages/ that declare it, and the one set of ranges they all declare.
 * @param {string} name @returns {{ members: string[], peers: Record<string, string> }}
 */
function family(name) {
    /** @type {string[]} */
    const members = [];
    /** @type {string | undefined} */
    let declared;
    for (const file of manifests().filter(manifest => manifest.startsWith('packages/'))) {
        const manifest = json(file);
        const peers = peersOf(manifest);
        if (upstreamOf(peers) !== name) continue;
        const written = JSON.stringify(Object.entries(peers).toSorted(([a], [b]) => (a < b ? -1 : 1)));
        if (declared !== undefined && declared !== written) throw new Error(`The packages that declare ${name} as a peer declare different ranges: ${manifest.name} says ${written}, another ${declared}.`);
        declared = written;
        members.push(manifest.name);
    }
    if (declared === undefined) throw new Error(`No package under packages/ declares ${name} as a peer.`);
    return { members, peers: Object.fromEntries(JSON.parse(declared)) };
}

/** Every package under packages/. @returns {string[]} */
const everyPackage = () => manifests().filter(manifest => manifest.startsWith('packages/')).map(file => json(file).name);

/** The version the workspace pins a dependency to: the root's. @param {string} name @returns {string} */
function pinned(name) {
    const version = json('package.json').devDependencies[name];
    if (typeof version !== 'string') throw new Error(`The root package.json does not pin ${name}.`);
    parse(version);
    return version;
}

// --- The registry -----------------------------------------------------------------------------------------------

/** @type {Map<string, Promise<{ latest: string, tags: Map<string, string>, versions: string[] }>>} */
const read = new Map();

/** A package's dist-tags, and its versions that are not deprecated. @param {string} name */
function registry(name) {
    let answer = read.get(name);
    if (answer === undefined) {
        answer = (async () => {
            const url = `${REGISTRY}/${name.replace('/', '%2f')}`;
            const body = await readJson(url, { headers: { accept: 'application/vnd.npm.install-v1+json' } });
            if (typeof body['dist-tags']?.latest !== 'string' || typeof body.versions !== 'object') throw new Error(`${url} is not a package's metadata: it has no latest or no versions.`);
            const versions = Object.entries(body.versions).filter(([, manifest]) => manifest.deprecated === undefined).map(([version]) => version);
            return { latest: body['dist-tags'].latest, tags: new Map(Object.entries(body['dist-tags'])), versions };
        })();
        read.set(name, answer);
    }
    return answer;
}

// --- The trials -------------------------------------------------------------------------------------------------

/**
 * @typedef {{ id: string, versions: Record<string, string>, judged: string[] }} Trial
 * @typedef {{ id: string, why: string }} Skipped
 */

/** @param {Record<string, string>} versions @returns {string} */
const listed = (versions) => Object.entries(versions).map(([name, version]) => `${name} ${version}`).join(', ');

/** @param {string} kind @param {string} name @returns {Promise<Trial | Skipped>} */
async function trial(kind, name) {
    const id = `${kind}:${name}`;
    if (!Object.hasOwn(UPSTREAMS, name) || !KINDS.includes(kind)) throw new Error(`'${id}' is not a trial: a kind of ${KINDS.join(', ')} and an upstream of ${Object.keys(UPSTREAMS).join(', ')}.`);

    const upstream = UPSTREAMS[name];

    if (kind === 'next') {
        /** @type {Record<string, string>} */
        const versions = {};
        /** @type {string[]} */
        const nothing = [];
        for (const dependency of upstream.packages) {
            const { latest, tags } = await registry(dependency);
            const ahead = upstream.ahead.flatMap(tag => (tags.has(tag) ? [defined(tags.get(tag), tag)] : [])).filter(version => compare(version, latest) > 0).toSorted(compare).at(-1);
            if (ahead !== undefined) versions[dependency] = ahead;
            else if (upstream.peer && !caret(family(name).peers[dependency]).admits(latest) && compare(latest, pinned(dependency)) > 0) versions[dependency] = latest;
            else nothing.push(`${dependency} tags nothing above its latest, ${latest}${upstream.peer ? ', which the declared range admits' : ''}`);
        }
        if (nothing.length === upstream.packages.length) return { id, why: nothing.join('; ') };
        if (nothing.length > 0) throw new Error(`${id}: ${listed(versions)} is ahead, and ${nothing.join('; ')}. The packages of one upstream move together.`);
        return { id, versions, judged: upstream.peer ? family(name).members : everyPackage() };
    }

    if (!upstream.peer) return { id, why: `no package declares ${name} as a peer, so it has no range` };
    const { members, peers } = family(name);
    /** @type {Record<string, string>} */
    const versions = {};
    for (const [dependency, range] of Object.entries(peers)) {
        const { floor, admits } = caret(range);
        const { versions: published } = await registry(dependency);
        if (kind === 'floor') {
            if (!published.includes(floor)) throw new Error(`${dependency} ${floor}, the floor of '${range}', is not a version the registry lists.`);
            versions[dependency] = floor;
        } else {
            versions[dependency] = defined(published.filter(admits).toSorted(compare).at(-1), `version of ${dependency} within ${range}`);
        }
    }
    if (Object.entries(versions).every(([dependency, version]) => pinned(dependency) === version)) return { id, why: `the workspace pins exactly this: ${listed(versions)}` };
    return { id, versions, judged: members };
}

/** @param {string} id @returns {Promise<Trial>} */
async function named(id) {
    const parts = id.split(':');
    if (parts.length !== 2) throw new Error(`Name the trial as kind:upstream, as next:mantine.`);
    const found = await trial(parts[0], parts[1]);
    if ('why' in found) throw new Error(`There is no ${id} today: ${found.why}.`);
    return found;
}

/** @param {string} command @param {string[]} args @returns {number} */
function run(command, args) {
    console.log(`\n$ ${command} ${args.join(' ')}`);
    const result = spawnSync(command, args, { cwd: workspace, stdio: 'inherit', shell: process.platform === 'win32' });
    if (result.error !== undefined) throw result.error;
    if (result.status === null) throw new Error(`${command} was ended by ${result.signal}.`);
    return result.status;
}

/** A line for the run's summary, where there is one, and for the log: on stderr, which leaves stdout to plan's JSON. @param {string} text */
function summarise(text) {
    console.error(text);
    const file = process.env.GITHUB_STEP_SUMMARY;
    if (file !== undefined && file !== '') fs.appendFileSync(file, `${text}\n`);
}

const args = process.argv.slice(2);
const command = args.at(0);
const id = args.at(1);
if (args.length > 2) throw new Error('Too many arguments.');

if (command === 'plan' && id === undefined) {
    /** @type {Trial[]} */
    const trials = [];
    /** @type {Skipped[]} */
    const skipped = [];
    for (const kind of KINDS) {
        for (const name of Object.keys(UPSTREAMS)) {
            const found = await trial(kind, name);
            if ('why' in found) skipped.push(found);
            else trials.push(found);
        }
    }
    summarise('| Trial | Versions |\n|---|---|');
    for (const found of trials) summarise(`| ${found.id} | ${listed(found.versions)} |`);
    for (const { id: skippedId, why } of skipped) summarise(`| ${skippedId} | none today: ${why} |`);
    const planned = trials.map(({ id: trialId, versions }) => {
        const { specs } = UPSTREAMS[trialId.split(':')[1]];
        return { id: trialId, versions: listed(versions), layer3: specs !== undefined, specs: specs === undefined ? '' : specs };
    });
    console.log(JSON.stringify(planned));
} else if (command === 'apply' && id !== undefined) {
    const { versions, judged } = await named(id);
    // Every manifest that pins one of these pins the trial's version: a host that kept its own would be served its own
    // copy, and layer 3 would look at the pinned version. A peer range is what the trial tries, and is left as written.
    for (const file of manifests()) {
        const manifest = json(file);
        let changed = false;
        for (const field of ['dependencies', 'devDependencies']) {
            for (const [dependency, version] of Object.entries(versions)) {
                if (manifest[field]?.[dependency] === undefined || manifest[field][dependency] === version) continue;
                manifest[field][dependency] = version;
                changed = true;
            }
        }
        if (changed) fs.writeFileSync(path.join(workspace, file), `${JSON.stringify(manifest, null, 2)}\n`);
    }
    // --force: a next trial is outside the ranges the packages declare, which is the point of it.
    if (run('npm', ['install', '--no-audit', '--no-fund', '--force']) !== 0) throw new Error(`${id}: npm could not install ${listed(versions)}.`);
    // The versions the workspace will load, read back from what was installed, never assumed; and one copy of each.
    for (const [dependency, version] of Object.entries(versions)) {
        const installed = json(`node_modules/${dependency}/package.json`).version;
        if (installed !== version) throw new Error(`${id}: node_modules holds ${dependency} ${installed}, not ${version}.`);
        for (const file of manifests().slice(1)) {
            const nested = path.join(path.dirname(file), 'node_modules', dependency);
            if (fs.existsSync(path.join(workspace, nested))) throw new Error(`${id}: ${nested} is a second copy of ${dependency}.`);
        }
    }
    // What judge judges is what apply installed: the registry is not asked a second time, where it may answer otherwise.
    fs.writeFileSync(path.join(workspace, APPLIED), `${JSON.stringify({ id, versions, judged })}\n`);
    summarise(`**${id}**: ${listed(versions)}, installed and read back.`);
} else if (command === 'judge' && id !== undefined) {
    if (!fs.existsSync(path.join(workspace, APPLIED))) throw new Error(`${id}: nothing was applied. Run apply first.`);
    /** @type {Trial} */
    const { id: applied, versions, judged } = json(APPLIED);
    if (applied !== id) throw new Error(`The workspace holds ${applied}, not ${id}. Run apply first.`);
    for (const [dependency, version] of Object.entries(versions)) {
        const installed = json(`node_modules/${dependency}/package.json`).version;
        if (installed !== version) throw new Error(`${id}: node_modules holds ${dependency} ${installed}, not ${version}. Run apply again.`);
    }
    // The whole workspace is type-checked and built, and each package's public surface held to its report, as CI's
    // script-core job does: a trial that changes what a package declares to its Consumer fails here. The tests are
    // those of the packages the trial is about, each on its own, so the summary says which package it was.
    /** @type {[string, number][]} */
    const steps = [];
    steps.push(['Type-check', run('npm', ['run', 'typecheck'])]);
    steps.push(['Build, and each public surface against its report', run('npm', ['run', 'build'])]);
    for (const member of judged) steps.push([`Tests of ${member}`, run('npm', ['test', '-w', member])]);
    summarise(`\n| ${id}: ${listed(versions)} | |\n|---|---|`);
    for (const [step, status] of steps) summarise(`| ${step} | ${status === 0 ? 'held' : '**failed**'} |`);
    if (steps.some(([, status]) => status !== 0)) process.exitCode = 1;
} else {
    throw new Error('Say plan, apply <kind:upstream> or judge <kind:upstream>.');
}
