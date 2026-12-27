// Layer 1: when the user has rested (ADR-0451, "A rest the page was too busy to disturb"), on a page that is free and on one that is busy: what the user did
// meanwhile is heard within three frames of the page being free, and ends the wait before it is over.
import { describe, expect, it } from 'vitest';
import { onceRested } from '../../shared/src/rest';
import { FakeClock } from './fake-clock';

function resting(milliseconds: number): { readonly clock: FakeClock; readonly at: () => number | undefined; readonly stop: () => void } {
    const clock = new FakeClock();
    let at: number | undefined;
    const stop = onceRested(clock, milliseconds, () => { at = clock.now(); });
    return { clock, at: () => at, stop };
}

describe('onceRested (ADR-0451, spine rule 6)', () => {
    it('is no longer than what it waits for on a page that is free', () => {
        for (const milliseconds of [100, 200, 250, 500]) {
            const { clock, at } = resting(milliseconds);
            clock.pass(5000);
            expect(at()).toBe(milliseconds);
        }
    });

    it('leaves the page free for five frames after it was busy for more than two, wherever in the wait that was and for however long', () => {
        for (let from = 0; from < 200; from += 1) {
            for (const busy of [37, 60, 90, 200, 700]) {
                const { clock, at } = resting(200);
                clock.pass(from);
                clock.advance(busy);
                const free = clock.now();
                expect(at(), `busy for ${busy} ms from ${from}`).toBeUndefined();
                clock.pass(5000);
                expect(at(), `busy for ${busy} ms from ${from}`).toBe(Math.max(200, free + 80));
            }
        }
    });

    it('is over on a page that is never free, and never once it is ended', () => {
        const { clock, at } = resting(200);
        for (let i = 0; i < 20; i++) clock.advance(300);
        expect(at()).toBe(3900);
        for (const after of [0, 120, 170]) {
            const ended = resting(200);
            ended.clock.pass(after);
            ended.stop();
            ended.clock.pass(5000);
            expect([ended.at(), ended.clock.pending]).toEqual([undefined, 0]);
        }
    });
});
