// What nuget.org, npm's registry and Microsoft's release metadata say, for the scripts here that ask them.
import { setTimeout as sleep } from 'node:timers/promises';

/** How long after each question that got no answer the next is put, in ms. A connection lost once made a release's checks red. */
const AGAIN = [5_000, 15_000, 40_000];

/** What one question got: the JSON, or why there is none and whether a later question may get it. */
async function ask(url, headers) {
    try {
        const response = await fetch(url, { headers, signal: AbortSignal.timeout(60_000) });
        if (response.ok) return { said: await response.json() };
        return { why: new Error(`${url} answered ${response.status}.`), passing: response.status >= 500 || response.status === 429 };
    } catch (error) { // oxlint-disable-line ex-grid/no-catch -- readJson puts the question again, and throws this after the last
        return { why: new Error(`${url} did not answer: ${error.cause?.message || error.message}.`, { cause: error }), passing: true };
    }
}

/**
 * The JSON at an address. A question that is not answered is put again, for a minute, and then refuses the run: no answer
 * is not the answer that there is nothing. A 404 is an answer.
 * @param {string} url
 * @param {{ headers?: Record<string, string>, again?: number[] }} [options]
 * @returns {Promise<any>}
 */
export async function readJson(url, { headers = {}, again = AGAIN } = {}) {
    for (let asked = 0; ; asked++) {
        const { said, why, passing } = await ask(url, headers);
        if (why === undefined) return said;
        if (!passing || asked === again.length) throw why;
        console.error(`${why.message} Asked again in ${again[asked] / 1000} s.`);
        await sleep(again[asked]);
    }
}
