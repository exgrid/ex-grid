// The suite's own hosts, each held to one test: that it starts (host-starts.mjs, which hosts-start.sh runs).
import suite from './playwright.config.mjs';

export default { ...suite, testMatch: 'host-starts.mjs' };
