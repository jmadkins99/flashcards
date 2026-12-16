// What this test covers
// ----------------------
// An edit and a deletion made on the edit sheet are still there after a reload.

const { start } = require('web-test-kit/lib/server');
const { APP_ROOT } = require('../lib/paths');
const { launch, attachConsole, waitForApp, waitFor } = require('../lib/browser');
const { eq } = require('web-test-kit/lib/assert');
const { appErrors, storedWordRecords } = require('../lib/decks');
const { goToTab } = require('../lib/study');
const { studyDeck, openSheet, fillSheet, sheetButton, sheetValues } = require('../lib/edit');

(async () => {
    const server = await start({ root: APP_ROOT });
    const browser = await launch();
    try {
        const page = await browser.newPage();
        const errors = attachConsole(page);
        await page.goto(server.url + '/index.html', { waitUntil: 'networkidle0' });
        await waitForApp(page);
        await studyDeck(page, 'Vocab', 'alpha\nbeta\ngamma');

        await openSheet(page);
        const gone = (await sheetValues(page)).front;
        await sheetButton(page, 'Delete card');
        await sheetButton(page, 'Delete');
        await waitFor(page, 'the sheet to close', () => !document.querySelector('.modal-overlay'));
        await waitFor(page, 'the Card on screen', () => !!document.querySelector('.study-card[data-card-id]'));
        await openSheet(page);
        const edited = (await sheetValues(page)).front;
        await fillSheet(page, 'edited', 'my own meaning');
        await sheetButton(page, 'Save');
        await waitFor(page, 'the sheet to close', () => !document.querySelector('.modal-overlay'));
        const before = await storedWordRecords(page);

        await page.reload({ waitUntil: 'networkidle0' });
        await waitForApp(page);
        await goToTab(page, 'Flashcards');
        await waitFor(page, 'the Deck after reload', () => !!document.querySelector('.study-stage'));
        const after = await storedWordRecords(page);
        eq(after, before, 'Cards and Directions are as they were');
        const texts = after.words.map((w) => w.text);
        eq([texts.includes(gone), texts.includes(edited), texts.includes('edited'), after.cards.length], [false, false, true, 4], 'the deletion and the edit stuck');
        eq(after.words.find((w) => w.text === 'edited').definition, 'my own meaning', 'the Back stuck');

        eq(appErrors(errors), [], 'no console errors');
        console.log('PASS: edits and deletions survive a reload.');
    } finally {
        await browser.close();
        await server.stop();
    }
})().catch((err) => {
    console.error('FAIL:', err.message);
    if (err.stack) console.error(err.stack);
    process.exit(1);
});
