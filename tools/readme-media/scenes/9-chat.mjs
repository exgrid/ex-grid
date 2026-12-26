// The chat of samples/ExBoard.Chat: four requests in words, each answered by a Board, then a desk clicked in the
// pivot, which narrows the trades below. The conversation is the recorded one the sample replays, and its page says so.
import { click, pause, type } from '../studio.mjs';

export default {
  name: 'chat',
  site: 'chat',
  path: '',
  chromes: ['builtin'],
  viewport: { width: 1440, height: 900 },
  pointer: [330, 868],   // over Send: the top of this page is the Board's title
  async ready(page) {
    await page.locator('.chat-input textarea').waitFor();
    await pause(page, 600);
  },
  async run(page, { cover }) {
    const box = page.locator('.chat-input textarea');
    const board = page.locator('.chat-board');
    for (let turn = 1; turn <= 4; turn++) {
      // The box holds the next request the replay answers; it is typed again, to be read as it is asked.
      const request = await box.inputValue();
      await box.fill('');
      await type(page, request, { delay: 14, after: 350 });
      await box.press('Enter');
      await page.waitForFunction(k => document.querySelectorAll('.chat-text').length >= k, turn);
      await board.evaluate(e => { e.scrollTop = 0; });
      await pause(page, 2600);
      if (turn === 3) cover();
    }
    await board.evaluate(e => { e.scrollTo({ top: e.scrollHeight, behavior: 'smooth' }); });
    await pause(page, 1500);
    await click(page, page.locator('.ex-pivot-report').getByText('Credit', { exact: true }).first(), { after: 2600 });
  },
};
