// What this test covers
// ----------------------
// Blank lines and lines starting with # are skipped, a UTF-8 BOM is ignored
// and non-ASCII text survives.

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

        await addDeck(page, 'Skips');
        await openAddCards(page, 'Skips');
        await setShuffle(page, false);
        const text = '# a comment\n\n   \nstraße,street\n#another,one\n\nçà,there\n日本,Japan\n';
        await importFile(page, Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from(text, 'utf8')]));
        await importOutcome(page);
        eq(await storedPairs(page, 'Skips'), [['straße', 'street'], ['çà', 'there'], ['日本', 'Japan']],
            'comments and blanks skipped, BOM gone, accents kept');

        eq(appErrors(errors), [], 'no console errors');
        console.log('PASS: comments, blanks, BOM and accents are handled.');
    } finally {
        await browser.close();
        await server.stop();
    }
})().catch((err) => {
    console.error('FAIL:', err.message);
    if (err.stack) console.error(err.stack);
    process.exit(1);
});
