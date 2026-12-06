// What this test covers
// ----------------------
// A hand-typed Definition gives the Failed word its two Cards, with no fetch.

const { start } = require('../lib/server');
const { APP_ROOT } = require('../lib/paths');
const { launch, attachConsole, waitForApp, waitFor } = require('../lib/browser');
const { eq } = require('../lib/assert');
const { dictionary, found } = require('../lib/dictionary');
const { addDeck, storedWordRecords, appErrors } = require('../lib/decks');
const { openSettings, tapIn, typeIn, listed } = require('../lib/failed');

(async () => {
    const server = await start({ root: APP_ROOT });
    const browser = await launch();
    try {
        const page = await browser.newPage();
        const errors = attachConsole(page);
        const fake = dictionary(page);
        await page.goto(server.url + '/index.html', { waitUntil: 'networkidle0' });
        await waitForApp(page);
        const known = new Set();
        fake.respond = (word) => known.has(word) ? found(word) : { status: 404 };
        const failedCount = () => page.evaluate(() => JSON.parse(storage.getItem('words')).filter((w) => w.fetchStatus === 'failed').length);

        await addDeck(page, 'Vocab', 'zzword');
        await waitFor(page, 'the Word to fail', () => JSON.parse(storage.getItem('words'))[0].fetchStatus === 'failed');
        await openSettings(page);
        await typeIn(page, 'zzword', 'Definition', 'a made-up thing');
        await tapIn(page, 'zzword', 'Save definition');
        await waitFor(page, 'the Word to leave the list', () => !document.querySelector('.failed-word'));
        const { words, cards } = await storedWordRecords(page);
        eq(words[0].definition, 'a made-up thing', 'the typed Definition');
        eq(cards.map((c) => c.side).sort(), ['definition', 'word'], 'two Cards');
        eq(fake.requests, ['zzword'], 'nothing more was fetched');

        eq(appErrors(errors), [], 'no console errors');
        console.log('PASS: a hand-typed Definition gives two Cards.');
    } finally {
        await browser.close();
        await server.stop();
    }
})().catch((err) => {
    console.error('FAIL:', err.message);
    if (err.stack) console.error(err.stack);
    process.exit(1);
});
