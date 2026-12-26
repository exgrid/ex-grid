import os from 'node:os';
import path from 'node:path';

// Which host layer 3 drives (ADR-0019): the standalone WebAssembly DemoHost by default,
// the Blazor Server host with EXGRID_HOSTING=server (Definition of Done §24), and the React
// DemoHost, the Script Core under React, with EXGRID_HOSTING=react (ADR-0350 section 13). Shared by
// playwright.config.mjs and the fixture, both of which are loaded in every process of a
// run, so everything here is computed the same way wherever it is read.
export const HOSTING = process.env.EXGRID_HOSTING ?? 'wasm';
if (HOSTING !== 'wasm' && HOSTING !== 'server' && HOSTING !== 'react') {
    throw new Error(`EXGRID_HOSTING is "${HOSTING}"; it is "wasm" (the default), "server" or "react".`);
}
export const SERVER = HOSTING === 'server';
// The React host is no Blazor app: it has no Blazor.navigateTo and no HeadOutlet (fixtures.mjs).
export const REACT = HOSTING === 'react';

// A run may drive several **lanes** at once (ADR-0920), one Playwright worker in each. What a run shares on one
// machine, a lane has to itself: the host and the port it is on, the demo API server and its trades, on the Server
// host the latency proxy and the host's log, and the X display its browser opens on, which is an OS clipboard. So a
// test meets on a lane what it meets on a machine of its own. EXGRID_DISPLAYS names the displays, one a lane, and
// lanes.sh starts them. Without it a run has one lane, on the display the machine has.
const DISPLAYS = (process.env.EXGRID_DISPLAYS ?? '').split(/\s+/).filter((display) => display !== '');
export const LANES = Math.max(DISPLAYS.length, 1);

// The first lane's URL. Each lane after it is ten ports up, clear of the other hosts' defaults beside it.
const FIRST_URL = process.env.EXGRID_BASE_URL
    ?? (SERVER ? 'http://localhost:5298' : REACT ? 'http://localhost:5297' : 'http://localhost:5299');

/** Everything lane `index`, from 0, has to itself. */
export function laneOf(index) {
    if (!(index < LANES)) {
        throw new Error(`Worker ${index + 1} has no lane: this run has ${LANES}, one for each display in EXGRID_DISPLAYS (lanes.sh). Two workers on one lane would share a host and a clipboard.`);
    }
    const url = new URL(FIRST_URL);
    const port = Number(url.port) + 10 * index;
    url.port = String(port);
    const hostPort = SERVER ? port + 1000 : port;
    const apiPort = port + 3000;
    return {
        index,
        display: DISPLAYS[index] ?? null,
        // The URL the browser is pointed at. On Server that is the latency proxy, which the
        // host sits behind; the host itself listens a thousand ports up.
        baseUrl: url.origin,
        hostPort,
        // Where the tests set the proxy's round trip (latency-proxy.mjs).
        latencyControlUrl: `http://localhost:${port + 2000}`,
        // The demo API server the pages call (ADR-0069). A page finds it at its own port plus 3000,
        // and the port a page has is the one the browser sees — on Server the proxy's, not the
        // host's — so this is the base URL's port plus 3000 under either host: 8299 beside the
        // WebAssembly host, 8298 beside the Server host. Two checkouts on two ports therefore never
        // share a server, as they never share a host.
        apiPort,
        apiUrl: `http://localhost:${apiPort}`,
        // The Server host's log, which CON-6 reads per test: a circuit's unhandled exception is
        // written there, not to the browser console (it is on WebAssembly). One file per port,
        // so two checkouts on two ports never read each other's.
        hostLog: path.join(os.tmpdir(), `exgrid-server-host-${hostPort}.log`),
    };
}

// This process's own lane: a worker's is the one its parallel index names, which the worker that replaces it after a
// failure keeps; the runner itself reads the first's.
export const LANE = laneOf(Number(process.env.TEST_PARALLEL_INDEX ?? 0));
export const BASE_URL = LANE.baseUrl;
export const HOST_PORT = LANE.hostPort;
export const LATENCY_CONTROL_URL = LANE.latencyControlUrl;
export const API_PORT = LANE.apiPort;
export const API_URL = LANE.apiUrl;
export const HOST_LOG = LANE.hostLog;
