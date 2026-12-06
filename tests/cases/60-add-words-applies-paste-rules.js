// What this test covers
// ----------------------
// Add words applies Add deck's Paste rules: lines trimmed, blanks dropped,
// duplicates dropped within the Paste and against the Deck (ignoring case),
// the 450 cap refused with its message, and "Added N, skipped M duplicates".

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

        await addDeck(page, 'Rules', 'apple\nBanana');
        await fillAddWords(page, 'Rules', '  Apple  \n\n   \ncherry\nCHERRY\nbanana\ndate');
        await pressAdd(page);
        await waitFor(page, 'the sheet to close', () => !document.querySelector('.modal-overlay'));
        eq(await notice(page), 'Added 2, skipped 3 duplicates', 'the result is reported');
        eq((await storedWords(page, 'Rules')).slice(2).sort(), ['cherry', 'date'], 'only the new, trimmed Words were added');

        const lines = (n) => Array.from({ length: n }, (_, i) => 'w' + i);
        const big = lines(462).join('\n');
        await fillAddWords(page, 'Rules', big);
        await pressAdd(page);
        await waitFor(page, 'the cap message', () => !!document.querySelector('.form-error'));
        eq(await formError(page), '462 words: 12 over the 450 limit', 'the cap refusal says how far over');
        eq(await page.evaluate((sel) => document.querySelector(sel).value, PASTE), big, 'the refused text stays in the box');
        eq((await storedWords(page, 'Rules')).length, 4, 'nothing was added');
        await setValue(page, PASTE, lines(450).join('\n'));
        await pressAdd(page);
        await waitFor(page, 'the sheet to close', () => !document.querySelector('.modal-overlay'));
        eq((await storedWords(page, 'Rules')).length, 454, 'exactly 450 Words are accepted');

        eq(appErrors(errors), [], 'no console errors');
        console.log('PASS: Add words applies the Paste rules.');
    } finally {
        await browser.close();
        await server.stop();
    }
})().catch((err) => {
    console.error('FAIL:', err.message);
    if (err.stack) console.error(err.stack);
    process.exit(1);
});
