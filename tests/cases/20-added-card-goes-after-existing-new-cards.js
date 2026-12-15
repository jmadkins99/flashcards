// What this test covers
// ----------------------
// A hand-added Card's Directions come after the Deck's existing new
// Directions in the study order: Cards added later show later.

const { start } = require('web-test-kit/lib/server');
const { APP_ROOT } = require('../lib/paths');
const { launch, attachConsole, waitForApp } = require('../lib/browser');
const { eq } = require('web-test-kit/lib/assert');
const { addDeck, addCards, appErrors } = require('../lib/decks');
const { openDeck, shown, flip, swipeDirection, waitForOtherCard } = require('../lib/study');

(async () => {
    const server = await start({ root: APP_ROOT });
    const browser = await launch();
    try {
        const page = await browser.newPage();
        const errors = attachConsole(page);
        await page.goto(server.url + '/index.html', { waitUntil: 'networkidle0' });
        await waitForApp(page);

        await addDeck(page, 'Order', 'alpha\nbeta');
        await addCards(page, 'Order', [['gamma', 'the meaning of gamma'], ['delta', 'the meaning of delta']]);
        await openDeck(page, 'Order');
        const seen = [];
        for (let i = 0; i < 4; i++) {
            const card = await shown(page);
            seen.push(card.text);
            await flip(page);
            await swipeDirection(page, 'up'); // Easy
            await waitForOtherCard(page, card.id);
        }
        eq(seen, ['alpha', 'beta', 'gamma', 'delta'], 'new Cards come in the order they were added');

        eq(appErrors(errors), [], 'no console errors');
        console.log('PASS: a hand-added Card comes after the existing new Cards.');
    } finally {
        await browser.close();
        await server.stop();
    }
})().catch((err) => {
    console.error('FAIL:', err.message);
    if (err.stack) console.error(err.stack);
    process.exit(1);
});
