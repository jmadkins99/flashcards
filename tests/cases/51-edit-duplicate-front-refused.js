// What this test covers
// ----------------------
// An edit that makes the Front a duplicate of another Card's Front in the Deck
// (ignoring case) is refused with a message and changes nothing; the sheet
// keeps what was typed. The same text in another Deck is allowed.

const { start } = require('web-test-kit/lib/server');
const { APP_ROOT } = require('../lib/paths');
const { launch, attachConsole, waitForApp, waitFor } = require('../lib/browser');
const { eq } = require('web-test-kit/lib/assert');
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
        const mine = (await sheetValues(page)).front;
        const other = mine === 'alpha' ? 'BETA' : 'ALPHA';
        await fillSheet(page, other, (await sheetValues(page)).back);
        await sheetButton(page, 'Save');
        await waitFor(page, 'the refusal', () => !!document.querySelector('.modal .form-error'));
        eq(/already in this deck/.test(await sheetError(page)), true, 'a message says why');
        eq(await texts(), before, 'nothing changed');
        eq((await sheetValues(page)).front, other, 'the sheet keeps what was typed');
        eq(await sheetOpen(page), true, 'the sheet stays open');

        await fillSheet(page, ' ', 'a back');
        await sheetButton(page, 'Save');
        await waitFor(page, 'the empty Front refusal', () => /front/i.test((document.querySelector('.modal .form-error') || {}).textContent || ''));
        await fillSheet(page, 'alpha-or-beta', '  ');
        await sheetButton(page, 'Save');
        await waitFor(page, 'the empty Back refusal', () => /back/i.test((document.querySelector('.modal .form-error') || {}).textContent || ''));
        eq(await texts(), before, 'an empty side changed nothing');

        await fillSheet(page, 'shared', (await storedWordRecords(page)).words.find((w) => w.text === mine).definition);
        await sheetButton(page, 'Save');
        await waitFor(page, 'the sheet to close', () => !document.querySelector('.modal-overlay'));
        eq(await storedWords(page, 'Vocab'), vocabBefore.map((t) => (t === mine ? 'shared' : t)),
            'the edited Card in its own Deck now reads the text that is in another Deck');

        eq(appErrors(errors), [], 'no console errors');
        console.log('PASS: a duplicate Front in the Deck, or an empty side, is refused.');
    } finally {
        await browser.close();
        await server.stop();
    }
})().catch((err) => {
    console.error('FAIL:', err.message);
    if (err.stack) console.error(err.stack);
    process.exit(1);
});
