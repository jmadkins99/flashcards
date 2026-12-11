// What this test covers
// ----------------------
// The app makes no request to the dictionary, even with an old Word still
// waiting on its Definition in local data, and shows no gear dot, Failed words
// section or Wiktionary credit in Settings.

const { start } = require('../lib/server');
const { APP_ROOT } = require('../lib/paths');
const { launch, attachConsole, waitForApp, waitFor } = require('../lib/browser');
const { eq } = require('../lib/assert');
const { seedLegacy } = require('../lib/legacy');
const { addDeck, appErrors } = require('../lib/decks');
const { openSettings } = require('../lib/settings');

(async () => {
    const server = await start({ root: APP_ROOT });
    const browser = await launch();
    try {
        const page = await browser.newPage();
        const errors = attachConsole(page);
        await seedLegacy(page);
        await page.goto(server.url + '/index.html', { waitUntil: 'networkidle0' });
        await waitForApp(page);
        await addDeck(page, 'Fresh', 'one');
        await page.reload({ waitUntil: 'networkidle0' });
        await waitForApp(page);
        await waitFor(page, 'the Deck rows', () => document.querySelectorAll('.deck-row').length === 2);
        await new Promise((r) => setTimeout(r, 500));
        eq(page.dictionaryRequests || [], [], 'nothing asked the dictionary');
        eq(await page.evaluate(() => !!document.querySelector('.settings-dot, .settings-btn [aria-label*="failed"]')), false, 'the gear has no dot');

        await openSettings(page);
        const text = await page.evaluate(() => document.querySelector('.modal').innerText);
        eq([/failed/i.test(text), /wiktionary/i.test(text), /definitions:/i.test(text)], [false, false, false], 'Settings has no Failed words section or credit');

        eq(appErrors(errors), [], 'no console errors');
        console.log('PASS: no dictionary request, gear dot, Failed words or credit.');
    } finally {
        await browser.close();
        await server.stop();
    }
})().catch((err) => {
    console.error('FAIL:', err.message);
    if (err.stack) console.error(err.stack);
    process.exit(1);
});
