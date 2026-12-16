// What this test covers
// ----------------------
// A line with one field, more than two fields or an empty side refuses the
// whole Import: the message lists the bad line numbers, and nothing is added.

const { start } = require('web-test-kit/lib/server');
const { APP_ROOT } = require('../lib/paths');
const { launch, attachConsole, waitForApp, tap } = require('../lib/browser');
const { eq } = require('web-test-kit/lib/assert');
const { addDeck, openAddCards, sheetClosed, deckRows, appErrors, fillAddDeck, pressAdd } = require('../lib/decks');
const { importFile, setShuffle, importOutcome, storedPairs } = require('../lib/importing');

(async () => {
    const server = await start({ root: APP_ROOT });
    const browser = await launch();
    try {
        const page = await browser.newPage();
        const errors = attachConsole(page);

        await page.goto(server.url + '/index.html', { waitUntil: 'networkidle0' });
        await waitForApp(page);

        await addDeck(page, 'Strict');
        await openAddCards(page, 'Strict');
        await setShuffle(page, false);
        await importFile(page, 'good,one\nlonely\n# note\nfine,two\na,b,c\nempty,\n,empty\n"multi\nline",ok\nlast,fine\n');
        const outcome = await importOutcome(page);
        eq(outcome.error.replace(/^[^:]*: /, ''), '2, 5, 6, 7.', 'the message lists the bad line numbers');
        eq(outcome.message, null, 'no added message');
        eq(await storedPairs(page, 'Strict'), [], 'nothing was added, not even the good lines');
        await tap(page, '.modal-overlay .modal-btn', { text: 'Done' });
        await sheetClosed(page);

        const refused = async (deck, content) => {
            await addDeck(page, deck);
            await openAddCards(page, deck);
            await setShuffle(page, false);
            await importFile(page, content);
            const { error } = await importOutcome(page);
            await tap(page, '.modal-overlay .modal-btn', { text: 'Done' });
            await sheetClosed(page);
            return error.replace(/^[^:]*: /, '');
        };
        eq(await refused('Stray', 'ok,fine\n"a"x,b\n'), '2.', 'characters after a closing quote make a bad line');
        eq(await refused('Commented', '# note\twith a tab\nFrance,Paris\n'), '2.', 'a tab in a comment line makes the file a tab file');

        eq(appErrors(errors), [], 'no console errors');
        console.log('PASS: bad lines refuse the whole Import and list their numbers.');
    } finally {
        await browser.close();
        await server.stop();
    }
})().catch((err) => {
    console.error('FAIL:', err.message);
    if (err.stack) console.error(err.stack);
    process.exit(1);
});
