// What this test covers
// ----------------------
// A tab-separated file and a comma-separated file each import as Front/Back
// Cards (tab wins when any line has one), and a quoted field keeps a
// separator, a doubled quote and a line break. A whitespace-only line with a
// tab does not turn a comma file into a tab file.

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

        await addDeck(page, 'Tabs');
        await openAddCards(page, 'Tabs');
        await setShuffle(page, false);
        await importFile(page, 'France\tParis\nhello, world\tbonjour\nSpain\tMadrid\n', 'cards.tsv');
        await importOutcome(page);
        eq(await storedPairs(page, 'Tabs'), [['France', 'Paris'], ['hello, world', 'bonjour'], ['Spain', 'Madrid']],
            'a tab file imports, commas inside are text');
        await tap(page, '.modal-overlay .modal-btn', { text: 'Done' });
        await sheetClosed(page);

        await addDeck(page, 'Commas');
        await openAddCards(page, 'Commas');
        await setShuffle(page, false);
        await importFile(page, 'dog,chien\n\t \n"a,b",c\n"say ""hi""",salut\n"line1\nline2",multi\nlast,one\n');
        await importOutcome(page);
        eq(await storedPairs(page, 'Commas'),
            [['dog', 'chien'], ['a,b', 'c'], ['say "hi"', 'salut'], ['line1\nline2', 'multi'], ['last', 'one']],
            'a comma file imports, quoted fields stay intact');

        eq(appErrors(errors), [], 'no console errors');
        console.log('PASS: tab and comma files import, with CSV quoting.');
    } finally {
        await browser.close();
        await server.stop();
    }
})().catch((err) => {
    console.error('FAIL:', err.message);
    if (err.stack) console.error(err.stack);
    process.exit(1);
});
