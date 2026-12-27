import { alterPage } from './fixtures.mjs';

const SAYS = 'the page is busy';

/**
 * Keeps the page busy in the frame after it hears `type` for the first time, as drawing does: for `milliseconds` at the least, and until something the user
 * did meanwhile waits to be heard. A timer that was set as `type` was heard, and ran out meanwhile, is then called before the page hears what was done after
 * it, as on a machine that is slow at the wrong moment. Answers once the page is busy to whoever awaits what it returns, so that what is done next is done
 * while it is. Chromium alone says that input waits (`navigator.scheduling.isInputPending`). Where none comes the page goes on after five seconds.
 */
export async function busyAfter(page, type, milliseconds) {
    await alterPage(page, ([heard, least, says]) => {
        const block = () => {
            const from = performance.now();
            const isOver = () => performance.now() > from + 5000
                || (performance.now() > from + least && navigator.scheduling.isInputPending({ includeContinuous: true }));
            console.debug(says);
            while (!isOver());
        };
        const begin = () => { requestAnimationFrame(block); };
        document.addEventListener(heard, begin, { capture: true, passive: true, once: true });
        return () => document.removeEventListener(heard, begin, true);
    }, [type, milliseconds, SAYS]);
    const busy = page.waitForEvent('console', (message) => message.text() === SAYS);
    return () => busy;
}
