// The React Starter, run as `npm create @ex-grid` runs it (ADR-0550): from its packed tarball, into directories
// outside the workspace. For each Chrome it writes, the application is read back, installed on the packed family and
// nothing else of the workspace's, built with its own script, served, and opened in Chrome (probe.mjs). The command's
// refusals are tried through the command too, since its exit code and its words are what a person meets.
//
// tools/npm-package/check.mjs calls this once the family's tarballs are packed and read back. It returns what is
// wrong, one sentence each. EXGRID_KEEP_STARTERS keeps the applications; EXGRID_STARTER_PICTURES names a directory
// that takes a picture of each as the probe saw it.
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { probe } from './probe.mjs';

const shell = process.platform === 'win32';

/** Each Chrome the Starter writes, the family's packages its application takes, and the surface its Wrapper draws on. */
const applications = [
    { chrome: 'builtin', family: ['@ex-grid/core', '@ex-grid/react'], surface: undefined },
    { chrome: 'mantine', family: ['@ex-grid/core', '@ex-grid/mantine', '@ex-grid/react'], surface: '.mantine-Paper-root' },
    { chrome: 'mui', family: ['@ex-grid/core', '@ex-grid/mui', '@ex-grid/react'], surface: '.MuiPaper-root' },
];

/** What is wrong with what `starter` writes at `version`, over the packed `family`. */
export async function checkReactStarter({ starter, version, family }) {
    const failures = [];
    const work = fs.mkdtempSync(path.join(os.tmpdir(), 'ex-grid-starter-'));
    execFileSync('tar', ['-xzf', starter.tarball, '-C', work]);
    const command = path.join(work, 'package', Object.values(starter.manifest.bin)[0]);
    const create = args => spawnSync(process.execPath, [command, ...args], { cwd: work, encoding: 'utf8' });

    const said = create(['--version']);
    if (said.status !== 0 || said.stdout.trim() !== version) {
        failures.push(`${starter.name} --version says '${said.stdout.trim()}' and exits ${said.status}, not ${version} and 0.`);
    }

    const fromTarball = Object.fromEntries(family.map(({ name, tarball }) => [name, `file:${tarball}`]));
    for (const { chrome, family: takes, surface } of applications) {
        const name = `starter-${chrome}`;
        const app = path.join(work, name);
        const wrote = create([name, '--chrome', chrome]);
        if (wrote.status !== 0) {
            failures.push(`${starter.name} ${name} --chrome ${chrome} exits ${wrote.status}: ${wrote.stderr.trim()}`);
            continue;
        }
        console.log(`   ${chrome}: written`);

        // What it wrote: its name, and the family at exactly the version, each package it needs and no other.
        const manifestFile = path.join(app, 'package.json');
        const manifest = JSON.parse(fs.readFileSync(manifestFile, 'utf8'));
        if (manifest.name !== name) failures.push(`${chrome}: the application is named '${manifest.name}', not '${name}'.`);
        const written = Object.entries(manifest.dependencies).filter(([dependency]) => dependency.startsWith('@ex-grid/'));
        if (written.map(([dependency]) => dependency).toSorted().join(' ') !== takes.join(' ')) {
            failures.push(`${chrome}: the application takes ${written.map(([dependency]) => dependency).join(', ')}, where it should take exactly ${takes.join(', ')}.`);
        }
        for (const [dependency, range] of written) {
            if (range !== version) failures.push(`${chrome}: the application takes ${dependency} at '${range}', not exactly ${version}.`);
        }
        for (const [dependency, range] of Object.entries({ ...manifest.dependencies, ...manifest.devDependencies })) {
            if (!/^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/.test(range)) failures.push(`${chrome}: the application takes ${dependency} at '${range}', a range where the Starter writes the version it was checked with.`);
        }
        if (!fs.existsSync(path.join(app, '.gitignore'))) failures.push(`${chrome}: the application has no .gitignore.`);

        // The command writes once: asked again for the same directory, it refuses and changes nothing.
        const again = create([name, '--chrome', chrome]);
        if (again.status !== 1 || !again.stderr.includes('is not empty')) {
            failures.push(`${chrome}: asked for a directory that holds an application, the command exits ${again.status} saying '${again.stderr.trim()}', where it refuses.`);
        }

        // The version is on no registry yet: the tarballs are it, for the application's own dependencies and for the
        // family's on one another. Nothing else of the manifest is touched, and the lockfile is the install's own.
        fs.writeFileSync(manifestFile, `${JSON.stringify({
            ...manifest,
            dependencies: Object.fromEntries(Object.entries(manifest.dependencies).map(([dependency, range]) => [dependency, dependency in fromTarball ? fromTarball[dependency] : range])),
            overrides: fromTarball,
        }, null, 2)}\n`);
        // What the registry held an hour ago, as in tools/npm-package/check.mjs: a version published this minute can be
        // named by one of its answers and unknown to the next.
        const anHourAgo = new Date(Date.now() - 3_600_000).toISOString();
        try {
            execFileSync('npm', ['install', `--before=${anHourAgo}`, '--no-audit', '--no-fund', '--loglevel', 'error'], { cwd: app, stdio: 'inherit', shell });
            for (const dependency of takes) {
                const installed = JSON.parse(fs.readFileSync(path.join(app, 'node_modules', dependency, 'package.json'), 'utf8'));
                if (installed.version !== version) failures.push(`${chrome}: the application installed ${dependency} ${installed.version}, not the packed ${version}.`);
            }
            // Its own script: TypeScript over its sources, then Vite's build.
            execFileSync('npm', ['run', 'build'], { cwd: app, stdio: 'inherit', shell });
        } catch { // oxlint-disable-line ex-grid/no-catch -- npm wrote its failure above; the check words it and goes on to the next Chrome
            failures.push(`${chrome}: the application did not install and build (above).`);
            continue;
        }
        console.log(`   ${chrome}: installed and built`);

        // The build as it would be deployed, served by the application's own preview, and opened.
        const port = await freePort();
        const server = spawn('npm', ['run', 'preview', '--', '--port', String(port), '--strictPort', '--host', '127.0.0.1'], { cwd: app, stdio: ['ignore', 'pipe', 'inherit'], shell, detached: !shell });
        try {
            await listening(server, port);
            const picture = process.env.EXGRID_STARTER_PICTURES === undefined ? undefined : path.join(process.env.EXGRID_STARTER_PICTURES, `react-${chrome}.png`);
            const findings = await probe(`http://127.0.0.1:${port}/`, { surface, picture });
            failures.push(...findings.map(finding => `${chrome}: ${finding}`));
            if (findings.length === 0) console.log(`   ${chrome}: opened in Chrome, and it stands`);
        } finally {
            stop(server);
        }
    }

    // What it refuses before it writes anything, each by exit code 1 and its own words.
    for (const { args, words } of [
        { args: [], words: 'Name the directory to write.' },
        { args: ['one', 'two'], words: 'One directory is written' },
        { args: ['refused', '--chrome', 'mudblazor'], words: "'mudblazor' is not a Chrome this Starter writes" },
        { args: ['Refused'], words: "cannot be the application's name" },
        { args: ['refused', '--template', 'x'], words: 'Usage:' },
    ]) {
        const refused = create(args);
        if (refused.status !== 1 || !refused.stderr.includes(words)) {
            failures.push(`${starter.name} ${args.join(' ')} exits ${String(refused.status)} saying '${refused.stderr.trim().split('\n', 1).join('')}', where it refuses with "${words}".`);
        }
    }
    for (const never of ['refused', 'Refused', 'one', 'two']) {
        if (fs.existsSync(path.join(work, never))) failures.push(`${starter.name} wrote ${never} although it refused.`);
    }

    if (process.env.EXGRID_KEEP_STARTERS === undefined) {
        fs.rmSync(work, { recursive: true, force: true });
    } else {
        console.log(`   the applications are kept at ${work}`);
    }
    return failures;
}

/** A port nothing listens on, asked of the system. */
function freePort() {
    return new Promise((resolve, reject) => {
        const server = net.createServer();
        server.once('error', reject);
        server.listen(0, '127.0.0.1', () => {
            const { port } = server.address();
            server.close(() => resolve(port));
        });
    });
}

/** Resolves once something accepts a connection on `port`; rejects when `server` exits first. */
function listening(server, port) {
    return new Promise((resolve, reject) => {
        let over = false;
        server.once('exit', code => {
            over = true;
            reject(new Error(`the application's preview exited with ${code} before it listened on ${port}.`));
        });
        const attempt = () => {
            if (over) return;
            const socket = net.connect(port, '127.0.0.1');
            socket.once('connect', () => {
                socket.destroy();
                resolve();
            });
            // Not listening yet: asked again on the next turn of the timer, until it answers or the server exits.
            socket.once('error', () => setTimeout(attempt, 100));
        };
        attempt();
    });
}

/** Stops the server this check started, and what it started: its process group, where the system has one. */
function stop(server) {
    if (server.exitCode !== null) return;
    if (shell) {
        spawnSync('taskkill', ['/pid', String(server.pid), '/T', '/F']);
    } else {
        process.kill(-server.pid, 'SIGTERM');
    }
}
