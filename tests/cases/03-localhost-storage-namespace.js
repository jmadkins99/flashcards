// What this test covers
// ----------------------
// localStorage is namespaced by path: served from a local server (any path
// that is not /flashcards/) the app writes under `flashcards-local:`, never
// under the live `flashcards:` namespace.

const { start } = require('web-test-kit/lib/server');
const { APP_ROOT } = require('../lib/paths');
const { launch, attachConsole, waitForApp } = require('../lib/browser');
const { eq } = require('web-test-kit/lib/assert');
const { addDeck } = require('../lib/decks');

(async () => {
    const server = await start({ root: APP_ROOT });
    const browser = await launch();
    try {
        const page = await browser.newPage();
        const errors = attachConsole(page);
        await page.goto(server.url + '/index.html', { waitUntil: 'networkidle0' });
        await waitForApp(page);

        // Let the app itself save something, then look at where it went.
        await addDeck(page, 'Vocab', 'alpha');
        const keys = await page.evaluate(() => ({ ns: APP_NAMESPACE, all: Object.keys(localStorage) }));
        eq(keys.ns, 'flashcards-local:', 'served from localhost the namespace is the local one');
        eq(keys.all.includes('flashcards-local:decks'), true, 'the app saved its Deck');
        eq(keys.all.filter((k) => !k.startsWith('flashcards-local:')), [], 'the app writes only under the local namespace');

        eq(errors, [], 'no console errors');
        console.log('PASS: local storage namespace is flashcards-local:.');
    } finally {
        await browser.close();
        await server.stop();
    }
})().catch((err) => {
    console.error('FAIL:', err.message);
    if (err.stack) console.error(err.stack);
    process.exit(1);
});
