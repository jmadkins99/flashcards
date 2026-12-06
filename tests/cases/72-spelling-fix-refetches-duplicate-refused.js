// What this test covers
// ----------------------
// A spelling fix saves the new text and refetches it; a fix that duplicates a
// Word in the Deck (ignoring case) is refused and changes nothing.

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

        await addDeck(page, 'Vocab', 'prolx\nreal');
        await waitFor(page, 'both to fail', () => JSON.parse(storage.getItem('words')).filter((w) => w.fetchStatus === 'failed').length === 2);
        await openSettings(page);

        await typeIn(page, 'prolx', 'Spelling', 'REAL');
        await tapIn(page, 'prolx', 'Save spelling');
        await waitFor(page, 'the refusal', () => !!document.querySelector('.failed-word .form-error'));
        eq((await storedWordRecords(page)).words.map((w) => w.text).sort(), ['prolx', 'real'], 'a duplicate changes nothing');
        eq(await failedCount(), 2, 'both still Failed');

        known.add('prolix');
        await typeIn(page, 'prolx', 'Spelling', 'prolix');
        await tapIn(page, 'prolx', 'Save spelling');
        await waitFor(page, 'the fixed word to get Cards', () => JSON.parse(storage.getItem('cards')).length === 2);
        const { words } = await storedWordRecords(page);
        eq(words.find((w) => w.text === 'prolix').fetchStatus, 'done', 'the new spelling was fetched');
        eq(fake.requests.includes('prolix'), true, 'the dictionary was asked for the new spelling');

        eq(appErrors(errors), [], 'no console errors');
        console.log('PASS: a spelling fix refetches and a duplicate is refused.');
    } finally {
        await browser.close();
        await server.stop();
    }
})().catch((err) => {
    console.error('FAIL:', err.message);
    if (err.stack) console.error(err.stack);
    process.exit(1);
});
