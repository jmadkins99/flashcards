// What this test covers
// ----------------------
// The Words are shuffled before they get their positions: with a seeded
// shuffle the stored order differs from the Paste, holds the same Words, and
// is the same for the same seed.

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
        await page.evaluateOnNewDocument(() => { window.__shuffleSeed = 12345; });
        await page.goto(server.url + '/index.html', { waitUntil: 'networkidle0' });
        await waitForApp(page);

        const pasted = Array.from({ length: 12 }, (_, i) => 'word' + i);
        await addDeck(page, 'Shuffled', pasted.join('\n'));
        const stored = await storedWords(page, 'Shuffled');
        eq(stored.slice().sort(), pasted.slice().sort(), 'the same Words are stored');
        eq(stored.join() !== pasted.join(), true, 'the stored order differs from the Paste');

        // Clear at the start of the next load: the definition fetcher can save
        // the Store again between a clear made now and the reload.
        await page.evaluateOnNewDocument(() => {
            if (sessionStorage.getItem('clear-once')) {
                sessionStorage.removeItem('clear-once');
                localStorage.clear();
            }
        });
        await page.evaluate(() => sessionStorage.setItem('clear-once', '1'));
        await page.reload({ waitUntil: 'networkidle0' });
        await waitForApp(page);
        await addDeck(page, 'Shuffled', pasted.join('\n'));
        eq(await storedWords(page, 'Shuffled'), stored, 'the same seed gives the same order');
        eq(errors, [], 'no console errors');
        console.log('PASS: Paste is shuffled, repeatably under a seed.');
    } finally {
        await browser.close();
        await server.stop();
    }
})().catch((err) => {
    console.error('FAIL:', err.message);
    if (err.stack) console.error(err.stack);
    process.exit(1);
});
