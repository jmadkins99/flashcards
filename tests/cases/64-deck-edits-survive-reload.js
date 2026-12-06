// What this test covers
// ----------------------
// Added Words, a rename and a delete all survive a reload.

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
        await page.goto(server.url + '/index.html', { waitUntil: 'networkidle0' });
        await waitForApp(page);

        await addDeck(page, 'Keep', 'one\ntwo');
        await addDeck(page, 'Drop', 'x');
        await addDeck(page, 'Old', 'y');
        await fillAddWords(page, 'Keep', 'three');
        await pressAdd(page);
        await waitFor(page, 'the sheet to close', () => !document.querySelector('.modal-overlay'));
        await menuTap(page, 'Old', 'Rename');
        await waitFor(page, 'the Rename sheet', () => !!document.querySelector('.modal-overlay input'));
        await setValue(page, 'input[aria-label="Deck name"]', 'New');
        await tap(page, '.modal-overlay .modal-btn', { text: 'Rename' });
        await waitFor(page, 'the sheet to close', () => !document.querySelector('.modal-overlay'));
        await menuTap(page, 'Drop', 'Delete');
        await tap(page, '.modal-overlay .modal-btn', { text: 'Delete' });
        await waitFor(page, 'the sheet to close', () => !document.querySelector('.modal-overlay'));
        await waitFor(page, 'every Word to get its Definition', () => JSON.parse(storage.getItem('words')).every((w) => w.fetchStatus === 'done'));
        await page.reload({ waitUntil: 'networkidle0' });
        await waitForApp(page);
        await waitFor(page, 'the Deck rows after reload', () => !!document.querySelector('.deck-row'));
        eq(await deckRows(page), ['Keep', 'New'], 'the rename and the delete are back');
        eq((await storedWords(page, 'Keep')).length, 3, 'the added Word is back');
        const records = await storedWordRecords(page);
        eq(records.words.length, 4, 'the deleted Deck stays gone with its Words');
        eq(records.cards.length, 8, 'and its Cards');

        eq(appErrors(errors), [], 'no console errors');
        console.log('PASS: Added words, rename and delete survive a reload.');
    } finally {
        await browser.close();
        await server.stop();
    }
})().catch((err) => {
    console.error('FAIL:', err.message);
    if (err.stack) console.error(err.stack);
    process.exit(1);
});
