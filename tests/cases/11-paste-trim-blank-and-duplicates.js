// What this test covers
// ----------------------
// The Paste is trimmed line by line, blank lines are dropped and duplicate
// Words (ignoring case) are dropped, so the Deck holds each Word once.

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
        await page.evaluateOnNewDocument(() => { window.__shuffleSeed = 7; });
        await page.goto(server.url + '/index.html', { waitUntil: 'networkidle0' });
        await waitForApp(page);

        await addDeck(page, 'Mixed', '  Prolix \n\n\t\nreversible\nPROLIX\n   tremendous   \nProlix\r\nReversible');
        eq((await storedWords(page, 'Mixed')).slice().sort(), ['Prolix', 'reversible', 'tremendous'],
            'lines are trimmed, blanks dropped and case-duplicates dropped, keeping the first spelling');
        eq(errors, [], 'no console errors');
        console.log('PASS: Paste is trimmed and deduplicated.');
    } finally {
        await browser.close();
        await server.stop();
    }
})().catch((err) => {
    console.error('FAIL:', err.message);
    if (err.stack) console.error(err.stack);
    process.exit(1);
});
