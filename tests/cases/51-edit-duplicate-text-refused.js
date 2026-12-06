// What this test covers
// ----------------------
// An edit that makes the Word a duplicate of another Word in the Deck
// (ignoring case) is refused with a message and changes nothing; the sheet
// keeps what was typed. The same text in another Deck is allowed.

const { start } = require('../lib/server');
const { APP_ROOT } = require('../lib/paths');
const { launch, attachConsole, waitForApp, waitFor } = require('../lib/browser');
const { eq } = require('../lib/assert');
const { addDeck, appErrors, storedWordRecords, storedWords } = require('../lib/decks');
const { studyDeck, openSheet, fillSheet, sheetButton, sheetError, sheetOpen, sheetValues } = require('../lib/edit');

(async () => {
    const server = await start({ root: APP_ROOT });
    const browser = await launch();
    try {
        const page = await browser.newPage();
        const errors = attachConsole(page);
        await page.goto(server.url + '/index.html', { waitUntil: 'networkidle0' });
        await waitForApp(page);
        await addDeck(page, 'Other', 'shared');
        await studyDeck(page, 'Vocab', 'alpha\nbeta');

        const texts = async () => (await storedWordRecords(page)).words.map((w) => w.text).sort();
        const before = await texts();
        const vocabBefore = await storedWords(page, 'Vocab');
        await openSheet(page);
        const mine = (await sheetValues(page)).text;
        const other = mine === 'alpha' ? 'BETA' : 'ALPHA';
        await fillSheet(page, other, (await sheetValues(page)).definition);
        await sheetButton(page, 'Save');
        await waitFor(page, 'the refusal', () => !!document.querySelector('.modal .form-error'));
        eq(/already in this deck/.test(await sheetError(page)), true, 'a message says why');
        eq(await texts(), before, 'nothing changed');
        eq((await sheetValues(page)).text, other, 'the sheet keeps what was typed');
        eq(await sheetOpen(page), true, 'the sheet stays open');

        await fillSheet(page, 'shared', (await sheetValues(page)).definition);
        await sheetButton(page, 'Save');
        await waitFor(page, 'the sheet to close', () => !document.querySelector('.modal-overlay'));
        eq(await storedWords(page, 'Vocab'), vocabBefore.map((t) => (t === mine ? 'shared' : t)),
            'the edited Word in its own Deck now reads the text that is in another Deck');

        eq(appErrors(errors), [], 'no console errors');
        console.log('PASS: a duplicate Word text in the Deck is refused.');
    } finally {
        await browser.close();
        await server.stop();
    }
})().catch((err) => {
    console.error('FAIL:', err.message);
    if (err.stack) console.error(err.stack);
    process.exit(1);
});
