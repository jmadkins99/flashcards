// What this test covers
// ----------------------
// The gear shows an accent dot with the number of Failed words and no dot when
// there are none; Settings lists each Failed word with its Deck and shows the
// Wiktionary credit.

const { start } = require('../lib/server');
const { APP_ROOT } = require('../lib/paths');
const { launch, attachConsole, waitForApp, waitFor, tap } = require('../lib/browser');
const { eq } = require('../lib/assert');
const { dictionary, found } = require('../lib/dictionary');
const { addDeck, appErrors } = require('../lib/decks');

(async () => {
    const server = await start({ root: APP_ROOT });
    const browser = await launch();
    try {
        const page = await browser.newPage();
        const errors = attachConsole(page);
        const fake = dictionary(page);
        await page.goto(server.url + '/index.html', { waitUntil: 'networkidle0' });
        await waitForApp(page);
        const dot = () => page.evaluate(() => {
            const d = document.querySelector('.settings-btn .settings-dot');
            return d ? d.textContent.trim() : null;
        });

        // The second Failed word answers late, so the dot passes through 1 on its way to 2.
        fake.respond = async (word) => {
            if (word === 'bad2') await new Promise((r) => setTimeout(r, 300));
            return word.startsWith('bad') ? { status: 404 } : found(word);
        };
        await addDeck(page, 'Fine', 'good1\ngood2');
        await waitFor(page, 'both Words to get Definitions', () => JSON.parse(storage.getItem('cards')).length === 4);
        eq(await dot(), null, 'no dot without Failed words');

        await addDeck(page, 'Odd', 'bad1\nbad2');
        await waitFor(page, 'the dot to count both Failed words', () => {
            const d = document.querySelector('.settings-dot');
            return !!d && d.textContent.trim() === '2';
        });
        eq(await dot(), '2', 'the dot counts the Failed words');

        await tap(page, '.settings-btn');
        await waitFor(page, 'Settings', () => !!document.querySelector('.failed-word'));
        const rows = await page.evaluate(() => Array.from(document.querySelectorAll('.failed-word'))
            .map((r) => r.querySelector('.failed-word-name').textContent + ' / ' + r.querySelector('.failed-word-deck').textContent).sort());
        eq(rows, ['bad1 / Odd', 'bad2 / Odd'], 'each Failed word is listed with its Deck');
        eq(await page.evaluate(() => document.querySelector('.settings-credit').textContent),
            'Definitions: Wiktionary, CC BY-SA', 'the dictionary credit');

        eq(appErrors(errors), [], 'no console errors');
        console.log('PASS: gear dot, Failed words list and credit.');
    } finally {
        await browser.close();
        await server.stop();
    }
})().catch((err) => {
    console.error('FAIL:', err.message);
    if (err.stack) console.error(err.stack);
    process.exit(1);
});
