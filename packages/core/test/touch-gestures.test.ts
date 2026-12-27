// Layer 1: the touch path's gesture recogniser (ADR-0260, ADR-0700 sections 1 and 6). Facts in, candidates out,
// with the threshold boundaries the parameters settle, and a cancelled candidate that never acts on its timer.
import { describe, expect, it } from 'vitest';
import { TouchGestures, touchParameters, type TouchCandidate } from '../src/dom/touch-gestures';
import { onceRested } from '../../shared/src/rest';
import { FakeClock } from './fake-clock';

function recogniser(): { readonly gestures: TouchGestures; readonly clock: FakeClock; readonly long: TouchCandidate[] } {
    const clock = new FakeClock();
    const long: TouchCandidate[] = [];
    const gestures = new TouchGestures((ms, run) => onceRested(clock, ms, run), candidate => { long.push(candidate); });
    return { gestures, clock, long };
}

const at = (x: number, y: number, time: number, pointerId = 1) => ({ pointerId, x, y, time });

describe('TouchGestures (ADR-0700)', () => {
    it('A press and lift in place is a tap', () => {
        expect.hasAssertions();
        const { gestures } = recogniser();
        gestures.down(at(100, 100, 0));
        expect(gestures.up(at(100, 100, 80))).toEqual({ kind: 'tap', pointerId: 1 });
        expect(gestures.active).toBe(false);
    });

    it('Movement up to the slop is still a tap, and one pixel past it is none', () => {
        expect.hasAssertions();
        const { gestures } = recogniser();
        gestures.down(at(100, 100, 0));
        gestures.move(at(100 + touchParameters.slopPx, 100, 20));
        expect(gestures.up(at(100 + touchParameters.slopPx, 100, 40))?.kind).toBe('tap');
        gestures.down(at(100, 100, 1000, 2));
        gestures.move(at(100 + touchParameters.slopPx + 1, 100, 1020, 2));
        gestures.move(at(100, 100, 1030, 2));
        expect(gestures.up(at(100, 100, 1040, 2))).toBeUndefined();
    });

    it('A contact held for the long-press time is a long press, and its lift is no tap', () => {
        expect.hasAssertions();
        const { gestures, clock, long } = recogniser();
        gestures.down(at(100, 100, 0));
        clock.pass(touchParameters.longPressMs - 1);
        expect(long).toEqual([]);
        clock.pass(1);
        expect(long).toEqual([{ kind: 'longPress', pointerId: 1 }]);
        expect(gestures.up(at(100, 100, touchParameters.longPressMs + 50))).toBeUndefined();
    });

    it('ADR-0451, spine rule 6: what a page too busy to hear it is told late is judged by when the finger did it', () => {
        expect.hasAssertions();
        const { gestures, clock, long } = recogniser();
        // Lifted, moved and joined by a second finger before the time ran out, and heard after it.
        const early = touchParameters.longPressMs - 1;
        gestures.down(at(100, 100, 0));
        clock.advance(2000);
        expect(gestures.up(at(100, 100, early))?.kind).toBe('tap');
        gestures.down(at(100, 100, 3000, 2));
        clock.advance(2000);
        gestures.move(at(100, 130, 3000 + early, 2));
        gestures.up(at(100, 130, 3600, 2));
        gestures.down(at(100, 100, 6000, 3));
        clock.advance(2000);
        gestures.down(at(200, 100, 6000 + early, 4));
        gestures.up(at(200, 100, 6600, 4));
        gestures.up(at(100, 100, 6600, 3));
        clock.pass(2000);
        expect([long, clock.pending]).toEqual([[], 0]);
        // Held for all of it, and what ended it heard before the page was free to say so.
        gestures.down(at(100, 100, 9000, 5));
        clock.advance(2000);
        expect(gestures.up(at(100, 100, 9000 + touchParameters.longPressMs, 5))).toBeUndefined();
        gestures.down(at(100, 100, 12_000, 6));
        clock.advance(2000);
        gestures.move(at(100, 130, 12_900, 6));
        expect(gestures.up(at(100, 130, 13_000, 6))).toBeUndefined();
        // Held still: a long press once the page has listened.
        gestures.down(at(100, 100, 15_000, 7));
        clock.advance(2000);
        expect(long.map(candidate => candidate.pointerId)).toEqual([5, 6]);
        clock.pass(80);
        expect(long.map(candidate => candidate.pointerId)).toEqual([5, 6, 7]);
    });

    it('A candidate cancelled by movement, a pan or a second finger never acts on its timer (ADR-0045)', () => {
        expect.hasAssertions();
        const { gestures, clock, long } = recogniser();
        gestures.down(at(100, 100, 0));
        gestures.move(at(100, 130, 30));
        clock.pass(touchParameters.longPressMs * 2);
        gestures.up(at(100, 130, 1100));
        gestures.down(at(100, 100, 2000, 2));
        gestures.cancel(2);
        clock.pass(touchParameters.longPressMs * 2);
        gestures.down(at(100, 100, 4000, 3));
        gestures.down(at(200, 100, 4010, 4));
        clock.pass(touchParameters.longPressMs * 2);
        expect(gestures.up(at(200, 100, 5100, 4))).toBeUndefined();
        expect(gestures.up(at(100, 100, 5110, 3))).toBeUndefined();
        expect(long).toEqual([]);
        expect(clock.pending).toBe(0);
    });

    it('A second tap soon and near is a double tap; late or far it is a tap of its own', () => {
        expect.hasAssertions();
        const { gestures } = recogniser();
        gestures.down(at(100, 100, 0));
        gestures.up(at(100, 100, 50));
        gestures.down(at(110, 105, 50 + touchParameters.doubleTapMs));
        expect(gestures.up(at(110, 105, 450))?.kind).toBe('doubleTap');
        gestures.down(at(100, 100, 1000));
        gestures.up(at(100, 100, 1050));
        gestures.down(at(100, 100, 1050 + touchParameters.doubleTapMs + 1));
        expect(gestures.up(at(100, 100, 1500))?.kind).toBe('tap');
        gestures.down(at(100 + touchParameters.doubleTapPx + 1, 100, 1600));
        expect(gestures.up(at(100 + touchParameters.doubleTapPx + 1, 100, 1650))?.kind).toBe('tap');
    });

    it('A third tap after a double tap starts again', () => {
        expect.hasAssertions();
        const { gestures } = recogniser();
        for (const [time, kind] of [[0, 'tap'], [100, 'doubleTap'], [200, 'tap']] as const) {
            gestures.down(at(100, 100, time));
            expect(gestures.up(at(100, 100, time + 30))?.kind).toBe(kind);
        }
    });

    it('The browser\'s own menu for a held contact makes the long press now, once', () => {
        expect.hasAssertions();
        const { gestures, clock, long } = recogniser();
        gestures.down(at(100, 100, 0));
        clock.pass(300);
        expect(gestures.pressLongNow()).toEqual({ kind: 'longPress', pointerId: 1 });
        expect(gestures.pressLongNow()).toBeUndefined();
        clock.pass(1000);
        expect(long).toEqual([]);
        expect(gestures.up(at(100, 100, 1300))).toBeUndefined();
    });
});
