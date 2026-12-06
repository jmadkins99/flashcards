// What this test covers
// ----------------------
// Words added later are shuffled, take positions after every existing Word so
// the Words already waiting keep their order, and get their Definitions.

const { start } = require('../lib/server');
const { APP_ROOT } = require('../lib/paths');
const { launch, attachConsole, waitForApp, waitFor, tap } = require('../lib/browser');
const { eq } = require('../lib/assert');
const { setValue } = require('../lib/forms');
const { PASTE, pressAdd, addDeck, deckRows, formError, notice, storedWords, storedWordRecords, appErrors, rowTap, fillAddWords, menuTap } = require('../lib/decks');

(async () => {
    const server = await start({ root: APP_ROOT });
    const browser = await launch();
    try {
        const page = await browser.newPage();
        const errors = attachConsole(page);
        await page.evaluateOnNewDocument(() => { window.__shuffleSeed = 12345; });
        await page.goto(server.url + '/index.html', { waitUntil: 'networkidle0' });
        await waitForApp(page);

        const first = Array.from({ length: 6 }, (_, i) => 'old' + i);
        await addDeck(page, 'Grow', first.join('\n'));
        const before = await storedWords(page, 'Grow');
        const fresh = Array.from({ length: 12 }, (_, i) => 'new' + i);
        await fillAddWords(page, 'Grow', fresh.join('\n'));
        await pressAdd(page);
        await waitFor(page, 'the sheet to close', () => !document.querySelector('.modal-overlay'));
        const after = await storedWords(page, 'Grow');
        eq(after.slice(0, 6), before, 'the Words already in the Deck keep their order');
        const added = after.slice(6);
        eq(added.slice().sort(), fresh.slice().sort(), 'the new Words follow them');
        eq(added.join() !== fresh.join(), true, 'the new Words are shuffled');
        await waitFor(page, 'every Word to get its Definition', () => JSON.parse(storage.getItem('words')).every((w) => w.fetchStatus === 'done'));
        eq((await storedWordRecords(page)).cards.length, 36, 'the new Words got Cards: two each for 18 Words');

        eq(appErrors(errors), [], 'no console errors');
        console.log('PASS: New Words are shuffled after the existing ones and fetched.');
    } finally {
        await browser.close();
        await server.stop();
    }
})().catch((err) => {
    console.error('FAIL:', err.message);
    if (err.stack) console.error(err.stack);
    process.exit(1);
});
