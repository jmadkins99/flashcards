// What this test covers
// ----------------------
// Tapping a Deck row opens that Deck on the Flashcards tab, which reopens the
// last Deck after a reload. The Forward Direction shows the Front and the Reverse
// Direction the Back. Deleting the open Deck points the tab back to the Decks tab.

const { start } = require('web-test-kit/lib/server');
const { APP_ROOT } = require('../lib/paths');
const { launch, attachConsole, waitForApp, waitFor, tap } = require('../lib/browser');
const { eq } = require('web-test-kit/lib/assert');
const { setNow } = require('web-test-kit/lib/clock');
const { addDeck, menuTap, appErrors } = require('../lib/decks');
const { openDeck, goToTab, shown } = require('../lib/study');

(async () => {
    const server = await start({ root: APP_ROOT });
    const browser = await launch();
    try {
        const page = await browser.newPage();
        const errors = attachConsole(page);
        await setNow(page, '2026-12-07T10:00:00-07:00');
        const open = async () => {
            await page.goto(server.url + '/index.html', { waitUntil: 'networkidle0' });
            await waitForApp(page);
        };
        await open();
        await addDeck(page, 'Alpha', 'prolix');
        await addDeck(page, 'Beta', 'tremendous');

        await openDeck(page, 'Beta');
        const front = await shown(page);
        eq([front.side, front.text, front.swipeUp], ['Front', 'tremendous', true], 'the Forward Direction shows the Front');

        await open();
        await goToTab(page, 'Flashcards');
        await waitFor(page, 'the remembered Deck', () => !!document.querySelector('.study-stage'));
        eq((await shown(page)).text, 'tremendous', 'the tab reopens the last Deck after a reload');

        await page.evaluate(() => storage.setItem('cards', JSON.stringify(
            JSON.parse(storage.getItem('cards')).filter((c) => c.ord === 1))));
        await open();
        await goToTab(page, 'Flashcards');
        await waitFor(page, 'the Reverse Direction', () => !!document.querySelector('.study-card'));
        const back = await shown(page);
        eq([back.side, back.text], ['Back', 'the meaning of tremendous'], 'the Reverse Direction shows the Back');

        await goToTab(page, 'Decks');
        await menuTap(page, 'Beta', 'Delete');
        await tap(page, '.modal-overlay .modal-btn', { text: 'Delete' });
        await waitFor(page, 'the sheet to close', () => !document.querySelector('.modal-overlay'));
        await goToTab(page, 'Flashcards');
        await waitFor(page, 'the pointer to the Decks tab', () => !!document.querySelector('.empty-state'));
        eq(await page.evaluate(() => document.querySelector('.empty-state p').textContent),
            'Open a deck from the Decks tab to study it.', 'the deleted open Deck points back to the Decks tab');
        await tap(page, '.empty-state .modal-btn', { text: 'Go to Decks' });
        await waitFor(page, 'the Decks tab', () => !!document.querySelector('.add-deck-btn'));

        eq(appErrors(errors), [], 'no console errors');
        console.log('PASS: a Deck opens on the Flashcards tab, which remembers it.');
    } finally {
        await browser.close();
        await server.stop();
    }
})().catch((err) => {
    console.error('FAIL:', err.message);
    if (err.stack) console.error(err.stack);
    process.exit(1);
});
