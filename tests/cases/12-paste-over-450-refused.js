// What this test covers
// ----------------------
// A Paste of more than 450 Words (after blanks and duplicates) is refused at
// once with its count and how far over it is, nothing is added and the text
// stays in the box; trimmed to exactly 450 it is accepted.

const { start } = require('../lib/server');
const { APP_ROOT } = require('../lib/paths');
const { launch, attachConsole, waitForApp, waitFor, tap } = require('../lib/browser');
const { eq } = require('../lib/assert');
const { setValue } = require('../lib/forms');
const { NAME, PASTE, fillAddDeck, pressAdd, addDeck, deckRows, formError, notice, storedWords } = require('../lib/decks');

(async () => {
    const server = await start({ root: APP_ROOT });
    const browser = await launch();
    try {
        const page = await browser.newPage();
        const errors = attachConsole(page);

        await page.goto(server.url + '/index.html', { waitUntil: 'networkidle0' });
        await waitForApp(page);

        const lines = (n) => Array.from({ length: n }, (_, i) => 'word' + i);
        // 460 distinct Words plus blanks and repeats: only the distinct ones count.
        const big = lines(462).join('\n') + '\n\n   \nWORD0\nword1\n';
        await fillAddDeck(page, 'Big', big);
        await pressAdd(page);
        await waitFor(page, 'the cap message', () => !!document.querySelector('.form-error'));
        eq(await formError(page), '462 words: 12 over the 450 limit', 'the refusal says how many Words and how far over');
        eq(await page.evaluate((sel) => document.querySelector(sel).value, PASTE), big, 'the refused text stays in the box');
        eq(await page.evaluate((sel) => document.querySelector(sel).value, NAME), 'Big', 'the name stays too');
        eq(await page.evaluate(() => JSON.parse(storage.getItem('decks') || '[]').length), 0, 'nothing was added');

        await setValue(page, PASTE, lines(450).join('\n'));
        await pressAdd(page);
        await waitFor(page, 'the sheet to close', () => !document.querySelector('.modal-overlay'));
        eq((await storedWords(page, 'Big')).length, 450, 'exactly 450 Words are accepted');
        eq(errors, [], 'no console errors');
        console.log('PASS: over-450 Paste refused with its message; 450 accepted.');
    } finally {
        await browser.close();
        await server.stop();
    }
})().catch((err) => {
    console.error('FAIL:', err.message);
    if (err.stack) console.error(err.stack);
    process.exit(1);
});
